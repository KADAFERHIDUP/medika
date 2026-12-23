/**
 * Mila Medika — Kasir, Kwitansi, dan Rekap
 * Backend Google Apps Script. Aplikasi web dilayani langsung oleh Apps Script (HtmlService),
 * jadi bisa dibuka lewat alamat /exec atau disematkan di Google Sites, dan setiap transaksi
 * ditulis langsung ke spreadsheet tanpa fetch lintas domain.
 *
 * Lembar yang dikelola otomatis:
 *   Transaksi     satu baris per nota (6 kolom pertama sama dengan versi lama)
 *   Detail        satu baris per item di setiap nota, untuk rekap per obat/tindakan
 *   Rekap Harian  satu baris per tanggal, diperbarui setiap ada transaksi
 *   Menu          daftar obat dan tindakan beserta harga
 *
 * Semua fungsi yang namanya diakhiri garis bawah (_) bersifat privat: tidak bisa dipanggil
 * dari browser. Yang bisa dipanggil hanya doGet, include, setupPins, login, dan api.
 */

const APP = {
  sheets: {
    tx: "Transaksi",
    detail: "Detail",
    daily: "Rekap Harian",
    menu: "Menu",
  },
  txHeader: ["Nota", "Tanggal", "Pasien", "Item", "Total", "Catatan", "No RM/HP", "Subtotal", "Diskon", "Metode", "Dibayar", "Kembalian", "Petugas", "Ref"],
  detailHeader: ["Nota", "Tanggal", "Item", "Satuan", "Kategori", "Harga", "Qty", "Subtotal"],
  dailyHeader: ["Tanggal", "Transaksi", "Pendapatan", "Tindakan", "Obat", "Diskon", "Tunai", "QRIS", "Transfer", "Debit"],
  menuHeader: ["ID", "Nama", "Satuan", "Kategori", "Harga", "Aktif"],
  metode: ["Tunai", "QRIS", "Transfer", "Debit"],
  sessionSeconds: 6 * 60 * 60,
  defaults: { nama: "Mila Medika", alamat: "Bireuen, Aceh", kontak: "", paper: "80", printMode: "tab", footer: "Terima kasih atas kunjungan Anda. Semoga lekas sembuh." },
};

// ======================= halaman =======================

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.view === "print") return printPage_(p.code);
  const t = HtmlService.createTemplateFromFile("Index");
  t.settings = settings_();
  return t.evaluate()
    .setTitle(settings_().nama + " · Kasir & Rekap")
    .addMetaTag("viewport", "width=device-width, initial-scale=1")
    // Wajib agar bisa disematkan di Google Sites. Tanpa ini halaman ditolak di dalam iframe.
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function include(name) {
  if (["Styles", "App"].indexOf(name) < 0) throw new Error("Tidak dikenal");
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}

// ======================= PIN & sesi =======================

/** Dipanggil sekali saat aplikasi pertama kali dibuka: membuat PIN admin dan PIN kasir. */
function setupPins(adminPin, kasirPin) {
  return guard_(function () {
    const props = PropertiesService.getScriptProperties();
    const lock = LockService.getScriptLock();
    lock.waitLock(15000);
    try {
      if (props.getProperty("PIN_ADMIN")) throw err_("ALREADY_SETUP", "PIN sudah dibuat. Masuk dengan PIN admin.");
      validPin_(adminPin);
      validPin_(kasirPin);
      if (adminPin === kasirPin) throw err_("BAD_PIN", "PIN admin dan PIN kasir harus berbeda.");
      props.setProperty("PIN_SALT", Utilities.getUuid());
      props.setProperty("PIN_ADMIN", hashPin_(adminPin));
      props.setProperty("PIN_KASIR", hashPin_(kasirPin));
    } finally {
      lock.releaseLock();
    }
    ensureSheets_();
    return newSession_("admin");
  });
}

function login(pin) {
  return guard_(function () {
    const props = PropertiesService.getScriptProperties();
    if (!props.getProperty("PIN_ADMIN")) return { setup: true };
    const cache = CacheService.getScriptCache();
    const fails = Number(cache.get("login_fails") || 0);
    if (fails >= 10) throw err_("LOCKED", "Terlalu banyak PIN salah. Coba lagi 5 menit lagi.");
    const h = hashPin_(String(pin || ""));
    let role = null;
    if (h === props.getProperty("PIN_ADMIN")) role = "admin";
    else if (h === props.getProperty("PIN_KASIR")) role = "kasir";
    if (!role) {
      cache.put("login_fails", String(fails + 1), 300);
      throw err_("BAD_PIN", "PIN salah.");
    }
    ensureSheets_();
    return newSession_(role);
  });
}

function validPin_(pin) {
  if (!/^\d{4,8}$/.test(String(pin || ""))) throw err_("BAD_PIN", "PIN harus 4 sampai 8 angka.");
}

function hashPin_(pin) {
  const salt = PropertiesService.getScriptProperties().getProperty("PIN_SALT") || "";
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + ":" + pin, Utilities.Charset.UTF_8);
  return Utilities.base64Encode(bytes);
}

function newSession_(role) {
  const token = Utilities.getUuid() + Utilities.getUuid().slice(0, 8);
  CacheService.getScriptCache().put("s_" + token, role, APP.sessionSeconds);
  return { token: token, role: role, settings: settings_() };
}

function sessionRole_(token) {
  if (typeof token !== "string" || token.length < 30) throw err_("SESSION", "Sesi berakhir. Masuk lagi.");
  const cache = CacheService.getScriptCache();
  const role = cache.get("s_" + token);
  if (!role) throw err_("SESSION", "Sesi berakhir. Masuk lagi.");
  cache.put("s_" + token, role, APP.sessionSeconds); // perpanjang selama dipakai
  return role;
}

// ======================= API tunggal =======================

/**
 * Satu pintu untuk semua aksi dari browser. Setiap aksi memeriksa sesi dan peran.
 * Kasir: bootstrap, saveTx, list, report, printLink.  Admin: semua, ditambah menu dan pengaturan.
 */
function api(token, action, payload) {
  return guard_(function () {
    const role = sessionRole_(token);
    const admin = role === "admin";
    const p = payload || {};
    switch (action) {
      case "bootstrap": return { role: role, settings: settings_(), menu: readMenu_(true), dashboard: dashboard_() };
      case "dashboard": return dashboard_();
      case "saveTx": return saveTx_(p, role);
      case "list": return listTx_(p);
      case "report": return report_(p);
      case "printLink": return printLink_(p.nota);
      case "menu": return readMenu_(!admin);
      case "logout": CacheService.getScriptCache().remove("s_" + token); return { ok: true };
    }
    if (!admin) throw err_("FORBIDDEN", "Hanya admin yang boleh melakukan ini.");
    switch (action) {
      case "saveMenuItem": return saveMenuItem_(p);
      case "deleteMenuItem": return deleteMenuItem_(p.id);
      case "saveSettings": return saveSettings_(p);
      case "changePin": return changePin_(p);
      case "rebuildDaily": return rebuildDaily_();
      case "sheetUrl": return { url: SpreadsheetApp.getActiveSpreadsheet().getUrl() };
    }
    throw err_("UNKNOWN", "Aksi tidak dikenal.");
  });
}

// ======================= utilitas =======================

function guard_(fn) {
  try {
    return { ok: true, data: fn() };
  } catch (e) {
    if (e && e.code) return { ok: false, code: e.code, message: e.message };
    console.error(e && e.stack || e);
    return { ok: false, code: "SERVER", message: "Terjadi kesalahan di server: " + (e && e.message || e) };
  }
}

function err_(code, message) {
  const e = new Error(message);
  e.code = code;
  return e;
}

function tz_() {
  return Session.getScriptTimeZone() || "Asia/Jakarta";
}

function ymd_(d) {
  return Utilities.formatDate(d, tz_(), "yyyy-MM-dd");
}

/** Teks yang diawali = + - @ dijalankan Sheets sebagai rumus; simpan sebagai teks biasa. */
function text_(v, max) {
  let s = String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max || 200);
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return s;
}

function plain_(v) {
  return String(v == null ? "" : v).replace(/^'(?=[=+\-@])/, "");
}

function money_(v) {
  const n = Math.round(Number(v));
  return isFinite(n) && n >= 0 && n <= 1e10 ? n : 0;
}

/** Tanggal dari sel: objek Date, teks ISO, atau teks lama "23/12/2026, 07.53.00". */
function toDate_(v) {
  if (v instanceof Date) return v;
  const s = String(v || "");
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ ,]+(\d{1,2})[.:](\d{2})(?:[.:](\d{2}))?)?/);
  if (m) return new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

function sheet_(name, header) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight("bold");
    sh.setFrozenRows(1);
    return sh;
  }
  // Lembar lama (misalnya Transaksi 6 kolom): lengkapi judul kolom yang belum ada, data lama tidak disentuh.
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight("bold");
    sh.setFrozenRows(1);
  } else {
    const cur = sh.getRange(1, 1, 1, header.length).getValues()[0];
    let changed = false;
    for (let i = 0; i < header.length; i++) {
      if (cur[i] === "" || cur[i] == null) { cur[i] = header[i]; changed = true; }
    }
    if (changed) sh.getRange(1, 1, 1, header.length).setValues([cur]).setFontWeight("bold");
  }
  return sh;
}

function ensureSheets_() {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty("SHEETS_READY") === "3") return;
  sheet_(APP.sheets.tx, APP.txHeader);
  sheet_(APP.sheets.detail, APP.detailHeader);
  sheet_(APP.sheets.daily, APP.dailyHeader);
  ensureMenu_();
  props.setProperty("SHEETS_READY", "3");
}

// ======================= pengaturan =======================

function settings_() {
  let s = {};
  try { s = JSON.parse(PropertiesService.getScriptProperties().getProperty("SETTINGS") || "{}"); } catch (e) { s = {}; }
  const out = {};
  Object.keys(APP.defaults).forEach(function (k) { out[k] = s[k] != null ? s[k] : APP.defaults[k]; });
  return out;
}

function saveSettings_(p) {
  const s = {
    nama: String(p.nama || "").trim().slice(0, 80) || APP.defaults.nama,
    alamat: String(p.alamat || "").trim().slice(0, 160),
    kontak: String(p.kontak || "").trim().slice(0, 60),
    paper: ["58", "80", "A5", "A4"].indexOf(p.paper) >= 0 ? p.paper : "80",
    printMode: p.printMode === "direct" ? "direct" : "tab",
    footer: String(p.footer || "").trim().slice(0, 160),
  };
  PropertiesService.getScriptProperties().setProperty("SETTINGS", JSON.stringify(s));
  return s;
}

function changePin_(p) {
  const props = PropertiesService.getScriptProperties();
  if (hashPin_(String(p.current || "")) !== props.getProperty("PIN_ADMIN")) throw err_("BAD_PIN", "PIN admin saat ini salah.");
  const next = {};
  if (p.admin) { validPin_(p.admin); next.PIN_ADMIN = hashPin_(p.admin); }
  if (p.kasir) { validPin_(p.kasir); next.PIN_KASIR = hashPin_(p.kasir); }
  const admin = next.PIN_ADMIN || props.getProperty("PIN_ADMIN");
  const kasir = next.PIN_KASIR || props.getProperty("PIN_KASIR");
  if (admin === kasir) throw err_("BAD_PIN", "PIN admin dan PIN kasir harus berbeda.");
  Object.keys(next).forEach(function (k) { props.setProperty(k, next[k]); });
  return { changed: Object.keys(next).length };
}

// ======================= menu =======================

function ensureMenu_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(APP.sheets.menu);
  if (sh && sh.getLastRow() > 0) {
    const head = sh.getRange(1, 1, 1, APP.menuHeader.length).getValues()[0].map(String);
    if (head.join("|") === APP.menuHeader.join("|")) return sh;
    // Lembar Menu lama dengan format lain: simpan dengan nama baru, jangan ditimpa.
    sh.setName("Menu lama " + Utilities.formatDate(new Date(), tz_(), "yyyy-MM-dd HHmm"));
    sh = null;
  }
  sh = sheet_(APP.sheets.menu, APP.menuHeader);
  const rows = DEFAULT_MENU.map(function (m) { return [m.id, m.nama, m.satuan, m.kat, m.harga, true]; });
  sh.getRange(2, 1, rows.length, APP.menuHeader.length).setValues(rows);
  return sh;
}

function readMenu_(activeOnly) {
  const sh = ensureMenu_();
  if (sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, APP.menuHeader.length).getValues()
    .filter(function (r) { return r[0] !== "" && r[1] !== ""; })
    .map(function (r) {
      return { id: String(r[0]), nama: plain_(r[1]), satuan: plain_(r[2]) || "-", kat: r[3] === "Tindakan" ? "Tindakan" : "Obat", harga: money_(r[4]), aktif: r[5] !== false && String(r[5]).toUpperCase() !== "FALSE" };
    })
    .filter(function (m) { return !activeOnly || m.aktif; });
}

function saveMenuItem_(p) {
  const nama = String(p.nama || "").trim();
  const harga = money_(p.harga);
  if (!nama) throw err_("BAD_MENU", "Nama item wajib diisi.");
  if (harga <= 0) throw err_("BAD_MENU", "Harga harus lebih dari 0.");
  const row = [null, text_(nama, 100), text_(p.satuan || "-", 60), p.kat === "Tindakan" ? "Tindakan" : "Obat", harga, p.aktif !== false && p.aktif !== "false"];
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const sh = ensureMenu_();
    if (p.id) {
      const hit = sh.getRange("A:A").createTextFinder(String(p.id)).matchEntireCell(true).findNext();
      if (!hit || hit.getRow() < 2) throw err_("NOT_FOUND", "Item menu tidak ditemukan.");
      row[0] = String(p.id);
      // Tanpa nilai Aktif dari aplikasi, pertahankan nilai di sheet (item yang disembunyikan tetap tersembunyi).
      if (p.aktif === undefined) row[5] = sh.getRange(hit.getRow(), 6).getValues()[0][0] !== false && String(sh.getRange(hit.getRow(), 6).getValues()[0][0]).toUpperCase() !== "FALSE";
      sh.getRange(hit.getRow(), 1, 1, row.length).setValues([row]);
    } else {
      row[0] = "m" + new Date().getTime().toString(36) + Math.floor(Math.random() * 1296).toString(36);
      sh.appendRow(row);
    }
    return readMenu_(false);
  } finally {
    lock.releaseLock();
  }
}

function deleteMenuItem_(id) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const sh = ensureMenu_();
    const hit = sh.getRange("A:A").createTextFinder(String(id || "")).matchEntireCell(true).findNext();
    if (!hit || hit.getRow() < 2) throw err_("NOT_FOUND", "Item menu tidak ditemukan.");
    sh.deleteRow(hit.getRow());
    return readMenu_(false);
  } finally {
    lock.releaseLock();
  }
}

// ======================= transaksi =======================

/**
 * Simpan satu nota. Harga item menu diambil dari lembar Menu di server, bukan dari browser,
 * jadi harga tidak bisa diubah dari sisi kasir. Item lain (di luar menu) memakai harga yang diketik.
 * Pengiriman ulang dengan ref yang sama mengembalikan nota yang sudah ada (tidak tercatat dua kali).
 */
function saveTx_(p, role) {
  const ref = String(p.ref || "");
  if (!/^[A-Za-z0-9-]{8,64}$/.test(ref)) throw err_("BAD_TX", "Referensi transaksi tidak valid.");
  const lines = Array.isArray(p.items) ? p.items : [];
  if (!lines.length) throw err_("BAD_TX", "Kwitansi masih kosong.");
  if (lines.length > 60) throw err_("BAD_TX", "Item terlalu banyak dalam satu nota.");

  const menu = {};
  readMenu_(false).forEach(function (m) { menu[m.id] = m; });
  const items = lines.map(function (l) {
    const qty = Math.floor(Number(l.qty));
    if (!(qty >= 1 && qty <= 999)) throw err_("BAD_TX", "Jumlah item harus 1 sampai 999.");
    if (l.id) {
      const m = menu[String(l.id)];
      if (!m) throw err_("STALE_MENU", "Ada item yang sudah dihapus dari menu. Muat ulang halaman.");
      return { nama: m.nama, satuan: m.satuan, kat: m.kat, harga: m.harga, qty: qty };
    }
    const harga = money_(l.harga);
    const nama = String(l.nama || "").trim();
    if (!nama || harga <= 0) throw err_("BAD_TX", "Item lain harus punya nama dan harga.");
    return { nama: nama.slice(0, 100), satuan: "item lain", kat: l.kat === "Tindakan" ? "Tindakan" : "Obat", harga: harga, qty: qty };
  });

  const subtotal = items.reduce(function (s, i) { return s + i.harga * i.qty; }, 0);
  const diskon = Math.min(money_(p.diskon), subtotal);
  const total = subtotal - diskon;
  const metode = APP.metode.indexOf(p.metode) >= 0 ? p.metode : "Tunai";
  const dibayar = metode === "Tunai" ? money_(p.dibayar) || total : total;
  if (metode === "Tunai" && dibayar < total) throw err_("UNDERPAID", "Uang diterima kurang dari total.");
  const kembalian = dibayar - total;

  const cache = CacheService.getScriptCache();
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const done = cache.get("ref_" + ref);
    if (done) return JSON.parse(done);
    const shTx = sheet_(APP.sheets.tx, APP.txHeader);
    if (shTx.getLastRow() > 1) {
      const hit = shTx.getRange(1, 14, shTx.getLastRow(), 1).createTextFinder(ref).matchEntireCell(true).findNext();
      if (hit) {
        // Nota ini sudah tersimpan (cache sudah kedaluwarsa): kembalikan rincian lengkapnya supaya kwitansi tetap bisa dicetak.
        const notaLama = String(shTx.getRange(hit.getRow(), 1).getValues()[0][0]);
        const lama = receiptData_(notaLama) || { nota: notaLama, items: [] };
        lama.duplicate = true;
        return lama;
      }
    }
    const now = new Date();
    const nota = nextNota_(now);
    const itemText = items.map(function (i) { return i.nama + " (" + i.satuan + ") x" + i.qty; }).join(", ");
    shTx.appendRow([nota, now, text_(p.pasien || "Pasien Umum", 100), text_(itemText, 1500), total, text_(p.catatan, 300),
      text_(p.hp, 40), subtotal, diskon, metode, dibayar, kembalian, role, ref]);
    const shD = sheet_(APP.sheets.detail, APP.detailHeader);
    const detailRows = items.map(function (i) { return [nota, now, text_(i.nama, 100), text_(i.satuan, 60), i.kat, i.harga, i.qty, i.harga * i.qty]; });
    shD.getRange(shD.getLastRow() + 1, 1, detailRows.length, APP.detailHeader.length).setValues(detailRows);
    upsertDaily_(now, items, total, diskon, metode);
    const result = {
      nota: nota, waktu: now.toISOString(), pasien: plain_(text_(p.pasien || "Pasien Umum", 100)), hp: String(p.hp || "").slice(0, 40),
      catatan: String(p.catatan || "").slice(0, 300), items: items, subtotal: subtotal, diskon: diskon, total: total,
      metode: metode, dibayar: dibayar, kembalian: kembalian, duplicate: false,
    };
    cache.put("ref_" + ref, JSON.stringify(result), 21600);
    cache.put("nota_" + nota, JSON.stringify(result), 21600);
    return result;
  } finally {
    lock.releaseLock();
  }
}

/** Nomor nota berurutan per hari: MM-261223-001, MM-261223-002, ... */
function nextNota_(now) {
  const props = PropertiesService.getScriptProperties();
  const day = Utilities.formatDate(now, tz_(), "yyMMdd");
  const key = "SEQ_" + day;
  const n = Number(props.getProperty(key) || 0) + 1;
  props.setProperty(key, String(n));
  // Hapus penghitung hari-hari sebelumnya supaya Script Properties tidak menumpuk.
  if (n === 1) {
    const all = props.getKeys();
    all.forEach(function (k) { if (k.indexOf("SEQ_") === 0 && k !== key) props.deleteProperty(k); });
  }
  return "MM-" + day + "-" + ("00" + n).slice(-3);
}

function upsertDaily_(now, items, total, diskon, metode) {
  const sh = sheet_(APP.sheets.daily, APP.dailyHeader);
  const key = ymd_(now);
  const tindakan = items.filter(function (i) { return i.kat === "Tindakan"; }).reduce(function (s, i) { return s + i.harga * i.qty; }, 0);
  const obat = items.filter(function (i) { return i.kat !== "Tindakan"; }).reduce(function (s, i) { return s + i.harga * i.qty; }, 0);
  const add = [1, total, tindakan, obat, diskon,
    metode === "Tunai" ? total : 0, metode === "QRIS" ? total : 0, metode === "Transfer" ? total : 0, metode === "Debit" ? total : 0];
  let rowIdx = 0;
  if (sh.getLastRow() > 1) {
    const hit = sh.getRange(1, 1, sh.getLastRow(), 1).createTextFinder(key).matchEntireCell(true).findNext();
    if (hit && hit.getRow() > 1) rowIdx = hit.getRow();
  }
  if (rowIdx) {
    const cur = sh.getRange(rowIdx, 2, 1, add.length).getValues()[0];
    sh.getRange(rowIdx, 2, 1, add.length).setValues([cur.map(function (v, i) { return (Number(v) || 0) + add[i]; })]);
  } else {
    sh.appendRow(["'" + key].concat(add));
  }
}

/** Hitung ulang seluruh Rekap Harian dari lembar Transaksi dan Detail (misalnya setelah baris diedit manual). */
function rebuildDaily_() {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const days = {};
    const cat = categoryByNota_();
    readTxRows_().forEach(function (t) {
      const k = ymd_(t.date);
      const d = days[k] || (days[k] = [0, 0, 0, 0, 0, 0, 0, 0, 0]);
      const c = cat[t.nota];
      d[0] += 1; d[1] += t.total; d[4] += t.diskon;
      if (c) { d[2] += c.Tindakan; d[3] += c.Obat; } else { d[3] += t.subtotal; }
      const mi = APP.metode.indexOf(t.metode || "Tunai");
      d[5 + (mi >= 0 ? mi : 0)] += t.total;
    });
    const sh = sheet_(APP.sheets.daily, APP.dailyHeader);
    if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, APP.dailyHeader.length).clearContent();
    const keys = Object.keys(days).sort();
    if (keys.length) sh.getRange(2, 1, keys.length, APP.dailyHeader.length).setValues(keys.map(function (k) { return ["'" + k].concat(days[k]); }));
    return { days: keys.length };
  } finally {
    lock.releaseLock();
  }
}

function readTxRows_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName(APP.sheets.tx);
  if (!sh || sh.getLastRow() < 2) return [];
  const width = Math.max(6, Math.min(sh.getLastColumn(), APP.txHeader.length));
  return sh.getRange(2, 1, sh.getLastRow() - 1, width).getValues().map(function (r) {
    const date = toDate_(r[1]);
    if (!r[0] || !date) return null;
    const total = Number(r[4]) || 0;
    return {
      nota: String(r[0]), date: date, pasien: plain_(r[2]), item: plain_(r[3]), total: total, catatan: plain_(r[5]),
      hp: plain_(r[6]), subtotal: Number(r[7]) || total, diskon: Number(r[8]) || 0, metode: String(r[9] || ""),
      dibayar: Number(r[10]) || 0, kembalian: Number(r[11]) || 0, petugas: String(r[12] || ""),
    };
  }).filter(Boolean);
}

function readDetailRows_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName(APP.sheets.detail);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, APP.detailHeader.length).getValues().map(function (r) {
    const date = toDate_(r[1]);
    if (!r[0] || !date) return null;
    return { nota: String(r[0]), date: date, nama: plain_(r[2]), satuan: plain_(r[3]), kat: r[4] === "Tindakan" ? "Tindakan" : "Obat", harga: Number(r[5]) || 0, qty: Number(r[6]) || 0, subtotal: Number(r[7]) || 0 };
  }).filter(Boolean);
}

function categoryByNota_() {
  const out = {};
  readDetailRows_().forEach(function (d) {
    const c = out[d.nota] || (out[d.nota] = { Tindakan: 0, Obat: 0 });
    c[d.kat] += d.subtotal;
  });
  return out;
}

/** Rentang tanggal [from, to] dalam zona waktu klinik; keduanya "yyyy-MM-dd". */
function range_(p) {
  const today = ymd_(new Date());
  const to = /^\d{4}-\d\d-\d\d$/.test(p.to || "") ? p.to : today;
  const from = /^\d{4}-\d\d-\d\d$/.test(p.from || "") ? p.from : to;
  return from <= to ? { from: from, to: to } : { from: to, to: from };
}

function listTx_(p) {
  const r = range_(p);
  const q = String(p.q || "").toLowerCase().trim();
  const rows = readTxRows_().filter(function (t) {
    const k = ymd_(t.date);
    if (k < r.from || k > r.to) return false;
    return !q || (t.nota + " " + t.pasien + " " + t.item + " " + t.hp).toLowerCase().indexOf(q) >= 0;
  }).sort(function (a, b) { return b.date - a.date; });
  return {
    from: r.from, to: r.to, count: rows.length,
    total: rows.reduce(function (s, t) { return s + t.total; }, 0),
    rows: rows.slice(0, 1000).map(function (t) {
      return { nota: t.nota, waktu: t.date.toISOString(), pasien: t.pasien, item: t.item, total: t.total, subtotal: t.subtotal, diskon: t.diskon, metode: t.metode, dibayar: t.dibayar, kembalian: t.kembalian, catatan: t.catatan, hp: t.hp, petugas: t.petugas };
    }),
    truncated: rows.length > 1000,
  };
}

/** Rekap untuk rentang tanggal: total, per hari, per kategori, per metode, dan item terlaris. */
function report_(p) {
  const r = range_(p);
  const inR = function (d) { const k = ymd_(d); return k >= r.from && k <= r.to; };
  const tx = readTxRows_().filter(function (t) { return inR(t.date); });
  const detail = readDetailRows_().filter(function (d) { return inR(d.date); });
  const withDetail = {};
  detail.forEach(function (d) { withDetail[d.nota] = true; });

  const days = {};
  // Semua tanggal di rentang muncul, termasuk hari tanpa transaksi.
  for (let d = new Date(r.from + "T12:00:00"), end = new Date(r.to + "T12:00:00"), guard = 0; d <= end && guard < 400; d.setDate(d.getDate() + 1), guard++) {
    days[Utilities.formatDate(d, "UTC", "yyyy-MM-dd")] = { tanggal: Utilities.formatDate(d, "UTC", "yyyy-MM-dd"), transaksi: 0, pendapatan: 0, tindakan: 0, obat: 0, diskon: 0 };
  }
  const metode = { Tunai: 0, QRIS: 0, Transfer: 0, Debit: 0 };
  let totalDiskon = 0;
  tx.forEach(function (t) {
    const day = days[ymd_(t.date)];
    if (day) { day.transaksi += 1; day.pendapatan += t.total; day.diskon += t.diskon; }
    totalDiskon += t.diskon;
    metode[APP.metode.indexOf(t.metode) >= 0 ? t.metode : "Tunai"] += t.total;
    if (!withDetail[t.nota] && day) day.obat += t.subtotal; // nota lama tanpa detail
  });
  const items = {};
  detail.forEach(function (d) {
    const day = days[ymd_(d.date)];
    if (day) day[d.kat === "Tindakan" ? "tindakan" : "obat"] += d.subtotal;
    const k = d.kat + "|" + d.nama + "|" + d.satuan;
    const it = items[k] || (items[k] = { nama: d.nama, satuan: d.satuan, kat: d.kat, qty: 0, pendapatan: 0 });
    it.qty += d.qty; it.pendapatan += d.subtotal;
  });
  const dayList = Object.keys(days).sort().map(function (k) { return days[k]; });
  const sum = function (key) { return dayList.reduce(function (s, d) { return s + d[key]; }, 0); };
  return {
    from: r.from, to: r.to,
    transaksi: tx.length, pendapatan: tx.reduce(function (s, t) { return s + t.total; }, 0), diskon: totalDiskon,
    tindakan: sum("tindakan"), obat: sum("obat"),
    metode: metode,
    days: dayList,
    items: Object.keys(items).map(function (k) { return items[k]; }).sort(function (a, b) { return b.pendapatan - a.pendapatan; }).slice(0, 50),
  };
}

function dashboard_() {
  const now = new Date();
  const today = ymd_(now);
  const yest = ymd_(new Date(now.getTime() - 86400000));
  const from14 = ymd_(new Date(now.getTime() - 13 * 86400000));
  const rep = report_({ from: from14, to: today });
  const todayRow = rep.days.filter(function (d) { return d.tanggal === today; })[0] || { transaksi: 0, pendapatan: 0 };
  const yestRow = rep.days.filter(function (d) { return d.tanggal === yest; })[0] || { transaksi: 0, pendapatan: 0 };
  const week = report_({ from: ymd_(new Date(now.getTime() - 6 * 86400000)), to: today });
  const recent = listTx_({ from: from14, to: today }).rows.slice(0, 6);
  return { today: today, todayRow: todayRow, yestRow: yestRow, days: rep.days, metode: week.metode, top: week.items.slice(0, 5), week: { transaksi: week.transaksi, pendapatan: week.pendapatan }, recent: recent };
}

// ======================= cetak =======================

/** Tautan sekali pakai (10 menit) ke halaman struk di tab baru, untuk dipakai di Google Sites. */
function printLink_(nota) {
  const n = String(nota || "");
  if (!/^MM-\d{6}-\d{3,}$/.test(n) && !/^[A-Za-z0-9-]{4,40}$/.test(n)) throw err_("BAD", "Nomor nota tidak valid.");
  const tx = receiptData_(n);
  if (!tx) throw err_("NOT_FOUND", "Nota tidak ditemukan.");
  const code = Utilities.getUuid().replace(/-/g, "");
  CacheService.getScriptCache().put("p_" + code, JSON.stringify(tx), 600);
  return { url: ScriptApp.getService().getUrl() + "?view=print&code=" + code };
}

function receiptData_(nota) {
  const cached = CacheService.getScriptCache().get("nota_" + nota);
  if (cached) return JSON.parse(cached);
  const t = readTxRows_().filter(function (x) { return x.nota === nota; })[0];
  if (!t) return null;
  const items = readDetailRows_().filter(function (d) { return d.nota === nota; }).map(function (d) { return { nama: d.nama, satuan: d.satuan, kat: d.kat, harga: d.harga, qty: d.qty }; });
  return { nota: t.nota, waktu: t.date.toISOString(), pasien: t.pasien, hp: t.hp, catatan: t.catatan, items: items, itemText: items.length ? "" : t.item, subtotal: t.subtotal, diskon: t.diskon, total: t.total, metode: t.metode, dibayar: t.dibayar, kembalian: t.kembalian };
}

function printPage_(code) {
  const raw = /^[a-f0-9]{32}$/.test(String(code || "")) ? CacheService.getScriptCache().get("p_" + code) : null;
  const t = HtmlService.createTemplateFromFile("Print");
  t.tx = raw ? JSON.parse(raw) : null;
  t.settings = settings_();
  t.tz = tz_();
  return t.evaluate().setTitle("Kwitansi").addMetaTag("viewport", "width=device-width, initial-scale=1")
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/** Dipakai Print.html untuk format angka dan tanggal. */
function rp_(n) {
  return "Rp" + String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}
function when_(iso, tz) {
  return Utilities.formatDate(new Date(iso), tz, "dd/MM/yyyy HH:mm");
}
