"""Membuat template spreadsheet Mila Medika (database aplikasi kasir)."""
import json, os, re, subprocess, sys
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.worksheet.datavalidation import DataValidation

# Pemakaian: python3 dev/make_template.py template/mila-medika-database.xlsx
OUT = sys.argv[1]
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# Menu awal diambil dari src/DefaultMenu.gs supaya template dan aplikasi selalu sama.
MENU = json.loads(subprocess.check_output(["node", "-e",
    "const fs=require('fs');eval(fs.readFileSync(process.argv[1],'utf8').replace('const DEFAULT_MENU','globalThis.DEFAULT_MENU'));console.log(JSON.stringify(DEFAULT_MENU))",
    os.path.join(ROOT, "src", "DefaultMenu.gs")]))

F = "Arial"
HEAD = Font(name=F, bold=True, color="FFFFFF")
HEAD_FILL = PatternFill("solid", fgColor="1F2633")
BODY = Font(name=F)
INPUT_FILL = PatternFill("solid", fgColor="FFF59D")
RP = '"Rp"#,##0;-"Rp"#,##0;"-"'
DT = "dd/mm/yyyy hh:mm"
thin = Side(style="thin", color="D9D9DE")

TX = ["Nota", "Tanggal", "Pasien", "Item", "Total", "Catatan", "No RM/HP", "Subtotal", "Diskon", "Metode", "Dibayar", "Kembalian", "Petugas", "Ref", "Diubah"]
DETAIL = ["Nota", "Tanggal", "Item", "Satuan", "Kategori", "Harga", "Qty", "Subtotal"]
DAILY = ["Tanggal", "Transaksi", "Pendapatan", "Tindakan", "Obat", "Diskon", "Tunai", "QRIS", "Transfer", "Debit"]
MENUH = ["ID", "Nama", "Satuan", "Kategori", "Harga", "Aktif"]

wb = Workbook()

def header(ws, cols, widths):
    for i, (h, w) in enumerate(zip(cols, widths), 1):
        c = ws.cell(1, i, h)
        c.font, c.fill = HEAD, HEAD_FILL
        c.alignment = Alignment(vertical="center")
        ws.column_dimensions[c.column_letter].width = w
    ws.freeze_panes = "A2"
    ws.row_dimensions[1].height = 22

def fmt_cols(ws, letters, nf, rows=2000):
    for L in letters:
        for r in range(2, rows + 2):
            ws[f"{L}{r}"].number_format = nf

# ---------- Petunjuk ----------
p = wb.active
p.title = "Petunjuk"
p.column_dimensions["A"].width = 26
p.column_dimensions["B"].width = 92
lines = [
    ("Mila Medika: database kasir", None),
    ("", None),
    ("Cara pakai", "Spreadsheet ini adalah database aplikasi kasir Mila Medika. Pasang kodenya lewat Ekstensi → Apps Script (lihat README di repo KADAFERHIDUP/medika)."),
    ("Diisi otomatis", "Transaksi, Detail, dan Rekap Harian diisi oleh aplikasi setiap nota disimpan. Jangan diisi atau diurutkan manual."),
    ("Boleh diedit", "Lembar Menu: kolom Nama, Satuan, Kategori, Harga, dan Aktif (sel kuning). Lebih aman lewat tab Obat & Tindakan di aplikasi."),
    ("Jangan diubah", "Nama lembar dan baris judul (baris 1). Aplikasi mencari lembar dan kolom berdasarkan nama persisnya."),
    ("Kolom Aktif", "TRUE = muncul di kasir, FALSE = disembunyikan. Nota lama yang memakai item itu tetap tersimpan."),
    ("Kategori", "Hanya Tindakan atau Obat. Dipakai untuk memisahkan pendapatan di rekap."),
    ("ID menu", "Kode unik tiap item (contoh t1, o1b). Item baru dari aplikasi mendapat ID otomatis. Jangan pakai ID yang sama dua kali."),
    ("Ringkasan", "Angka di lembar Ringkasan dihitung dengan rumus dari Rekap Harian, jadi ikut berubah sendiri."),
    ("Ubah nota", "Admin mengubah atau menghapus nota lewat Rekap → Daftar nota → Ubah. Setiap perubahan tercatat di lembar Log (dibuat otomatis)."),
    ("Logo & tanda tangan", "Disimpan aplikasi di lembar Aset (dibuat otomatis). Ganti lewat Pengaturan, jangan diedit di sheet."),
    ("Setelah edit manual", "Kalau baris Transaksi atau Detail diubah tangan, buka aplikasi → Pengaturan → Hitung ulang rekap harian."),
    ("", None),
    ("Contoh baris Transaksi", "MM-261223-001 | 23/12/2026 09:08 | Ibu Siti | Sendo (1 papan) x2, Kacamata baca (item lain) x1 | 425000 | tetes 3x1 | 0812-3456-7890 | 435000 | 10000 | Tunai | 450000 | 25000 | kasir | r9f…"),
    ("Contoh baris Rekap Harian", "2026-12-23 | 2 | 575000 | 300000 | 285000 | 10000 | 575000 | 0 | 0 | 0"),
    ("", None),
    ("Sumber harga awal", "76 obat dan tindakan diambil dari daftar harga versi lama aplikasi Mila Medika. Periksa dan sesuaikan sebelum dipakai."),
]
for r, (a, b) in enumerate(lines, 1):
    ca = p.cell(r, 1, a)
    ca.font = Font(name=F, bold=True, size=16 if r == 1 else 10)
    if b:
        cb = p.cell(r, 2, b)
        cb.font = BODY
        cb.alignment = Alignment(wrap_text=True, vertical="top")
        ca.alignment = Alignment(vertical="top")
p["A5"].fill = INPUT_FILL

# ---------- Ringkasan ----------
s = wb.create_sheet("Ringkasan")
s.column_dimensions["A"].width = 30
for L in "BCDEFGH":
    s.column_dimensions[L].width = 16
RH = "'Rekap Harian'!"
s["A1"] = "Ringkasan pendapatan"; s["A1"].font = Font(name=F, bold=True, size=16)
s["A2"] = "Dihitung dari lembar Rekap Harian. Tidak perlu diisi."; s["A2"].font = Font(name=F, italic=True, color="666666")
s["A4"] = "Hari ini"; s["B4"] = '=TEXT(TODAY(),"yyyy-mm-dd")'
s["A5"] = "Bulan ini"; s["B5"] = '=TEXT(TODAY(),"yyyy-mm")'
rng = lambda col: f"{RH}${col}$2:${col}$5000"
today = f'({rng("A")}=$B$4)'
month = f'(LEFT({rng("A")},7)=$B$5)'
rows = [
    ("Pendapatan hari ini", f"=SUMPRODUCT({today}*{rng('C')})"),
    ("Nota hari ini", f"=SUMPRODUCT({today}*{rng('B')})"),
    ("Pendapatan bulan ini", f"=SUMPRODUCT({month}*{rng('C')})"),
    ("Nota bulan ini", f"=SUMPRODUCT({month}*{rng('B')})"),
    ("Rata-rata per nota (bulan ini)", "=IFERROR(B9/B10,0)"),
    ("Tindakan bulan ini", f"=SUMPRODUCT({month}*{rng('D')})"),
    ("Obat bulan ini", f"=SUMPRODUCT({month}*{rng('E')})"),
    ("Diskon bulan ini", f"=SUMPRODUCT({month}*{rng('F')})"),
    ("Pendapatan sepanjang waktu", f"=SUM({rng('C')})"),
]
for i, (lab, f) in enumerate(rows, 7):
    s.cell(i, 1, lab).font = BODY
    c = s.cell(i, 2, f); c.font = Font(name=F, bold=True)
    c.number_format = "#,##0" if lab.startswith("Nota") else RP
for c in ("B4", "B5"):
    s[c].font = BODY; s[c].alignment = Alignment(horizontal="right")

s["A18"] = "Cara bayar bulan ini"; s["A18"].font = Font(name=F, bold=True)
for i, (m, col) in enumerate([("Tunai", "G"), ("QRIS", "H"), ("Transfer", "I"), ("Debit", "J")], 19):
    s.cell(i, 1, m).font = BODY
    c = s.cell(i, 2, f"=SUMPRODUCT({month}*{rng(col)})"); c.number_format = RP; c.font = BODY
    c2 = s.cell(i, 3, f"=IFERROR(B{i}/$B$9,0)"); c2.number_format = "0.0%;-0.0%;-"; c2.font = BODY

s["A25"] = "Per bulan, tahun ini"; s["A25"].font = Font(name=F, bold=True)
for j, h in enumerate(["Bulan", "Nota", "Pendapatan", "Tindakan", "Obat", "Diskon"], 1):
    c = s.cell(26, j, h); c.font, c.fill = HEAD, HEAD_FILL
bulan = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"]
for k, nama in enumerate(bulan, 1):
    r = 26 + k
    s.cell(r, 1, nama).font = BODY
    key = f'(LEFT({rng("A")},7)=YEAR(TODAY())&"-"&TEXT({k},"00"))'
    for j, col in enumerate(["B", "C", "D", "E", "F"], 2):
        c = s.cell(r, j, f"=SUMPRODUCT({key}*{rng(col)})")
        c.number_format = "#,##0" if col == "B" else RP
        c.font = BODY
r = 39
s.cell(r, 1, "Total").font = Font(name=F, bold=True)
for j in range(2, 7):
    L = s.cell(r, j).column_letter
    c = s.cell(r, j, f"=SUM({L}27:{L}38)"); c.font = Font(name=F, bold=True)
    c.number_format = "#,##0" if j == 2 else RP
    c.border = Border(top=Side(style="thin", color="1F2633"))

# ---------- lembar data ----------
t = wb.create_sheet("Transaksi")
header(t, TX, [16, 17, 22, 50, 13, 24, 16, 13, 11, 10, 13, 12, 10, 28, 22])
fmt_cols(t, "B", DT); fmt_cols(t, "EHIKL", RP)

d = wb.create_sheet("Detail")
header(d, DETAIL, [16, 17, 30, 20, 11, 13, 7, 13])
fmt_cols(d, "B", DT); fmt_cols(d, "FH", RP)

h = wb.create_sheet("Rekap Harian")
header(h, DAILY, [13, 11, 15, 14, 14, 12, 14, 13, 13, 13])
fmt_cols(h, "CDEFGHIJ", RP, 1000)

m = wb.create_sheet("Menu")
header(m, MENUH, [8, 34, 22, 12, 13, 8])
for i, it in enumerate(MENU, 2):
    vals = [it["id"], it["nama"], it["satuan"], it["kat"], it["harga"], True]
    for j, v in enumerate(vals, 1):
        c = m.cell(i, j, v); c.font = BODY
        if j >= 2: c.fill = INPUT_FILL
        c.border = Border(bottom=thin)
    m.cell(i, 5).number_format = RP
dv = DataValidation(type="list", formula1='"Tindakan,Obat"', allow_blank=False)

m.add_data_validation(dv)
dv.add("D2:D500")
m.cell(1, 5).comment = None

wb.save(OUT)
print("ok", len(MENU), "item menu")
