# MotorControlUi (Expo + React Native)

Bu proje `MotorControlUi/` klasörü altında bağımsız bir Git reposu olarak oluşturuldu.

## Çalıştırma (QR ile telefonda)

Ön koşul: Telefonda **Expo Go** uygulaması yüklü olmalı.

1. Proje dizinine geç:
   - `cd MotorControlUi`
2. Metro/Expo server'ı başlat:
   - `npm start`
   - Alternatif: `npx expo start`
3. Terminalde çıkan QR kodu telefonla okut:
   - Android: Expo Go ile QR okut
   - iOS: Kamera ile QR okut (Expo Go açılır)

Notlar:
- Bilgisayar ve telefon aynı Wi‑Fi ağında olmalı.
- Windows Firewall engellerse Node/Expo için izin vermen gerekebilir.

## Android Studio Emulator / USB
- `npm run android`

## GitHub Repo (ayrı repo olarak)

Bu klasörün içinde `.git/` var; yani üst dizinden bağımsız bir repo.

GitHub'da yeni bir repo oluşturduktan sonra:

- `git remote add origin https://github.com/<owner>/<repo>.git`
- `git add -A`
- `git commit -m "Initial Expo app"`
- `git push -u origin main`
