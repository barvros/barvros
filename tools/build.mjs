#!/usr/bin/env node
/**
 * BARVROS içerik derleyicisi — harici bağımlılık YOKTUR (sadece Node.js 18+).
 * Yönetim panelini kullanıyorsanız bu araca ihtiyacınız yoktur; panel aynı işleri
 * her kayıtta otomatik yapar. JSON dosyalarını elle düzenleyenler içindir.
 *
 *  1. data/articles.json içindeki her haberi doğrular.
 *  2. Okuma süresini hesaplar, haberleri tarihe göre sıralar.
 *  3. sitemap.xml ve robots.txt dosyalarını data/site.json'daki baseUrl ile üretir.
 *
 * Kullanım (proje kök klasöründe):  node tools/build.mjs
 */
import { readFile, writeFile, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readingTime, sortArticles, sitemapXML, robotsTxt, validateMeta } from '../js/content-tools.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJSON = async (p) => JSON.parse(await readFile(path.join(root, p), 'utf8'));
const exists = async (p) => access(path.join(root, p)).then(() => true, () => false);

const site = await readJSON('data/site.json');
const categories = await readJSON('data/categories.json');
const authors = await readJSON('data/authors.json');
const articles = await readJSON('data/articles.json');
const errors = [];

for (const [i, a] of articles.entries()) {
  const where = `"${a.slug || a.title || '?'}"`;
  validateMeta(a, { categories, authors, others: articles.filter((_, j) => j !== i) }).forEach((e) => errors.push(`${where}: ${e}`));
  if (a.image && !/^https?:/.test(a.image) && !(await exists(a.image))) errors.push(`${where}: görsel bulunamadı: ${a.image}`);
  const bodyPath = `data/articles/${a.slug}.json`;
  if (!(await exists(bodyPath))) { errors.push(`${where}: gövde dosyası yok: ${bodyPath}`); continue; }
  try {
    const body = await readJSON(bodyPath);
    a.readingTime = readingTime(a, body);
    if (!body.sources?.length) console.warn(`Uyarı ${where}: kaynak listesi boş.`);
  } catch (e) { errors.push(`${where}: ${bodyPath} geçerli JSON değil — ${e.message}`); }
}

if (errors.length) {
  console.error(`\n✗ ${errors.length} hata bulundu:\n  - ` + errors.join('\n  - '));
  process.exit(1);
}

const sorted = sortArticles(articles);
await writeFile(path.join(root, 'data/articles.json'), JSON.stringify(sorted, null, 2) + '\n');
await writeFile(path.join(root, 'sitemap.xml'), sitemapXML(site.baseUrl, sorted));
await writeFile(path.join(root, 'robots.txt'), robotsTxt(site.baseUrl));
console.log(`✓ ${sorted.length} haber doğrulandı, okuma süreleri güncellendi.`);
console.log(`✓ sitemap.xml ve robots.txt üretildi → ${site.baseUrl}`);
