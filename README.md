# Fatura Çekici

Excel'deki THY biletlerinin mali e-biletlerini (PDF) sırayla indirmeye yardım eden Chrome/Edge eklentisi.

Türk Hava Yolları ile bağlantısı yoktur; resmi bir THY ürünü değildir.

## Kurulum (bir kez)

1. Bu sayfada **Code › Download ZIP** ile indirin ve zip'i kalıcı bir klasöre çıkarın.
2. Chrome'da `chrome://extensions`, Edge'de `edge://extensions` adresini açın.
3. **Geliştirici modu**nu açın, **Paketlenmemiş öğe yükle**'ye basıp içinde `manifest.json` olan `eklenti` klasörünü seçin.

Şirket bilgisayarında geliştirici modu kapalıysa BT ekibinin izin vermesi gerekir.

## Kullanım

Ekran görüntülü ayrıntılı kılavuz, eklentinin içinde **Nasıl kullanılır?** bağlantısındadır.

1. Eklenti simgesine basın, Excel'i (.xlsx) seçin. `Ticket` ve `Passenger Name` başlıkları aranır.
2. Sayfaları seçin, **Listeyi oluştur**'a, sonra **Başla**'ya basın.
3. THY sayfasında soyadı ve bilet numarası dolar. **Giriş** düğmesine siz basın.
4. PDF, `İndirilenler/THY Faturalar` klasörüne `bilet_yolcu_satis.pdf` adıyla iner ve sıradaki bilet dolar.

Soyadı, ad alanının son kelimesinden (ya da `SOYAD/AD` biçiminde eğik çizgiden öncesinden) tahmin edilir. İki kelimelik soyadlarını listede düzeltin.

Chrome'un "her dosyayı nereye kaydedeceğini sor" ayarı açıksa her PDF için pencere çıkar; kapatın.

## Bilinmesi gerekenler

- Sitede reCAPTCHA vardır. Eklenti onu geçmeye çalışmaz; bu yüzden Giriş'e her bilette bir kişi basar.
- Acentenin kestiği biletlerin faturası THY sitesinden alınamaz; listede "acente bileti" olarak işaretlenir.
- Liste yalnızca tarayıcıda saklanır, THY sitesi dışında bir yere gönderilmez. İş bitince **Listeyi sil**'e basın.
- Excel, CSV ve PDF dosyalarını bu depoya koymayın.
