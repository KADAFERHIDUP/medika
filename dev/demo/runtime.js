/*
 * Runtime demo Mila Medika untuk GitHub Pages.
 * Menjalankan src/Code.gs yang sama persis di browser dengan tiruan layanan Google
 * (SpreadsheetApp, PropertiesService, CacheService, Utilities, HtmlService, google.script.run).
 * "Spreadsheet"-nya disimpan di localStorage browser pengunjung. Tidak ada data yang dikirim ke mana pun.
 * Versi produksi tetap berjalan di Google Apps Script dan menulis ke Google Spreadsheet.
 */
(function (global) {
  "use strict";
  var KEY = "mila-medika-demo:v1";
  var DEMO_PIN = { admin: "2468", kasir: "1357" };

  // ---------------- penyimpanan ----------------
  function load() {
    try {
      var raw = JSON.parse(localStorage.getItem(KEY));
      if (raw && raw.sheets) {
        Object.keys(raw.sheets).forEach(function (n) {
          raw.sheets[n] = raw.sheets[n].map(function (r) {
            return r.map(function (v) { return v && typeof v === "object" && v.$d ? new Date(v.$d) : v; });
          });
        });
        return raw;
      }
    } catch (e) { /* data rusak: mulai baru */ }
    return { sheets: {}, order: [], props: {}, cache: {} };
  }
  var db = load();
  function save() {
    var out = { sheets: {}, order: db.order, props: db.props, cache: {} };
    var now = Date.now();
    Object.keys(db.cache).forEach(function (k) { if (db.cache[k].exp > now) out.cache[k] = db.cache[k]; });
    Object.keys(db.sheets).forEach(function (n) {
      out.sheets[n] = db.sheets[n].map(function (r) {
        return r.map(function (v) { return v instanceof Date ? { $d: v.toISOString() } : v; });
      });
    });
    try { localStorage.setItem(KEY, JSON.stringify(out)); } catch (e) { /* penyimpanan penuh atau diblokir */ }
  }

  // ---------------- Spreadsheet ----------------
  function cell(x) { return typeof x === "string" && x.charAt(0) === "'" ? x.slice(1) : (x === null || x === undefined ? "" : x); }
  function Sheet(name) { this.name = name; if (!db.sheets[name]) { db.sheets[name] = []; db.order.push(name); } }
  Sheet.prototype = {
    get rows() { return db.sheets[this.name]; },
    getName: function () { return this.name; },
    setName: function (n) {
      db.sheets[n] = db.sheets[this.name]; delete db.sheets[this.name];
      db.order[db.order.indexOf(this.name)] = n; this.name = n; return this;
    },
    trim: function () {
      var r = this.rows;
      while (r.length && !(r[r.length - 1] || []).some(function (v) { return v !== "" && v != null; })) r.pop();
    },
    appendRow: function (row) { this.trim(); this.rows.push(row.map(cell)); return this; },
    getLastRow: function () { this.trim(); return this.rows.length; },
    getLastColumn: function () { return this.rows.reduce(function (m, r) { return Math.max(m, r.length); }, 0); },
    getRange: function (a, b, c, d) {
      if (typeof a === "string") return new Range(this, 1, a.charCodeAt(0) - 64, Math.max(1, this.getLastRow()), 1);
      return new Range(this, a, b, c || 1, d || 1);
    },
    setFrozenRows: function () { return this; },
    deleteRow: function (r) { this.rows.splice(r - 1, 1); return this; },
  };
  function Range(sh, r, c, nr, nc) { this.sh = sh; this.r = r; this.c = c; this.nr = nr; this.nc = nc; }
  Range.prototype = {
    getValues: function () {
      var out = [];
      for (var i = 0; i < this.nr; i++) {
        var row = this.sh.rows[this.r - 1 + i] || [], o = [];
        for (var j = 0; j < this.nc; j++) { var v = row[this.c - 1 + j]; o.push(v === undefined || v === null ? "" : v); }
        out.push(o);
      }
      return out;
    },
    setValues: function (v) {
      for (var i = 0; i < v.length; i++) {
        var t = this.sh.rows[this.r - 1 + i] || (this.sh.rows[this.r - 1 + i] = []);
        for (var j = 0; j < v[i].length; j++) t[this.c - 1 + j] = cell(v[i][j]);
      }
      return this;
    },
    setFontWeight: function () { return this; },
    clearContent: function () {
      for (var i = 0; i < this.nr; i++) { var t = this.sh.rows[this.r - 1 + i]; if (t) for (var j = 0; j < this.nc; j++) t[this.c - 1 + j] = ""; }
      this.sh.trim(); return this;
    },
    getRow: function () { return this.r; },
    createTextFinder: function (text) {
      var self = this, entire = false;
      return {
        matchEntireCell: function (b) { entire = b; return this; },
        findNext: function () {
          for (var i = 0; i < self.nr; i++) for (var j = 0; j < self.nc; j++) {
            var v = (self.sh.rows[self.r - 1 + i] || [])[self.c - 1 + j];
            var s = v instanceof Date ? v.toString() : String(v == null ? "" : v);
            if (entire ? s === String(text) : s.indexOf(String(text)) >= 0) return new Range(self.sh, self.r + i, self.c + j, 1, 1);
          }
          return null;
        },
      };
    },
  };
  var ss = {
    getSheetByName: function (n) { return db.sheets[n] ? new Sheet(n) : null; },
    insertSheet: function (n) { return new Sheet(n); },
    getSheets: function () { return db.order.map(function (n) { return new Sheet(n); }); },
    getUrl: function () { return "https://github.com/KADAFERHIDUP/medika#demo"; },
  };

  // ---------------- SHA-256 sinkron (untuk hash PIN) ----------------
  var K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
  function sha256(str) { return sha256Bytes(Array.from(new TextEncoder().encode(str))).map(function (x) { return x > 127 ? x - 256 : x; }); }
  function hmac(msg, key) {
    var k = Array.from(new TextEncoder().encode(key));
    if (k.length > 64) k = sha256Bytes(k);
    while (k.length < 64) k.push(0);
    var inner = sha256Bytes(k.map(function (b) { return b ^ 0x36; }).concat(Array.from(new TextEncoder().encode(msg))));
    return sha256Bytes(k.map(function (b) { return b ^ 0x5c; }).concat(inner)).map(function (x) { return x > 127 ? x - 256 : x; });
  }
  function sha256Bytes(input) {
    var bytes = input.slice(), bitLen = bytes.length * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    for (var s = 56; s >= 0; s -= 8) bytes.push(s >= 32 ? Math.floor(bitLen / Math.pow(2, s)) & 255 : (bitLen >>> s) & 255);
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19], W = new Array(64);
    var rotr = function (x, n) { return (x >>> n) | (x << (32 - n)); };
    for (var off = 0; off < bytes.length; off += 64) {
      for (var t = 0; t < 16; t++) W[t] = (bytes[off + 4 * t] << 24) | (bytes[off + 4 * t + 1] << 16) | (bytes[off + 4 * t + 2] << 8) | bytes[off + 4 * t + 3];
      for (t = 16; t < 64; t++) {
        var s0 = rotr(W[t - 15], 7) ^ rotr(W[t - 15], 18) ^ (W[t - 15] >>> 3), s1 = rotr(W[t - 2], 17) ^ rotr(W[t - 2], 19) ^ (W[t - 2] >>> 10);
        W[t] = (W[t - 16] + s0 + W[t - 7] + s1) | 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (t = 0; t < 64; t++) {
        var t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[t] + W[t]) | 0;
        var t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H = [(H[0] + a) | 0, (H[1] + b) | 0, (H[2] + c) | 0, (H[3] + d) | 0, (H[4] + e) | 0, (H[5] + f) | 0, (H[6] + g) | 0, (H[7] + h) | 0];
    }
    var out = [];
    H.forEach(function (w) { out.push((w >>> 24) & 255, (w >>> 16) & 255, (w >>> 8) & 255, w & 255); });
    return out;
  }

  // ---------------- layanan lain ----------------
  function formatDate(d, zone, pat) {
    var p = {};
    new Intl.DateTimeFormat("en-GB", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })
      .formatToParts(d).forEach(function (x) { p[x.type] = x.value; });
    return pat.replace(/yyyy|yy|MM|dd|HH|mm|ss/g, function (t) {
      return { yyyy: p.year, yy: p.year.slice(2), MM: p.month, dd: p.day, HH: p.hour, mm: p.minute, ss: p.second }[t];
    });
  }
  var TEMPLATES = global.__MM_TEMPLATES || {};
  function esc(v) { return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function compile(src) {
    var code = "var __o='';\n", i = 0, re = /<\?(!?=)?([\s\S]*?)\?>/g, m;
    while ((m = re.exec(src))) {
      code += "__o+=" + JSON.stringify(src.slice(i, m.index)) + ";\n";
      var body = m[2].trim().replace(/;$/, "");
      if (m[1] === "=") code += "__o+=__esc(" + body + ");\n";
      else if (m[1] === "!=") code += "__o+=String(" + body + ");\n";
      else code += m[2] + "\n";
      i = re.lastIndex;
    }
    return code + "__o+=" + JSON.stringify(src.slice(i)) + ";\nreturn __o;";
  }
  function output(content) {
    return { content: content, title: "", getContent: function () { return this.content; }, setTitle: function (t) { this.title = t; return this; }, addMetaTag: function () { return this; }, setXFrameOptionsMode: function () { return this; } };
  }

  global.SpreadsheetApp = { getActiveSpreadsheet: function () { return ss; }, openById: function () { return ss; } };
  global.PropertiesService = { getScriptProperties: function () {
    return {
      getProperty: function (k) { return k in db.props ? db.props[k] : null; },
      setProperty: function (k, v) { db.props[k] = String(v); },
      deleteProperty: function (k) { delete db.props[k]; },
      getKeys: function () { return Object.keys(db.props); },
    };
  } };
  global.CacheService = { getScriptCache: function () {
    return {
      get: function (k) { var e = db.cache[k]; if (!e || e.exp < Date.now()) { delete db.cache[k]; return null; } return e.v; },
      put: function (k, v, s) { db.cache[k] = { v: String(v), exp: Date.now() + (s || 600) * 1000 }; },
      remove: function (k) { delete db.cache[k]; },
    };
  } };
  global.LockService = { getScriptLock: function () { return { waitLock: function () {}, tryLock: function () { return true; }, releaseLock: function () {} }; } };
  global.Utilities = {
    getUuid: function () { return crypto.randomUUID ? crypto.randomUUID() : ("10000000-1000-4000-8000-100000000000").replace(/[018]/g, function (c) { return (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16); }); },
    DigestAlgorithm: { SHA_256: "SHA_256" }, Charset: { UTF_8: "UTF_8" },
    computeDigest: function (alg, s) { return sha256(String(s)); },
    computeHmacSha256Signature: function (v, k) { return hmac(String(v), String(k)); },
    base64Encode: function (bytes) { return btoa(String.fromCharCode.apply(null, bytes.map(function (b) { return (b + 256) % 256; }))); },
    formatDate: formatDate,
  };
  global.Session = { getScriptTimeZone: function () { return "Asia/Jakarta"; } };
  global.ScriptApp = { getService: function () { return { getUrl: function () { return location.origin + location.pathname; } }; } };
  global.HtmlService = {
    XFrameOptionsMode: { ALLOWALL: "ALLOWALL", DEFAULT: "DEFAULT" },
    createHtmlOutputFromFile: function (n) { return output(TEMPLATES[n]); },
    createHtmlOutput: function (s) { return output(s); },
    createTemplateFromFile: function (n) {
      return { evaluate: function () {
        var vars = {}, self = this;
        Object.keys(self).forEach(function (k) { if (k !== "evaluate") vars[k] = self[k]; });
        var fn = new Function("__vars", "__esc", "with(__vars){" + compile(TEMPLATES[n]) + "}");
        return output(fn(vars, esc));
      } };
    },
  };

  // google.script.run: memanggil fungsi publik Code.gs secara asinkron, hasilnya dikirim lewat JSON seperti aslinya.
  var PUBLIC = ["setupPins", "login", "api"];
  function runner(ok, fail) {
    return new Proxy({}, { get: function (_, fn) {
      if (fn === "withSuccessHandler") return function (f) { return runner(f, fail); };
      if (fn === "withFailureHandler") return function (f) { return runner(ok, f); };
      return function () {
        var args = Array.prototype.slice.call(arguments);
        setTimeout(function () {
          try {
            if (PUBLIC.indexOf(fn) < 0) throw new Error("Fungsi tidak bisa dipanggil: " + String(fn));
            var res = JSON.parse(JSON.stringify(global[fn].apply(null, args)));
            save();
            if (ok) ok(res);
          } catch (e) { if (fail) fail(e); }
        }, 160);
      };
    } });
  }
  global.google = { script: { run: runner(null, null) } };

  // ---------------- data contoh ----------------
  function seed() {
    if (db.props.PIN_ADMIN) return;
    global.setupPins(DEMO_PIN.admin, DEMO_PIN.kasir);
    var names = ["Ibu Rahmah", "Pak Zulkifli", "Nurul Aini", "Teuku Fajar", "Cut Mutia", "Pak Hasan", "Ibu Salma", "Rizki Maulana", "Dewi Sartika", "Pak Ilyas"];
    var ids = ["t1", "t2", "t3", "o1b", "o3c", "o6a", "o5c", "o10a", "o17a"];
    var menu = {};
    global.readMenu_(false).forEach(function (m) { menu[m.id] = m; });
    var tx = ss.getSheetByName("Transaksi"), det = ss.getSheetByName("Detail");
    var rnd = (function (s) { return function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; })(42);
    var now = new Date();
    for (var back = 13; back >= 1; back--) {
      var day = new Date(now.getTime() - back * 86400000);
      if (day.getDay() === 0) continue;
      var n = 2 + Math.floor(rnd() * 5);
      for (var k = 0; k < n; k++) {
        var t = new Date(day); t.setHours(8 + k, Math.floor(rnd() * 60), 0, 0);
        var pick = ids.slice().sort(function () { return rnd() - 0.5; }).slice(0, 1 + Math.floor(rnd() * 3)).map(function (id) { return menu[id]; });
        var total = pick.reduce(function (s, m) { return s + m.harga; }, 0);
        var nota = "MM-" + formatDate(t, "Asia/Jakarta", "yyMMdd") + "-" + ("00" + (k + 1)).slice(-3);
        var met = ["Tunai", "Tunai", "QRIS", "Transfer", "Debit"][Math.floor(rnd() * 5)];
        tx.appendRow([nota, t, names[Math.floor(rnd() * names.length)], pick.map(function (m) { return m.nama + " (" + m.satuan + ") x1"; }).join(", "), total, "", "", total, 0, met, total, 0, "kasir", "seed-" + nota]);
        pick.forEach(function (m) { det.appendRow([nota, t, m.nama, m.satuan, m.kat, m.harga, 1, m.harga]); });
      }
    }
    global.rebuildDaily_();
    global.saveTx_({ ref: "seed-today-0001", pasien: "Ibu Rahmah", items: [{ id: "t1", qty: 1 }, { id: "o6a", qty: 1 }], metode: "Tunai", dibayar: 250000 }, "kasir");
    global.saveTx_({ ref: "seed-today-0002", pasien: "Pak Zulkifli", items: [{ id: "t2", qty: 1 }], metode: "QRIS" }, "kasir");
    db.cache = {};
    save();
  }

  function banner() {
    return '<div id="demo-bar" style="font:13px/1.4 Inter,system-ui,sans-serif;background:#1f2633;color:#e8e9ee;padding:9px 16px;display:flex;flex-wrap:wrap;gap:6px 18px;align-items:center;justify-content:center;text-align:center">' +
      '<span><b style="color:#b8f04a">Demo</b> · data tersimpan di browser ini saja, tidak ke spreadsheet</span>' +
      '<span>PIN admin <b>' + DEMO_PIN.admin + '</b> · kasir <b>' + DEMO_PIN.kasir + '</b></span>' +
      '<span><a href="https://github.com/KADAFERHIDUP/medika" style="color:#c9ccff">Kode & cara pasang</a> · ' +
      '<button type="button" id="demo-reset" style="font:inherit;color:#c9ccff;background:none;border:0;padding:0;cursor:pointer;text-decoration:underline">Atur ulang demo</button></span></div>' +
      '<script>document.getElementById("demo-reset").onclick=function(){if(confirm("Hapus semua data demo dan mulai dari awal?")){try{localStorage.removeItem(' + JSON.stringify(KEY) + ');sessionStorage.clear()}catch(e){}location.href=location.pathname}}<\/script>';
  }

  global.__MM_BOOT = function () {
    var params = {};
    new URLSearchParams(location.search).forEach(function (v, k) { params[k] = v; });
    if (params.view !== "print") seed();
    var out = global.doGet({ parameter: params });
    var html = out.getContent();
    if (params.view !== "print") html = html.replace(/<body([^>]*)>/, function (m) { return m + banner(); });
    save();
    document.open();
    document.write(html);
    document.close();
    document.title = out.title || "Mila Medika";
  };
})(window);
