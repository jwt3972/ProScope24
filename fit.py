import json, numpy as np
import os
CHARTS = os.environ.get("PTFS_CHARTS", "../ptfs-charts")
WORK = "tools/maps/.work"
os.makedirs(WORK, exist_ok=True)
from svgelements import SVG, Path, Shape
nav = json.loads(open("src/renderer/data/navdata.js").read()[len("export default "):].rstrip().rstrip(";"))
fx = np.array([[f["x"], f["y"]] for f in nav["fixes"]])
svg = SVG.parse(os.path.join(CHARTS, "Airspace map", "Enroute Chart PTFS.svg"))
cands = []
for e in svg.elements():
    if not isinstance(e, Shape): continue
    bb = Path(e).bbox()
    if not bb: continue
    w, h = bb[2]-bb[0], bb[3]-bb[1]
    if 6 < w < 16 and 6 < h < 16 and abs(w-h) < 4:
        cands.append(((bb[0]+bb[2])/2, (bb[1]+bb[3])/2))
C = np.array(cands); print(len(C))
CT = np.array([[35.870379, -0.0050972925, -67774.431], [-0.0075117301, 36.235099, -48155.355]])
best = None
for s in np.linspace(2.0, 2.4, 41):
    G = (CT @ np.c_[C*s, np.ones(len(C))].T).T
    d = np.sqrt(((G[:, None, :]-fx[None])**2).sum(-1)).min(1)
    score = np.sort(d)[:60].mean()
    if best is None or score < best[0]: best = (score, s)
print(best)
s = best[1]
A = CT.copy()
M = np.array([[s*A[0,0], s*A[0,1], A[0,2]], [s*A[1,0], s*A[1,1], A[1,2]]])
for it in range(6):
    G = (M @ np.c_[C, np.ones(len(C))].T).T
    D = np.sqrt(((G[:, None, :]-fx[None])**2).sum(-1)); j = D.argmin(1); d = D.min(1)
    keep = d < np.percentile(d, 50) if it < 3 else d < 300
    X = np.c_[C[keep], np.ones(keep.sum())]; Y = fx[j[keep]]
    M = np.linalg.lstsq(X, Y, rcond=None)[0].T
    print(it, keep.sum(), np.median(d[keep]).round(1))
json.dump(M.tolist(), open(os.path.join(WORK, "M.json"), "w")); print(M)
