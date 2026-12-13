# dualtron-ble

Dualtron **EY4** ve **New EY3** ekranlarına telefondan veya bilgisayardan **Bluetooth** ile bağlanan
tek dosyalık bir tarayıcı paneli (`index.html`). ESC tamir ve test tezgâhı için yazıldı.

- Canlı veri: hız, akım, voltaj, batarya %, menzil, vites, fren, hata bitleri, sıcaklıklar, mesafe.
  Hız ve akım grafiği, ham paket kaydı, CSV indirme.
- Ayarlar: uygulamada bulunan bütün ayarlar (sistem, kullanıcı, kullanıcı 2, RGB ışık) okunur ve
  tek tek yazılabilir. Saat ayarı, yeniden başlatma.
- **Cihaz tanımını kaldır:** önceki scooterdan kalan model adını siler, ekranın ve Bluetooth adını "DUALTRON" yapar.
- **Şifre (kilit):** ekrana 4 haneli PIN konup kilitlenebilir, kilit kaldırılabilir. PIN zaten okunabildiği için gerçek güvenlik değil.

> **Durum:** Gerçek bir New EY3'te bağlantı, model adı ve batarya voltajı yazma çalıştı. Diğer
> ayar yazmaları ve canlı veri alanlarının ölçeği gerçek cihazda henüz karşılaştırılmadı.

## Kullanım

Masaüstünde veya **Android'de Chrome/Edge** ile açın (Web Bluetooth gerekir; iPhone'da ve
Firefox'ta çalışmaz). Sayfa https üzerinden veya yerel dosya olarak açılmalı.

1. **Bluetooth ile bağlan** → listeden ekranı seçin.
2. Canlı veri saniyede bir okunur. Ayarlar bağlanınca okunur, "Ayarları şimdi oku" ile yenilenir.
3. Bir ayarı değiştirmek için yeni değeri seçip satırdaki **Yaz**'a basın. "Yazmadan önce sor"
   açıkken eski ve yeni değer gösterilip onay istenir.

Telefondaki Dualtron uygulaması bağlıyken ekran ikinci bağlantıyı kabul etmeyebilir.

### Demo (sahte ekran)

Donanım olmadan denemek için **Demo (sahte ekran)**'a basın: sayfa ekranı kendi içinde
taklit eder (gerçek BLE kullanılmaz, her tarayıcıda çalışır). Ayarlar okunur ve yazılır,
model adı / şifre / kilit komutları işlenir, canlı veri açılan **Gaz / Fren / Hata**
düğmeleriyle oynatılır. Değerler simüledir; gerçek protokol çözücüyü ve "Yaz" akışını
donanıma dokunmadan test etmek içindir.

Sayfa yalnızca "Yaz" butonlarıyla yazar. Şifre ve kilit, fabrika sıfırlama, BMS komutları ve
yazılım güncelleme bilerek eklenmedi.

### GitHub Pages

Repo public yapılıp Settings → Pages → Branch: `main`, klasör `/ (root)` seçilirse panel şu
adresten çalışır: `https://fungus93.github.io/dualtron-ble/`

## Şifre ve kilit

Ekranın kilit şifresini **ekran değil, telefon uygulaması** kontrol ediyor: uygulama şifreyi
ekrandan okuyup girilen 4 haneyle kendi içinde karşılaştırıyor. Yani kilit, gerçek bir güvenlik
değil. Şifreli bir cihaza da normal bağlanılır, bütün veri ve ayarlar okunur; kayıtlı 4 haneli
şifre bile kullanıcı ayarlarında (komut 2) düz olarak gelir. Panel bunu Cihaz kartında "Kayıtlı
şifre" olarak gösterir.

"Şifre (kilit)" kartından PIN de konabilir: panel kullanıcı yazma (komut 130) ile seçici baytı
p1=32 yapıp PIN'i p6 (alt bayt) ve p7 (üst 6 bit) olarak yazar, sonra seçici p0=32, p3 bit7 = 1 ile
kilidi açar. "Kilidi kaldır" aynı komutla p3 bit7 = 0 gönderir. Eski PIN gerekmez (uygulama da
ekranı değil, kendini kontrol ediyor). Yalnızca kendi cihazlarında veya sahibinin izniyle kullan.

## Protokol

Kaynak: resmi Dualtron Android uygulamasının (3.1.0) incelenmesi. Uygulamanın kendisi bu repoda
yok, yalnızca protokol bilgisi var. Bu, telefon ile ekran arasındaki Bluetooth protokolüdür;
ekran ile kontrolcü arasındaki kablolu hat farklı olabilir.

- Servis `FE60`, yazma `FE61`, bildirim `FE62`. Model adı Device Information servisindeki
  üretici bilgisinden (`2A29`) okunur. Uygulama "EY3" içereni "NEW EY3", "EY4" içereni "EY4"
  sayar ve ikisine aynı komutları gönderir.
- Paket 16 bayt: `AA`, tohum (0–9 arası rastgele), komut, 11 veri baytı, toplam, `EE`.
- Şifre: her veri baytına `k = (((tohum + 33) * 73) ^ 169) & 249` eklenir (mod 256). Çözmek için
  çıkarılır. Cevap kendi tohumunu taşır.
- Toplam: 1–13. baytların toplamının alt baytı (uygulama gelen pakette kontrol etmiyor).
- Okuma isteği: veri baytları sıfır, yani kabloda hepsi `k` olur. Uygulama komut 0'ı saniyede
  bir, 5 ve 7'yi 10 saniyede bir ister.

| Komut | İçerik |
|---|---|
| 0 canlı | p0 bit7 fren, bit6 hall, bit5 gaz, bit4 kontrolcü, bit3 motor hatası · p1 bit7 güvenli mod, alt 7 bit batarya % · yolculuk = (p2 + (p3 & 15)·256)/10 km · vites = (p3 >> 4) & 7 · toplam km = (p3 >> 7)·65536 + p4·256 + p5 · p6 hız km/h · p7 güç (ham) · p8 akım A · p9 voltaj V · p10 menzil km |
| 1 sistem | p0 & 63 motor kutup sayısı, & 192 sistem hız limiti · p1 & 0x7F batarya voltajı V, bit7 jantın üst biti · jant = ((p1 >> 7)·256 + p2)/10 inç · p4 bit6 CCS, bit7 PAS · p5 bit4 menzil göstergesi, (p5 & 224) >> 5 vites sayısı · p6 batarya kapasitesi Ah · p7–p9 menzil parametreleri · p10 motor koruma sıcaklığı |
| 2 kullanıcı | p2 hız limiti (& 0x7F), bit7 sıfırdan kalkış · p3 bit7 şifre, bit3 mil, (p3 & 0x70) >> 4 fren seviyesi, & 7 tork · p4 & 7 yumuşak kalkış, bit3 ABS, >> 5 ekran parlaklığı · p5 & 31 otomatik kapanma, bit5 eco, bit6 cruise, bit7 voltaj göster · p7 bit7 kilit açık · p8 & 31 güvenli mod · p6 + (p7 & 63)·256 kayıtlı şifre (p3 bit7 açıkken) |
| 10 kullanıcı2 | p2 & 15 vites kolu, bit4 TCS, bit5 AVAS, bit6 otomatik kilit açma, bit7 şarj ışığı · p4 bit0 far, >> 1 far seviyesi · p5 bit0 BT kumanda, bit1 = 0 turbo yasal hız |
| 5 cihaz2 | p0 kontrolcü sıcaklığı · süre = p2·256 + p1 dk · p3 en yüksek hız · p6 en yüksek motor, p7 en yüksek kontrolcü sıcaklığı · p8 kontrolcü tipi (0 Ruisa kare, 1 Zhaoyi FOC, 2 Linou kare, 3 Haibo FOC, 4 Haibo FOC 2) · p9 ekran sürümü · p10 EY4 tipi |
| 7 sıcaklık | p9 motor sıcaklığı · p8 bit6 sensör var, bit4 eksi |

**Ayar yazma (sayfada var).** Uygulama her ayarı tek tek yazar: önce grubu okur, aynı 11 baytı
yalnızca o alanı değiştirerek şifreli şekilde geri gönderir. Ekran cevap olarak grubun yeni halini yollar.

| Grup | Oku / yaz | Yazma kuralı |
|---|---|---|
| Sistem | 1 / 129 | Bayt doğrudan değişir. Voltaj: p1 = V \| (p1 & 0x80) (36–84). Jant: w = inç·10, p1 bit7 = w'nin 8. biti, p2 = w & 255 (8.0–15.0). Kutup: p0 = n \| (p0 & 192) (5–30). Sistem hız limiti: p0 bit6–7 (0 kapalı, 64 = 25, 128 = 20, 192 = 24 km/h). Vites sayısı: p5 bit5–7. Menzil göstergesi p5 bit4. CCS p4 bit6, PAS p4 bit7. Kapasite p6 (Ah). Menzil parametreleri p7–p9. Motor koruma sıcaklığı p10. |
| Kullanıcı | 2 / 130 | Seçici bayt hangi alanın değiştiğini söyler, hedef bayta yalnızca o alanın değeri yazılır. p0 = 1 hız limiti → p2 = km/h · 2 sıfırdan kalkış → p2 = 128/0 · 4 tork → p3 = 1–3 · 8 birim → p3 = 0 km / 8 mil · 16 fren (EBS) → p3 = seviye << 4 · 32 kilit → p3 · 64 yumuşak kalkış → p4 = 0–5 · 128 ABS → p4 = 8/0. p1 = 1 parlaklık → p4 = n << 5 · 2 otomatik kapanma → p5 = dk · 4 eco → p5 = 32/0 · 8 cruise → p5 = 64/0 · 16 gösterge → voltaj p5 = 128, batarya % p5 = 0, menzil/toplam km/yolculuk p10 = (p10 & 248) \| 1/4/2; aynı seçiciyle çekiş modu → p10 = (p10 & 207) \| 48 çift / 16 arka / 32 ön / 0 varsayılan · 128 güvenli mod → p8 = 0–30. p1 = 0: BMS kesmesini önle → p8 = 96/32, kilo → p9 = kg \| 128. Seçicisiz: asist modu → p8 = 128/0. |
| Kullanıcı 2 | 10 / 138 | Bayt doğrudan değişir. p0/p1 arka/ön motor (Tron efekti) % 5–100 · p2 bit0–3 vites, bit4 TCS, bit5 AVAS, bit6 yaklaşınca kilit açma, bit7 şarj ışığı · p3 yakınlık mesafesi (m/10, 0 kapalı) · p4 bit0 far, far seviyesi p4 = (n << 1) \| 1 · p5 bit0 BT kumanda, bit1 = 0 turboda yasal hız, bit2 yasal hızı otomatik sıfırla, bit3–4 yasal hız (8 = 25, 16 = 20, 24 = 24 km/h). |
| Işık | 3 / 131 | p0 bit7 açık, bit6 tek renk, bit0–5 mod · p1 hız · p2–p4, p5–p7, p8–p10 renk 1/2/3 (RGB). |
| Saat | – / 134 | p0 saat, p1 dakika, p2 saniye. |
| Yeniden başlat | – / 253 | Şifresiz: p0 = 99, p1 = 114 ("cr"). |

Sayfaya bilerek eklenmeyenler: şifre ve kilit, sistem şifresi, fabrika sıfırlama, NFC sıfırlama,
BMS komutları, yazılım güncelleme. Gerçek New EY3'te model adı ve batarya voltajı yazma çalıştı; diğer yazmalar henüz denenmedi.

**Cihaz tanımını kaldır / model adı (komut 132, sayfada var):** Ekranda ve Bluetooth listesinde
görünen ad, uygulamanın fabrika eşleştirmesinde yazdığı model adıdır. Şifresiz gönderilir:
`AA 00 84 <uzunluk> <en fazla 10 karakter> <toplam> EE`. Sayfadaki "Cihaz tanımını kaldır" butonu
bu adı "DUALTRON" yapar: `AA 00 84 08 44 55 41 4C 54 52 4F 4E 00 00 F5 EE`. Böylece önceki scooterdan
kalan tanım silinir. **Gerçek New EY3'te doğrulandı:** ekrandaki ad bu komutla değişti; yazıldığında cihaz kendini kapatır.
(Uygulamada ayrıca komut 141 "takma ad" var ama New EY3'te ekranda görünen ad bu değil; sayfaya konmadı.)

Sayfada kullanılmayan diğer yazma komutu: 137 sistem3 (voltaj adaptörü, NFC sıfırlama).
