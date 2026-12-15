import { STUDS_PER_NM, dirVec, rwyHeading, bearing, dist, ASSET_BASE } from "./util.js";
import raw from "../../data/navdata.js";
import ground from "../../data/grounddata.js";
import mapdata from "../../data/mapdata.js";

const FT_PER_STUD = 1.8372;
const PARALLEL_SPACING = 0.22 * STUDS_PER_NM;
const DEFAULT_LENGTH_FT = 6000;
const DEFAULT_WIDTH = 40;

function runway(ids, a, b, width) {
  const hdg = bearing(a, b);
  const len = dist(a, b);
  const d = dirVec(hdg);
  return {
    ids, hdg, len, width, dir: d,
    center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    thr: { [ids[0]]: { x: a.x, y: a.y, hdg }, [ids[1]]: { x: b.x, y: b.y, hdg: (hdg + 180) % 360 } },
  };
}

function chartRunways(apt, g) {
  return g.rwys.map((r) => runway(r.ids, { x: r.a[0], y: r.a[1] }, { x: r.b[0], y: r.b[1] }, Math.max(25, r.w)));
}

function synthRunways(apt) {
  return apt.runways.map((r) => {
    const hdg = rwyHeading(r.a);
    const d = dirVec(hdg);
    const right = dirVec(hdg + 90);
    const side = (r.a.match(/[LCR]$/) || [""])[0];
    const off = side === "L" ? -PARALLEL_SPACING : side === "R" ? PARALLEL_SPACING : 0;
    const len = (r.length || DEFAULT_LENGTH_FT) / FT_PER_STUD;
    const c = { x: apt.x + right.x * off, y: apt.y + right.y * off };
    return runway([r.a, r.b], { x: c.x - (d.x * len) / 2, y: c.y - (d.y * len) / 2 }, { x: c.x + (d.x * len) / 2, y: c.y + (d.y * len) / 2 }, DEFAULT_WIDTH);
  });
}

const ALIGN_KEY = "nav.align";
const aligns = {};
try { localStorage.removeItem(ALIGN_KEY); } catch {}

function alignFn(apt) {
  const { dx, dy, rot, scale } = apt.align;
  const r = (rot * Math.PI) / 180;
  const c = Math.cos(r) * scale;
  const s = Math.sin(r) * scale;
  return ([x, y]) => {
    const vx = x - apt.x;
    const vy = y - apt.y;
    return [apt.x + vx * c - vy * s + dx, apt.y + vx * s + vy * c + dy];
  };
}

export function chartImage(c) {
  if (!c.image) {
    const img = new Image();
    img.decoding = "async";
    if (ASSET_BASE) img.onerror = () => { img.onerror = null; img.src = c.img; };
    img.src = ASSET_BASE + c.img;
    c.image = img;
  }
  return c.image;
}

export function applyAlign(apt) {
  if (apt.base) {
    const f = alignFn(apt);
    const b = apt.base;
    Object.assign(apt.chart, { o: f(b.o), ux: f(b.ux), uy: f(b.uy) });
    apt.chart.labels = b.labels.map(([t, x, y]) => [t, ...f([x, y])]);
    apt.chart.stands = apt.chart.labels.filter(([t]) => /^\d{1,3}[A-Z]?$/.test(t)).map(([t, x, y]) => ({ id: t, x, y }));
    apt.rwys = b.rwys.length
      ? b.rwys.map((r) => { const a = f(r.a); const e = f(r.b); return runway(r.ids, { x: a[0], y: a[1] }, { x: e[0], y: e[1] }, Math.max(25, r.w * apt.align.scale)); })
      : synthRunways(apt);
  } else {
    apt.rwys = synthRunways(apt);
  }
}

export function saveAlign(apt) {
  const a = apt.align;
  if (!a.dx && !a.dy && !a.rot && a.scale === 1) delete aligns[apt.icao];
  else aligns[apt.icao] = { dx: +a.dx.toFixed(1), dy: +a.dy.toFixed(1), rot: +a.rot.toFixed(3), scale: +a.scale.toFixed(4) };
  try { localStorage.setItem(ALIGN_KEY, JSON.stringify(aligns)); } catch {}
}

function nearestOnRunways(p, rwys) {
  let best = null;
  for (const r of rwys) {
    const [i1, i2] = r.ids;
    const a = r.thr[i1];
    const b = r.thr[i2];
    const vx = b.x - a.x;
    const vy = b.y - a.y;
    const L2 = vx * vx + vy * vy || 1;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / L2));
    const q = { x: a.x + vx * t, y: a.y + vy * t };
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (!best || d < best.d) best = { q, d };
  }
  return best;
}

export function autoAlign(apt, pts) {
  if (!apt.base || pts.length < 12) return null;
  const start = { ...apt.align };
  let gate = 900;
  let used = 0;
  for (let it = 0; it < 25; it++) {
    const pairs = [];
    for (const p of pts) {
      const n = nearestOnRunways(p, apt.rwys);
      if (n && n.d < gate) pairs.push([n.q, p]);
    }
    used = pairs.length;
    if (pairs.length < 8) { apt.align = start; applyAlign(apt); return null; }
    let qx = 0, qy = 0, px = 0, py = 0;
    for (const [q, p] of pairs) { qx += q.x; qy += q.y; px += p.x; py += p.y; }
    qx /= pairs.length; qy /= pairs.length; px /= pairs.length; py /= pairs.length;
    let sxx = 0, sxy = 0;
    for (const [q, p] of pairs) {
      const ax = q.x - qx, ay = q.y - qy, bx = p.x - px, by = p.y - py;
      sxx += ax * bx + ay * by;
      sxy += ax * by - ay * bx;
    }
    const th = Math.max(-0.05, Math.min(0.05, Math.atan2(sxy, sxx)));
    const c = Math.cos(th), s = Math.sin(th);
    const tx = px - (qx * c - qy * s);
    const ty = py - (qx * s + qy * c);
    const cdx = apt.x + apt.align.dx;
    const cdy = apt.y + apt.align.dy;
    apt.align.rot += (th * 180) / Math.PI;
    apt.align.dx = cdx * c - cdy * s + tx - apt.x;
    apt.align.dy = cdx * s + cdy * c + ty - apt.y;
    applyAlign(apt);
    gate = Math.max(150, gate * 0.75);
  }
  let err = 0;
  for (const p of pts) { const n = nearestOnRunways(p, apt.rwys); err += Math.min(n ? n.d : 300, 300); }
  return { used, err: err / pts.length };
}

export async function loadNav() {
  let overrides = {};
  try {
    overrides = JSON.parse(localStorage.getItem("nav.overrides") || "{}");
  } catch {}
  const fixes = raw.fixes.filter((f) => Number.isFinite(f.x) && Number.isFinite(f.y));
  const fixMap = new Map(fixes.map((f) => [f.id.toUpperCase(), f]));
  const airports = raw.airports.map((a) => {
    const apt = { ...a, ...(overrides[a.icao] || {}) };
    const g = ground[a.icao];
    if (g) {
      apt.base = { o: g.o, ux: g.ux, uy: g.uy, labels: g.labels, rwys: g.rwys };
      apt.chart = { img: g.img, w: g.w, h: g.h, image: null };
    }
    apt.align = aligns[a.icao] || { dx: 0, dy: 0, rot: 0, scale: 1 };
    applyAlign(apt);
    apt.sidLines = apt.sids
      .map((s) => ({ name: s.name, pts: s.route.map((id) => fixMap.get(id.toUpperCase())).filter(Boolean) }))
      .filter((s) => s.pts.length);
    return apt;
  });
  const aptMap = new Map(airports.map((a) => [a.icao, a]));
  for (const a of airports) fixMap.set(a.icao, { id: a.icao, kind: "apt", x: a.x, y: a.y });
  const types = new Map(raw.types.map((t) => [t.game.toLowerCase(), t]));

  const findAirport = (s) => {
    if (!s) return null;
    const u = String(s).trim().toUpperCase();
    if (aptMap.has(u)) return aptMap.get(u);
    return airports.find((a) => u.includes(a.name.toUpperCase()) || a.name.toUpperCase().includes(u)) || null;
  };
  const typeCode = (game) => {
    if (!game) return "????";
    const t = types.get(String(game).toLowerCase());
    if (t) return t.icao;
    const m = String(game).toUpperCase().match(/[A-Z]\d{2,3}[A-Z]?/);
    return m ? m[0].slice(0, 4) : String(game).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
  };
  const wake = (game) => {
    const t = types.get(String(game || "").toLowerCase());
    const c = typeCode(game);
    if (/^(A38|B74|B77|B78|A33|A34|A35|B76|C5|AN2|C17|KC1|B52)/.test(c)) return "H";
    if (t?.cat === "Light" || t?.cat === "Helicopter" || /^(C1|PA|DA|SR2|DHC|BE)/.test(c)) return "L";
    return "M";
  };
  const nearestAirport = (p) => {
    let best = null;
    let bd = Infinity;
    for (const a of airports) {
      const d = Math.hypot(a.x - p.x, a.y - p.y);
      if (d < bd) { bd = d; best = a; }
    }
    return { apt: best, d: bd };
  };
  const nearestStand = (p, apt) => {
    if (!apt?.chart?.stands) return null;
    let best = null;
    let bd = 260;
    for (const s of apt.chart.stands) {
      const d = Math.hypot(s.x - p.x, s.y - p.y);
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  };

  return { airports, aptMap, fixes, fixMap, findAirport, typeCode, wake, nearestAirport, nearestStand, land: mapdata.land, fir: mapdata.fir, source: raw.source };
}
