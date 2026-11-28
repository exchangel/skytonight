# SkyTonight

Teleskobu çıkarmaya değer mi, yoksa bu gece de mi bulutlu? Bu soruyu her akşam hava
durumu uygulaması, Ay takvimi ve bir yıldız haritası arasında gidip gelerek cevaplamaktan
sıkıldığım için bu siteyi yaptım.

Konumunu seçiyorsun; site o gecenin bulutunu, nemini, rüzgarını, atmosferin ne kadar
titrek olduğunu, Ay'ı ve ışık kirliliğini hesaba katıp 0–100 arası bir puan veriyor. Altında da
elindeki ekipmanla neyi, saat kaçta ve hangi yöne bakarak görebileceğin yazıyor. İyi bir gece
geldiğinde ya da hatırlatıcı kurduğun bir olayın günü geldiğinde e-posta atıyor.

Site Türkçe, İngilizce ve Almanca. Dil, tarayıcının diline göre seçiliyor; Ayarlar'dan
değiştirilebiliyor.

<p align="center">
  <img src="docs/mobil.jpg" width="260" alt="Telefonda bu gecenin puanı">
  <img src="docs/detay.jpg" width="260" alt="Satürn için yön tarifi ve irtifa grafiği">
</p>

## Neler yapıyor

Puan aslında iki ayrı puandan geliyor, çünkü aynı gece gezegenler için harika, galaksiler için
berbat olabilir. Dolunaylı ama sakin bir gecede Satürn'ün halkaları çok net görünür, ama
Andromeda'yı unutman gerekir. Site bu farkı gösteriyor ve her puanın yanına nedenini yazıyor
("Parlak Ay gecenin çoğunda gökyüzünde", "Jet akımı güçlü" gibi).

Bunların dışında:

- Gün batımından şafağa saat saat puan, önümüzdeki 7 gece için kısa bir tahmin şeridi.
- Ay, gezegenler, 109 Messier cismi, seçilmiş NGC'ler, çift yıldızlar, parlak yıldızlar ve
  takımyıldızlardan oluşan bir liste. Her biri seçtiğin ekipmana ve gökyüzüne göre Kolay / Orta /
  Zor / Görünmez diye işaretleniyor. Hazır ekipmanlar: çıplak göz, 10×50 dürbün, 80 mm
  refraktör, Omegon N 130/920 EQ-2 (benim teleskobum), 200 mm Dobson; kendi teleskobunu da
  girebilirsin.
- Bir cisme dokununca: "22:30'da Güneydoğuya dön, ufkun 35° üstüne bak (≈3,5 yumruk)" gibi bir
  tarif, gökyüzü kubbesi, gece boyunca yükseklik grafiği, hangi göz merceğinin kullanılacağı ve
  yıldızdan yıldıza nasıl bulunacağı.
- Yaklaşan olaylar: tutulmalar (senin konumundan görünüp görünmeyeceğiyle birlikte), meteor
  yağmurları ve o gece Ay'ın onları ne kadar bastıracağı, gezegenlerin karşı konumları,
  Merkür ve Venüs uzanımları, Ay ile gezegenlerin yaklaşmaları. Her olayın altında "E-postayla
  hatırlat" düğmesi var.
- Kırmızı gece modu. Gözlem sırasında telefona baktığında gözünün karanlığa alışması bozulmasın
  diye.
- Telefonda Safari → Paylaş → Ana Ekrana Ekle ile uygulama gibi açılıyor, internet yokken de
  son verilerle çalışıyor.

![Masaüstü görünüm](docs/masaustu.jpg)

## Veriler nereden geliyor

Gökyüzüyle ilgili her şey (gezegen ve Ay konumları, doğuş-batış saatleri, alacakaranlık,
tutulmalar, karşı konumlar, kavuşumlar) [Astronomy Engine](https://github.com/cosinekitty/astronomy)
ile doğrudan tarayıcında hesaplanıyor; bunun için internetten bir şey çekilmiyor. Testler
sonuçları NASA JPL Horizons ve USNO değerleriyle karşılaştırıyor. Meteor yağmurlarının zirve
tarihleri ve radyantları `data/meteor-showers.json` içinde sabit duruyor (IMO takvimi).

İnternetten gelenler şunlar:

| Ne | Nereden |
|---|---|
| Saatlik hava tahmini (bulut katmanları, nem, çiy noktası, rüzgar, 250 hPa jet akımı) | [Open-Meteo](https://open-meteo.com), anahtar gerektirmiyor |
| Toz ve aerosol (şeffaflık için) | Open-Meteo Air Quality |
| Şehir arama ve konum adı | Open-Meteo Geocoding, BigDataCloud |
| Derin uzay kataloğu | [OpenNGC](https://github.com/mattiaverga/OpenNGC), üzerine elle yazılmış açıklamalar |

Sunucu yok. Site GitHub Pages'te duruyor, e-postaları her gün GitHub Actions gönderiyor; ikisi de
ücretsiz. Site ile e-posta betiği aynı hesaplama kodunu (`core/`) kullandığı için e-postadaki
puanla sitede gördüğün puan hep aynı.

### Puan nasıl hesaplanıyor

Her saat için bulut, yağış ihtimali, jet akımı, rüzgar, çiğ, nem, toz, Ay ve Güneş'in
yüksekliği 0 ile 1 arasında birer çarpana dönüşüyor. Bulut ve yağış kapı gibi çalışıyor:
gökyüzü kapalıysa geri kalan her şey mükemmel olsa da puan düşük. Gecenin puanı, en iyi üç
saatin ortalaması; sabaha karşı gelen birkaç bulutlu saat akşamki iyi pencereyi silmesin diye.

Eşikleri Türkiye'nin iklimine göre ayarladım. Kışın jet akımı çoğu gece 120–180 km/s eser,
gece nemi %75–85 olağandır. Bunlar gezegen ayrıntısını biraz azaltır ama gözlemi engellemez.
İlk sürüm bunları fazla cezalandırıyordu ve açık bir kış gecesi bile 65'te kalıyordu; şimdi
böyle bir gece 85–90 civarında çıkıyor. Işık kirliliği de puanı yalnızca hafifçe etkiliyor;
şehirde hangi galaksinin kaybolduğuna cisim listesi ayrıca karar veriyor. Bütün eşikler
`core/scoring.js` içinde, tek yerde.

## Kurulum

### Siteyi yayınlamak

Repo → Settings → Pages → Build and deployment altında Source olarak **GitHub Actions** seç.
Bundan sonra `main` dalına her push'ta testler çalışıyor, geçerse site
`https://<kullanıcı-adın>.github.io/skytonight/` adresinde yayınlanıyor.

### E-posta

E-postalar bir Gmail hesabından gidiyor. Bunun için:

1. Gmail hesabında 2 Adımlı Doğrulama açık olmalı. Sonra bir
   [uygulama şifresi](https://myaccount.google.com/apppasswords) oluştur. Bu 16 harfli bir şifre;
   normal Gmail şifren değil.
2. Repo → Settings → Secrets and variables → Actions → New repository secret ile iki secret ekle:
   `SMTP_USER` (Gmail adresin) ve `SMTP_PASS` (uygulama şifresi; aradaki boşluklar sorun değil).
3. Sitede Ayarlar → E-posta bölümüne adını ve e-posta adresini yaz, eşiği seç. Alttaki satırı
   kopyala.
4. `NOTIFY_SUBSCRIBERS` adında bir secret daha oluştur ve kopyaladığın satırı köşeli parantez
   içine yapıştır. Birden fazla kişi varsa satırları virgülle ayır:

```json
[
  {"name":"Ben","place":"Ev","lat":41.01,"lon":28.97,"bortle":7,"equipment":"omegon130","threshold":75,"until":2,"lang":"tr","email":"ben@ornek.com","remind":["meteor-geminids-2026"]},
  {"name":"Anna","place":"Garten","lat":52.52,"lon":13.40,"bortle":6,"equipment":"eye","threshold":70,"lang":"de","email":"anna@example.com"}
]
```

Satırdaki alanlar:

| Alan | Anlamı |
|---|---|
| `lat`, `lon` | Konum (zorunlu) |
| `email` | E-postanın gideceği adres (zorunlu) |
| `bortle` | Işık kirliliği, 1 (çok karanlık) ile 9 (şehir merkezi) arası |
| `equipment` | `eye`, `bino10x50`, `refractor80`, `omegon130`, `dob200` |
| `threshold` | Puan bu değeri geçince e-posta gelir (varsayılan 75) |
| `until` | En geç saat: `2` = 02:00, `23` = 23:00, `null` = sabaha kadar |
| `lang` | `tr`, `en` ya da `de`; yoksa Türkçe |
| `remind` | Hatırlatıcı kurulan olayların kimlikleri (site doldurur) |

Konumun ve e-posta adresin kodda değil, GitHub Secret'ta duruyor; repo herkese açık olsa da
kimse göremiyor.

### E-posta ne zaman gelir

İş akışı her gün 16:00 (TR) civarında çalışıyor ve her abone için şu üç durumdan birine bakıyor:

1. Bu gecenin puanı abonenin eşiğini geçiyorsa.
2. Bu gece önemli bir olay varsa (parlak bir meteor yağmuru, tutulma, çok yakın bir kavuşum)
   ve hava en azından idare ediyorsa (puan 50 ve üstü).
3. Abonenin hatırlatıcı kurduğu bir olay bugün 16:00 ile yarın 16:00 arasındaysa. Bu durumda
   hava kötü olsa bile e-posta gider: olayın açıklaması ve o gecenin puanı birlikte yazar. Gündüz
   gerçekleşen olaylar (Güneş tutulması gibi) böylece bir gün önceden haber verilmiş oluyor.

Hatırlatıcılar hakkında bir not: site sunucusuz olduğu için düğmeye basmak tek başına yetmiyor.
Düğme olayı Ayarlar'daki satıra ekliyor; o satırı GitHub'daki secret'a yeniden yapıştırınca
hatırlatıcı aktif oluyor.

### Deneme

Actions → Gece e-postası → Run workflow:

- `dry_run` açıkken hiçbir şey gönderilmiyor, e-postaların metni logda görünüyor.
- `dry_run` kapalı, `force` açıkken eşik yok sayılıp herkese gerçekten gönderiliyor. E-posta
  geldiyse kurulum tamam.

GitHub, herkese açık repolarda 60 gün hiç değişiklik olmazsa zamanlanmış işleri durdurabiliyor.
İş akışı bunu önlemek için her çalıştığında kendini yeniden etkinleştiriyor; yine de durursa
GitHub sana e-posta atıyor, Actions → Gece e-postası → Enable workflow ile tekrar açman yeterli.

## Geliştirme

Node.js 20 ya da üstü gerekiyor (testler ve e-posta betiği için). Sitenin derleme adımı yok.

```bash
npm install
```

```bash
npm test
```

```bash
npm run serve
```

Bu sonuncusu siteyi http://localhost:8000 adresinde açıyor. E-posta betiğini deneme modunda
çalıştırmak için `NOTIFY_SUBSCRIBERS` ortam değişkenini ayarlayıp şunu kullan:

```bash
npm run notify:dry
```

`data/src/` altındaki katalog kaynaklarını değiştirirsen kataloğu yeniden üretmek gerekiyor
(Python 3):

```bash
python scripts/build_catalog.py
```

Klasörler kabaca şöyle:

```
core/         tarayıcı ve Node'un ortak kullandığı hesaplama kodu
  locales/    arayüz metinleri (tr, en, de)
js/           yalnızca tarayıcı: arayüz, tercihler, konum servisleri
css/          görünüm; renkler tokens.css içinde
data/         katalog, gezegen ve takımyıldız metinleri, meteor yağmurları
  i18n/       gök cismi açıklamalarının İngilizce ve Almanca çevirileri
notifier/     günlük e-posta betiği
tests/        node:test testleri
```

Yeni bir arayüz metni eklerken önce `core/locales/tr.js`'e, sonra `en.js` ve `de.js`'e ekle; testler
üç dosyanın aynı anahtarları taşıdığını kontrol ediyor. Gök cismi açıklamaları için de aynısı
geçerli: `data/` altındaki Türkçe metne bir alan eklersen `data/i18n/` dosyalarına çevirisini
eklemeyi unutma.

## Bilinen eksikler

- Hava tahmini kesin değil; bulutlu saatler kayabiliyor. Son kararı gökyüzüne bakarak ver.
- Seeing (atmosfer titreşimi) yalnızca jet akımından tahmin ediliyor. Özel astronomi
  modelleri kadar ince değil.
- Işık kirliliği her konum için elle seçiliyor. Emin değilsen konum panelindeki ışık kirliliği
  haritası bağlantısına bak.
- Kuyruklu yıldızlar ve ISS geçişleri yok.

## Lisans

- Kod: [MIT](LICENSE)
- `data/catalog.json`, [OpenNGC](https://github.com/mattiaverga/OpenNGC) verisinden türetildi ve
  **CC-BY-SA 4.0** lisansıyla dağıtılıyor.
- Hava: [Open-Meteo](https://open-meteo.com) (CC-BY 4.0). Gökyüzü hesabı:
  [Astronomy Engine](https://github.com/cosinekitty/astronomy) (MIT).
