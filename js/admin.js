/* ==========================================================================
   BARVROS — admin.js  (Yönetim paneli: admin.html)

   NASIL ÇALIŞIR?
   GitHub Pages statik bir barındırmadır; şifre kontrol edecek bir sunucusu yoktur.
   Bu nedenle panelde sahte bir "kullanıcı adı / şifre" ekranı YOKTUR. Bunun yerine
   panel, sitenin dosyalarının durduğu GitHub deposuna GitHub'ın resmî API'si ile
   yazar. Kimliği GitHub doğrular: yönetici, GitHub'dan aldığı kişisel erişim
   anahtarını (fine-grained personal access token) girer.

   - Anahtar koda gömülmez, sunucuya gönderilmez; yalnızca bu tarayıcıda tutulur
     ve sadece api.github.com adresine gönderilir.
   - Anahtar olmadan bu sayfa hiçbir dosyayı değiştiremez.
   - Her kayıt tek bir commit'tir; GitHub Pages siteyi 1–2 dakikada günceller.
   ========================================================================== */
import { escapeHTML, formatDateTime } from './main.js';
import { GitHub, GitHubError, utf8ToBase64 } from './github.js';
import { renderBlocks, textToBlocks, blocksToText, textToSources, sourcesToText } from './render.js';
import { readingTime, sortArticles, sitemapXML, robotsTxt, validateMeta, makeSlug } from './content-tools.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const CFG_KEY = 'barvros-admin';
const TOKEN_KEY = 'barvros-admin-token';
const PLACEHOLDER_BASE = 'https://barvros.com';
const TZ_OFFSET = '+03:00'; // Türkiye saati (yaz saati uygulaması yok)

const state = {
  gh: null, user: null, site: null, categories: [], authors: [], articles: [],
  editing: null,          // düzenlenen haberin künyesi (yeni haberde null)
  coverUpload: null,      // { path, base64, url }
  inlineUploads: new Map(), // yol -> { base64, url }
  dirty: false,
  busy: false,
};

/* ---- Genel yardımcılar ---------------------------------------------------- */
function toast(msg, type = 'info', { html = false, sticky = false } = {}) {
  const el = $('#admin-toast');
  el.className = `admin-toast is-${type}`;
  el[html ? 'innerHTML' : 'textContent'] = msg;
  el.hidden = false;
  clearTimeout(toast.t);
  if (!sticky) toast.t = setTimeout(() => { el.hidden = true; }, 9000);
}

function setBusy(on, label = 'Kaydediliyor…') {
  state.busy = on;
  $$('[data-busy-disable]').forEach((b) => { b.disabled = on; });
  const ov = $('#admin-busy');
  ov.hidden = !on;
  $('#admin-busy-label').textContent = label;
}

function confirmDialog(title, message, okLabel = 'Evet, sil') {
  const dlg = $('#confirm-dialog');
  $('#confirm-title').textContent = title;
  $('#confirm-message').textContent = message;
  $('#confirm-ok').textContent = okLabel;
  dlg.showModal();
  return new Promise((resolve) => {
    dlg.addEventListener('close', () => resolve(dlg.returnValue === 'ok'), { once: true });
  });
}

const liveUrl = (rel) => new URL(rel, location.href).href;
const isoToLocalInput = (iso) => {
  const d = new Date(new Date(iso).getTime() + 3 * 3600 * 1000); // İstanbul saatine çevir
  return d.toISOString().slice(0, 16);
};
const localInputToIso = (v) => `${v}:00${TZ_OFFSET}`;
const nowIso = () => localInputToIso(isoToLocalInput(new Date().toISOString()));
const catName = (slug) => state.categories.find((c) => c.slug === slug)?.name || slug;

/** Görseli tarayıcıda küçültür (en fazla 1600 px genişlik) ve JPEG'e çevirir. */
async function processImage(file, maxW = 1600) {
  if (!file.type.startsWith('image/')) throw new Error('Lütfen bir görsel dosyası seçin (JPG, PNG veya WebP).');
  if (file.size > 20 * 1024 * 1024) throw new Error('Görsel 20 MB’tan büyük olamaz.');
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('Görsel okunamadı. Farklı bir dosya deneyin.'); });
  const scale = Math.min(1, maxW / bitmap.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.84));
  const base64 = await new Promise((resolve) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result).split(',')[1]);
    fr.readAsDataURL(blob);
  });
  return { base64, url: URL.createObjectURL(blob), width: canvas.width, height: canvas.height, kb: Math.round(blob.size / 1024) };
}

/* ---- Oturum --------------------------------------------------------------- */
function readCfg() {
  try { return JSON.parse(localStorage.getItem(CFG_KEY)) || {}; } catch { return {}; }
}
function readToken() {
  try { return sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; }
}
function saveSession(cfg, token, remember) {
  try {
    localStorage.setItem(CFG_KEY, JSON.stringify(cfg));
    sessionStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(TOKEN_KEY);
    (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
  } catch { /* depolama kapalı: oturum yalnızca bu sayfa açıkken sürer */ }
}
function clearToken() {
  try { sessionStorage.removeItem(TOKEN_KEY); localStorage.removeItem(TOKEN_KEY); } catch { /* yok */ }
}

/** github.io adresinden kullanıcı ve depo adını tahmin eder. */
function guessRepo() {
  const host = location.hostname;
  if (!host.endsWith('.github.io')) return {};
  const owner = host.split('.')[0];
  const segs = location.pathname.split('/').filter(Boolean);
  const repo = segs.length > 1 ? segs[0] : `${owner}.github.io`;
  return { owner, repo };
}

function initLogin() {
  const form = $('#login-form');
  const cfg = { ...guessRepo(), ...readCfg() };
  form.owner.value = cfg.owner || '';
  form.repo.value = cfg.repo || '';
  form.branch.value = cfg.branch || '';
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const owner = form.owner.value.trim();
    const repo = form.repo.value.trim();
    const token = form.token.value.trim();
    if (!owner || !repo || !token) { toast('Lütfen GitHub kullanıcı adı, depo adı ve erişim anahtarını doldurun.', 'error'); return; }
    await connect({ owner, repo, branch: form.branch.value.trim() }, token, form.remember.checked);
  });
  const token = readToken();
  if (token && cfg.owner && cfg.repo) connect(cfg, token, Boolean(localStorage.getItem(TOKEN_KEY)), true);
}

async function connect(cfg, token, remember, silent = false) {
  setBusy(true, 'GitHub’a bağlanılıyor…');
  try {
    const gh = new GitHub({ token, owner: cfg.owner, repo: cfg.repo, branch: cfg.branch || 'main' });
    const [user, repo] = await Promise.all([gh.user(), gh.repoInfo()]);
    if (!cfg.branch) gh.branch = repo.default_branch || 'main';
    if (repo.permissions && !repo.permissions.push) throw new Error('Bu GitHub hesabının depoya yazma yetkisi yok. Depo sahibinden sizi “collaborator” olarak eklemesini isteyin.');
    state.gh = gh;
    state.user = user;
    saveSession({ owner: cfg.owner, repo: cfg.repo, branch: gh.branch }, token, remember);
    $('#login-form').token.value = '';
    $('#admin-toast').hidden = true;
    await loadAll();
    $('#view-login').hidden = true;
    $('#view-app').hidden = false;
    $('#admin-user').textContent = `${user.login} · ${cfg.owner}/${cfg.repo} (${gh.branch})`;
    showTab('list');
  } catch (err) {
    console.error(err);
    if (err instanceof GitHubError && err.status === 401) clearToken();
    if (!silent || !(err instanceof GitHubError && err.status === 401)) toast(err.message, 'error', { sticky: true });
  } finally {
    setBusy(false);
  }
}

function logout() {
  if (state.dirty && !window.confirm('Kaydedilmemiş değişiklikler var. Yine de çıkmak istiyor musunuz?')) return;
  clearToken();
  state.dirty = false;
  location.reload();
}

/* ---- Veri ----------------------------------------------------------------- */
async function loadAll() {
  const gh = state.gh;
  const [site, categories, authors, articles] = await Promise.all([
    gh.readJSON('data/site.json'), gh.readJSON('data/categories.json'),
    gh.readJSON('data/authors.json'), gh.readJSON('data/articles.json'),
  ]);
  Object.assign(state, { site, categories, authors, articles: sortArticles(articles) });
  fillSelects();
  renderList();
  renderSettings();
  const warn = $('#base-warning');
  warn.hidden = !(site.baseUrl === PLACEHOLDER_BASE && !location.hostname.endsWith('barvros.com'));
}

function fillSelects() {
  const f = $('#editor-form');
  f.category.innerHTML = '<option value="">Kategori seçin…</option>' + state.categories.map((c) => `<option value="${escapeHTML(c.slug)}">${escapeHTML(c.name)}</option>`).join('');
  f.author.innerHTML = state.authors.map((a) => `<option value="${escapeHTML(a.id)}">${escapeHTML(a.name)}</option>`).join('');
}

/* ---- Sekmeler ------------------------------------------------------------- */
function showTab(name) {
  $$('[data-tab]').forEach((b) => b.setAttribute('aria-current', String(b.dataset.tab === name || (name === 'editor' && b.dataset.tab === 'new' && !state.editing))));
  $('#panel-list').hidden = name !== 'list';
  $('#panel-editor').hidden = name !== 'editor';
  $('#panel-settings').hidden = name !== 'settings';
  scrollTo({ top: 0 });
}

function guardDirty() {
  if (!state.dirty) return true;
  return window.confirm('Kaydedilmemiş değişiklikler kaybolacak. Devam edilsin mi?');
}

/* ---- Haber listesi -------------------------------------------------------- */
function renderList() {
  const q = makeSlug($('#list-search').value || '');
  const now = Date.now();
  const rows = state.articles.filter((a) => !q || makeSlug(`${a.title} ${a.slug} ${catName(a.category)}`).includes(q));
  $('#list-count').textContent = `${state.articles.length} haber${q ? ` · ${rows.length} sonuç` : ''}`;
  $('#demo-bulk').hidden = !state.articles.some((a) => a.demo);
  $('#article-rows').innerHTML = rows.length ? rows.map((a) => {
    const scheduled = Date.parse(a.date) > now;
    const badges = [
      scheduled ? '<span class="pill pill-warn">Zamanlanmış</span>' : '<span class="pill pill-ok">Yayında</span>',
      a.featured ? '<span class="pill">Manşet</span>' : '',
      a.editorsPick ? '<span class="pill">Editör seçkisi</span>' : '',
      a.special ? '<span class="pill">Özel dosya</span>' : '',
      a.demo ? '<span class="pill pill-muted">Örnek</span>' : '',
    ].join('');
    return `<tr>
      <td class="col-img"><img src="${escapeHTML(a.image)}" alt="" width="96" height="54" loading="lazy"></td>
      <td><strong>${escapeHTML(a.title)}</strong><div class="pills">${badges}</div></td>
      <td data-label="Kategori">${escapeHTML(catName(a.category))}</td>
      <td data-label="Tarih">${formatDateTime(a.date)}</td>
      <td class="col-actions">
        <button type="button" class="btn btn-sm" data-edit="${escapeHTML(a.slug)}" data-busy-disable>Düzenle</button>
        <a class="btn btn-ghost btn-sm" href="article.html?slug=${encodeURIComponent(a.slug)}" target="_blank" rel="noopener">Görüntüle</a>
        <button type="button" class="btn btn-ghost btn-sm btn-danger" data-delete="${escapeHTML(a.slug)}" data-busy-disable>Sil</button>
      </td>
    </tr>`;
  }).join('') : '<tr><td colspan="5" class="muted">Haber bulunamadı.</td></tr>';
}

/* ---- Editör --------------------------------------------------------------- */
function resetUploads() {
  if (state.coverUpload) URL.revokeObjectURL(state.coverUpload.url);
  state.inlineUploads.forEach((u) => URL.revokeObjectURL(u.url));
  state.coverUpload = null;
  state.inlineUploads = new Map();
}

async function openEditor(slug = null) {
  if (!guardDirty()) return;
  const f = $('#editor-form');
  f.reset();
  resetUploads();
  $('#editor-errors').hidden = true;
  $('#preview').hidden = true;
  const a = slug ? state.articles.find((x) => x.slug === slug) : null;
  state.editing = a;
  $('#editor-title').textContent = a ? 'Haberi düzenle' : 'Yeni haber';
  $('#save-btn').textContent = a ? 'Değişiklikleri kaydet' : 'Yayımla';
  $('#updated-wrap').hidden = !a;
  f.slug.readOnly = Boolean(a);
  $('#slug-help').textContent = a
    ? 'Yayımlanmış bir haberin adresi değiştirilemez; değişirse eski bağlantılar ve Google kaydı bozulur.'
    : 'Başlıktan otomatik oluşturulur. İsterseniz kısaltabilirsiniz: yalnızca küçük harf, rakam ve tire.';

  if (a) {
    setBusy(true, 'Haber yükleniyor…');
    try {
      const body = await state.gh.readJSON(`data/articles/${a.slug}.json`);
      f.title.value = a.title;
      f.slug.value = a.slug;
      f.summary.value = a.summary;
      f.category.value = a.category;
      f.author.value = a.author;
      f.date.value = isoToLocalInput(a.date);
      f.tags.value = (a.tags || []).join(', ');
      f.featured.checked = Boolean(a.featured);
      f.editorsPick.checked = Boolean(a.editorsPick);
      f.special.checked = Boolean(a.special);
      f.demo.checked = Boolean(a.demo);
      f.popularity.value = a.popularity || 0;
      f.imageAlt.value = a.imageAlt || '';
      f.imageCaption.value = a.imageCaption || '';
      f.body.value = blocksToText(body.blocks);
      f.sources.value = sourcesToText(body.sources);
      f.markUpdated.checked = true;
      showCover(a.image);
    } catch (err) {
      toast(`Haber yüklenemedi: ${err.message}`, 'error', { sticky: true });
      setBusy(false);
      return;
    }
    setBusy(false);
  } else {
    f.date.value = isoToLocalInput(new Date().toISOString());
    f.author.value = state.authors[0]?.id || '';
    f.popularity.value = 0;
    showCover(null);
  }
  updateCounters();
  state.dirty = false;
  showTab('editor');
  f.title.focus();
}

function showCover(src) {
  const img = $('#cover-preview');
  img.hidden = !src;
  if (src) img.src = src;
  $('#cover-empty').hidden = Boolean(src);
}

function updateCounters() {
  const f = $('#editor-form');
  $('#title-count').textContent = `${f.title.value.length}/140`;
  const n = f.summary.value.length;
  const el = $('#summary-count');
  el.textContent = `${n} karakter · önerilen 120–220`;
  el.classList.toggle('is-warn', n > 0 && (n < 80 || n > 260));
}

function collectForm() {
  const f = $('#editor-form');
  const blocks = textToBlocks(f.body.value);
  const { sources, errors: sourceErrors } = textToSources(f.sources.value);
  const prev = state.editing;
  const meta = {
    slug: f.slug.value.trim(),
    title: f.title.value.trim(),
    summary: f.summary.value.trim(),
    category: f.category.value,
    author: f.author.value,
    date: f.date.value ? localInputToIso(f.date.value) : '',
    updated: prev ? (f.markUpdated.checked ? nowIso() : prev.updated || null) : null,
    featured: f.featured.checked,
    editorsPick: f.editorsPick.checked,
    special: f.special.checked,
    popularity: Math.max(0, parseInt(f.popularity.value, 10) || 0),
    tags: f.tags.value.split(',').map((t) => t.trim()).filter(Boolean).slice(0, 12),
    image: state.coverUpload?.path || prev?.image || '',
    imageAlt: f.imageAlt.value.trim(),
    imageCaption: f.imageCaption.value.trim() || undefined,
    readingTime: 0,
    demo: f.demo.checked,
  };
  if (!meta.imageCaption) delete meta.imageCaption;
  const body = { slug: meta.slug, blocks, sources };
  const errors = [
    ...validateMeta(meta, { categories: state.categories, authors: state.authors, others: state.articles.filter((x) => x.slug !== prev?.slug) }),
    ...sourceErrors,
  ];
  if (!blocks.length) errors.push('Haber metni boş bırakılamaz.');
  if (!sources.length) errors.push('En az bir kaynak bağlantısı ekleyin (her satıra bir kaynak).');
  blocks.filter((b) => b.type === 'figure' && !b.alt).forEach(() => errors.push('Metindeki her görselin köşeli parantez içinde bir açıklaması olmalı: ![açıklama](adres)'));
  meta.readingTime = readingTime(meta, body);
  return { meta, body, errors };
}

function showErrors(errors) {
  const box = $('#editor-errors');
  box.hidden = !errors.length;
  box.innerHTML = errors.length ? `<strong>Kaydetmeden önce düzeltin:</strong><ul>${errors.map((e) => `<li>${escapeHTML(e)}</li>`).join('')}</ul>` : '';
  if (errors.length) box.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function renderPreview() {
  const { meta, body } = collectForm();
  const src = (s) => state.inlineUploads.get(s)?.url || s;
  const cover = state.coverUpload?.url || meta.image;
  $('#preview-body').innerHTML = `
    <span class="cat-badge">${escapeHTML(catName(meta.category) || 'Kategori yok')}</span>
    <h1 class="article-title">${escapeHTML(meta.title || 'Başlık')}</h1>
    <p class="article-dek">${escapeHTML(meta.summary || 'Kısa açıklama')}</p>
    ${cover ? `<img class="preview-cover" src="${escapeHTML(cover)}" alt="${escapeHTML(meta.imageAlt)}">` : ''}
    <div class="prose">${renderBlocks(body.blocks, [], { imageSrc: src })}</div>
    ${body.sources.length ? `<section class="sources"><h2>Kaynaklar</h2><ol>${body.sources.map((s) => `<li><a href="${escapeHTML(s.url)}" target="_blank" rel="noopener">${escapeHTML(s.title)}</a>${s.publisher ? ` — ${escapeHTML(s.publisher)}` : ''}</li>`).join('')}</ol></section>` : ''}`;
  $('#preview').hidden = false;
  $('#preview').scrollIntoView({ behavior: 'smooth' });
}

function insertAtCursor(textarea, snippet) {
  const { selectionStart: s, selectionEnd: e, value } = textarea;
  const before = value.slice(0, s);
  const sep = before && !before.endsWith('\n\n') ? (before.endsWith('\n') ? '\n' : '\n\n') : '';
  textarea.value = `${before}${sep}${snippet}\n\n${value.slice(e)}`;
  const pos = (before + sep + snippet).length;
  textarea.focus();
  textarea.setSelectionRange(pos, pos);
  state.dirty = true;
}

/** Kullanılmayan ve bu habere ait görselleri silinecekler listesine ekler. */
function orphanDeletes(paths, files, keepSet) {
  return [...new Set(paths)]
    .filter((p) => p && p.startsWith('assets/images/') && files.has(p) && !keepSet.has(p))
    .map((p) => ({ path: p, delete: true }));
}

async function saveArticle() {
  if (state.busy) return;
  const { meta, body, errors } = collectForm();
  showErrors(errors);
  if (errors.length) return;
  const prev = state.editing;
  setBusy(true, prev ? 'Değişiklikler kaydediliyor…' : 'Haber yayımlanıyor…');
  try {
    const gh = state.gh;
    // Başka bir cihazdan yapılmış değişiklikleri ezmemek için listeyi depodan taze oku.
    const [fresh, files] = await Promise.all([gh.readJSON('data/articles.json'), gh.listFiles()]);
    if (!prev && fresh.some((x) => x.slug === meta.slug)) throw new Error(`“${meta.slug}” adresi zaten kullanılıyor. Farklı bir adres yazın.`);
    const list = sortArticles([...fresh.filter((x) => x.slug !== meta.slug), meta]);

    const changes = [
      { path: `data/articles/${meta.slug}.json`, text: `${JSON.stringify(body, null, 2)}\n` },
      { path: 'data/articles.json', text: `${JSON.stringify(list, null, 2)}\n` },
      { path: 'sitemap.xml', text: sitemapXML(state.site.baseUrl, list) },
    ];
    if (state.coverUpload) changes.push({ path: state.coverUpload.path, base64: state.coverUpload.base64 });
    const usedInline = new Set(body.blocks.filter((b) => b.type === 'figure').map((b) => b.src));
    state.inlineUploads.forEach((u, path) => { if (usedInline.has(path)) changes.push({ path, base64: u.base64 }); });

    // Eski kapak değiştiyse ve başka haberde kullanılmıyorsa sil.
    if (prev && state.coverUpload && prev.image !== meta.image && prev.image.startsWith(`assets/images/${prev.slug}`)) {
      const keep = new Set(list.map((x) => x.image));
      changes.push(...orphanDeletes([prev.image], files, keep));
    }

    await gh.commit(`${prev ? 'Haber güncellendi' : 'Yeni haber'}: ${meta.title}`, changes);
    state.articles = list;
    state.editing = meta;
    resetUploads();
    state.dirty = false;
    renderList();
    const url = liveUrl(`article.html?slug=${encodeURIComponent(meta.slug)}`);
    const scheduled = Date.parse(meta.date) > Date.now();
    toast(`<strong>${prev ? 'Kaydedildi.' : 'Yayımlandı.'}</strong> Site 1–2 dakika içinde güncellenir (tarayıcı önbelleği nedeniyle bazen 10 dakikaya kadar sürebilir).
      ${scheduled ? ' Haber, belirlediğiniz yayın saatinde görünür olacak.' : ` <a href="${escapeHTML(url)}" target="_blank" rel="noopener">Haberi aç</a>`}`, 'ok', { html: true, sticky: true });
    showTab('list');
  } catch (err) {
    console.error(err);
    toast(err.message, 'error', { sticky: true });
  } finally {
    setBusy(false);
  }
}

async function deleteArticles(slugs, label) {
  if (state.busy) return;
  const gh = state.gh;
  setBusy(true, 'Siliniyor…');
  try {
    const [fresh, files] = await Promise.all([gh.readJSON('data/articles.json'), gh.listFiles()]);
    const targets = fresh.filter((a) => slugs.includes(a.slug));
    const list = fresh.filter((a) => !slugs.includes(a.slug));
    const keep = new Set(list.map((a) => a.image));
    const changes = [
      { path: 'data/articles.json', text: `${JSON.stringify(list, null, 2)}\n` },
      { path: 'sitemap.xml', text: sitemapXML(state.site.baseUrl, list) },
    ];
    for (const a of targets) {
      const bodyPath = `data/articles/${a.slug}.json`;
      const imgs = [a.image];
      if (files.has(bodyPath)) {
        try {
          const body = await gh.readJSON(bodyPath);
          (body.blocks || []).filter((b) => b.type === 'figure').forEach((b) => imgs.push(b.src));
        } catch { /* gövde okunamazsa yalnızca kapağı sil */ }
        changes.push({ path: bodyPath, delete: true });
      }
      // Yalnızca bu habere ait (adı haber adresiyle başlayan) görseller silinir.
      changes.push(...orphanDeletes(imgs.filter((p) => p?.startsWith(`assets/images/${a.slug}`)), files, keep));
    }
    await gh.commit(label, changes);
    state.articles = sortArticles(list);
    renderList();
    toast(`${targets.length} haber silindi. Site 1–2 dakika içinde güncellenir.`, 'ok');
  } catch (err) {
    console.error(err);
    toast(err.message, 'error', { sticky: true });
  } finally {
    setBusy(false);
  }
}

/* ---- Site ayarları -------------------------------------------------------- */
function renderSettings() {
  const f = $('#settings-form');
  const s = state.site;
  f.baseUrl.value = s.baseUrl || '';
  f.contactEmail.value = s.contactEmail || '';
  f.newsletterAction.value = s.newsletter?.action || '';
  f.newsletterEmail.value = s.newsletter?.fallbackEmail || '';
  f.googleVerification.value = s.googleSiteVerification || '';
  $('#detected-base').textContent = detectedBase();
}

function detectedBase() {
  return liveUrl('./').replace(/\/+$/, '');
}

function applyVerification(html, code) {
  let out = html.replace(/\n?<meta name="google-site-verification"[^>]*>/g, '');
  if (code) out = out.replace(/(<meta name="robots"[^>]*>)/, `$1\n<meta name="google-site-verification" content="${escapeHTML(code)}">`);
  return out;
}

async function saveSettings() {
  if (state.busy) return;
  const f = $('#settings-form');
  const base = f.baseUrl.value.trim().replace(/\/+$/, '');
  if (!/^https:\/\/[^\s/]+(\/[^\s]*)?$/.test(base)) { toast('Site adresi “https://” ile başlamalı. Örnek: https://kullaniciadi.github.io/barvros', 'error'); f.baseUrl.focus(); return; }
  const email = f.contactEmail.value.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { toast('İletişim e-postası geçersiz.', 'error'); f.contactEmail.focus(); return; }
  const nlAction = f.newsletterAction.value.trim();
  if (nlAction && !/^https:\/\//.test(nlAction)) { toast('Bülten form adresi “https://” ile başlamalı.', 'error'); return; }
  // Google doğrulama: tüm etiket yapıştırıldıysa yalnızca kodu al.
  let code = f.googleVerification.value.trim();
  const m = code.match(/content=["']([^"']+)["']/);
  if (m) code = m[1];
  if (code && !/^[A-Za-z0-9_-]{10,100}$/.test(code)) { toast('Google doğrulama kodu tanınamadı. Search Console’daki “HTML etiketi” yöntemindeki kodu yapıştırın.', 'error'); return; }

  setBusy(true, 'Ayarlar kaydediliyor…');
  try {
    const gh = state.gh;
    const old = state.site;
    const site = JSON.parse(JSON.stringify(old));
    site.baseUrl = base;
    site.contactEmail = email || old.contactEmail;
    site.newsletter = { ...(old.newsletter || {}), action: nlAction, fallbackEmail: f.newsletterEmail.value.trim() || old.newsletter?.fallbackEmail || '' };
    site.googleSiteVerification = code;

    const [files, list] = await Promise.all([gh.listFiles(), gh.readJSON('data/articles.json')]);
    const changes = [
      { path: 'data/site.json', text: `${JSON.stringify(site, null, 2)}\n` },
      { path: 'sitemap.xml', text: sitemapXML(base, list) },
      { path: 'robots.txt', text: robotsTxt(base) },
    ];
    const baseChanged = old.baseUrl.replace(/\/+$/, '') !== base;
    const codeChanged = (old.googleSiteVerification || '') !== code;
    const emailChanged = site.contactEmail !== old.contactEmail;
    const htmlFiles = [...files.keys()].filter((p) => /^[^/]+\.html$/.test(p));
    if (baseChanged || codeChanged || emailChanged) {
      for (const p of htmlFiles) {
        const html = await gh.readText(p);
        let next = baseChanged ? html.split(old.baseUrl.replace(/\/+$/, '')).join(base) : html;
        if (emailChanged) next = next.split(old.contactEmail).join(site.contactEmail);
        if (p === 'index.html') next = applyVerification(next, code);
        if (next !== html) changes.push({ path: p, text: next });
      }
    }
    await gh.commit('Site ayarları güncellendi', changes);
    state.site = site;
    $('#base-warning').hidden = true;
    toast('Ayarlar kaydedildi. Site 1–2 dakika içinde güncellenir.', 'ok');
  } catch (err) {
    console.error(err);
    toast(err.message, 'error', { sticky: true });
  } finally {
    setBusy(false);
  }
}

/* ---- Olaylar -------------------------------------------------------------- */
function bind() {
  initLogin();
  $('#logout-btn').addEventListener('click', logout);
  $$('[data-tab]').forEach((b) => b.addEventListener('click', () => {
    const t = b.dataset.tab;
    if (t === 'new') { openEditor(null); return; }
    if (!guardDirty()) return;
    state.dirty = false;
    showTab(t);
  }));
  $('#list-search').addEventListener('input', renderList);
  $('#article-rows').addEventListener('click', async (e) => {
    const ed = e.target.closest('[data-edit]');
    if (ed) { openEditor(ed.dataset.edit); return; }
    const del = e.target.closest('[data-delete]');
    if (del) {
      const a = state.articles.find((x) => x.slug === del.dataset.delete);
      if (a && await confirmDialog('Haber silinsin mi?', `“${a.title}” haberi, metni ve bu habere ait görseller kalıcı olarak silinecek. GitHub geçmişinden geri getirilebilir, ancak siteden hemen kaldırılır.`)) {
        deleteArticles([a.slug], `Haber silindi: ${a.title}`);
      }
    }
  });
  $('#demo-bulk').addEventListener('click', async () => {
    const demos = state.articles.filter((a) => a.demo);
    if (await confirmDialog('Örnek haberler silinsin mi?', `“Örnek” olarak işaretli ${demos.length} haber ve görselleri silinecek. Kendi haberlerinize dokunulmaz.`, 'Örnekleri sil')) {
      deleteArticles(demos.map((a) => a.slug), 'Örnek haberler kaldırıldı');
    }
  });

  const f = $('#editor-form');
  f.addEventListener('input', (e) => {
    state.dirty = true;
    if (e.target === f.title && !state.editing && !f.slug.dataset.touched) f.slug.value = makeSlug(f.title.value);
    if (e.target === f.slug) f.slug.dataset.touched = '1';
    updateCounters();
  });
  f.slug.addEventListener('blur', () => { if (!f.slug.readOnly) f.slug.value = makeSlug(f.slug.value); });
  f.addEventListener('reset', () => { delete f.slug.dataset.touched; });
  f.addEventListener('submit', (e) => { e.preventDefault(); saveArticle(); });
  $('#preview-btn').addEventListener('click', renderPreview);
  $('#cancel-btn').addEventListener('click', () => { if (guardDirty()) { state.dirty = false; showTab('list'); } });

  f.cover.addEventListener('change', async () => {
    const file = f.cover.files[0];
    if (!file) return;
    const slug = f.slug.value || makeSlug(f.title.value);
    if (!slug) { toast('Önce başlığı yazın; görsel dosya adı haber adresinden oluşturulur.', 'error'); f.cover.value = ''; return; }
    try {
      const img = await processImage(file);
      if (state.coverUpload) URL.revokeObjectURL(state.coverUpload.url);
      state.coverUpload = { ...img, path: `assets/images/${slug}-${Date.now().toString(36)}.jpg` };
      showCover(img.url);
      $('#cover-info').textContent = `${img.width}×${img.height} piksel, ${img.kb} KB — kaydettiğinizde yüklenecek.`;
      if (img.width < 1200) toast('Uyarı: Görsel 1200 pikselden dar. Büyük ekranlarda bulanık görünebilir; mümkünse daha büyük bir görsel seçin.', 'warn');
    } catch (err) { toast(err.message, 'error'); }
    f.cover.value = '';
  });

  // Metin araç çubuğu
  const snippets = {
    h2: '## Ara başlık',
    list: '- Birinci madde\n- İkinci madde',
    olist: '1. Birinci adım\n2. İkinci adım',
    quote: '> Alıntı metni\n> — Alıntının sahibi',
    callout: '!! Okur notu veya önemli uyarı',
    link: '[bağlantı metni](https://adres.com)',
  };
  $$('[data-snippet]').forEach((b) => b.addEventListener('click', () => insertAtCursor(f.body, snippets[b.dataset.snippet])));
  $('#inline-image').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const slug = f.slug.value || makeSlug(f.title.value);
    if (!slug) { toast('Önce başlığı yazın.', 'error'); return; }
    try {
      const img = await processImage(file, 1400);
      const path = `assets/images/${slug}-${Date.now().toString(36)}.jpg`;
      state.inlineUploads.set(path, img);
      insertAtCursor(f.body, `![Görselin ne gösterdiğini buraya yazın](${path}) Görsel altı yazısı · Fotoğraf: kaynak`);
      toast('Görsel metne eklendi. Köşeli parantez içindeki açıklamayı ve görsel altı yazısını düzenleyin.', 'ok');
    } catch (err) { toast(err.message, 'error'); }
  });

  const sf = $('#settings-form');
  sf.addEventListener('submit', (e) => { e.preventDefault(); saveSettings(); });
  $('#use-detected').addEventListener('click', () => { sf.baseUrl.value = detectedBase(); });
  $('#goto-settings').addEventListener('click', () => showTab('settings'));

  addEventListener('beforeunload', (e) => { if (state.dirty || state.busy) { e.preventDefault(); e.returnValue = ''; } });
}

bind();
