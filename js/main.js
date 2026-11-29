/* ==========================================================================
   BARVROS — main.js
   Tüm sayfalarda çalışan ortak modül:
   - Veri yükleme (JSON) ve önbellek
   - Biçimlendirme yardımcıları (tarih, kaçış, satır içi metin)
   - Üst menü, arama paneli, mobil menü
   - Bülten ve iletişim formları
   - Çerez tercihi ve reklam alanları
   ========================================================================== */

const cache = new Map();

/** JSON dosyasını bir kez indirir, sonraki çağrılarda önbellekten döner. */
export function loadJSON(path) {
  if (!cache.has(path)) {
    cache.set(path, fetch(path, { headers: { Accept: 'application/json' } }).then((r) => {
      if (!r.ok) throw new Error(`${path} yüklenemedi (HTTP ${r.status})`);
      return r.json();
    }).catch((err) => { cache.delete(path); throw err; }));
  }
  return cache.get(path);
}

export const getSite = () => loadJSON('data/site.json');
export const getCategories = () => loadJSON('data/categories.json');
export const getAuthors = () => loadJSON('data/authors.json');
export async function getArticles() {
  const list = await loadJSON('data/articles.json');
  const now = Date.now();
  // Gelecek tarihli haberler (zamanlanmış yayın) yayın saatine kadar gizlenir.
  return list
    .filter((a) => a && a.slug && a.title && Date.parse(a.date) <= now)
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
}
export const getArticleBody = (slug) => loadJSON(`data/articles/${encodeURIComponent(slug)}.json`);

/* ---- Yardımcılar ---------------------------------------------------------- */
export function escapeHTML(str = '') {
  return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const dateFmt = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Istanbul' });
const dateTimeFmt = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' });
export const formatDate = (iso) => dateFmt.format(new Date(iso));
export const formatDateTime = (iso) => dateTimeFmt.format(new Date(iso));

/** Güvenli satır içi biçim: **kalın**, *italik*, [metin](https://adres). Diğer her şey kaçışlanır. */
export function inline(text = '') {
  let s = escapeHTML(text);
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, label, url) => {
    const raw = url.replace(/&amp;/g, '&');
    const isExternal = /^https?:\/\//i.test(raw);
    const isLocal = /^(?:[a-z0-9-]+\.html|#)[^\s]*$/i.test(raw);
    if (!isExternal && !isLocal) return label;
    return `<a href="${url}"${isExternal ? ' target="_blank" rel="noopener"' : ''}>${label}</a>`;
  });
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>');
  return s;
}

/** Türkçe karakterleri sadeleştirip arama için normalleştirir. */
export function normalize(str = '') {
  return String(str)
    .toLocaleLowerCase('tr')
    .replace(/[âà]/g, 'a').replace(/[îı]/g, 'i').replace(/[ûü]/g, 'u')
    .replace(/ğ/g, 'g').replace(/ş/g, 's').replace(/ç/g, 'c').replace(/ö/g, 'o')
    .normalize('NFD').replace(/[̀-ͯ]/g, '');
}

export function slugify(str = '') {
  return normalize(str).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64);
}

export const articleUrl = (slug) => `article.html?slug=${encodeURIComponent(slug)}`;
export const categoryUrl = (slug) => `articles.html?kategori=${encodeURIComponent(slug)}`;

export function absoluteUrl(site, relative) {
  return `${site.baseUrl.replace(/\/+$/, '')}/${relative.replace(/^\/+/, '')}`;
}

export function setMeta(selector, attr, value) {
  let el = document.head.querySelector(selector);
  if (!el) {
    const m = selector.match(/^(meta|link)\[(name|property|rel)="([^"]+)"\]$/);
    if (!m) return;
    el = document.createElement(m[1]);
    el.setAttribute(m[2], m[3]);
    document.head.appendChild(el);
  }
  el.setAttribute(attr, value);
}

export function showError(container, message) {
  if (!container) return;
  container.innerHTML = `<div class="empty-state" role="alert"><h2>İçerik yüklenemedi</h2><p>${escapeHTML(message)}</p>
    <p class="muted">Siteyi bilgisayarınızda doğrudan dosya olarak açtıysanız, tarayıcılar JSON yüklemeyi engeller. README’deki “Yerelde çalıştırma” adımına bakın.</p></div>`;
}

/* ---- Üst alan ------------------------------------------------------------- */
function initHeader() {
  const menuBtn = document.querySelector('[data-menu-toggle]');
  const mobileNav = document.getElementById('mobile-nav');
  const searchBtn = document.querySelector('[data-search-toggle]');
  const searchPanel = document.getElementById('search-panel');

  const toggle = (btn, panel, force) => {
    if (!btn || !panel) return;
    const open = force ?? panel.hidden;
    panel.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    return open;
  };

  menuBtn?.addEventListener('click', () => {
    toggle(searchBtn, searchPanel, false);
    toggle(menuBtn, mobileNav);
  });
  searchBtn?.addEventListener('click', () => {
    toggle(menuBtn, mobileNav, false);
    if (toggle(searchBtn, searchPanel)) searchPanel.querySelector('input')?.focus();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (searchPanel && !searchPanel.hidden) { toggle(searchBtn, searchPanel, false); searchBtn.focus(); }
    if (mobileNav && !mobileNav.hidden) { toggle(menuBtn, mobileNav, false); menuBtn.focus(); }
  });

  // Aktif menü öğesi
  const page = document.body.dataset.nav;
  const cat = new URLSearchParams(location.search).get('kategori');
  document.querySelectorAll('[data-nav-item]').forEach((a) => {
    const key = a.dataset.navItem;
    if ((cat && key === `cat:${cat}`) || (!cat && key === page)) a.setAttribute('aria-current', 'page');
  });
  // Arama kutusunu mevcut sorguyla doldur
  const q = new URLSearchParams(location.search).get('q');
  if (q) document.querySelectorAll('input[name="q"]').forEach((i) => { if (!i.value) i.value = q; });

  document.querySelectorAll('[data-year]').forEach((el) => { el.textContent = new Date().getFullYear(); });
}

/* ---- Formlar -------------------------------------------------------------- */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function setStatus(el, msg, type) {
  if (!el) return;
  el.textContent = msg;
  el.className = `form-status ${type === 'ok' ? 'is-ok' : type === 'error' ? 'is-error' : ''}`;
}

function initNewsletter(site) {
  document.querySelectorAll('form[data-newsletter]').forEach((form) => {
    const input = form.querySelector('input[type="email"]');
    const status = form.parentElement.querySelector('.form-status');
    const cfg = site.newsletter || {};
    if (cfg.action) {
      // Gerçek bülten sağlayıcısı (Buttondown, Mailchimp, MailerLite vb.)
      form.action = cfg.action;
      form.method = 'post';
      form.target = '_blank';
      input.name = cfg.fieldName || 'email';
    }
    form.addEventListener('submit', (e) => {
      const email = input.value.trim();
      if (!EMAIL_RE.test(email)) {
        e.preventDefault();
        setStatus(status, 'Lütfen geçerli bir e-posta adresi yazın.', 'error');
        input.focus();
        return;
      }
      if (cfg.action) { setStatus(status, 'Abonelik sayfası yeni sekmede açılıyor…', 'ok'); return; }
      // Sağlayıcı tanımlı değilse: e-posta istemcisinde hazır bir abonelik talebi aç.
      e.preventDefault();
      const subject = encodeURIComponent(`${site.name} bülten aboneliği`);
      const body = encodeURIComponent(`Merhaba,\n\n${email} adresini ${site.name} bültenine eklemenizi rica ederim.\n`);
      location.href = `mailto:${cfg.fallbackEmail || site.contactEmail}?subject=${subject}&body=${body}`;
      setStatus(status, 'E-posta uygulamanızda abonelik talebi hazırlandı. Göndermeyi onaylamanız yeterli.', 'ok');
    });
  });
}

function initContactForm(site) {
  const form = document.querySelector('form[data-contact-form]');
  if (!form) return;
  const status = form.querySelector('.form-status');
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form).entries());
    const missing = ['name', 'email', 'subject', 'message'].filter((k) => !String(data[k] || '').trim());
    if (missing.length) {
      setStatus(status, 'Lütfen tüm zorunlu alanları doldurun.', 'error');
      form.querySelector(`[name="${missing[0]}"]`)?.focus();
      return;
    }
    if (!EMAIL_RE.test(data.email)) {
      setStatus(status, 'Lütfen geçerli bir e-posta adresi yazın.', 'error');
      form.querySelector('[name="email"]').focus();
      return;
    }
    const to = form.dataset.to || site.contactEmail;
    const subject = encodeURIComponent(`[${data.topic || 'Genel'}] ${data.subject}`);
    const body = encodeURIComponent(`${data.message}\n\n—\nAd Soyad: ${data.name}\nE-posta: ${data.email}`);
    location.href = `mailto:${to}?subject=${subject}&body=${body}`;
    setStatus(status, 'Mesajınız e-posta uygulamanızda hazırlandı. Göndermek için uygulamada “Gönder”e basın.', 'ok');
  });
}

/* ---- Çerez tercihi ve reklam ---------------------------------------------- */
const CONSENT_KEY = 'barvros-consent';
function readConsent() { try { return localStorage.getItem(CONSENT_KEY); } catch { return null; } }
function writeConsent(v) { try { localStorage.setItem(CONSENT_KEY, v); } catch { /* depolama kapalı */ } }

function initConsent(site, onChange) {
  const banner = document.getElementById('cookie-banner');
  if (!banner) return;
  const needsConsent = Boolean(site.ads?.enabled);
  const open = () => { banner.hidden = false; banner.querySelector('button')?.focus(); };
  const close = () => { banner.hidden = true; };
  if (needsConsent && !readConsent()) banner.hidden = false;
  banner.querySelector('[data-consent="accept"]')?.addEventListener('click', () => { writeConsent('accepted'); close(); onChange('accepted'); });
  banner.querySelector('[data-consent="reject"]')?.addEventListener('click', () => { writeConsent('rejected'); close(); onChange('rejected'); });
  document.querySelectorAll('[data-cookie-settings]').forEach((b) => b.addEventListener('click', open));
  const state = banner.querySelector('[data-consent-state]');
  if (state) {
    const v = readConsent();
    state.textContent = v === 'accepted' ? 'Mevcut tercihiniz: kabul edildi.' : v === 'rejected' ? 'Mevcut tercihiniz: reddedildi.' : 'Henüz bir tercih yapmadınız.';
  }
}

function initAds(site) {
  const slots = [...document.querySelectorAll('.ad-slot:not([data-filled])')];
  if (!slots.length) return;
  const params = new URLSearchParams(location.search);

  // Yerleşimi görmek için: herhangi bir sayfaya ?reklam=onizleme ekleyin. Gerçek reklam göstermez.
  if (params.get('reklam') === 'onizleme') {
    document.body.classList.add('ads-preview');
    slots.forEach((s) => { s.dataset.filled = '1'; s.innerHTML = `<div class="ad-box">Reklam alanı önizlemesi · ${escapeHTML(s.dataset.slot || '')}</div>`; });
    return;
  }
  const ads = site.ads || {};
  if (!ads.enabled || !ads.adsenseClient || readConsent() !== 'accepted') return;

  if (!document.body.classList.contains('ads-on')) {
    document.body.classList.add('ads-on');
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(ads.adsenseClient)}`;
    script.crossOrigin = 'anonymous';
    document.head.appendChild(script);
  }
  slots.forEach((s) => {
    const id = ads.slots?.[s.dataset.slot];
    if (!id) { s.remove(); return; }
    s.dataset.filled = '1';
    s.innerHTML = `<ins class="adsbygoogle" style="display:block" data-ad-client="${escapeHTML(ads.adsenseClient)}" data-ad-slot="${escapeHTML(id)}" data-ad-format="auto" data-full-width-responsive="true"></ins>`;
    (window.adsbygoogle = window.adsbygoogle || []).push({});
  });
}

/* ---- Başlat --------------------------------------------------------------- */
initHeader();
export const ready = getSite().then((site) => {
  initNewsletter(site);
  initContactForm(site);
  initConsent(site, (v) => {
    if (v === 'accepted') initAds(site);
    else if (document.body.classList.contains('ads-on')) location.reload(); // reklam betiğini kaldırmak için
  });
  initAds(site);
  // Sonradan JS ile eklenen reklam alanları (ör. makale sayfası) için
  document.addEventListener('barvros:content-ready', () => initAds(site));
  return site;
}).catch((err) => {
  console.error(err);
  return null;
});
