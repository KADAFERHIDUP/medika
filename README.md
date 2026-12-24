# Mila Medika: Kasir & Rekap

Aplikasi kasir untuk Klinik Mata Mila Medika, Bireuen. Kasir memilih obat dan tindakan, mencetak kwitansi, dan setiap nota langsung tersimpan ke Google Spreadsheet lengkap dengan rekap harian. Berjalan di Google Apps Script, tanpa server sendiri dan tanpa biaya hosting, dan bisa ditempel di Google Sites klinik.

![Dashboard](docs/img/dashboard.jpg)

| Kasir | Rekap | HP |
|---|---|---|
| ![Kasir](docs/img/kasir.jpg) | ![Rekap](docs/img/rekap.jpg) | ![HP](docs/img/mobile.jpg) |

**Coba demo:** [medika.kadaferhidup.my.id](https://medika.kadaferhidup.my.id) (PIN admin `2468`, kasir `1357`) · **Unduh template database:** [`template/mila-medika-database.xlsx`](template/mila-medika-database.xlsx)

> Demo menjalankan `src/Code.gs` yang sama persis di browser, dengan tiruan layanan Google. Datanya tersimpan di browser pengunjung saja, tidak ke spreadsheet, jadi tautan kwitansi dari demo hanya terbuka di browser yang sama. Versi untuk klinik berjalan di Google Apps Script (lihat *Cara pasang*).

## Fitur

- **Kasir:** cari obat atau tindakan, pilih varian (box, papan, biji, botol), item lain di luar daftar, diskon, empat cara bayar (Tunai, QRIS, Transfer, Debit), uang diterima dan kembalian, tanggal transaksi bisa diisi mundur.
- **Kwitansi ke WhatsApp pasien:** setelah bayar, satu tombol membuka WhatsApp ke nomor pasien berisi rincian nota dan tautan kwitansi resmi. Pasien bisa membuka dan menyimpannya sebagai PDF. Tautannya bertanda tangan digital: tidak bisa ditebak atau diubah ke nota lain.
- **Kwitansi:** logo, alamat, WA, Instagram, TikTok, tanda tangan (dicoret langsung atau unggah foto tanda tangan/stempel), cap LUNAS, dan kalimat sah sebagai bukti pembayaran. Semua bisa diubah admin di Pengaturan. Ukuran 58 mm, 80 mm, A5, atau A4.
- **Ubah dan hapus nota (admin):** tanggal, pasien, item, diskon, dan cara bayar bisa dikoreksi dari Rekap. Rekap harian dihitung ulang otomatis, dan setiap perubahan tercatat di lembar Log.
- **Banyak perangkat:** buka link yang sama di 2–3 perangkat (laptop kasir, HP dokter, tablet). Semua membaca spreadsheet yang sama, dan dashboard serta rekap diperbarui sendiri setiap 45 detik.
- **Dashboard:** pendapatan hari ini dibanding kemarin, grafik 14 hari dipisah tindakan dan obat, cara bayar, item terlaris, nota terakhir.
- **Rekap:** per hari, per item, dan per nota untuk rentang tanggal apa pun, plus ekspor CSV.
- **Admin:** kelola obat dan harga, data klinik, ukuran kertas, ganti PIN, hitung ulang rekap.
- **Tahan gangguan:** internet putus tidak menghilangkan nota; nota dikirim ulang otomatis dan tidak pernah tercatat dua kali.

## Teknologi

Google Apps Script (V8) · HtmlService · Google Sheets sebagai database · HTML, CSS, dan JavaScript tanpa framework · uji lokal dengan Node.js dan Playwright.

## Keamanan

- Login PIN dicek di server; PIN disimpan sebagai hash SHA-256 bergaram, terkunci 5 menit setelah 10 kali salah.
- Dua peran: kasir dan admin. Fungsi server internal tidak bisa dipanggil dari browser.
- Harga dihitung ulang di server dari lembar Menu, jadi tidak bisa diubah dari browser.
- Teks yang diketik pengguna tidak pernah dijalankan sebagai HTML, dan teks yang diawali `=`, `+`, `-`, atau `@` disimpan sebagai teks biasa agar tidak menjadi rumus di spreadsheet.
- Kode unik per nota mencegah transaksi tercatat dua kali saat dicoba ulang.

## Masalah Google Sites

Versi lama tidak bisa menyimpan transaksi ketika ditempel di Google Sites: halaman dikurung di iframe domain lain, permintaan ke Apps Script terhenti di login Google, dan aplikasi tidak bisa membaca balasannya sehingga tetap menulis "tersimpan". Versi ini disajikan langsung oleh Apps Script dan menyimpan lewat `google.script.run`, jadi masalah itu hilang dari akarnya.

Penjelasan lengkap, cara memastikan, dan langkah menempel: [docs/GOOGLE-SITES.md](docs/GOOGLE-SITES.md).

## Isi folder

| File | Fungsi |
|---|---|
| `src/Code.gs` | Server: login PIN, simpan transaksi, rekap, menu, pengaturan, cetak |
| `src/DefaultMenu.gs` | Daftar awal 76 obat dan tindakan beserta harganya |
| `src/Assets.gs` | Logo bawaan Mila Medika untuk kwitansi |
| `src/Index.html` | Kerangka halaman |
| `src/Styles.html` | Tampilan |
| `src/App.html` | Logika di browser |
| `src/Print.html` | Halaman kwitansi untuk dicetak |
| `src/appsscript.json` | Pengaturan proyek (zona waktu Asia/Jakarta, web app) |
| `template/mila-medika-database.xlsx` | Template spreadsheet: lembar Petunjuk, Ringkasan (rumus otomatis), Transaksi, Detail, Rekap Harian, dan Menu berisi 76 obat dan tindakan |
| `docs/GOOGLE-SITES.md` | Masalah Google Sites dan solusinya |
| `docs/index.html` | Demo untuk GitHub Pages, dibuat oleh `dev/build-demo.js` dari `src/` |
| `dev/` | Alat uji lokal, pembuat demo, dan pembuat template (tidak perlu diunggah ke Apps Script) |

## Cara pasang (sekitar 10 menit)

1. **Siapkan spreadsheet.** Pilih salah satu:
   - **Pakai template:** unduh `template/mila-medika-database.xlsx`, unggah ke Google Drive, buka dengan Google Spreadsheet, lalu **File → Simpan sebagai Google Spreadsheet**. Langkah terakhir ini wajib: menu Ekstensi → Apps Script hanya muncul di file Google Spreadsheet, bukan di file .xlsx.
   - **Pakai spreadsheet lama** Mila Medika. Data lama tetap aman; kolom yang kurang ditambahkan otomatis.
   - **Spreadsheet kosong.** Semua lembar dibuat otomatis saat aplikasi pertama dibuka.
2. Klik **Ekstensi → Apps Script**.
3. Di editor, hapus isi `Code.gs` bawaan, lalu tempel isi `src/Code.gs`.
4. Klik **+ → Skrip** dua kali: beri nama `DefaultMenu` dan `Assets`, tempel isi `src/DefaultMenu.gs` dan `src/Assets.gs`.
5. Klik **+ → HTML** empat kali dan buat file bernama persis: `Index`, `Styles`, `App`, `Print`. Tempel isi file yang sama namanya dari folder `src/`.
6. Klik ikon roda gigi **Setelan proyek**, centang *Tampilkan file manifes "appsscript.json"*, lalu ganti isinya dengan `src/appsscript.json`.
7. Klik **Terapkan → Deployment baru → jenis: Aplikasi web**.
   - *Jalankan sebagai*: **Saya**
   - *Yang memiliki akses*: **Siapa saja**
   - Klik **Terapkan**, izinkan akses yang diminta Google, lalu salin **URL aplikasi web** (berakhiran `/exec`).
8. **Langsung** buka URL itu (sebelum dibagikan ke siapa pun, karena orang pertama yang membuka link inilah yang membuat PIN). Masukkan PIN apa saja, lalu buat **PIN admin** dan **PIN kasir** (4–8 angka, harus berbeda). Lembar `Transaksi`, `Detail`, `Rekap Harian`, dan `Menu` dibuat otomatis.

> "Siapa saja" berarti halaman bisa dibuka tanpa akun Google, tetapi semua data tetap dikunci PIN di server. Tanpa PIN yang benar, tidak ada data yang bisa dibaca atau ditulis. PIN disimpan dalam bentuk hash, bukan teks asli. Setelah 10 kali salah PIN, login dikunci 5 menit.

### Kalau Apps Script menolak dibuka ("Halaman tidak ditemukan")

Ini terjadi kalau di browser ada beberapa akun Google dan akun yang dipakai bukan akun pertama. Pasang sebagai proyek terpisah:

1. Buka **script.google.com** (pastikan akun yang benar di kanan atas) → **Project baru**.
2. Tempel file-file dari `src/` seperti langkah 3–6 di atas.
3. Di `Code.gs`, isi `const SPREADSHEET_ID = "..."` dengan ID spreadsheet, yaitu bagian alamat di antara `/d/` dan `/edit`.
4. Lanjut deploy seperti langkah 7–8.

## Menempel di Google Sites

1. Di Google Sites, klik **Sisipkan → Sematkan → Menurut URL**.
2. Tempel URL `/exec` dari langkah 7, pilih **Seluruh halaman**, lalu **Sisipkan**.
3. Tarik sudut kotaknya agar memenuhi halaman, lalu **Publikasikan**.

Kwitansi dibuka di tab baru agar bisa dicetak; Google Sites memblokir cetak dari dalam kotak tempelan. Kalau browser menahan tab baru, izinkan pop-up untuk situs itu sekali saja.

## Dipakai di beberapa perangkat

Tidak perlu pengaturan tambahan. Buka link `/exec` (atau halaman Google Sites-nya) di setiap perangkat, lalu masuk dengan PIN:

- **Laptop/PC kasir:** PIN kasir, untuk input transaksi dan cetak kwitansi.
- **HP dokter atau pemilik:** PIN admin, untuk melihat dashboard dan rekap, mengubah nota, dan mengatur harga.
- **Perangkat ketiga** (tablet, HP perawat): PIN kasir atau admin sesuai kebutuhan.

Semua perangkat menulis ke spreadsheet yang sama, jadi transaksi dari laptop kasir langsung muncul di HP lain. Dashboard dan rekap memuat ulang sendiri setiap 45 detik saat terbuka, atau segera setelah aplikasi dibuka kembali. Sesi login berlaku 6 jam per perangkat.

## Mengubah kode setelah terpasang

Setelah mengedit kode di Apps Script: **Terapkan → Kelola deployment → ikon pensil → Versi: Versi baru → Terapkan**. Cara ini membuat URL `/exec` tetap sama, sehingga tempelan di Google Sites tidak perlu diganti.

## Isi spreadsheet

| Lembar | Isi |
|---|---|
| **Transaksi** | Satu baris per nota: Nota, Tanggal, Pasien, Item, Total, Catatan, No RM/HP, Subtotal, Diskon, Metode, Dibayar, Kembalian, Petugas, Ref. Enam kolom pertama sama dengan versi lama, jadi data lama tetap terbaca. |
| **Detail** | Satu baris per item yang terjual, untuk rekap per obat dan tindakan. |
| **Rekap Harian** | Diperbarui setiap nota disimpan: jumlah nota, pendapatan, tindakan, obat, diskon, dan pendapatan per cara bayar. Kalau ada data yang diedit manual, admin bisa klik **Pengaturan → Hitung ulang rekap harian**. |
| **Ringkasan** (template) | Pendapatan hari ini, bulan ini, per cara bayar, dan per bulan, dihitung dengan rumus dari Rekap Harian. Aplikasi tidak menyentuh lembar ini. |
| **Petunjuk** (template) | Lembar mana yang boleh diedit dan mana yang diisi aplikasi. |
| **Log** | Dibuat otomatis: waktu, aksi (Ubah/Hapus), nomor nota, isi sebelum dan sesudah. Bukti kalau ada nota yang dikoreksi. |
| **Aset** | Dibuat otomatis: logo dan tanda tangan kwitansi. Ubah lewat Pengaturan, jangan di sheet. |
| **Menu** | Daftar obat dan tindakan. Ubah lewat tab **Obat & Tindakan** di aplikasi, bukan langsung di sheet. Lembar Menu lama yang formatnya berbeda diganti nama menjadi "Menu lama …", tidak dihapus. |

Harga selalu dihitung ulang di server dari lembar Menu, jadi harga tidak bisa diubah dari browser. Nomor nota berurutan per hari (`MM-261223-001`, `-002`, …) dan tidak bisa kembar.

## Hak akses

| | Kasir | Admin |
|---|---|---|
| Dashboard, kasir, rekap, cetak ulang, ekspor CSV | ✓ | ✓ |
| Kirim kwitansi ke WA pasien, isi tanggal transaksi | ✓ | ✓ |
| Ubah dan hapus nota | | ✓ |
| Logo, tanda tangan, kontak di kwitansi | | ✓ |
| Ubah obat, tindakan, dan harga | | ✓ |
| Pengaturan klinik, ukuran kertas, ganti PIN | | ✓ |
| Buka spreadsheet, hitung ulang rekap | | ✓ |

Lupa PIN admin: di editor Apps Script buka **Setelan proyek → Properti skrip**, hapus `PIN_ADMIN`, `PIN_KASIR`, dan `PIN_SALT`, lalu buka aplikasi dan buat PIN baru. Data transaksi tidak ikut terhapus.

## Uji lokal (untuk pengembang)

```bash
node dev/gas-dev.js src 8810      # menjalankan proyek dengan tiruan layanan Google
python3 dev/e2e.py                # uji alur lengkap di Chrome (perlu Playwright)
python3 dev/e2e_revisi.py         # uji tanggal, kirim WA, ubah/hapus nota, logo & tanda tangan, dua perangkat
python3 dev/shots.py              # foto layar untuk README (jalankan setelah server lokal hidup)
python3 dev/make_template.py template/mila-medika-database.xlsx   # buat ulang template dari src/DefaultMenu.gs
node dev/build-demo.js            # buat ulang demo docs/index.html setelah mengubah src/
```

Uji mencakup: pembuatan PIN, login admin dan kasir, simpan nota dengan harga dari server, nota kembar ditolak, internet putus lalu tersambung lagi, rekap harian, dashboard, daftar nota, ekspor CSV, ubah harga menu, sesi kedaluwarsa, data lama 6 kolom, dan teks berbahaya di nama pasien yang tampil sebagai teks biasa.

## Demo di domain sendiri

GitHub Pages menyajikan folder `docs/` dengan domain `medika.kadaferhidup.my.id` (file `docs/CNAME`).

1. Di DNS domain (DomaiNesia): tambah record **CNAME**, nama `medika`, nilai `kadaferhidup.github.io`.
2. Di GitHub: **Settings → Pages → Source: Deploy from a branch → main / docs**, isi *Custom domain* `medika.kadaferhidup.my.id`, lalu centang **Enforce HTTPS** setelah sertifikatnya siap.

Setiap kali `src/` berubah, jalankan `node dev/build-demo.js` dan commit `docs/index.html`.
