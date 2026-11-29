/* ==========================================================================
   BARVROS — article.js
   Haber detay sayfası: article.html?slug=<haber-adresi>
   Başlık, spot, yazar, tarih, okuma süresi, içindekiler, gövde, görseller,
   kaynaklar, etiketler, paylaşım bağlantıları, ilgili haberler ve SEO
   etiketlerini (title, description, canonical, Open Graph, JSON-LD) üretir.
   ========================================================================== */
import {
  getArticles, getCategories, getAuthors, getArticleBody, getSite, escapeHTML, inline,
  formatDateTime, articleUrl, categoryUrl, absoluteUrl, setMeta,
} from './main.js';
import { cardHTML, catName } from './articles.js';
import { renderBlocks } from './render.js';

const root = document.getElementById('article-root');
const slug = new URLSearchParams(location.search).get('slug') || '';

const ICONS = {
  x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M18.9 2H22l-6.8 7.8L23 22h-6.2l-4.8-6.3L6.4 22H3.3l7.3-8.3L1 2h6.3l4.4 5.8L18.9 2Zm-1.1 18h1.7L6.3 3.9H4.5L17.8 20Z"/></svg>',
  linkedin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5ZM3 9.75h4V21H3V9.75Zm6.5 0h3.8v1.54h.06c.53-1 1.83-2.05 3.77-2.05 4.03 0 4.77 2.65 4.77 6.1V21h-4v-5c0-1.2-.02-2.73-1.66-2.73-1.67 0-1.92 1.3-1.92 2.64V21h-4V9.75Z"/></svg>',
  facebook: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M13.5 22v-8.2h2.8l.4-3.2h-3.2V8.5c0-.9.3-1.6 1.6-1.6h1.7V4.1c-.3 0-1.3-.1-2.5-.1-2.5 0-4.2 1.5-4.2 4.3v2.4H7.3v3.2h2.8V22h3.4Z"/></svg>',
  whatsapp: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.9c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z"/></svg>',
  mail: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" d="M3 5h18v14H3z M3 6l9 7 9-7"/></svg>',
  link: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
  share: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M12 3v12M7 8l5-5 5 5M5 13v7h14v-7"/></svg>',
};

function tocHTML(toc) {
  if (toc.length < 2) return '';
  return `<nav class="toc" aria-label="İçindekiler"><h2>İçindekiler</h2><ol>
    ${toc.map((t) => `<li><a href="#${escapeHTML(t.id)}">${escapeHTML(t.text)}</a></li>`).join('')}
  </ol></nav>`;
}

function shareHTML(url, title) {
  const u = encodeURIComponent(url);
  const t = encodeURIComponent(title);
  return `<section class="share" aria-labelledby="share-h">
    <h2 id="share-h">Paylaş</h2>
    <ul class="share-list">
      <li><a href="https://twitter.com/intent/tweet?url=${u}&text=${t}" target="_blank" rel="noopener">${ICONS.x}<span>X</span></a></li>
      <li><a href="https://www.linkedin.com/sharing/share-offsite/?url=${u}" target="_blank" rel="noopener">${ICONS.linkedin}<span>LinkedIn</span></a></li>
      <li><a href="https://www.facebook.com/sharer/sharer.php?u=${u}" target="_blank" rel="noopener">${ICONS.facebook}<span>Facebook</span></a></li>
      <li><a href="https://wa.me/?text=${t}%20${u}" target="_blank" rel="noopener">${ICONS.whatsapp}<span>WhatsApp</span></a></li>
      <li><a href="mailto:?subject=${t}&body=${u}">${ICONS.mail}<span>E-posta</span></a></li>
      <li><button type="button" data-copy="${escapeHTML(url)}">${ICONS.link}<span>Bağlantıyı kopyala</span></button></li>
      ${navigator.share ? `<li><button type="button" data-native-share>${ICONS.share}<span>Diğer</span></button></li>` : ''}
    </ul>
    <p class="form-status" role="status" aria-live="polite"></p>
  </section>`;
}

function related(article, all) {
  const tags = new Set(article.tags || []);
  return all
    .filter((a) => a.slug !== article.slug)
    .map((a) => ({ a, score: (a.category === article.category ? 3 : 0) + (a.tags || []).filter((t) => tags.has(t)).length }))
    .sort((x, y) => y.score - x.score || Date.parse(y.a.date) - Date.parse(x.a.date))
    .slice(0, 3)
    .map((x) => x.a);
}

/* ---- SEO ------------------------------------------------------------------ */
function applySEO(site, a, author, cats, body) {
  const url = absoluteUrl(site, articleUrl(a.slug));
  const img = absoluteUrl(site, a.image);
  document.title = `${a.title} | ${site.name}`;
  setMeta('meta[name="description"]', 'content', a.summary);
  setMeta('link[rel="canonical"]', 'href', url);
  setMeta('meta[property="og:type"]', 'content', 'article');
  setMeta('meta[property="og:title"]', 'content', a.title);
  setMeta('meta[property="og:description"]', 'content', a.summary);
  setMeta('meta[property="og:url"]', 'content', url);
  setMeta('meta[property="og:image"]', 'content', img);
  setMeta('meta[property="og:image:alt"]', 'content', a.imageAlt || a.title);
  setMeta('meta[property="article:published_time"]', 'content', a.date);
  if (a.updated) setMeta('meta[property="article:modified_time"]', 'content', a.updated);
  setMeta('meta[property="article:section"]', 'content', catName(cats, a.category));
  setMeta('meta[name="twitter:title"]', 'content', a.title);
  setMeta('meta[name="twitter:description"]', 'content', a.summary);
  setMeta('meta[name="twitter:image"]', 'content', img);

  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article',
        '@id': `${url}#article`,
        mainEntityOfPage: url,
        headline: a.title.slice(0, 110),
        description: a.summary,
        image: [img],
        datePublished: a.date,
        dateModified: a.updated || a.date,
        articleSection: catName(cats, a.category),
        keywords: (a.tags || []).join(', '),
        inLanguage: 'tr-TR',
        author: author ? { '@type': 'Organization', name: author.name, url: absoluteUrl(site, `authors.html#${author.id}`) } : { '@type': 'Organization', name: site.name },
        publisher: { '@id': absoluteUrl(site, '#organization') },
        citation: (body.sources || []).map((s) => s.url),
      },
      {
        '@type': 'Organization',
        '@id': absoluteUrl(site, '#organization'),
        name: site.name,
        url: absoluteUrl(site, ''),
        logo: { '@type': 'ImageObject', url: absoluteUrl(site, 'assets/icons/icon-512.png'), width: 512, height: 512 },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Ana Sayfa', item: absoluteUrl(site, '') },
          { '@type': 'ListItem', position: 2, name: catName(cats, a.category), item: absoluteUrl(site, categoryUrl(a.category)) },
          { '@type': 'ListItem', position: 3, name: a.title, item: url },
        ],
      },
    ],
  };
  const s = document.createElement('script');
  s.type = 'application/ld+json';
  s.textContent = JSON.stringify(ld).replace(/</g, '\\u003c');
  document.head.appendChild(s);
}

/* ---- Etkileşimler --------------------------------------------------------- */
function bindShare(scope, title) {
  scope.querySelectorAll('[data-copy]').forEach((btn) => btn.addEventListener('click', async () => {
    const status = btn.closest('.share').querySelector('.form-status');
    try {
      await navigator.clipboard.writeText(btn.dataset.copy);
      status.textContent = 'Bağlantı panoya kopyalandı.';
      status.className = 'form-status is-ok';
    } catch {
      status.textContent = `Kopyalanamadı. Bağlantı: ${btn.dataset.copy}`;
      status.className = 'form-status is-error';
    }
  }));
  scope.querySelectorAll('[data-native-share]').forEach((btn) => btn.addEventListener('click', () => {
    navigator.share({ title, url: location.href }).catch(() => {});
  }));
}

function bindTocAndProgress() {
  const bar = document.querySelector('.progress');
  const prose = document.querySelector('.prose');
  const onScroll = () => {
    if (!bar || !prose) return;
    const r = prose.getBoundingClientRect();
    const total = r.height - innerHeight * 0.6;
    const p = Math.min(1, Math.max(0, -r.top / Math.max(1, total)));
    bar.style.width = `${(p * 100).toFixed(1)}%`;
  };
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  const links = [...document.querySelectorAll('.toc-desktop .toc a')];
  if (!links.length || !('IntersectionObserver' in window)) return;
  const map = new Map(links.map((l) => [l.getAttribute('href').slice(1), l]));
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      links.forEach((l) => l.classList.remove('is-active'));
      map.get(e.target.id)?.classList.add('is-active');
    });
  }, { rootMargin: '-20% 0px -70% 0px' });
  map.forEach((_, id) => { const h = document.getElementById(id); if (h) io.observe(h); });
}

function notFound(site) {
  setMeta('meta[name="robots"]', 'content', 'noindex, follow');
  document.title = `Haber bulunamadı | ${site?.name || 'BARVROS'}`;
  root.innerHTML = `<div class="container"><div class="error-page"><div>
    <p class="code">404</p>
    <h1>Bu haber bulunamadı</h1>
    <p class="muted">Bağlantı hatalı olabilir ya da içerik yayından kaldırılmış olabilir.</p>
    <p><a class="btn" href="articles.html">Tüm haberlere göz atın</a></p>
  </div></div></div>`;
}

/* ---- Başlat --------------------------------------------------------------- */
async function init() {
  let site = null;
  try {
    const [s, all, cats, authors] = await Promise.all([getSite(), getArticles(), getCategories(), getAuthors()]);
    site = s;
    const a = all.find((x) => x.slug === slug);
    if (!a) return notFound(site);
    const body = await getArticleBody(a.slug);
    const author = authors.find((x) => x.id === a.author);
    const toc = [];
    const bodyHTML = renderBlocks(body.blocks || [], toc);
    const toc$ = tocHTML(toc);
    const shareUrl = `${location.origin}${location.pathname}?slug=${encodeURIComponent(a.slug)}`;
    const cName = catName(cats, a.category);
    const initials = author ? author.name.split(/\s+/).filter((w) => /^[A-ZÇĞİÖŞÜ]/.test(w)).slice(0, 2).map((w) => w[0]).join('') : 'B';

    root.innerHTML = `
    <article itemscope itemtype="https://schema.org/Article">
      <div class="container">
        <header class="article-header">
          <nav class="breadcrumb" aria-label="Sayfa konumu"><ol>
            <li><a href="index.html">Ana Sayfa</a></li>
            <li><a href="${categoryUrl(a.category)}">${escapeHTML(cName)}</a></li>
            <li aria-current="page"><span class="visually-hidden">${escapeHTML(a.title)}</span><span aria-hidden="true">Haber</span></li>
          </ol></nav>
          <div class="badge-row">
            ${a.special ? '<span class="special-tag">Özel Dosya</span>' : ''}
            <a class="cat-badge" href="${categoryUrl(a.category)}">${escapeHTML(cName)}</a>
          </div>
          <h1 class="article-title" itemprop="headline">${escapeHTML(a.title)}</h1>
          <p class="article-dek" itemprop="description">${escapeHTML(a.summary)}</p>
          <div class="byline">
            <span class="byline-author">
              <span class="avatar" aria-hidden="true">${escapeHTML(initials)}</span>
              <span>Yazan: <strong><a href="authors.html#${escapeHTML(a.author)}" itemprop="author">${escapeHTML(author?.name || site.name)}</a></strong></span>
            </span>
            <span>Yayın: <time datetime="${escapeHTML(a.date)}" itemprop="datePublished">${formatDateTime(a.date)}</time></span>
            ${a.updated ? `<span>Güncelleme: <time datetime="${escapeHTML(a.updated)}" itemprop="dateModified">${formatDateTime(a.updated)}</time></span>` : ''}
            ${a.readingTime ? `<span>${a.readingTime} dk okuma</span>` : ''}
          </div>
        </header>
        <figure class="article-cover">
          <img src="${escapeHTML(a.image)}" alt="${escapeHTML(a.imageAlt || '')}" width="1600" height="900" fetchpriority="high" itemprop="image">
          ${a.imageCaption ? `<figcaption>${inline(a.imageCaption)}</figcaption>` : '<figcaption>Temsili kapak görseli · BARVROS</figcaption>'}
        </figure>
        ${toc$ ? `<details class="toc-mobile"><summary>İçindekiler</summary>${toc$}</details>` : ''}

        <div class="article-layout">
          <div>
            ${a.demo ? `<p class="notice" role="note"><strong>Örnek içerik:</strong> Bu yazı, sitenin yapısını göstermek için hazırlanmış bir demo makaledir. Gerçek gelişmelere dayanır ve kaynakları aşağıda listelenmiştir; yayına almadan önce kendi editoryal kontrolünüzden geçirin.</p>` : ''}
            <div class="prose" itemprop="articleBody">
              ${bodyHTML}
            </div>
            ${(body.sources || []).length ? `<section class="sources" aria-labelledby="src-h">
              <h2 id="src-h">Kaynaklar ve ilgili bağlantılar</h2>
              <ol>${body.sources.map((s) => `<li><a href="${escapeHTML(s.url)}" target="_blank" rel="noopener">${escapeHTML(s.title)}</a>${s.publisher ? ` <span class="publisher">— ${escapeHTML(s.publisher)}</span>` : ''}</li>`).join('')}</ol>
            </section>` : ''}
            ${(a.tags || []).length ? `<ul class="tag-list" aria-label="Etiketler">${a.tags.map((t) => `<li><a href="articles.html?q=${encodeURIComponent(t)}">#${escapeHTML(t)}</a></li>`).join('')}</ul>` : ''}
            <div style="margin-top:28px">${shareHTML(shareUrl, a.title)}</div>
            <aside class="ad-slot ad-leaderboard" data-slot="article-end" aria-label="Reklam"></aside>
          </div>
          <aside class="article-aside" aria-label="Makale yan bilgileri">
            <div class="sticky">
              ${toc$ ? `<div class="toc-desktop">${toc$}</div>` : ''}
              <aside class="ad-slot ad-sidebar" data-slot="article-sidebar" aria-label="Reklam"></aside>
            </div>
          </aside>
        </div>
      </div>
    </article>
    <section class="section related" aria-labelledby="rel-h" style="border-top:1px solid var(--line)">
      <div class="container">
        <div class="section-head"><h2 class="section-title" id="rel-h">İlgili Haberler</h2><a class="section-link" href="${categoryUrl(a.category)}">${escapeHTML(cName)}</a></div>
        <div class="grid grid-3">${related(a, all).map((r) => cardHTML(r, cats)).join('')}</div>
      </div>
    </section>`;

    applySEO(site, a, author, cats, body);
    bindShare(root, a.title);
    bindTocAndProgress();
    // Reklam alanları sonradan eklendiği için main.js'in reklam kurulumunu tekrar tetikle
    document.dispatchEvent(new CustomEvent('barvros:content-ready'));
    if (location.hash) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
  } catch (err) {
    console.error(err);
    root.innerHTML = `<div class="container section"><div class="empty-state" role="alert"><h1>İçerik yüklenemedi</h1><p>${escapeHTML(err.message)}</p><p><a class="btn" href="articles.html">Tüm haberler</a></p></div></div>`;
  }
}

if (!slug) notFound(null); else init();
