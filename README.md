# ToDo — Basit Masaüstü Uygulaması

Electron ile yazılmış, sade bir masaüstü uygulaması. Üç bölümü var:

- **Görevler**: Görev ekle, durumunu seç (Yapılacak / Devam ediyor / Beklemede / Tamamlandı), not ekle, duruma göre filtrele.
- **Notlar**: Görev olmayan bilgiler için not defteri. Arama yapılabilir. Görevler "Not'a taşı" ile buraya, notlar "Göreve çevir" ile görevlere taşınabilir.
- **Toplantı Notları**: Başlık, tarih, katılımcılar ve serbest notlar. Yazdıkça otomatik kaydedilir.
- **Önemli Linkler**: Timesheet, SharePoint gibi linkler. Tıklayınca varsayılan tarayıcıda açılır. Düzenleyebilir, sırasını değiştirebilir ve silebilirsin.

## Çalıştırma

```bash
npm install
npm start
```

## .app olarak paketleme (macOS)

```bash
npm run package
```

`dist/ToDo-darwin-arm64/ToDo.app` oluşur. Bunu Uygulamalar (Applications) klasörüne sürükleyebilirsin. İlk açılışta macOS "geliştiricisi doğrulanamadı" uyarısı verirse, uygulamaya sağ tıklayıp **Aç**'ı seç.

## Veriler nerede?

Bütün veriler tek bir JSON dosyasında tutulur:
`~/Library/Application Support/todo-desktop/data.json` (macOS)
