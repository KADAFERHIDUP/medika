"""Uji revisi Pak Adar: tanggal transaksi, kirim kwitansi ke WA, ubah/hapus nota, pengaturan kwitansi, multi-perangkat.
Jalankan server lokal dulu: node dev/gas-dev.js src 8810
"""
import asyncio, os, json, urllib.request, datetime
from urllib.parse import urlparse, parse_qs, unquote
from playwright.async_api import async_playwright

B = "http://127.0.0.1:" + os.environ.get("PORT", "8810")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out") + "/"
os.makedirs(OUT, exist_ok=True)
def get(p): return urllib.request.urlopen(B + p).read().decode()
def dump(): return json.loads(get("/__dump"))["sheets"]

async def main():
    get("/__reset")
    log = []
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get("CHROME") or None)
        ctx = await b.new_context(viewport={"width": 1440, "height": 960})
        wa_urls = []
        async def fake_wa(route):
            wa_urls.append(route.request.url)
            await route.fulfill(status=200, content_type="text/html", body="<p>WhatsApp (tiruan untuk uji)</p>")
        await ctx.route("https://wa.me/**", fake_wa)
        pg = await ctx.new_page()
        pg.on("pageerror", lambda e: log.append("PAGEERROR " + str(e)))
        pg.on("dialog", lambda d: asyncio.ensure_future(d.accept()))
        await pg.goto(B + "/exec"); await pg.wait_for_timeout(500)
        print("0) logo di layar masuk:", (await pg.get_attribute(".login-logo", "src") or "")[:22])
        await pg.fill("#pin", "1111"); await pg.click("#login-form button"); await pg.wait_for_timeout(300)
        await pg.fill("#pin-admin", "246810"); await pg.fill("#pin-kasir", "135790"); await pg.click("#setup-form button"); await pg.wait_for_selector("#v-app:not([hidden])"); await pg.wait_for_timeout(1200)

        # ---- 1. kasir: tanggal mundur + simpan & kirim WA ----
        await pg.click("[data-view=kasir]")
        await pg.fill("#p-nama", "Ibu Rahmah"); await pg.fill("#p-hp", "0812-3456-7890")
        y = datetime.date.today() - datetime.timedelta(days=2)
        await pg.fill("#p-tanggal", f"{y}T09:45")
        await pg.click(".var >> nth=0"); await pg.click(".var >> nth=8")
        async with ctx.expect_page() as np:
            await pg.click("[data-act=save-wa]")
        wa = await np.value
        await wa.wait_for_timeout(1500)
        u = urlparse(wa.url) if wa.url != "about:blank" else None
        # wa.me tidak bisa dibuka di sandbox; ambil URL tujuan dari riwayat navigasi
        target = wa_urls[-1] if wa_urls else wa.url
        print("1) tab WA menuju:", target[:60])
        text = unquote(target.split("text=", 1)[1]) if "text=" in target else ""
        print("   nomor 62812..:", "wa.me/6281234567890" in target, "| ada link kwitansi:", "view=kwitansi" in text, "| baris total:", [l for l in text.splitlines() if "Total" in l])
        await wa.close()
        await pg.wait_for_timeout(300)
        print("   panel setelah simpan:", await pg.is_visible("#after"), "|", await pg.text_content("#after-nota"))
        tx = dump()["Transaksi"][1]
        print("   tanggal di sheet:", tx[1], "| nota:", tx[0])
        await pg.screenshot(path=OUT + "r-kasir-after.png")

        # tombol "Kirim kwitansi ke WA" di panel
        async with ctx.expect_page() as np:
            await pg.click("[data-act=wa-last]")
        w2 = await np.value; await w2.wait_for_timeout(500)
        print("   kirim ulang dari panel:", "wa.me/6281234567890" in wa_urls[-1]); await w2.close()

        # nota kedua hari ini, untuk dihapus nanti
        await pg.click(".var >> nth=2"); await pg.click("[data-act=save]"); await pg.wait_for_timeout(600)

        # ---- 2. halaman kwitansi pasien ----
        link = json.loads(urllib.request.urlopen(urllib.request.Request(B + "/rpc", data=json.dumps({"fn": "login", "args": ["246810"]}).encode(), method="POST")).read())["result"]["data"]["token"]
        tok = link
        r = json.loads(urllib.request.urlopen(urllib.request.Request(B + "/rpc", data=json.dumps({"fn": "api", "args": [tok, "receiptLink", {"nota": tx[0]}]}).encode(), method="POST")).read())["result"]["data"]["url"]
        rp = await ctx.new_page(); await rp.set_viewport_size({"width": 420, "height": 900})
        await rp.goto(r); await rp.wait_for_timeout(500)
        body = await rp.inner_text("body")
        print("2) kwitansi pasien:", all(k in body for k in ["KWITANSI", "LUNAS", "Hormat kami", "@milamedika", "@mila.medika", "0823-5372-6534", "Ibu Rahmah", "sah sebagai bukti"]))
        await rp.screenshot(path=OUT + "r-kwitansi-pasien.png", full_page=True); await rp.close()

        # ---- 3. rekap: tombol WA, ubah, hapus ----
        await pg.click("[data-view=rekap]"); await pg.click("[data-quick='7']"); await pg.wait_for_timeout(700)
        await pg.click("[data-rtab=nota]"); await pg.wait_for_timeout(200)
        print("3) tombol per nota:", await pg.locator("#r-table tbody tr >> nth=0").locator("button").all_inner_texts())
        async with ctx.expect_page() as np:
            await pg.click(f"[data-wa='{tx[0]}']")
        w3 = await np.value; await w3.wait_for_timeout(1200)
        print("   WA dari rekap:", "wa.me/6281234567890" in wa_urls[-1], "| ada link:", "view=kwitansi" in unquote(wa_urls[-1])); await w3.close()
        await pg.click(f"[data-edit='{tx[0]}']"); await pg.wait_for_timeout(600)
        print("   dialog ubah terbuka:", await pg.is_visible("#dlg-tx"), "| tanggal:", await pg.input_value("#e-tanggal"))
        await pg.fill("#e-tanggal", f"{datetime.date.today()}T08:20")
        await pg.fill("#e-pasien", "Ibu Rahmah Hasan")
        opt = await pg.locator("#e-menu option >> nth=5").get_attribute("value")
        await pg.select_option("#e-menu", opt)
        await pg.fill("#e-diskon", "5000")
        await pg.screenshot(path=OUT + "r-ubah.png")
        await pg.click("#e-save"); await pg.wait_for_timeout(1200)
        print("   pesan dialog:", await pg.text_content("#e-msg"))
        t1 = [r for r in dump()["Transaksi"] if r[0] == tx[0]][0]
        print("   setelah simpan:", t1[1], t1[2], "| total", t1[4], "| diskon", t1[8], "| Diubah:", t1[14])
        # hapus nota kedua
        second = [r[0] for r in dump()["Transaksi"][1:] if r[0] != tx[0]][0]
        await pg.wait_for_timeout(300)
        await pg.click(f"[data-edit='{second}']"); await pg.wait_for_timeout(500)
        await pg.click("[data-act=tx-delete]"); await pg.wait_for_timeout(900)
        print("   nota", second, "dihapus:", second not in [r[0] for r in dump()["Transaksi"]], "| Log:", [r[1] for r in dump()["Log"][1:]])
        await pg.screenshot(path=OUT + "r-rekap.png", full_page=True)

        # ---- 4. pengaturan kwitansi ----
        await pg.click("[data-view=set]"); await pg.wait_for_timeout(900)
        print("4) isian awal:", await pg.input_value("#s-wa"), await pg.input_value("#s-ig"), await pg.input_value("#s-tiktok"), "|", (await pg.input_value("#s-alamat"))[:30])
        await pg.fill("#s-ttdnama", "Mila Medika"); await pg.select_option("#s-paper", "A5")
        await pg.click("#set-form button[type=submit]"); await pg.wait_for_timeout(600)
        print("   simpan:", await pg.text_content("#set-msg"))
        box = await pg.locator("#ttd-pad").bounding_box()
        await pg.mouse.move(box["x"] + 40, box["y"] + 100); await pg.mouse.down()
        for i in range(30):
            await pg.mouse.move(box["x"] + 40 + i * 10, box["y"] + 100 + (25 if i % 6 < 3 else -25))
        await pg.mouse.up()
        await pg.click("[data-act=ttd-save]"); await pg.wait_for_timeout(800)
        print("   tanda tangan:", await pg.text_content("#asset-msg"), "| tersimpan di Aset:", any(r[0] == "ttd" for r in dump().get("Aset", [])[1:]))
        await pg.set_input_files("#s-logo-file", os.path.join(os.path.dirname(OUT[:-1]), "..", "docs", "img", "logo.png"))
        await pg.wait_for_timeout(900)
        print("   logo baru:", await pg.text_content("#asset-msg"))
        await pg.screenshot(path=OUT + "r-pengaturan.png", full_page=True)

        # ---- 5. perangkat kedua melihat rekap yang sama ----
        hp = await (await b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2)).new_page()
        await hp.goto(B + "/exec"); await hp.fill("#pin", "135790"); await hp.click("#login-form button"); await hp.wait_for_timeout(900)
        before = await hp.text_content("#d-count")
        await pg.click("[data-view=kasir]"); await pg.click(".var >> nth=3"); await pg.click("[data-act=save]"); await pg.wait_for_timeout(600)
        await hp.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); await hp.wait_for_timeout(900)
        print("5) HP kasir: nota hari ini", before, "->", await hp.text_content("#d-count"), "|", await hp.text_content("#greet-date"))
        await hp.screenshot(path=OUT + "r-hp.png")
        await b.close()
    print("log browser:", [l for l in log] or "bersih")

asyncio.run(main())
