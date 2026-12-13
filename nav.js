import { STUDS_PER_NM, dirVec, rwyHeading, bearing, dist } from "./util.js";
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

export async function loadNav() {
  let overrides = {};
  try {
    overrides = JSON.parse(localStorage.getItem("nav.overrides") || "{}");
  } catch {}
  const fixes = raw.fixes.filter((f) => Number.isFinite(f.x) && Number.isFinite(f.y));
  const fixMap = new Map(fixes.map((f) => [f.id.toUpperCase(), f]));
  const images = new Map();
  const airports = raw.airports.map((a) => {
    const apt = { ...a, ...(overrides[a.icao] || {}) };
    const g = ground[a.icao];
    if (g) {
      apt.chart = g;
      const img = new Image();
      img.src = g.img;
      images.set(a.icao, img);
      apt.chart.image = img;
      apt.chart.stands = g.labels.filter(([t]) => /^\d{1,3}[A-Z]?$/.test(t)).map(([t, x, y]) => ({ id: t, x, y }));
    }
    apt.rwys = g && g.rwys.length ? chartRunways(apt, g) : synthRunways(apt);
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
