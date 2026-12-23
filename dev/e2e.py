import asyncio, os, json, urllib.request, datetime
from playwright.async_api import async_playwright

B = "http://127.0.0.1:" + os.environ.get("PORT", "8810")
def get(p): return urllib.request.urlopen(B + p).read().decode()
def post(p, data): urllib.request.urlopen(urllib.request.Request(B + p, data=json.dumps(data).encode(), method="POST")).read()
def dump(): return json.loads(get("/__dump"))
SHOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out") + "/"
os.makedirs(SHOT, exist_ok=True)

async def main():
    get("/__reset")
    # Data lama: lembar Transaksi 6 kolom dengan tanggal teks, dan lembar Menu berformat lain.
    y = datetime.date.today() - datetime.timedelta(days=1)
    post("/__seed", {
        "Transaksi": [["ID", "Tanggal", "Pasien", "Item", "Total", "Catatan"],
                      ["MM-261222-1111", f"{y.day:02d}/{y.month:02d}/{y.year}, 09.15.00", "Bu Lama", "Sendo (1 papan) x1", 100000, ""],
                      ["MM-261222-2222", f"{y.day:02d}/{y.month:02d}/{y.year}, 10.40.00", "Pak Lama", "Polydex (Botol) x1", 75000, ""]],
        "Menu": [["Nama", "Harga"], ["Obat X", 5000]],
    })
    log = []
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get("CHROME") or None)
        ctx = await b.new_context(viewport={"width": 1440, "height": 960}, accept_downloads=True)
        pg = await ctx.new_page()
        pg.on("pageerror", lambda e: log.append("PAGEERROR " + str(e)))
        pg.on("console", lambda m: log.append("console." + m.type + " " + m.text) if m.type == "error" else None)
        pg.on("dialog", lambda d: asyncio.ensure_future(d.accept()))
        await pg.goto(B + "/exec"); await pg.wait_for_timeout(500)
        await pg.screenshot(path=SHOT + "s-login.png")
        await pg.fill("#pin", "1234"); await pg.click("#login-form button"); await pg.wait_for_timeout(400)
        print("1) PIN pertama -> layar setup:", await pg.is_visible("#setup-box"))
        await pg.fill("#pin-admin", "246810"); await pg.fill("#pin-kasir", "135790"); await pg.click("#setup-form button"); await pg.wait_for_timeout(900)
        print("   setelah setup, app tampil:", await pg.is_visible("#v-app"), "| sapaan:", (await pg.text_content(".greet")).strip())
        d = dump()["sheets"]
        print("   lembar:", sorted(d.keys()))
        print("   header Transaksi lama dilengkapi:", d["Transaksi"][0][6:], "| data lama utuh:", d["Transaksi"][1][:2])
        await pg.screenshot(path=SHOT + "s-dash-empty.png")

        # ---- kasir: simpan & cetak (tab baru) ----
        await pg.click("[data-view=kasir]"); await pg.wait_for_timeout(200)
        await pg.fill("#p-nama", "<b onmouseover=alert(1)>Ibu Siti</b>")
        await pg.fill("#p-hp", "0812-3456-7890")
        await pg.fill("#q", "sendo"); await pg.click(".grp >> nth=0 >> .var >> nth=1"); await pg.click(".grp >> nth=0 >> .var >> nth=1")
        await pg.fill("#q", ""); await pg.click("[data-cat=Tindakan]"); await pg.click(".var >> nth=0"); await pg.click("[data-cat=Semua]")
        await pg.fill("#c-nama", "Kacamata baca"); await pg.fill("#c-harga", "85000"); await pg.click("[data-act=add-custom]")
        await pg.fill("#diskon", "10000")
        await pg.click("#quick button >> nth=1")
        print("2) total:", await pg.text_content("#total"), "| kembalian:", (await pg.text_content("#change")).strip(), "| tombol WA:", await pg.text_content("#wa-btn"))
        await pg.screenshot(path=SHOT + "s-kasir.png")
        async with ctx.expect_page() as newp:
            await pg.click("[data-act=save-print]")
        pr = await newp.value
        await pr.wait_for_load_state(); await pr.wait_for_timeout(800)
        await pr.evaluate("window.print = () => {}")
        print("   tab struk:", pr.url.split("?")[1][:40], "| isi:", (await pr.inner_text(".paper"))[:160].replace("\n", " | "))
        await pr.screenshot(path=SHOT + "s-struk.png", full_page=True)
        await pr.close()
        await pg.wait_for_timeout(500)
        print("   pesan kasir:", await pg.text_content("#cart-msg"), "| kwitansi kosong lagi:", await pg.text_content("#cart-count"))

        # ---- internet putus ----
        get("/__fail?on=1")
        await pg.fill("#p-nama", "Pak Offline"); await pg.click(".var >> nth=0"); await pg.click("[data-act=save]"); await pg.wait_for_timeout(600)
        print("3) offline ->", await pg.text_content("#cart-msg"), "| chip:", await pg.text_content("#sync-text"))
        get("/__fail?on=0")
        await pg.evaluate("window.dispatchEvent(new Event('online'))"); await pg.wait_for_timeout(1000)
        tx = dump()["sheets"]["Transaksi"]
        print("   online lagi -> chip:", await pg.text_content("#sync-text"), "| nota di sheet:", [r[0] for r in tx[1:]])
        await pg.evaluate("window.dispatchEvent(new Event('online'))"); await pg.wait_for_timeout(600)
        print("   kirim ulang tidak menggandakan:", len(dump()["sheets"]["Transaksi"]) == len(tx))

        # ---- dashboard terisi ----
        await pg.click("[data-view=dash]"); await pg.wait_for_timeout(900)
        await pg.hover("#chart-days .hit >> nth=13"); await pg.wait_for_timeout(200)
        await pg.screenshot(path=SHOT + "s-dash.png", full_page=True)
        print("4) dashboard: hari ini", await pg.text_content("#d-rev"), "| nota", await pg.text_content("#d-count"), "| delta", await pg.text_content("#d-delta"))

        # ---- rekap ----
        await pg.click("[data-view=rekap]"); await pg.click("[data-quick='7']"); await pg.wait_for_timeout(900)
        print("5) rekap 7 hari:", await pg.text_content("#r-rev"), "nota", await pg.text_content("#r-n"), "| tindakan", await pg.text_content("#r-tind"), "| obat", await pg.text_content("#r-obat"))
        await pg.screenshot(path=SHOT + "s-rekap-hari.png", full_page=True)
        await pg.click("[data-rtab=item]"); await pg.wait_for_timeout(200)
        await pg.screenshot(path=SHOT + "s-rekap-item.png", full_page=True)
        await pg.click("[data-rtab=nota]"); await pg.wait_for_timeout(200)
        rows = await pg.locator("#r-table tbody tr").count()
        print("   daftar nota:", rows, "baris | XSS di nama pasien tampil sebagai teks:", "<b onmouseover" in await pg.inner_text("#r-table"))
        await pg.screenshot(path=SHOT + "s-rekap-nota.png", full_page=True)
        async with pg.expect_download() as dl:
            await pg.click("[data-act=csv]")
        f = await (await dl.value).path()
        print("   CSV:", open(f, encoding="utf-8-sig").read().splitlines()[0][:80])

        # ---- menu: ubah harga ----
        await pg.click("[data-view=menu]"); await pg.wait_for_timeout(500)
        await pg.fill("#m-q", "Sendo Hylo"); await pg.click("[data-medit] >> nth=0"); await pg.fill("#m-harga", "95000"); await pg.click("#m-submit"); await pg.wait_for_timeout(500)
        print("6) menu lama diganti nama:", [k for k in dump()["sheets"] if k.startswith("Menu lama")], "| harga baru di kasir:",
              await pg.evaluate("document.querySelector('[data-view=kasir]').click(), document.getElementById('q').value='Sendo Hylo', document.getElementById('q').dispatchEvent(new Event('input')), document.querySelector('.var').innerText.replace(/\\n/g,' ')"))
        await pg.screenshot(path=SHOT + "s-menu.png")

        # ---- sesi berakhir ----
        get("/__expire")
        await pg.click("[data-view=rekap]"); await pg.wait_for_timeout(800)
        print("7) sesi kedaluwarsa -> kembali ke layar PIN:", await pg.is_visible("#v-login"))

        # ---- login kasir ----
        await pg.fill("#pin", "135790"); await pg.click("#login-form button"); await pg.wait_for_timeout(900)
        vis = [await pg.is_visible(f"[data-view={v}]") for v in ["dash", "kasir", "rekap", "menu", "set"]]
        print("8) kasir melihat tab [dash,kasir,rekap,menu,set]:", vis)

        # ---- mobile ----
        m = await (await b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2)).new_page()
        m.on("pageerror", lambda e: log.append("MOBILE " + str(e)))
        await m.goto(B + "/exec"); await m.fill("#pin", "135790"); await m.click("#login-form button"); await m.wait_for_timeout(900)
        await m.screenshot(path=SHOT + "s-m-dash.png", full_page=True)
        await m.click("[data-view=kasir]"); await m.click(".var >> nth=0"); await m.click(".var >> nth=5"); await m.wait_for_timeout(200)
        await m.screenshot(path=SHOT + "s-m-kasir.png")
        await b.close()
    print("log browser:", log or "bersih")

asyncio.run(main())
