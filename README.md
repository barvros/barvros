# BARVROS — Dijital Teknoloji ve Bilim Dergisi

> Teknolojinin Yarınına Bugünden Bak.

HTML5, CSS3 ve saf (vanilla) JavaScript ile yazılmış statik bir dijital dergi. Hiçbir kütüphane ya da derleme adımı gerektirmez; GitHub Pages, Netlify, Cloudflare Pages gibi ücretsiz statik barındırma servislerinde doğrudan çalışır.

---

## 1. Dosya yapısı

```
barvros/
├── index.html            Ana sayfa (manşet, son haberler, editör seçkisi, kategoriler, popüler, özel dosyalar, bülten)
├── articles.html         Tüm haberler: arama, kategori filtresi, sıralama, özel dosya filtresi
├── article.html          Haber detay sayfası (article.html?slug=haber-adresi)
├── categories.html       Kategori listesi
├── authors.html          Yazarlar / editörler
├── about.html            Hakkımızda (yayın ilkeleri, düzeltme politikası, künye)
├── contact.html          İletişim
├── privacy.html          Gizlilik Politikası (şablon)
├── cookies.html          Çerez Politikası (şablon)
├── terms.html            Kullanım Koşulları (şablon)
├── 404.html              Bulunamadı sayfası (GitHub Pages otomatik kullanır)
├── admin.html            Yönetim paneli (GitHub hesabınızla çalışır, bkz. bölüm 5)
├── css/style.css         Ana stiller
├── css/responsive.css    Tablet / mobil / yazdırma kuralları
├── js/main.js            Ortak: veri yükleme, menü, arama paneli, formlar, çerez tercihi, reklam alanları
├── js/articles.js        Haber kartları + ana sayfa, kategoriler ve yazarlar sayfaları
├── js/search.js          Arama, filtreleme, sıralama
├── js/article.js         Haber detay sayfası + SEO etiketleri (Open Graph, JSON-LD)
├── js/render.js          Haber metni blokları (site + panel ortak)
├── js/content-tools.js   Okuma süresi, doğrulama, sitemap (panel + build.mjs ortak)
├── js/admin.js, js/github.js, css/admin.css   Yönetim paneli
├── data/site.json        Site ayarları (alan adı, e-posta, bülten, reklam)
├── data/categories.json  Kategoriler
├── data/authors.json     Yazarlar
├── data/articles.json    Haber listesi (başlık, özet, kategori, tarih, görsel…)
├── data/articles/*.json  Her haberin gövdesi ve kaynakları (_sablon.json örnek şablondur)
├── assets/images/        Kapak ve içerik görselleri
├── assets/icons/         Favicon ve uygulama simgeleri
├── tools/build.mjs       Doğrulama + okuma süresi + sitemap.xml + robots.txt üreticisi
├── sitemap.xml, robots.txt, site.webmanifest, .nojekyll
```

## 2. Yerelde çalıştırma

Tarayıcılar, dosyayı çift tıklayarak açtığınızda (`file://`) JSON yüklemeyi güvenlik nedeniyle engeller. Bu yüzden küçük bir yerel sunucu kullanın:

```bash
cd barvros
python3 -m http.server 8000
# Tarayıcıda: http://localhost:8000
```

(VS Code kullanıyorsanız “Live Server” eklentisi de aynı işi görür.)

## 3. GitHub Pages'e yükleme

1. GitHub'da yeni bir depo açın (ör. `barvros`).
2. Bu klasörün **içindeki** tüm dosyaları deponun köküne yükleyin (`.nojekyll` dahil).
3. Depoda **Settings → Pages → Build and deployment → Source: Deploy from a branch**, dal: `main`, klasör: `/ (root)` seçin.
4. Birkaç dakika sonra site `https://KULLANICIADI.github.io/barvros/` adresinde yayında olur.

### Alan adını ayarlama (önemli — SEO için)

**En kolay yol:** Yönetim panelinde “Site ayarları → Sitenizin adresi → Bunu kullan → Ayarları kaydet”. Aşağıdaki elle yöntem yalnızca panel kullanmıyorsanız gereklidir.

Site şu anda yer tutucu olarak `https://barvros.com` adresini kullanıyor. Gerçek adresinizi belirleyince:

1. `data/site.json` içindeki `baseUrl` değerini değiştirin (sonunda `/` olmadan).
2. Tüm `.html` dosyalarında `https://barvros.com` ifadesini bul-değiştir ile yeni adresle değiştirin (canonical ve Open Graph etiketleri).
3. `node tools/build.mjs` çalıştırarak `sitemap.xml` ve `robots.txt` dosyalarını yeniden üretin.

Kendi alan adınızı GitHub Pages'e bağlamak için: Settings → Pages → Custom domain.

## 4. Yeni haber yayımlama

**Önerilen yol: yönetim paneli** (bölüm 5). Aşağıdaki elle düzenleme yöntemi, panel kullanmak istemeyenler veya yedek yöntem içindir.

Her haber iki parçadan oluşur: listede görünen **künye** (`data/articles.json`) ve **gövde** (`data/articles/<slug>.json`).

**Adım 1 — Görseli ekleyin:** `assets/images/haberin-adresi.jpg` (önerilen 1600×900, 200 KB altı, JPG/WebP). Yalnızca kullanım hakkına sahip olduğunuz görselleri kullanın.

**Adım 2 — Künyeyi `data/articles.json` dizisine ekleyin:**

```json
{
  "slug": "haberin-adresi",
  "title": "Başlık",
  "summary": "Kartlarda ve arama sonuçlarında görünen 1–2 cümlelik spot.",
  "category": "yapay-zeka",
  "author": "teknoloji-masasi",
  "date": "2026-12-01T09:00:00+03:00",
  "updated": null,
  "featured": false,
  "editorsPick": false,
  "special": false,
  "popularity": 0,
  "tags": ["etiket1", "etiket2"],
  "image": "assets/images/haberin-adresi.jpg",
  "imageAlt": "Görselin ne gösterdiğini anlatan açıklama",
  "imageCaption": "İsteğe bağlı kapak altı yazısı · Fotoğraf: Kaynak",
  "readingTime": 0,
  "demo": false
}
```

| Alan | Anlamı |
|---|---|
| `slug` | URL'de görünen adres. Sadece küçük harf, rakam ve tire; **Türkçe karakter yok** (`ğ→g`, `ş→s`…). |
| `category` | `data/categories.json` içindeki bir `slug`. |
| `author` | `data/authors.json` içindeki bir `id`. |
| `date` | Yayın tarihi. **Gelecek bir tarih verirseniz haber o saate kadar sitede görünmez** (zamanlanmış yayın). |
| `featured` | `true` → ana sayfa manşetine girer (en yeni öne çıkan en büyük alanda). |
| `editorsPick` | `true` → “Editörün Seçtikleri”. |
| `special` | `true` → “Özel Dosyalar” bölümü ve filtresi. |
| `popularity` | “En çok okunanlar” ve “En popüler” sıralaması için puan. Statik site okunma sayısını kendisi ölçemez; analitik aracınızdaki haftalık rakamlarla güncelleyin. |
| `demo` | `true` → “Örnek” etiketi ve demo uyarısı gösterilir. Gerçek haberlerde `false` yapın. |

**Adım 3 — Gövdeyi oluşturun:** `data/articles/_sablon.json` dosyasını kopyalayıp `data/articles/haberin-adresi.json` olarak kaydedin ve doldurun. Desteklenen blok türleri: `p`, `h2`, `h3`, `figure`, `list` (`"ordered": true` ile numaralı), `quote`, `callout`. Metin içinde `**kalın**`, `*italik*` ve `[bağlantı](https://…)` kullanılabilir; güvenlik nedeniyle ham HTML işlenmez.

**Adım 4 — Doğrulayın ve haritayı güncelleyin** (bilgisayarınızda Node.js 18+ varsa):

```bash
node tools/build.mjs
```

Bu komut eksik alanları, hatalı kategori/yazar adlarını, bozuk JSON'u ve eksik görselleri bildirir; okuma süresini hesaplar; haberleri tarihe göre sıralar ve `sitemap.xml` dosyasını günceller. Node yoksa bu adımı atlayabilirsiniz — site yine çalışır; yalnızca `readingTime` değerini elle yazmanız ve `sitemap.xml`'e yeni adresi eklemeniz gerekir.

**Adım 5 — GitHub'a yükleyin.** Dosyaları GitHub'ın web arayüzünden de düzenleyebilir/yükleyebilirsiniz (dosya → kalem simgesi → “Commit changes”).

## 5. Yönetim paneli (admin.html)

Adres: `https://KULLANICIADINIZ.github.io/DEPOADI/admin.html` — menülerde yer almaz, `noindex` ile arama motorlarına kapalıdır.

**Nasıl çalışır?** GitHub Pages statik bir barındırmadır; şifre kontrol edecek sunucusu yoktur. Bu yüzden panelde sahte bir kullanıcı adı/şifre ekranı **yoktur**. Panel, GitHub'ın resmî API'si ile doğrudan deponuza yazar ve kimliğinizi GitHub doğrular. Giriş için GitHub'dan bir **fine-grained personal access token** alırsınız:

1. GitHub → sağ üstte profil fotoğrafı → **Settings** → sol menünün en altında **Developer settings** → **Personal access tokens** → **Fine-grained tokens** → **Generate new token**
   (doğrudan bağlantı: https://github.com/settings/personal-access-tokens/new)
2. *Repository access*: **Only select repositories** → bu depo.
3. *Permissions → Repository permissions*: **Contents → Read and write**.
4. **Generate token** → çıkan `github_pat_…` anahtarını kopyalayın (yalnızca bir kez gösterilir).

Panelde yapabilecekleriniz:
- Haber ekleme, düzenleme, silme (başlık, adres, spot, kategori, yazar, tarih, etiketler, manşet/editör seçkisi/özel dosya, kapak fotoğrafı, metin içi görseller, kaynaklar), önizleme, zamanlanmış yayın.
- Her kayıtta okuma süresi hesaplanır, `articles.json` tarihe göre sıralanır ve `sitemap.xml` yeniden üretilir; tüm değişiklikler **tek commit** olarak yazılır.
- Fotoğraflar tarayıcıda 1600 px genişliğe küçültülüp JPEG'e çevrilir.
- “Site ayarları”: site adresi (tüm sayfalardaki canonical / Open Graph adresleri, sitemap ve robots.txt otomatik güncellenir), Google Search Console doğrulama kodu (ana sayfaya meta etiketi olarak eklenir), iletişim e-postası, bülten form adresi.
- “Tüm Örnek haberleri sil” düğmesi.

Güvenlik: Anahtar koda gömülmez; yalnızca tarayıcınızda (varsayılan olarak sekme kapanınca silinen oturum belleğinde) tutulur ve sadece `api.github.com`'a gönderilir. Sayfa bir İçerik Güvenliği Politikası (CSP) ile korunur. Anahtar sızarsa GitHub'da aynı sayfadan **Revoke** ile iptal edin. Başka bir editör eklemek için onu depoya *collaborator* olarak ekleyin; kendi anahtarını oluşturur.

Daha gelişmiş alternatifler: Decap CMS (Netlify/Cloudflare Pages üzerinde OAuth ile) veya bir headless CMS (Sanity, Contentful, Strapi).

## 6. SEO notları

Hazır olanlar: her sayfada özgün `title` / `description`, canonical, Open Graph + Twitter kartları, `sitemap.xml`, `robots.txt`, Schema.org `Organization`, `WebSite` (arama kutusu), `Article` ve `BreadcrumbList` yapılandırılmış verileri, semantik HTML, görsel alt metinleri, arama sonuç sayfalarında `noindex`.

Bilmeniz gerekenler:

- Haber sayfaları içeriklerini JavaScript ile JSON'dan yükler. Google JavaScript'i işleyip bu sayfaları dizine ekleyebilir, ancak bu, düz HTML'e göre daha yavaş olabilir ve bazı sosyal ağlar (Facebook, LinkedIn, WhatsApp) paylaşım önizlemesinde JavaScript çalıştırmaz — bu yüzden paylaşımlarda haber yerine varsayılan site görseli/başlığı çıkabilir. Site büyüdüğünde bir sonraki adım olarak `tools/build.mjs` her haber için önceden oluşturulmuş statik bir HTML sayfası üretecek şekilde genişletilebilir.
- Siteyi **Google Search Console**'a ekleyin ve `sitemap.xml` adresini gönderin.
- Google'da görünmek veya belirli bir sırada çıkmak garanti değildir; düzenli, özgün ve kaynaklı içerik en önemli etkendir.

## 7. Reklam (AdSense) hazırlığı

- Reklam alanları HTML'de hazır (`.ad-slot`, `data-slot="…"`) ama **varsayılan olarak gizlidir**; sahte reklam gösterilmez.
- Yerleşimi görmek için herhangi bir sayfanın adresine `?reklam=onizleme` ekleyin (ör. `index.html?reklam=onizleme`).
- Onay aldıktan sonra `data/site.json` içinde `ads.enabled: true`, `adsenseClient: "ca-pub-…"` ve her alanın `slots` kimliklerini doldurun. Reklam betiği yalnızca ziyaretçi çerez bannerında “Kabul et” derse yüklenir.
- AdSense, gerçek reklam ayarlarınızda ayrıca bir `ads.txt` dosyası ister; Google'ın verdiği içerikle kök klasöre ekleyin.
- AEA/İngiltere'den ziyaretçi alıyorsanız Google, sertifikalı bir izin yönetim platformu (CMP) kullanılmasını şart koşar; bu durumda yerleşik basit bannerı Google'ın “Gizlilik ve mesajlaşma” aracıyla değiştirin.
- AdSense onayı garanti değildir. Yeterli sayıda özgün içerik, gerçek yazar bilgileri, doldurulmuş künye ve yasal sayfalar başvurunun temel koşullarıdır.

## 8. Yayına almadan önce kontrol listesi

- [ ] `data/site.json`: `baseUrl`, `contactEmail`, bülten ayarları
- [ ] Site adresi: panel → Site ayarları (veya HTML dosyalarında `https://barvros.com` → gerçek adres)
- [ ] `about.html` künye bölümü, yasal sayfalardaki `[köşeli parantez]` alanları (hukukçu kontrolü önerilir)
- [ ] `data/authors.json`: gerçek yazar adları ve özgeçmişleri
- [ ] Örnek yazıları silin veya `demo: false` yapıp kendi editoryal kontrolünüzden geçirin
- [ ] Bülten için bir sağlayıcı (Buttondown, MailerLite, Mailchimp vb.) seçip form adresini `newsletter.action` alanına yazın — boş bırakılırsa form, abonelik talebini ziyaretçinin e-posta uygulamasında hazırlar
- [ ] `node tools/build.mjs`
- [ ] Google Search Console'a site haritasını gönderin
