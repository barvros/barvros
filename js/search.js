/* ==========================================================================
   BARVROS — search.js
   "Tüm Haberler" sayfası: metin araması, kategori filtresi, özel dosya filtresi,
   tarih/popülerlik sıralaması ve "daha fazla göster". Durum URL'de tutulur,
   böylece her filtrelenmiş görünüm paylaşılabilir bir bağlantıdır.
   URL parametreleri: ?q=…&kategori=…&sirala=yeni|eski|populer&tur=dosya
   ========================================================================== */
import { getArticles, getCategories, getSite, escapeHTML, normalize, showError, setMeta, absoluteUrl } from './main.js';
import { cardHTML, catName } from './articles.js';

const PAGE_SIZE = 9;
const SORTS = {
  yeni: (a, b) => Date.parse(b.date) - Date.parse(a.date),
  eski: (a, b) => Date.parse(a.date) - Date.parse(b.date),
  populer: (a, b) => (b.popularity || 0) - (a.popularity || 0) || Date.parse(b.date) - Date.parse(a.date),
};

const $ = (id) => document.getElementById(id);
const els = {
  form: $('filter-form'), q: $('f-q'), cat: $('f-cat'), sort: $('f-sort'), special: $('f-special'),
  grid: $('results'), count: $('result-count'), more: $('load-more'), title: $('list-title'), intro: $('list-intro'),
  quick: document.querySelectorAll('[data-quick-sort]'), reset: $('f-reset'),
};

let all = [];
let cats = [];
let site = null;
let shown = PAGE_SIZE;

function readState() {
  const p = new URLSearchParams(location.search);
  return {
    q: (p.get('q') || '').trim(),
    kategori: p.get('kategori') || '',
    sirala: SORTS[p.get('sirala')] ? p.get('sirala') : 'yeni',
    tur: p.get('tur') === 'dosya' ? 'dosya' : '',
  };
}

function writeState(s) {
  const p = new URLSearchParams();
  if (s.q) p.set('q', s.q);
  if (s.kategori) p.set('kategori', s.kategori);
  if (s.sirala !== 'yeni') p.set('sirala', s.sirala);
  if (s.tur) p.set('tur', s.tur);
  const qs = p.toString();
  history.replaceState(null, '', qs ? `?${qs}` : location.pathname);
}

function stateFromForm() {
  return { q: els.q.value.trim(), kategori: els.cat.value, sirala: els.sort.value, tur: els.special.checked ? 'dosya' : '' };
}

function syncForm(s) {
  els.q.value = s.q;
  els.cat.value = s.kategori;
  els.sort.value = s.sirala;
  els.special.checked = s.tur === 'dosya';
  els.quick.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.quickSort === s.sirala)));
}

/** Başlık, özet, etiket ve kategori adında arar. Tüm kelimeler eşleşmeli. */
function matches(a, terms) {
  if (!terms.length) return true;
  const hay = normalize([a.title, a.summary, (a.tags || []).join(' '), catName(cats, a.category)].join(' '));
  return terms.every((t) => hay.includes(t));
}

function highlight(text, terms) {
  let html = escapeHTML(text);
  if (!terms.length) return html;
  // Vurgulama: normalleştirilmiş eşleşmeleri orijinal metindeki konumlara eşler.
  const norm = normalize(text);
  const ranges = [];
  terms.forEach((t) => {
    let i = norm.indexOf(t);
    while (i > -1) { ranges.push([i, i + t.length]); i = norm.indexOf(t, i + t.length); }
  });
  if (!ranges.length || norm.length !== text.length) return html;
  ranges.sort((x, y) => x[0] - y[0]);
  let out = '';
  let pos = 0;
  ranges.forEach(([s, e]) => {
    if (s < pos) return;
    out += escapeHTML(text.slice(pos, s)) + '<mark>' + escapeHTML(text.slice(s, e)) + '</mark>';
    pos = e;
  });
  return out + escapeHTML(text.slice(pos));
}

function updateHeading(s) {
  const c = cats.find((x) => x.slug === s.kategori);
  let h = 'Tüm Haberler';
  let intro = 'BARVROS’ta yayımlanan tüm haberler, analizler ve özel dosyalar. Arayın, kategoriye göre süzün ve sıralayın.';
  if (c) { h = `${c.name} Haberleri`; intro = c.description; }
  if (s.tur === 'dosya') { h = c ? `${c.name} · Özel Dosyalar` : 'Özel Dosyalar'; intro = 'Konuları derinlemesine ele alan kapsamlı analizler ve açıklayıcı dosyalar.'; }
  els.title.textContent = h;
  els.intro.textContent = intro;
  document.title = s.q ? `“${s.q}” araması | ${site?.name || 'BARVROS'}` : `${h} | ${site?.name || 'BARVROS'}`;
  if (site) {
    const p = new URLSearchParams();
    if (s.kategori) p.set('kategori', s.kategori);
    if (s.tur) p.set('tur', s.tur);
    const url = absoluteUrl(site, `articles.html${p.toString() ? `?${p}` : ''}`);
    setMeta('link[rel="canonical"]', 'href', url);
    setMeta('meta[property="og:url"]', 'content', url);
    setMeta('meta[name="description"]', 'content', intro);
    // Arama sonuç sayfaları dizine eklenmesin; kategori sayfaları eklensin.
    setMeta('meta[name="robots"]', 'content', s.q ? 'noindex, follow' : 'index, follow');
  }
}

function render({ resetPaging = true } = {}) {
  const s = stateFromForm();
  if (resetPaging) shown = PAGE_SIZE;
  writeState(s);
  syncForm(s);
  updateHeading(s);

  const terms = normalize(s.q).split(/\s+/).filter(Boolean);
  const list = all
    .filter((a) => (!s.kategori || a.category === s.kategori) && (!s.tur || a.special) && matches(a, terms))
    .sort(SORTS[s.sirala]);

  const sortLabel = { yeni: 'en yeniden eskiye', eski: 'en eskiden yeniye', populer: 'popülerliğe göre' }[s.sirala];
  els.count.textContent = list.length
    ? `${list.length} içerik bulundu · ${sortLabel} sıralandı`
    : 'Sonuç bulunamadı';

  if (!list.length) {
    els.grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1">
      <h2>Aramanızla eşleşen içerik yok</h2>
      <p>Farklı bir kelime deneyin ya da filtreleri temizleyin.</p>
      <button type="button" class="btn btn-ghost" data-clear>Filtreleri temizle</button></div>`;
    els.grid.querySelector('[data-clear]').addEventListener('click', clearAll);
    els.more.hidden = true;
    return;
  }
  els.grid.innerHTML = list.slice(0, shown).map((a) => cardHTML(a, cats, { heading: 'h2', special: true, titleHTML: highlight(a.title, terms) })).join('');
  els.more.hidden = list.length <= shown;
}

function clearAll() {
  syncForm({ q: '', kategori: '', sirala: 'yeni', tur: '' });
  render();
  els.q.focus();
}

async function init() {
  try {
    [all, cats, site] = await Promise.all([getArticles(), getCategories(), getSite()]);
  } catch (err) {
    console.error(err);
    showError(els.grid, err.message);
    return;
  }
  els.cat.insertAdjacentHTML('beforeend', cats.map((c) => `<option value="${c.slug}">${escapeHTML(c.name)}</option>`).join(''));
  const initial = readState();
  if (initial.kategori && !cats.some((c) => c.slug === initial.kategori)) initial.kategori = '';
  syncForm(initial);
  render();

  let timer;
  els.q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(render, 200); });
  [els.cat, els.sort, els.special].forEach((el) => el.addEventListener('change', () => render()));
  els.form.addEventListener('submit', (e) => { e.preventDefault(); render(); });
  els.reset.addEventListener('click', clearAll);
  els.quick.forEach((b) => b.addEventListener('click', () => { els.sort.value = b.dataset.quickSort; render(); }));
  els.more.addEventListener('click', () => {
    const before = shown;
    shown += PAGE_SIZE;
    render({ resetPaging: false });
    els.grid.children[before]?.querySelector('a[href^="article.html"]')?.focus();
  });
}

init();
