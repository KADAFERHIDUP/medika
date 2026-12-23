import asyncio, os, json, urllib.request, datetime, random
from playwright.async_api import async_playwright
B="http://127.0.0.1:"+os.environ.get("PORT","8810"); OUT=os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),"docs","img")+"/"
def req(p,d=None):
    r=urllib.request.Request(B+p,data=json.dumps(d).encode() if d is not None else None,method="POST" if d is not None else "GET")
    return urllib.request.urlopen(r).read().decode()
req("/__reset")
# riwayat 13 hari terakhir (format baris persis seperti yang ditulis aplikasi)
random.seed(4)
names=["Ibu Rahmah","Pak Zulkifli","Nurul Aini","Teuku Fajar","Cut Mutia","Pak Hasan","Ibu Salma","Rizki Maulana","Dewi Sartika","Pak Ilyas"]
items=[("Pemeriksaan Mata Umum","per kunjungan","Tindakan",150000),("Pemeriksaan Refraksi / Kacamata","per kunjungan","Tindakan",100000),("Sendo","1 papan","Obat",100000),("Polydex","Botol","Obat",75000),("Sendo Hylo","Minidose (5 biji)","Obat",85000),("Cek Tekanan Bola Mata (Tonometri)","per pemeriksaan","Tindakan",50000)]
tx=[["Nota","Tanggal","Pasien","Item","Total","Catatan","No RM/HP","Subtotal","Diskon","Metode","Dibayar","Kembalian","Petugas","Ref"]]
det=[["Nota","Tanggal","Item","Satuan","Kategori","Harga","Qty","Subtotal"]]
today=datetime.datetime.now()
for back in range(13,0,-1):
    day=today-datetime.timedelta(days=back)
    if day.weekday()==6: continue
    for n in range(random.randint(2,6)):
        t=day.replace(hour=8+n,minute=random.randint(0,59))
        pick=random.sample(items,random.randint(1,3)); tot=sum(i[3] for i in pick)
        nota=f"MM-{t:%y%m%d}-{n+1:03d}"; met=random.choice(["Tunai","Tunai","QRIS","Transfer"])
        tx.append([nota,t.isoformat(),random.choice(names),", ".join(f"{i[0]} ({i[1]}) x1" for i in pick),tot,"","",tot,0,met,tot,0,"kasir","seed"+nota])
        for i in pick: det.append([nota,t.isoformat(),i[0],i[1],i[2],i[3],1,i[3]])
req("/__seed",{"Transaksi":tx,"Detail":det})
rpc=lambda fn,*a: json.loads(req("/rpc",{"fn":fn,"args":list(a)}))["result"]
tok=rpc("setupPins","246810","135790")["data"]["token"]
rpc("api",tok,"rebuildDaily",{})
for k,(nm,its,met) in enumerate([("Ibu Rahmah",[{"id":"t1","qty":1},{"id":"o6a","qty":1}],"Tunai"),("Pak Zulkifli",[{"id":"t2","qty":1}],"QRIS"),("Nurul Aini",[{"id":"o1b","qty":2}],"Tunai")]):
    rpc("api",tok,"saveTx",{"ref":f"rshot{k}xxxxxxx","pasien":nm,"items":its,"metode":met})
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path=os.environ.get("CHROME") or None)
        c=await b.new_context(viewport={"width":1440,"height":1000},device_scale_factor=1)
        pg=await c.new_page()
        await pg.goto(B+"/exec"); await pg.fill("#pin","246810"); await pg.click("#login-form button"); await pg.wait_for_timeout(1200)
        await pg.screenshot(path=OUT+"dashboard.jpg",quality=88,full_page=True)
        await pg.click("[data-view=kasir]"); await pg.fill("#p-nama","Teuku Fajar"); await pg.fill("#p-hp","0852-6000-1122")
        for sel in [".var >> nth=0",".var >> nth=8",".var >> nth=8"]: await pg.click(sel)
        await pg.click("#quick button >> nth=1"); await pg.wait_for_timeout(200)
        await pg.screenshot(path=OUT+"kasir.jpg",quality=88)
        await pg.click("[data-view=rekap]"); await pg.click("[data-quick='7']"); await pg.wait_for_timeout(1000)
        await pg.screenshot(path=OUT+"rekap.jpg",quality=88,full_page=True)
        m=await (await b.new_context(viewport={"width":390,"height":844},device_scale_factor=2)).new_page()
        await m.goto(B+"/exec"); await m.fill("#pin","135790"); await m.click("#login-form button"); await m.wait_for_timeout(1000)
        await m.screenshot(path=OUT+"mobile.jpg",quality=85)
        await b.close()
asyncio.run(main())
