/* ==========================================================================
   BARVROS — content-tools.js
   Hem tarayıcıda (yönetim paneli) hem Node.js'te (tools/build.mjs) kullanılan
   ortak içerik araçları. DOM'a dokunmaz.
   ========================================================================== */

export const WORDS_PER_MINUTE = 180; // Türkçe metinler için ortalama okuma hızı
export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const REQUIRED_FIELDS = ['slug', 'title', 'summary', 'category', 'author', 'date', 'image', 'imageAlt'];

export const STATIC_PAGES = [
  ['', 'daily', '1.0'],
  ['articles.html', 'daily', '0.9'],
  ['categories.html', 'weekly', '0.7'],
  ['authors.html', 'monthly', '0.5'],
  ['about.html', 'yearly', '0.4'],
  ['contact.html', 'yearly', '0.4'],
  ['privacy.html', 'yearly', '0.2'],
  ['cookies.html', 'yearly', '0.2'],
  ['terms.html', 'yearly', '0.2'],
];

export function countWords(s = '') {
  return String(s).replace(/!?\[([^\]]*)\]\([^)]+\)/g, '$1').replace(/[*_`#>]/g, ' ').split(/\s+/).filter(Boolean).length;
}

/** Künye + gövdeden okuma süresini (dakika) hesaplar. */
export function readingTime(meta, body) {
  let words = countWords(meta.title) + countWords(meta.summary);
  for (const b of body?.blocks || []) {
    if (b.text) words += countWords(b.text);
    if (b.items) b.items.forEach((t) => { words += countWords(t); });
    if (b.caption) words += countWords(b.caption);
  }
  return Math.max(1, Math.ceil(words / WORDS_PER_MINUTE));
}

export const sortArticles = (list) => [...list].sort((x, y) => Date.parse(y.date) - Date.parse(x.date));

/** Türkçe karakterleri sadeleştirerek URL uyumlu adres üretir. */
export function makeSlug(str = '') {
  return String(str)
    .toLocaleLowerCase('tr')
    .replace(/[âà]/g, 'a').replace(/[îı]/g, 'i').replace(/[ûü]/g, 'u')
    .replace(/ğ/g, 'g').replace(/ş/g, 's').replace(/ç/g, 'c').replace(/ö/g, 'o')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, 80).replace(/-+$/, '');
}

const xmlEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

export function sitemapXML(baseUrl, articles, today = new Date().toISOString().slice(0, 10)) {
  const base = baseUrl.replace(/\/+$/, '');
  const now = Date.now();
  const urls = [
    ...STATIC_PAGES.map(([p, f, pr]) => `  <url><loc>${xmlEsc(`${base}/${p}`)}</loc><lastmod>${today}</lastmod><changefreq>${f}</changefreq><priority>${pr}</priority></url>`),
    ...articles
      .filter((a) => Date.parse(a.date) <= now) // zamanlanmış haberler yayımlanınca eklenir
      .map((a) => `  <url><loc>${xmlEsc(`${base}/article.html?slug=${a.slug}`)}</loc><lastmod>${(a.updated || a.date).slice(0, 10)}</lastmod><changefreq>monthly</changefreq><priority>0.8</priority></url>`),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}

export function robotsTxt(baseUrl) {
  return `User-agent: *\nAllow: /\nDisallow: /tools/\n\nSitemap: ${baseUrl.replace(/\/+$/, '')}/sitemap.xml\n`;
}

/** Künyeyi doğrular; hata mesajlarını Türkçe dizi olarak döner. */
export function validateMeta(a, { categories = [], authors = [], others = [] } = {}) {
  const errors = [];
  const label = { slug: 'Adres (slug)', title: 'Başlık', summary: 'Kısa açıklama', category: 'Kategori', author: 'Yazar', date: 'Yayın tarihi', image: 'Kapak görseli', imageAlt: 'Görsel açıklaması (alt metin)' };
  for (const k of REQUIRED_FIELDS) if (!a[k]) errors.push(`${label[k]} boş bırakılamaz.`);
  if (a.slug && !SLUG_RE.test(a.slug)) errors.push('Adres (slug) yalnızca küçük harf (a-z), rakam ve tire içerebilir; Türkçe karakter kullanılamaz.');
  if (a.slug && others.some((o) => o.slug === a.slug)) errors.push(`“${a.slug}” adresi başka bir haberde kullanılıyor.`);
  if (a.category && categories.length && !categories.some((c) => c.slug === a.category)) errors.push(`Bilinmeyen kategori: ${a.category}`);
  if (a.author && authors.length && !authors.some((x) => x.id === a.author)) errors.push(`Bilinmeyen yazar: ${a.author}`);
  if (a.date && Number.isNaN(Date.parse(a.date))) errors.push('Yayın tarihi geçersiz.');
  if (a.title && a.title.length > 140) errors.push('Başlık 140 karakteri geçmemeli.');
  return errors;
}
