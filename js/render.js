/* ==========================================================================
   BARVROS — render.js
   Haber gövdesi blokları için ortak araçlar:
   - renderBlocks: blokları güvenli HTML'e çevirir (haber sayfası + panel önizlemesi)
   - textToBlocks / blocksToText: panelde kullanılan sade yazım biçimi <-> bloklar
   - sourcesToText / textToSources: kaynak listesi <-> metin

   Panelde kullanılan sade yazım biçimi:
     Boş satır             → yeni paragraf
     ## Başlık             → ara başlık (İçindekiler'e eklenir)
     ### Alt başlık        → küçük başlık
     - madde               → madde işaretli liste
     1. madde              → numaralı liste
     > alıntı              → alıntı  (son satır "> — Kişi" ise alıntının sahibi)
     !! not                → vurgulu not kutusu
     ![açıklama](adres) Görsel altı yazısı   → görsel
     **kalın**  *italik*  [bağlantı](https://...)
   ========================================================================== */
import { escapeHTML, inline, slugify } from './main.js';

export function renderBlocks(blocks, toc = [], { imageSrc = (s) => s } = {}) {
  const used = new Set();
  return (blocks || []).map((b) => {
    switch (b.type) {
      case 'h2': {
        let id = b.id || slugify(b.text) || 'bolum';
        while (used.has(id)) id += '-2';
        used.add(id);
        toc.push({ id, text: b.text });
        return `<h2 id="${escapeHTML(id)}">${escapeHTML(b.text)}</h2>`;
      }
      case 'h3': return `<h3>${escapeHTML(b.text)}</h3>`;
      case 'p': return `<p>${inline(b.text)}</p>`;
      case 'list': {
        const tag = b.ordered ? 'ol' : 'ul';
        return `<${tag}>${(b.items || []).map((i) => `<li>${inline(i)}</li>`).join('')}</${tag}>`;
      }
      case 'quote': return `<blockquote><p>${inline(b.text)}</p>${b.cite ? `<cite>— ${escapeHTML(b.cite)}</cite>` : ''}</blockquote>`;
      case 'figure': return `<figure>
          <img src="${escapeHTML(imageSrc(b.src))}" alt="${escapeHTML(b.alt || '')}" width="1200" height="675" loading="lazy" decoding="async">
          ${b.caption ? `<figcaption>${inline(b.caption)}${b.credit ? ` <span class="muted">· ${escapeHTML(b.credit)}</span>` : ''}</figcaption>` : ''}
        </figure>`;
      case 'callout': return `<div class="callout" role="note">${inline(b.text)}</div>`;
      default: return '';
    }
  }).join('\n');
}

const FIG_RE = /^!\[([^\]]*)\]\(([^)\s]+)\)\s*(.*)$/;

export function textToBlocks(text = '') {
  const blocks = [];
  const groups = String(text).replace(/\r\n?/g, '\n').split(/\n\s*\n/);
  for (const raw of groups) {
    const lines = raw.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    // Başlık ve görsel satırları kendi bloğudur; aynı grupta başka satır varsa onları ayrıca işle.
    let i = 0;
    while (i < lines.length) {
      const l = lines[i];
      if (/^###\s+/.test(l)) { blocks.push({ type: 'h3', text: l.replace(/^###\s+/, '') }); i++; continue; }
      if (/^##\s+/.test(l)) { blocks.push({ type: 'h2', text: l.replace(/^##\s+/, '') }); i++; continue; }
      const fig = l.match(FIG_RE);
      if (fig) { blocks.push({ type: 'figure', src: fig[2], alt: fig[1], caption: fig[3] || '' }); i++; continue; }
      const rest = [];
      while (i < lines.length && !/^#{2,3}\s+/.test(lines[i]) && !FIG_RE.test(lines[i])) rest.push(lines[i++]);
      if (!rest.length) continue;
      if (rest.every((x) => /^[-*•]\s+/.test(x))) blocks.push({ type: 'list', items: rest.map((x) => x.replace(/^[-*•]\s+/, '')) });
      else if (rest.every((x) => /^\d+[.)]\s+/.test(x))) blocks.push({ type: 'list', ordered: true, items: rest.map((x) => x.replace(/^\d+[.)]\s+/, '')) });
      else if (rest.every((x) => /^>/.test(x))) {
        const q = rest.map((x) => x.replace(/^>\s?/, ''));
        let cite = '';
        if (q.length > 1 && /^[—–-]\s*/.test(q[q.length - 1])) cite = q.pop().replace(/^[—–-]\s*/, '');
        blocks.push({ type: 'quote', text: q.join(' '), cite });
      } else if (/^!!\s*/.test(rest[0])) blocks.push({ type: 'callout', text: rest.join(' ').replace(/^!!\s*/, '') });
      else blocks.push({ type: 'p', text: rest.join(' ') });
    }
  }
  return blocks;
}

export function blocksToText(blocks = []) {
  return blocks.map((b) => {
    switch (b.type) {
      case 'h2': return `## ${b.text}`;
      case 'h3': return `### ${b.text}`;
      case 'list': return (b.items || []).map((x, i) => (b.ordered ? `${i + 1}. ${x}` : `- ${x}`)).join('\n');
      case 'quote': return [`> ${b.text}`, b.cite ? `> — ${b.cite}` : ''].filter(Boolean).join('\n');
      case 'callout': return `!! ${b.text}`;
      case 'figure': return `![${b.alt || ''}](${b.src}) ${[b.caption, b.credit].filter(Boolean).join(' · ')}`.trim();
      default: return b.text || '';
    }
  }).join('\n\n');
}

/** "Başlık | https://adres | Yayıncı" biçimindeki satırları kaynak dizisine çevirir. */
export function textToSources(text = '') {
  const out = [];
  const errors = [];
  String(text).split('\n').map((l) => l.trim()).filter(Boolean).forEach((line, i) => {
    const parts = line.split('|').map((p) => p.trim());
    let [title, url, publisher = ''] = parts;
    if (parts.length === 1 && /^https?:\/\//.test(title)) { url = title; title = title.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]; }
    if (!url || !/^https?:\/\/\S+$/.test(url)) { errors.push(`Kaynak ${i + 1}. satır: geçerli bir “https://” adresi bulunamadı.`); return; }
    out.push({ title: title || url, url, publisher });
  });
  return { sources: out, errors };
}

export const sourcesToText = (sources = []) => sources.map((s) => [s.title, s.url, s.publisher].filter((x, i) => x || i < 2).join(' | ')).join('\n');
