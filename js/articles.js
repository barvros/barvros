/* ==========================================================================
   BARVROS — articles.js
   Haber kartı şablonları + Ana sayfa, Kategoriler ve Yazarlar sayfalarının
   veri ile doldurulması.
   ========================================================================== */
import {
  getArticles, getCategories, getAuthors, escapeHTML, formatDate,
  articleUrl, categoryUrl, showError,
} from './main.js';

/* ---- Kart şablonları ------------------------------------------------------ */
export function catName(cats, slug) {
  return cats.find((c) => c.slug === slug)?.name || slug;
}

function metaHTML(a) {
  return `<div class="card-meta">
    <time datetime="${escapeHTML(a.date)}">${formatDate(a.date)}</time>
    ${a.readingTime ? `<span>${a.readingTime} dk okuma</span>` : ''}
  </div>`;
}

function badgesHTML(a, cats, { special = false } = {}) {
  return `<div class="badge-row">
    ${special && a.special ? '<span class="special-tag">Özel Dosya</span>' : ''}
    <a class="cat-badge" href="${categoryUrl(a.category)}">${escapeHTML(catName(cats, a.category))}</a>
    ${a.demo ? '<span class="demo-badge" title="Sitenin yapısını göstermek için hazırlanmış örnek yazı">Örnek</span>' : ''}
  </div>`;
}

/**
 * Standart haber kartı. Her kartta: görsel, kategori, başlık, kısa açıklama,
 * yayın tarihi ve okuma süresi bulunur.
 */
export function cardHTML(a, cats, { variant = '', heading = 'h3', eager = false, special = false, titleHTML = null } = {}) {
  const H = heading;
  return `<article class="card ${variant}">
    <div class="card-media">
      <img src="${escapeHTML(a.image)}" alt="${escapeHTML(a.imageAlt || '')}" width="800" height="450" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">
    </div>
    <div class="card-body">
      ${badgesHTML(a, cats, { special })}
      <${H} class="card-title"><a href="${articleUrl(a.slug)}">${titleHTML ?? escapeHTML(a.title)}</a></${H}>
      <p class="card-summary">${escapeHTML(a.summary)}</p>
      ${metaHTML(a)}
    </div>
  </article>`;
}

export function miniHTML(a, cats) {
  return `<article class="mini">
    <img src="${escapeHTML(a.image)}" alt="${escapeHTML(a.imageAlt || '')}" width="112" height="70" loading="lazy" decoding="async">
    <div>
      <span class="cat-badge">${escapeHTML(catName(cats, a.category))}</span>
      <h3><a href="${articleUrl(a.slug)}">${escapeHTML(a.title)}</a></h3>
      ${metaHTML(a)}
    </div>
  </article>`;
}

/* ---- Ana sayfa ------------------------------------------------------------ */
function heroHTML(main, side, cats) {
  return `<div class="hero-grid">
    <article class="hero-main">
      <img src="${escapeHTML(main.image)}" alt="${escapeHTML(main.imageAlt || '')}" width="1600" height="900" fetchpriority="high" decoding="async">
      <div class="hero-content">
        ${badgesHTML(main, cats)}
        <h2><a href="${articleUrl(main.slug)}">${escapeHTML(main.title)}</a></h2>
        <p>${escapeHTML(main.summary)}</p>
        ${metaHTML(main)}
      </div>
    </article>
    <div class="hero-side">
      ${side.map((a) => cardHTML(a, cats, { eager: true })).join('')}
    </div>
  </div>`;
}

async function renderHome() {
  const heroEl = document.getElementById('hero-content');
  try {
    const [articles, cats] = await Promise.all([getArticles(), getCategories()]);
    if (!articles.length) {
      heroEl.innerHTML = '<div class="empty-state"><h2>Henüz yayımlanmış haber yok</h2><p>İlk haberiniz yayımlandığında burada görünecek.</p></div>';
      ['latest-grid', 'picks-grid', 'specials-grid', 'popular-list', 'cat-panel'].forEach((id) => { const el = document.getElementById(id); if (el) el.closest('section').hidden = true; });
      return;
    }

    // 1) Manşet: öne çıkan haberler (featured), yoksa en yeniler
    const featured = articles.filter((a) => a.featured);
    const heroPool = [...featured, ...articles.filter((a) => !a.featured)];
    const [main, ...rest] = heroPool;
    const side = rest.slice(0, 3);
    heroEl.innerHTML = heroHTML(main, side, cats);
    const used = new Set([main, ...side].map((a) => a.slug));

    // 2) En son yayımlananlar (manşette olmayanlar)
    const latest = articles.filter((a) => !used.has(a.slug)).slice(0, 6);
    document.getElementById('latest-grid').innerHTML = latest.map((a) => cardHTML(a, cats)).join('');

    // 3) Editörün seçtikleri
    const picks = articles.filter((a) => a.editorsPick).slice(0, 4);
    document.getElementById('picks-grid').innerHTML = picks.length
      ? picks.map((a) => cardHTML(a, cats)).join('')
      : '<p class="muted">Henüz editör seçkisi yok.</p>';

    // 4) Kategorilere göre (sekme)
    renderCategoryTabs(articles, cats);

    // 5) Haftanın en çok okunanları — "popularity" puanına göre
    const popular = [...articles].sort((a, b) => (b.popularity || 0) - (a.popularity || 0)).slice(0, 5);
    document.getElementById('popular-list').innerHTML = popular.map((a) => `<li>
      <div>
        <span class="cat-badge">${escapeHTML(catName(cats, a.category))}</span>
        <h3><a href="${articleUrl(a.slug)}">${escapeHTML(a.title)}</a></h3>
        ${metaHTML(a)}
      </div>
    </li>`).join('');

    // 6) Özel dosyalar
    const specials = articles.filter((a) => a.special).slice(0, 3);
    document.getElementById('specials-grid').innerHTML = specials.map((a) => cardHTML(a, cats, { special: true })).join('');
  } catch (err) {
    console.error(err);
    showError(heroEl, err.message);
  }
}

function renderCategoryTabs(articles, cats) {
  const tabsEl = document.getElementById('cat-tabs');
  const panel = document.getElementById('cat-panel');
  const withPosts = cats.filter((c) => articles.some((a) => a.category === c.slug));
  if (!withPosts.length) return;

  tabsEl.innerHTML = withPosts.map((c, i) => `<button class="tab" role="tab" type="button" id="tab-${c.slug}"
    aria-selected="${i === 0}" aria-controls="cat-panel" tabindex="${i === 0 ? 0 : -1}" data-cat="${c.slug}">${escapeHTML(c.name)}</button>`).join('');

  const show = (slug) => {
    const c = cats.find((x) => x.slug === slug);
    const list = articles.filter((a) => a.category === slug).slice(0, 3);
    panel.setAttribute('aria-labelledby', `tab-${slug}`);
    panel.innerHTML = `<div class="grid grid-3">${list.map((a) => cardHTML(a, cats)).join('')}</div>
      <p style="margin-top:20px"><a class="section-link" href="${categoryUrl(slug)}">Tüm ${escapeHTML(c.name)} haberleri</a></p>`;
  };
  const tabs = [...tabsEl.querySelectorAll('[role="tab"]')];
  const select = (tab, focus = false) => {
    tabs.forEach((t) => { const on = t === tab; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; });
    if (focus) tab.focus();
    show(tab.dataset.cat);
  };
  tabsEl.addEventListener('click', (e) => { const t = e.target.closest('[role="tab"]'); if (t) select(t); });
  tabsEl.addEventListener('keydown', (e) => {
    const i = tabs.indexOf(document.activeElement);
    if (i < 0) return;
    const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    select(tabs[(next + tabs.length) % tabs.length], true);
  });
  show(withPosts[0].slug);
}

/* ---- Kategoriler sayfası -------------------------------------------------- */
async function renderCategories() {
  const el = document.getElementById('cat-cards');
  try {
    const [articles, cats] = await Promise.all([getArticles(), getCategories()]);
    el.innerHTML = cats.map((c) => {
      const list = articles.filter((a) => a.category === c.slug);
      return `<article class="cat-card">
        <span class="count">${list.length} içerik</span>
        <h2><a href="${categoryUrl(c.slug)}">${escapeHTML(c.name)}</a></h2>
        <p>${escapeHTML(c.description)}</p>
        ${list.length ? `<ul>${list.slice(0, 3).map((a) => `<li><a href="${articleUrl(a.slug)}">${escapeHTML(a.title)}</a></li>`).join('')}</ul>` : '<p class="muted">Bu kategoride henüz içerik yok.</p>'}
      </article>`;
    }).join('');
  } catch (err) { console.error(err); showError(el, err.message); }
}

/* ---- Yazarlar sayfası ----------------------------------------------------- */
async function renderAuthors() {
  const el = document.getElementById('author-list');
  try {
    const [articles, authors] = await Promise.all([getArticles(), getAuthors()]);
    el.innerHTML = authors.map((au) => {
      const list = articles.filter((a) => a.author === au.id);
      const initials = au.name.split(/\s+/).filter((w) => /^[A-ZÇĞİÖŞÜ]/.test(w)).slice(0, 2).map((w) => w[0]).join('');
      return `<article class="author-card" id="${escapeHTML(au.id)}">
        <span class="avatar" aria-hidden="true">${escapeHTML(initials)}</span>
        <div>
          <h2>${escapeHTML(au.name)}</h2>
          <p class="role">${escapeHTML(au.role)}</p>
          <p>${escapeHTML(au.bio)}</p>
          ${au.email ? `<p><a href="mailto:${escapeHTML(au.email)}">${escapeHTML(au.email)}</a></p>` : ''}
          ${list.length ? `<h3 class="visually-hidden">${escapeHTML(au.name)} yazıları</h3><ul>${list.slice(0, 5).map((a) => `<li><a href="${articleUrl(a.slug)}">${escapeHTML(a.title)}</a> <span class="muted">— ${formatDate(a.date)}</span></li>`).join('')}</ul>` : ''}
        </div>
      </article>`;
    }).join('');
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  } catch (err) { console.error(err); showError(el, err.message); }
}

const page = document.body.dataset.page;
if (page === 'home') renderHome();
if (page === 'categories') renderCategories();
if (page === 'authors') renderAuthors();
