/* ==========================================================================
   BARVROS — github.js
   Yönetim panelinin GitHub REST API istemcisi. Harici kütüphane kullanmaz.
   Tüm değişiklikler TEK bir commit olarak yazılır (Git Data API), böylece
   GitHub Pages her kayıtta yalnızca bir kez yeniden yayın yapar.
   ========================================================================== */

const API = 'https://api.github.com';

/* UTF-8 <-> base64 */
export function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
export function base64ToUtf8(b64) {
  const bin = atob(String(b64).replace(/\s/g, ''));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

const MESSAGES = {
  401: 'Erişim anahtarı (token) geçersiz veya süresi dolmuş. GitHub’dan yeni bir anahtar oluşturun.',
  403: 'Bu işlem için yetkiniz yok. Anahtarı oluştururken bu depoyu seçtiğinizden ve “Contents: Read and write” izni verdiğinizden emin olun.',
  404: 'Depo veya dosya bulunamadı. Kullanıcı adını, depo adını ve dal adını kontrol edin; anahtarın bu depoya erişimi olduğundan emin olun.',
  409: 'Depo boş görünüyor. Önce site dosyalarını depoya yükleyin.',
  422: 'GitHub değişikliği kabul etmedi. Bu sırada başka bir değişiklik yapılmış olabilir; sayfayı yenileyip tekrar deneyin.',
};

export class GitHubError extends Error {
  constructor(status, detail) {
    super(MESSAGES[status] || `GitHub hatası (HTTP ${status}). ${detail || ''}`.trim());
    this.status = status;
    this.detail = detail;
  }
}

export class GitHub {
  constructor({ token, owner, repo, branch = 'main' }) {
    Object.assign(this, { token, owner, repo, branch });
  }

  get base() { return `/repos/${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}`; }

  async req(path, { method = 'GET', body } = {}) {
    let res;
    try {
      res = await fetch(API + path, {
        method,
        cache: 'no-store',
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${this.token}`,
          'X-GitHub-Api-Version': '2022-11-28',
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new GitHubError(0, 'GitHub’a bağlanılamadı. İnternet bağlantınızı kontrol edin.');
    }
    if (!res.ok) {
      let detail = '';
      try { detail = (await res.json()).message || ''; } catch { /* yok */ }
      if (res.status === 403 && /rate limit/i.test(detail)) throw new GitHubError(429, 'GitHub istek sınırına ulaşıldı. Birkaç dakika sonra tekrar deneyin.');
      throw new GitHubError(res.status, detail);
    }
    return res.status === 204 ? null : res.json();
  }

  user() { return this.req('/user'); }
  repoInfo() { return this.req(this.base); }

  /** Depodaki bir metin dosyasını dalın en güncel hâlinden okur. */
  async readText(path) {
    const f = await this.req(`${this.base}/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(this.branch)}`);
    if (f.content) return base64ToUtf8(f.content);
    const blob = await this.req(`${this.base}/git/blobs/${f.sha}`); // 1 MB üzeri dosyalar
    return base64ToUtf8(blob.content);
  }
  async readJSON(path) { return JSON.parse(await this.readText(path)); }

  /** Dalın tüm dosya listesi: Map(yol -> sha) */
  async listFiles() {
    const t = await this.req(`${this.base}/git/trees/${encodeURIComponent(this.branch)}?recursive=1`);
    return new Map(t.tree.filter((x) => x.type === 'blob').map((x) => [x.path, x.sha]));
  }

  /**
   * Birden fazla dosya değişikliğini tek commit olarak yazar.
   * changes: [{ path, text }] | [{ path, base64 }] | [{ path, delete: true }]
   */
  async commit(message, changes) {
    const ref = await this.req(`${this.base}/git/ref/heads/${encodeURIComponent(this.branch)}`);
    const parentSha = ref.object.sha;
    const parent = await this.req(`${this.base}/git/commits/${parentSha}`);
    const tree = [];
    for (const c of changes) {
      if (c.delete) { tree.push({ path: c.path, mode: '100644', type: 'blob', sha: null }); continue; }
      const blob = await this.req(`${this.base}/git/blobs`, {
        method: 'POST',
        body: c.base64 != null ? { content: c.base64, encoding: 'base64' } : { content: c.text, encoding: 'utf-8' },
      });
      tree.push({ path: c.path, mode: '100644', type: 'blob', sha: blob.sha });
    }
    const newTree = await this.req(`${this.base}/git/trees`, { method: 'POST', body: { base_tree: parent.tree.sha, tree } });
    const commit = await this.req(`${this.base}/git/commits`, { method: 'POST', body: { message, tree: newTree.sha, parents: [parentSha] } });
    await this.req(`${this.base}/git/refs/heads/${encodeURIComponent(this.branch)}`, { method: 'PATCH', body: { sha: commit.sha, force: false } });
    return commit;
  }
}
