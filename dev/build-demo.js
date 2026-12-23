// Membuat docs/index.html: demo Mila Medika untuk GitHub Pages dari src/ yang sama.
// Pemakaian: node dev/build-demo.js
"use strict";
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
const safe = (s) => s.replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--");

const templates = {};
for (const n of ["Index", "Styles", "App", "Print"]) templates[n] = read(`src/${n}.html`);

const html = `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Mila Medika · Demo kasir & rekap</title>
<meta name="description" content="Demo aplikasi kasir dan rekap Klinik Mata Mila Medika. Versi asli berjalan di Google Apps Script dan menyimpan ke Google Spreadsheet.">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Cpath d='M2 16s5-9 14-9 14 9 14 9-5 9-14 9S2 16 2 16z' fill='%236e78ff'/%3E%3Ccircle cx='16' cy='16' r='4.5' fill='%23fff'/%3E%3C/svg%3E">
</head>
<body>
<noscript>Demo ini butuh JavaScript.</noscript>
<script>window.__MM_TEMPLATES = ${safe(JSON.stringify(templates))};</script>
<script>${safe(read("dev/demo/runtime.js"))}</script>
<script>${safe(read("src/DefaultMenu.gs"))}</script>
<script>${safe(read("src/Assets.gs"))}</script>
<script>${safe(read("src/Code.gs"))}</script>
<script>document.addEventListener("DOMContentLoaded", function () { setTimeout(__MM_BOOT, 0); });</script>
</body>
</html>
`;
fs.writeFileSync(path.join(ROOT, "docs/index.html"), html);
console.log("docs/index.html", (html.length / 1024).toFixed(0) + " KB");
