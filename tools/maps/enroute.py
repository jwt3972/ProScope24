import sys, json
import os
CHARTS = os.environ.get("PTFS_CHARTS", "../ptfs-charts")
WORK = "tools/maps/.work"
os.makedirs(WORK, exist_ok=True)
from svgelements import SVG, Path, Shape, Color
M = json.load(open(os.path.join(WORK, "M.json")))
CT = (tuple(M[0]), tuple(M[1]))
def g(x, y): return (round(CT[0][0]*x+CT[0][1]*y+CT[0][2], 1), round(CT[1][0]*x+CT[1][1]*y+CT[1][2], 1))
svg = SVG.parse(os.path.join(CHARTS, "Airspace map", "Enroute Chart PTFS.svg"))
land, fir = [], []
def subpaths(path, step=1.5):
    out = []
    for sp in path.as_subpaths():
        sp = Path(sp)
        L = sp.length(error=1e-3)
        if L < 3: continue
        n = max(4, int(L / step))
        pts = [sp.point(i / n) for i in range(n + 1)]
        out.append([g(p.x, p.y) for p in pts])
    return out
for e in svg.elements():
    if not isinstance(e, Shape): continue
    p = Path(e)
    fill = e.fill.hex if e.fill is not None and e.fill.value is not None else None
    stroke = e.stroke.hex if e.stroke is not None and e.stroke.value is not None else None
    if fill in ("#ffffff",) and (stroke is None):
        bb = p.bbox()
        if bb and (bb[2]-bb[0]) * (bb[3]-bb[1]) > 30:
            land += subpaths(p)
    elif stroke and stroke.lower() == "#2349f5":
        fir += subpaths(p, 3)
r = lambda L: [[round(x), round(y)] for x, y in L]
open("src/renderer/data/mapdata.js", "w").write("export default " + json.dumps({"land": [r(p) for p in land], "fir": [r(p) for p in fir]}, separators=(",", ":")) + ";\n")
print(len(land), len(fir), sum(len(x) for x in land))
