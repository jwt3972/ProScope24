import sys, json, re, math, glob, os
import os
CHARTS = os.environ.get("PTFS_CHARTS", "../ptfs-charts")
WORK = "tools/maps/.work"
os.makedirs(WORK, exist_ok=True)
import numpy as np
from svgelements import SVG, Path, Shape, Text, Matrix
nav = json.loads(open("src/renderer/data/navdata.js").read()[len("export default "):].rstrip().rstrip(";"))
apts = {a["icao"]: a for a in nav["airports"]}
FT_PER_STUD = 1.8372
def analyze(path):
    svg = SVG.parse(path)
    rects, labels, grey = [], [], []
    for e in svg.elements():
        if isinstance(e, Text):
            t = (e.text or "").strip()
            m = re.fullmatch(r"0?(\d{1,2})([LCR]?)", t)
            if m and 1 <= int(m.group(1)) <= 36:
                x, y = e.x, e.y
                try:
                    M = Matrix(e.transform); x, y = M.point_in_matrix_space((e.x, e.y))
                except Exception: pass
                labels.append((int(m.group(1)), m.group(2), float(x), float(y)))
            continue
        if not isinstance(e, Shape): continue
        f = e.fill.hex if e.fill is not None and e.fill.value is not None else None
        p = Path(e)
        if f == "#b3b3b3":
            bb = p.bbox()
            if bb: grey.append(bb)
        if f != "#000000": continue
        try:
            pts = np.array([[q.x, q.y] for q in (p.point(i / 60) for i in range(61))])
        except Exception: continue
        c = pts.mean(0); u, s, vt = np.linalg.svd(pts - c, full_matrices=False)
        ax = vt[0]; proj = (pts - c) @ ax; cross = (pts - c) @ vt[1]
        L = proj.max() - proj.min(); W = cross.max() - cross.min()
        if W > 0 and L / W > 7 and L > 20:
            rects.append(dict(a=(c + ax * proj.min()).tolist(), b=(c + ax * proj.max()).tolist(), L=float(L), W=float(W)))
    if not rects: return None
    maxL = max(r["L"] for r in rects)
    rects = [r for r in rects if r["L"] > 0.35 * maxL]
    # merge collinear pieces (runway split by markings)
    merged = []
    for r in sorted(rects, key=lambda r: -r["L"]):
        a, b = np.array(r["a"]), np.array(r["b"]); d = (b - a) / np.linalg.norm(b - a)
        dup = False
        for m in merged:
            A, B = np.array(m["a"]), np.array(m["b"]); D = (B - A) / np.linalg.norm(B - A)
            off = abs(D[0] * (a - A)[1] - D[1] * (a - A)[0])
            if abs(np.dot(d, D)) > 0.995 and off < m["W"] * 1.5:
                pts = [A, B, a, b]; pr = [np.dot(q - A, D) for q in pts]
                m["a"], m["b"] = (A + D * min(pr)).tolist(), (A + D * max(pr)).tolist(); m["L"] = max(pr) - min(pr); dup = True; break
        if not dup: merged.append(dict(r))
    return merged, labels, grey, svg

def bearing(a, b): return (math.degrees(math.atan2(b[0] - a[0], -(b[1] - a[1]))) + 360) % 360

def georef(icao, path):
    res = analyze(path)
    if not res: return None
    rws, labels, grey, svg = res
    apt = apts.get(icao)
    if not apt: return None
    thetas, scales, mids, out = [], [], [], []
    for r in rws:
        a, b = np.array(r["a"]), np.array(r["b"])
        def nearest(p):
            best = None
            for n, side, x, y in labels:
                d = math.hypot(x - p[0], y - p[1])
                if best is None or d < best[0]: best = (d, n, side)
            return best
        la, lb = nearest(a), nearest(b)
        if not la or not lb: continue
        if la[0] > r["L"] * 0.5 or lb[0] > r["L"] * 0.5: continue
        ida, idb = f"{la[1]:02d}{la[2]}", f"{lb[1]:02d}{lb[2]}"
        h = la[1] * 10 % 360
        beta = bearing(a, b)
        thetas.append(math.radians(h - beta))
        length = None
        for rw in apt["runways"]:
            ids = {rw["a"].lstrip("0"), rw["b"].lstrip("0")}
            if ida.lstrip("0") in ids or idb.lstrip("0") in ids: length = rw["length"]
        if length: scales.append(length / FT_PER_STUD / r["L"])
        mids.append((a + b) / 2)
        out.append(dict(ids=[ida, idb], a=r["a"], b=r["b"], L=r["L"], W=r["W"], len_ft=length))
    if not thetas: return None
    th = math.atan2(np.mean(np.sin(thetas)), np.mean(np.cos(thetas)))
    spread = max(abs(math.degrees(math.atan2(math.sin(t - th), math.cos(t - th)))) for t in thetas)
    k = float(np.median(scales)) if scales else None
    return dict(icao=icao, theta=math.degrees(th), spread=spread, k=k, ks=scales, rw=out, mid=np.mean(mids, 0).tolist(), vb=[svg.viewbox.x, svg.viewbox.y, svg.viewbox.width, svg.viewbox.height] if svg.viewbox else None, grey=grey)

results = {}
for f in sorted(glob.glob(os.path.join(CHARTS, "*", "*", "* Ground Chart.svg"))):
    if "/_" in f: continue
    icao = os.path.basename(f).split()[0]
    try: r = georef(icao, f)
    except Exception as ex: print(icao, "ERR", ex); continue
    if not r: print(icao, "no georef"); continue
    r["file"] = f; results[icao] = r
    print(icao, "theta %.1f spread %.1f k %s" % (r["theta"], r["spread"], r["k"] and round(r["k"], 2)), [x["ids"] for x in r["rw"]], [round(x, 2) for x in r["ks"]])
json.dump(results, open(os.path.join(WORK, "georef.json"), "w"))
