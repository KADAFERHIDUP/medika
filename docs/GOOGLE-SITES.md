# Masalah Google Sites: transaksi tidak tersimpan

Laporan dari Pak Adar (Mila Medika):

> "Kalau website pakai Google Sites, kenapa nggak bisa ke-save transaksinya ya?"

Dokumen ini menjelaskan penyebabnya, cara memastikannya, dan bagaimana versi baru menyelesaikannya.

## Gejala

- Di laptop (file HTML dibuka langsung), transaksi kadang masuk ke spreadsheet.
- Setelah halaman yang sama ditempel ke Google Sites, kasir menekan **Simpan**, layar menampilkan "tersimpan", tetapi **tidak ada baris baru** di lembar Transaksi.
- Nota yang katanya "menunggu dikirim" hilang setelah halaman dimuat ulang.

## Penyebab

Versi lama adalah halaman HTML statis yang mengirim data ke URL Apps Script (`script.google.com/.../exec`) dengan `fetch`, lalu menyimpan cadangan di `localStorage`.

```
Browser kasir
 └─ Google Sites (sites.google.com)
     └─ iframe tempelan yang dikurung (googleusercontent.com, sandbox)
         └─ fetch(no-cors) ──X──▶ script.google.com/macros/s/.../exec
```

1. **Iframe yang dikurung.** Google Sites menjalankan HTML tempelan di domain lain (`*.googleusercontent.com`) di dalam iframe sandbox. Permintaan dari sana ke `script.google.com` melewati pengalihan login Google dan cookie pihak ketiga. Browser modern (Chrome, Safari) memblokir cookie pihak ketiga, jadi permintaannya berhenti di halaman login, bukan sampai ke kode yang menulis ke sheet.
2. **`mode: "no-cors"` membutakan aplikasi.** Dengan mode ini, browser mengizinkan permintaan dikirim tetapi melarang halaman membaca balasannya. Sukses dan gagal terlihat sama. Kode lama menganggap tidak ada error = tersimpan, sehingga kasir selalu melihat "tersimpan".
3. **`localStorage` di iframe pihak ketiga** dipartisi atau dihapus oleh browser. Antrean nota yang gagal ikut hilang.
4. **Deployment Apps Script.** Setiap perubahan kode butuh *Deploy → versi baru*, dan aksesnya harus *Siapa saja*. Kalau aksesnya *Hanya saya* atau *Siapa saja yang punya akun Google*, permintaan dari Sites selalu dibelokkan ke login.

Jadi masalahnya bukan di spreadsheet, tetapi di **cara halaman berbicara dengan server** ketika dibungkus Google Sites.

## Cara memastikan (versi lama)

1. Buka halaman Google Sites → klik kanan → **Inspect** → tab **Network**.
2. Tekan **Simpan** di aplikasi.
3. Permintaan ke `script.google.com` tampil sebagai `(opaque)` atau status `0`/`302` ke `accounts.google.com`. Tidak ada baris baru di sheet, tetapi aplikasi tetap bilang "tersimpan".

## Solusi di versi baru

Halaman kasir **tidak lagi berupa HTML terpisah**. Halaman disajikan oleh Apps Script itu sendiri (HtmlService), lalu Google Sites hanya menempelkan URL `/exec`-nya.

```
Browser kasir
 └─ Google Sites
     └─ iframe: script.google.com/.../exec   ← halaman dari Apps Script sendiri
         └─ google.script.run.api(...) ──▶ Code.gs ──▶ Spreadsheet
```

| Masalah lama | Versi baru |
|---|---|
| `fetch` lintas domain dari iframe sandbox | `google.script.run`: jalur resmi Google dari halaman Apps Script ke kodenya sendiri, tanpa CORS dan tanpa cookie pihak ketiga |
| Balasan tidak bisa dibaca (`no-cors`) | Setiap simpan mengembalikan nomor nota atau pesan error yang jelas. Tanpa nomor nota, layar tidak menulis "tersimpan" |
| Iframe Sites menolak ditempel | `doGet` memasang `setXFrameOptionsMode(ALLOWALL)` agar boleh ditempel di Sites |
| Antrean hilang di `localStorage` | Antrean nota gagal disimpan di memori tab dan `sessionStorage` (kalau diizinkan), dicoba ulang otomatis saat online, dan tombol keluar memperingatkan kalau masih ada nota tertunda |
| Nota bisa tercatat dua kali saat dicoba ulang | Setiap nota membawa kode unik (`Ref`). Server menolak kode yang sudah pernah disimpan |
| Cetak diblokir di dalam Sites | Kwitansi dibuka di tab baru (link sekali pakai, berlaku 10 menit), di luar iframe |

## Langkah menempel di Google Sites

1. Pasang aplikasinya dulu (README → *Cara pasang*) dan salin URL yang berakhiran `/exec`.
2. Di Google Sites: **Sisipkan → Sematkan → Menurut URL** → tempel URL `/exec` → **Seluruh halaman** → **Sisipkan**.
3. Tarik kotaknya sampai memenuhi halaman, lalu **Publikasikan**.
4. Buka situs yang sudah dipublikasikan, masukkan PIN kasir, simpan satu nota percobaan, dan pastikan barisnya muncul di lembar **Transaksi** dan **Rekap Harian**.

Jangan pakai **Sematkan → Kode sematan** dengan menempel isi `Index.html`. Itu mengulang masalah lama karena halaman kembali dikurung di domain lain.

## Kalau masih gagal

| Yang terlihat | Penyebab | Perbaikan |
|---|---|---|
| Kotak di Sites kosong atau "script.google.com menolak tersambung" | Deployment lama tanpa `ALLOWALL`, atau URL yang ditempel adalah URL editor (`/edit`) | Pakai URL `/exec` dari deployment terbaru |
| Diminta login Google | Akses deployment bukan *Siapa saja* | Terapkan → Kelola deployment → ubah akses ke *Siapa saja* |
| Perubahan kode tidak muncul | URL masih menunjuk versi lama | Kelola deployment → pensil → *Versi baru* → Terapkan (URL tetap sama) |
| "PIN salah" terus | Salah PIN, atau terkunci 5 menit setelah 10 kali salah | Tunggu 5 menit, atau reset PIN (README → *Hak akses*) |
| Kwitansi tidak terbuka | Browser memblokir tab baru | Izinkan pop-up untuk situs Google Sites tersebut |
