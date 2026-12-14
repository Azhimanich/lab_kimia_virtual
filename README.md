# LaVi — Lab Kimia Analisis Virtual

Praktikum kimia analisis interaktif berbasis web (PWA) untuk **siswa SMK, mahasiswa, dan analis kimia**.
Tersedia tampilan **2D** (ringan, bergaya simulasi edukasi) dan **3D** (Three.js, bisa diputar/di-zoom).
Aplikasi ini bisa diinstal di HP/laptop dan berjalan offline.

## Praktikum

| Modul | Status |
|---|---|
| Titrasi asam-basa: HCl, asam asetat, NaOH, NH₃ dengan 4 pilihan indikator | ✅ |
| Titrasi redoks: permanganometri Fe²⁺ (KMnO₄ autoindikator) | ✅ |
| Kompleksometri: kesadahan air (EDTA + EBT, pH 10) | ✅ |
| Spektrofotometri UV-Vis | segera |
| Gravimetri | segera |
| Analisis kualitatif | segera |

Warna larutan, pH, potensial, dan pCa dihitung dari model kesetimbangan (neraca muatan, persamaan Nernst,
konstanta pembentukan kondisional), bukan dari animasi yang dibuat-buat. Karena itu pilihan indikator yang salah
benar-benar memberi titik akhir yang salah.

## Tingkat pengguna

- **Siswa SMK**: panduan langkah, volume dan pH tampil langsung, perhitungan otomatis, umpan balik langsung.
- **Mahasiswa**: membaca skala buret sendiri lewat lup, menghitung konsentrasi sendiri, lalu memeriksa jawaban.
- **Analis**: ulangan triplo, statistik (rata-rata, SD, %RSD), syarat rentang volume ≤ 0,10 mL, evaluasi akurasi.

## Data

Situs ini **statis**, tanpa server dan tanpa database. Pengaturan dan data hasil praktikum disimpan di
`localStorage` browser pada perangkat pengguna, dan bisa diunduh sebagai CSV.

## Pengembangan

```bash
npm install
npm run dev      # server pengembangan
npm test         # uji model kimia
npm run build    # hasil statis di folder dist/
```

## Deploy ke Vercel

1. Push repo ini ke GitHub.
2. Di Vercel, pilih **Add New → Project** lalu impor repo ini. Pengaturan sudah ada di `vercel.json`
   (framework Vite, build `npm run build`, output `dist`).
3. Klik **Deploy**. Setiap push ke `main` akan otomatis di-deploy ulang.

## Struktur

```
src/
  chem/titration.js          model kimia (pH, potensial, pCa, warna indikator)
  lab/titration/controller.js  logika praktikum, panel, data, evaluasi
  lab/titration/view2d.js    tampilan 2D (SVG)
  lab/titration/view3d.js    tampilan 3D (Three.js, dimuat saat dipilih)
  core/                      ruang lab 3D dan alat gelas 3D
  lab/flaskProfile.js        geometri buret & erlenmeyer (dipakai 2D dan 3D)
tests/chem.test.js           uji terhadap nilai buku teks
```
