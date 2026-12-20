<p align="center"><img src="game/assets/cover.png" alt="Dört Bağla" width="720"></p>

# Dört Bağla · CaYaGame

[English](README.en.md) · Oyuncu tanıtımı: [ABOUT.tr.md](ABOUT.tr.md) · [ABOUT.en.md](ABOUT.en.md)

[game.cayadev.com](https://game.cayadev.com) için yapılmış, beş kipli bir dört bağlama oyunu. Taşını dikey tahtaya bırak, yatay, dikey ya da çapraz dördünü bağla. Bilgisayara karşı dört zorlukta, aynı cihazda iki kişi ya da çevrim içi odada arkadaşınla oynanır. Türkçe ve İngilizce. Hiçbir bağımlılığı yok: düz HTML, CSS ve JavaScript modülleri.

## Kipler

| Kip | Kazanmak için | Özel hamle |
| --- | --- | --- |
| Klasik | dördü yan yana | yok |
| Beşli | geniş tahtada beşi yan yana | yok |
| Bomba | dördü yan yana | bomba taşı: oturduğu yerde patlar, çevresindeki 8 yuvayı boşaltır, üstteki taşlar aşağı kayar |
| Dönen tahta | dördü yan yana | kare tahtayı 90° sola ya da sağa çevirme; bütün taşlar yeniden düşer |
| Alttan çek | dördü yan yana | alt sıradaki kendi taşını çekip alma; sütun bir yuva kayar |

Her kip üç tahta boyunda oynanır:

| Kip | Küçük | Orta | Büyük |
| --- | --- | --- | --- |
| Klasik, Bomba, Alttan çek | 6×5 | 7×6 | 9×7 |
| Beşli | 8×7 | 9×7 | 11×8 |
| Dönen tahta | 6×6 | 7×7 | 8×8 |

Bomba kipinde boyuta göre 1, 2 ya da 3 bomba; dönen tahtada 2, 2 ya da 3 çevirme hakkı vardır. Özel bir hamleden sonra iki oyuncunun da dizisi oluşursa oyun berabere biter. Dönen tahta ve alttan çekmede hamle sınırı vardır (tahtadaki yuva sayısının iki katı).

## Özellikler

- **Bilgisayar rakip, dört düzey (Kolay, Orta, Zor, Usta):** negamax arama, alfa-beta budama, yinelemeli derinleştirme, Zobrist anahtarlı aktarım tablosu ve ortadan kenara hamle sıralaması. Özel hamleler (bomba, çevirme, çekme) aynı aramaya girer. Usta süre sınırına kadar derinleşir; Kolay ve Orta bilerek hata yapar.
- **Çevrim içi:** hızlı eşleşme (aynı kipi seçenlerle), özel oda ve davet bağlantısı, sitenin oda listesi, rövanş, seri skoru, hızlı tepkiler, izleyici, oda sahibinin kip ve tahta boyu seçmesi. Oyuncu ayrılırsa el kalana geçer. Model host yetkilidir: hamleler host'ta kural motoruyla denetlenir.
- **Aynı cihazda iki kişi:** her elde başlayan renk değişir.
- **Görsel:** delikli cam panelin arkasından seken taşlar, bomba patlamasında kıvılcım ve duman, tahtanın dönmesi, kazanan dizide ışıltı, konfeti. Hepsi CSS ve tuval ile, görsel dosyası olmadan.
- **Tekrar izleme:** son 12 oyun hamle hamle, oynat/durdur ve kaydırıcıyla.
- **Puan (Elo benzeri), istatistik ve seri:** güçlü rakibi yenmek daha çok puan getirir. İpucu ya da geri alma kullanılan oyun puana sayılmaz.
- **15 başarım ve 3 skor tablosu** (en çok galibiyet, en uzun seri, en yüksek puan).
- **Dört tema:** Gece, Neon, Ahşap, Gün batımı.
- **Ses efektleri** WebAudio ile anlık üretilir (ses dosyası yok): taşın oturması, sekmesi, patlama, dönme, çekme.
- **Erişilebilirlik:** renk körlüğü için taşlarda şekil (kırmızıda halka, sarıda yıldız), klavye ile tam oynanış, ekran okuyucu etiketleri, `prefers-reduced-motion` desteği, dokunmatik ve fare. İsteğe bağlı tehdit uyarısı rakibin bir sonraki taşla kazanacağı sütunu gösterir.
- **Bulut kayıt:** cayadev.com hesabıyla girilince profil ve tekrarlar her cihazda.

### Klavye

| Tuş | İş |
| --- | --- |
| ← → | sütun seç |
| Enter, Boşluk, ↓ | taşı bırak |
| 1-9 (0 = 10. sütun) | doğrudan o sütuna bırak |
| B | bombayı hazırla |
| P | çekmeyi hazırla |
| Q, E | tahtayı sola, sağa çevir |
| H | ipucu |
| U | geri al |
| Esc | vazgeç, paneli kapat |

## Siteye eklemek

1. game.cayadev.com yönetim paneli → **Oyun ekle** → depo adresi: `CaYatur/CaYaGame-DortBagla`.
2. **Denetle:** `cayagame.json` denetlenir (oyun `game/` klasöründen yayımlanır, `root: "game"`).
3. **İçe aktar**, sonra **Dene** ile taslağı oyna, **Yayımla**.

Oyunun kimliği `dort-bagla`, adresi `/tr/g/dort-bagla`. Sonraki sürümler için `cayagame.json`'daki `version` artırılır ve oyun sayfasında **GitHub'dan güncelle** denir.

## Yerelde çalıştırmak

```bash
node tools/serve.js        # http://localhost:8080/game/
```

Oyun CaYaGame SDK'sını sırayla şuralardan yüklemeyi dener: sitedeki `/sdk/v1/cayagame.js`, isteğe bağlı yerel kopya `game/vendor/cayagame.js` (depoya girmez), `https://game.cayadev.com/sdk/v1/cayagame.js`. SDK site dışında açılınca kendi tek başına kipine geçer: misafir oyuncu, yerel kayıt ve aynı tarayıcının sekmeleri arasında çalışan deneme odası (oyunu iki sekmede açıp çevrim içi kipi deneyebilirsin). Hiçbiri yüklenemezse oyun kendi küçük çevrim dışı kipine düşer; bunu zorlamak için adrese `?sdk=offline` ekle. Başka dili denemek için `?lang=en`.

## Testler

```bash
npm test                   # Node 22+, bağımlılık yok
npm run validate           # cayagame.json denetimi
```

- Kural motoru: zaferler, beraberlik, bomba, döndürme, çekme, hamle sınırı, tekrar.
- Yapay zekâ: aramanın kendi hamle uygulayıcısı her kipte ve boyutta kural motoruyla karşılaştırılır; kazanma, savunma, çatal, bombayla kazanma, Usta'nın Kolay'ı her kipte yenmesi, süre sınırı.
- Çevrim içi maç mantığı, profil/puan/başarım ve `cayagame.json` testleri.
- Tarayıcısız arayüz testleri: oyun küçük bir sahte DOM'da açılır; menüden oyunlar oynanır, özel hamleler, klavye, tekrar ve paneller denenir. İkinci test canlandırmalar açıkken zamanlamayı sınar.
- Gerçek SDK ile oda testi: iki SDK örneği tek başına kipte aynı odaya girip bomba kipinde bir el, rövanş ve kip değişikliği yapar. SDK dosyasının yolu `CAYAGAME_SDK` ile verilir ya da depo yanında bir `GameCaYaDev-System` klonu aranır; bulunamazsa bu test atlanır.
- `tools/validate.js` game.cayadev.com'un kendi denetleyicisini (`GAMECAYADEV_DIR` ya da yandaki `GameCaYaDev-System` klonu) içe aktarmadaki gibi çalıştırır; bulamazsa yalnız oyunun kendi denetimlerini yapar.

## Görseller

Simge, kapak, varsayılan profil resmi ve başarım simgeleri `tools/make-images.py` ile kodla çizilir (Pillow gerekir, yazı tipi kullanmaz):

```bash
python3 tools/make-images.py
```

## Klasör yapısı

```
cayagame.json          site tanım dosyası
about/                 oyun sayfasındaki uzun açıklama (tr, en)
game/                  yayımlanan oyun
  index.html
  css/style.css        temalar, tahta ve tüm görünüm
  js/engine/rules.js   tüm kiplerin kuralları (saf, DOM'suz)
  js/engine/ai.js      yapay zekâ
  js/net.js            çevrim içi maç (host yetkili)
  js/board.js          tahta çizimi, canlandırmalar, klavye
  js/fx.js             parçacıklar ve konfeti
  js/sound.js          WebAudio sesleri
  js/main.js           ekranlar ve oyun akışı
  locales/             tr.json, en.json
  assets/              simge, kapak, başarım simgeleri, yazı tipi
tools/                 yerel sunucu, denetim, görsel üretimi
test/                  node:test testleri
```

## Lisans

MIT, bkz. [LICENSE](LICENSE). Geist yazı tipi Vercel'indir ve SIL Open Font License 1.1 ile lisanslıdır (`game/assets/fonts/OFL-Geist.txt`).
