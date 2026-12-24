// Server pengembangan: menjalankan proyek Apps Script (src/*.gs + *.html) di Node
// dengan tiruan SpreadsheetApp, PropertiesService, CacheService, LockService, Utilities,
// HtmlService, dan google.script.run. Hanya untuk uji lokal, bukan untuk produksi.
// Pemakaian: node dev/gas-dev.js <folder src> <port>
"use strict";
const fs = require("fs"), path = require("path"), http = require("http"), vm = require("vm"), crypto = require("crypto"), url = require("url");
const [, , SRC = "src", PORT = "8810"] = process.argv;
const BASE = `http://127.0.0.1:${PORT}/exec`;

// ---------------- Spreadsheet ----------------
class Range {
  constructor(sh, r, c, nr, nc) { Object.assign(this, { sh, r, c, nr, nc }); }
  getValues() { const out = []; for (let i = 0; i < this.nr; i++) { const row = this.sh.rows[this.r - 1 + i] || []; out.push(Array.from({ length: this.nc }, (_, j) => { const v = row[this.c - 1 + j]; return v === undefined || v === null ? "" : v; })); } return out; }
  setValues(v) {
    if (v.length !== this.nr || v.some((r) => r.length !== this.nc)) throw new Error(`setValues: ukuran ${v.length}x${v[0] && v[0].length} tidak cocok dengan range ${this.nr}x${this.nc}`);
    v.forEach((row, i) => { const t = (this.sh.rows[this.r - 1 + i] ||= []); row.forEach((x, j) => { t[this.c - 1 + j] = cell(x); }); });
    return this;
  }
  setFontWeight() { return this; }
  clearContent() { for (let i = 0; i < this.nr; i++) { const t = this.sh.rows[this.r - 1 + i]; if (t) for (let j = 0; j < this.nc; j++) t[this.c - 1 + j] = ""; } this.sh.trim(); return this; }
  getRow() { return this.r; }
  createTextFinder(text) {
    const self = this; let entire = false;
    return {
      matchEntireCell(b) { entire = b; return this; },
      findNext() {
        for (let i = 0; i < self.nr; i++) for (let j = 0; j < self.nc; j++) {
          const v = (self.sh.rows[self.r - 1 + i] || [])[self.c - 1 + j];
          const s = v instanceof Date ? v.toString() : String(v ?? "");
          if (entire ? s === String(text) : s.includes(String(text))) return new Range(self.sh, self.r + i, self.c + j, 1, 1);
        }
        return null;
      },
    };
  }
}
// Sheets menyimpan teks berawalan ' sebagai teks tanpa tanda itu, dan menjalankan = sebagai rumus.
function cell(x) {
  if (typeof x === "string" && x.startsWith("'")) return x.slice(1);
  if (typeof x === "string" && /^[=+]/.test(x)) return { FORMULA: x };
  return x;
}
class Sheet {
  constructor(name) { this.name = name; this.rows = []; }
  getName() { return this.name; }
  setName(n) { delete sheets[this.name]; this.name = n; sheets[n] = this; return this; }
  trim() { while (this.rows.length && !(this.rows[this.rows.length - 1] || []).some((v) => v !== "" && v != null)) this.rows.pop(); }
  appendRow(r) { this.trim(); this.rows.push(r.map(cell)); return this; }
  getLastRow() { this.trim(); return this.rows.length; }
  getLastColumn() { return Math.max(0, ...this.rows.map((r) => r.length)); }
  getDataRange() { return new Range(this, 1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn())); }
  getRange(a, b, c, d) {
    if (typeof a === "string") { const col = a.charCodeAt(0) - 64; return new Range(this, 1, col, Math.max(1, this.getLastRow()), 1); }
    if (!(a >= 1 && b >= 1 && (c ?? 1) >= 1 && (d ?? 1) >= 1)) throw new Error(`getRange tidak valid: ${a},${b},${c},${d}`);
    return new Range(this, a, b, c || 1, d || 1);
  }
  setFrozenRows() { return this; }
  deleteRow(r) { this.rows.splice(r - 1, 1); return this; }
}
let sheets = {};
const ss = { getSheetByName: (n) => sheets[n] || null, insertSheet: (n) => (sheets[n] = new Sheet(n)), getUrl: () => "https://docs.google.com/spreadsheets/d/CONTOH/edit", getSheets: () => Object.values(sheets) };

// ---------------- layanan lain ----------------
let props = {};
const cache = new Map();
const tz = "Asia/Jakarta";
function formatDate(d, zone, pat) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(d).map((p) => [p.type, p.value]));
  return pat.replace(/yyyy|yy|MM|dd|HH|mm|ss/g, (t) => ({ yyyy: parts.year, yy: parts.year.slice(2), MM: parts.month, dd: parts.day, HH: parts.hour, mm: parts.minute, ss: parts.second })[t]);
}
function compileTemplate(src) {
  let code = "var __o='';\n", i = 0;
  const re = /<\?(!?=)?([\s\S]*?)\?>/g; let m;
  while ((m = re.exec(src))) {
    code += "__o+=" + JSON.stringify(src.slice(i, m.index)) + ";\n";
    if (m[1] === "=") code += "__o+=__esc(" + m[2].trim().replace(/;$/, "") + ");\n";
    else if (m[1] === "!=") code += "__o+=String(" + m[2].trim().replace(/;$/, "") + ");\n";
    else code += m[2] + "\n";
    i = re.lastIndex;
  }
  code += "__o+=" + JSON.stringify(src.slice(i)) + ";\nreturn __o;";
  return code;
}
const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
function output(content) {
  const o = { content, title: "", xfo: "DEFAULT", getContent() { return this.content; }, setTitle(t) { this.title = t; return this; }, addMetaTag() { return this; }, setXFrameOptionsMode(m) { this.xfo = m; return this; } };
  return o;
}
const readSrc = (name) => fs.readFileSync(path.join(SRC, name + ".html"), "utf8");

const ctx = {
  console, Date, JSON, Math, String, Number, Array, Object, Error, isFinite, isNaN, parseInt,
  SpreadsheetApp: { getActiveSpreadsheet: () => (process.env.STANDALONE ? null : ss), openById: (id) => { if (id !== "TEST-ID") throw new Error("ID salah: " + id); return ss; } },
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = String(v); }, deleteProperty: (k) => { delete props[k]; }, getKeys: () => Object.keys(props) }) },
  CacheService: { getScriptCache: () => ({
    get: (k) => { const e = cache.get(k); if (!e || e.exp < Date.now()) { cache.delete(k); return null; } return e.v; },
    put: (k, v, s) => { if (String(v).length > 100000) throw new Error("Nilai cache terlalu besar (>100KB)"); cache.set(k, { v: String(v), exp: Date.now() + (s || 600) * 1000 }); },
    remove: (k) => cache.delete(k),
  }) },
  LockService: { getScriptLock: () => ({ waitLock() {}, tryLock() { return true; }, releaseLock() {} }) },
  Utilities: {
    getUuid: () => crypto.randomUUID(),
    DigestAlgorithm: { SHA_256: "sha256" }, Charset: { UTF_8: "utf8" },
    computeDigest: (alg, s) => Array.from(crypto.createHash(alg).update(String(s), "utf8").digest(), (b) => (b > 127 ? b - 256 : b)),
    computeHmacSha256Signature: (v, k) => Array.from(crypto.createHmac("sha256", String(k)).update(String(v), "utf8").digest(), (b) => (b > 127 ? b - 256 : b)),
    base64Encode: (bytes) => Buffer.from(bytes.map((b) => (b + 256) % 256)).toString("base64"),
    formatDate,
  },
  Session: { getScriptTimeZone: () => tz },
  ScriptApp: { getService: () => ({ getUrl: () => BASE }) },
  HtmlService: {
    XFrameOptionsMode: { ALLOWALL: "ALLOWALL", DEFAULT: "DEFAULT" },
    createHtmlOutputFromFile: (n) => output(readSrc(n)),
    createHtmlOutput: (s) => output(s),
    createTemplateFromFile: (n) => {
      const t = { evaluate() {
        const vars = Object.assign({}, this); delete vars.evaluate;
        const fn = vm.runInContext("(function(__vars, __esc){ with(__vars){ " + compileTemplate(readSrc(n)) + " } })", ctx);
        return output(fn(vars, esc));
      } };
      return t;
    },
  },
};
vm.createContext(ctx);
const gs = fs.readdirSync(SRC).filter((f) => f.endsWith(".gs")).sort().map((f) => fs.readFileSync(path.join(SRC, f), "utf8")).join("\n;\n");
vm.runInContext(gs, ctx, { filename: "apps-script.gs" });

// Fungsi yang bisa dipanggil dari browser: semua fungsi global tanpa akhiran _ (sama seperti Apps Script).
const callable = (fn) => typeof vm.runInContext(`typeof ${fn}`, ctx) === "string" && vm.runInContext(`typeof ${fn}`, ctx) === "function" && !fn.endsWith("_") && /^[A-Za-z]\w*$/.test(fn);

function checkSerializable(v, where = "hasil") {
  if (v instanceof Date) throw new Error(`google.script.run tidak bisa mengirim Date (${where})`);
  if (typeof v === "function") throw new Error(`google.script.run tidak bisa mengirim fungsi (${where})`);
  if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) checkSerializable(x, where + "." + k);
}

const SHIM = `<script>
window.google = { script: { run: (function make(ok, fail) {
  return new Proxy({}, { get(_, fn) {
    if (fn === "withSuccessHandler") return (f) => make(f, fail);
    if (fn === "withFailureHandler") return (f) => make(ok, f);
    return (...args) => fetch("/rpc", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fn, args }) })
      .then(async (r) => { if (!r.ok) throw new Error(await r.text()); return r.json(); })
      .then((d) => ok && ok(d.result), (e) => fail && fail(e));
  } });
})() } };
</script>`;

let failRpc = false;
http.createServer((req, res) => {
  const u = url.parse(req.url, true);
  let body = "";
  req.on("data", (d) => (body += d));
  req.on("end", () => {
    try {
      if (u.pathname === "/__dump") { res.writeHead(200, { "Content-Type": "application/json" }); return res.end(JSON.stringify({ sheets: Object.fromEntries(Object.entries(sheets).map(([k, s]) => [k, s.rows])), props })); }
      if (u.pathname === "/__fail") { failRpc = u.query.on === "1"; return res.end("ok"); }
      if (u.pathname === "/__reset") { sheets = {}; props = {}; cache.clear(); return res.end("ok"); }
      if (u.pathname === "/__seed") { const d = JSON.parse(body); for (const [k, rows] of Object.entries(d)) { const s = new Sheet(k); s.rows = rows.map((r) => r.map((v) => (typeof v === "string" && /^\d{4}-\d\d-\d\dT/.test(v) ? new Date(v) : v))); sheets[k] = s; } return res.end("ok"); }
      if (u.pathname === "/__expire") { const pre = u.query.prefix || "s_"; for (const k of [...cache.keys()]) if (k.startsWith(pre)) cache.delete(k); return res.end("ok"); }
      if (u.pathname === "/rpc" && req.method === "POST") {
        if (failRpc) { res.writeHead(503); return res.end("jaringan putus (simulasi)"); }
        const { fn, args } = JSON.parse(body);
        if (!callable(fn)) { res.writeHead(400); return res.end("fungsi tidak bisa dipanggil: " + fn); }
        const result = ctx[fn] ? ctx[fn](...args) : vm.runInContext(fn, ctx)(...args);
        checkSerializable(result);
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ result }));
      }
      if (u.pathname === "/exec") {
        const out = vm.runInContext("doGet", ctx)({ parameter: u.query });
        let html = out.getContent();
        if (out.xfo !== "ALLOWALL") html = "<!-- PERINGATAN: XFrameOptions bukan ALLOWALL -->" + html;
        html = html.replace("<head>", "<head>" + SHIM);
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "X-Title": encodeURIComponent(out.title), "X-XFO": out.xfo });
        return res.end(html);
      }
      res.writeHead(404); res.end("tidak ada");
    } catch (e) {
      console.error(e);
      res.writeHead(500); res.end(String(e && e.stack || e));
    }
  });
}).listen(+PORT, () => console.error("gas-dev di " + BASE));
