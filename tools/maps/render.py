import json, re, math, asyncio, os, base64
import os
CHARTS = os.environ.get("PTFS_CHARTS", "../ptfs-charts")
WORK = "tools/maps/.work"
os.makedirs(WORK, exist_ok=True)
import numpy as np
from svgelements import SVG, Text, Matrix
from playwright.async_api import async_playwright
from PIL import Image
G = json.load(open(os.path.join(WORK, "georef.json")))
nav = json.loads(open("src/renderer/data/navdata.js").read()[len("export default "):].rstrip().rstrip(";"))
apts = {a["icao"]: a for a in nav["airports"]}
OUT = "src/renderer/data/ground"; os.makedirs(OUT, exist_ok=True)
CSS = """<style>text,tspan,flowRoot{display:none!important}image{filter:invert(1) brightness(.42)}</style>"""
def recolor(s):
    rep = {"#ffffff": "none", "#fff": "none", "white": "none", "#d0d0ff": "none", "#ccccff": "none", "#000000": "#6b6b6b", "black": "#6b6b6b", "#b3b3b3": "#343434", "#cccccc": "#2e2e2e", "#999999": "#3c3c3c", "#808080": "#454545", "#666666": "#555555", "#4d4d4d": "#606060", "#ad005b": "none"}
    def sub(m):
        k = m.group(2).lower(); return m.group(1) + rep.get(k, m.group(2))
    s = re.sub(r'((?:fill|stroke)\s*[:=]\s*"?)(#[0-9a-fA-F]{3,6}|white|black)', sub, s)
    return s
async def main():
    meta = {}
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for icao, r in G.items():
            if r["k"] is None or icao not in apts: continue
            svgdoc = SVG.parse(r["file"])
            W, H = svgdoc.width, svgdoc.height
            pts = np.array([q for x in r["rw"] for q in (x["a"], x["b"])])
            for bb in r["grey"]: pts = np.vstack([pts, [[bb[0], bb[1]], [bb[2], bb[3]]]])
            lo, hi = pts.min(0), pts.max(0); pad = (hi - lo) * 0.05 + 3
            lo, hi = np.maximum(lo - pad, 0), np.minimum(hi + pad, [W, H])
            k = r["k"]; studs = (hi - lo) * k
            s = min(2600 / max(hi - lo), max(1.0, 1.4 / k * 1.0) * 1.0) if False else 2600 / max(hi - lo)
            raw = open(r["file"], encoding="utf-8").read()
            raw = re.sub(r"<\?xml[^>]*>", "", raw)
            raw = recolor(raw)
            raw = re.sub(r"(<svg\b[^>]*>)", lambda m: m.group(1) + CSS, raw, count=1)
            html = f"<html><body style='margin:0;background:transparent'><div style='width:{W*s}px;height:{H*s}px'>{raw}</div></body></html>"
            html = re.sub(r'(<svg\b[^>]*?)\swidth="[^"]*"', r'\1', html, count=1)
            html = re.sub(r'(<svg\b[^>]*?)\sheight="[^"]*"', r'\1', html, count=1)
            html = html.replace("<svg", f"<svg width='{W*s}' height='{H*s}' preserveAspectRatio='none'", 1)
            pg = await b.new_page(viewport={"width": int(W * s) + 2, "height": int(H * s) + 2})
            tmp = f"/tmp/g_{icao}.html"; open(tmp, "w", encoding="utf-8").write(html)
            await pg.goto("file://" + tmp); await pg.wait_for_timeout(300)
            png = f"/tmp/g_{icao}.png"
            await pg.screenshot(path=png, clip={"x": lo[0] * s, "y": lo[1] * s, "width": (hi - lo)[0] * s, "height": (hi - lo)[1] * s}, omit_background=True)
            await pg.close()
            im = Image.open(png); im.save(f"{OUT}/{icao}.webp", "WEBP", quality=82, method=6)
            th = math.radians(r["theta"]); c, sn = math.cos(th), math.sin(th)
            arp = np.array([apts[icao]["x"], apts[icao]["y"]]); mid = np.array(r["mid"])
            def g(ch):
                v = (np.array(ch) - mid) * k
                return (arp + np.array([v[0] * c - v[1] * sn, v[0] * sn + v[1] * c])).round(1).tolist()
            labels = []
            for e in svgdoc.elements():
                if not isinstance(e, Text): continue
                t = (e.text or "").strip()
                if not t or len(t) > 6: continue
                x, y = float(e.x), float(e.y)
                try: x, y = Matrix(e.transform).point_in_matrix_space((e.x, e.y))
                except Exception: pass
                if not (lo[0] <= x <= hi[0] and lo[1] <= y <= hi[1]): continue
                if re.fullmatch(r"\d{3}°|Elev.*|\d+'|\d+m|HS\d*|N|10-9", t): continue
                labels.append([t] + g((x, y)))
            rws = []
            for x in r["rw"]:
                rws.append({"ids": x["ids"], "a": g(x["a"]), "b": g(x["b"]), "w": round(x["W"] * k, 1)})
            meta[icao] = {"img": f"data/ground/{icao}.webp", "w": im.width, "h": im.height, "o": g(lo), "ux": g((lo[0] + (hi - lo)[0], lo[1])), "uy": g((lo[0], lo[1] + (hi - lo)[1])), "labels": labels, "rwys": rws}
            print(icao, im.size, os.path.getsize(f"{OUT}/{icao}.webp") // 1024, "KB", len(labels), "labels")
        await b.close()
    open("src/renderer/data/grounddata.js", "w").write("export default " + json.dumps(meta) + ";\n")
asyncio.run(main())
