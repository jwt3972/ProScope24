import { STUDS_PER_NM, D2R, angDiff, bearing, dirVec, dist, pad, utc, clamp, say, spokenRunway, beep } from "../core/util.js";
import { drawBase, drawButtons, layoutButtons } from "./maps.js";
import { applyAlign, saveAlign, autoAlign } from "../core/nav.js";

export const ASDE_DEFAULTS = { tags: true, voice: true, airborne: true, labels: true, bright: 100 };

const TB_H = 34;
const STYLE = {
  bg: "#1d2228", border: "#46505c", text: "#d6dde4",
  activeBg: "#2f5f86", activeBorder: "#9cc8ec", activeText: "#ffffff",
  font: "11px Segoe UI, Arial, sans-serif", lh: 12,
};
const COL = { bg: "#111111", rwy: "#4b5159", rwyEdge: "#6c737c", label: "#e8e8e8", dep: "#5fc8ff", arr: "#ffd45f", other: "#d8d8d8", air: "#9fe39f", alert: "#ff3b3b" };

function alignDefs(sc, app) {
  const apt = app.focusApt();
  if (!apt) return [{ label: "NO AIRPORT", click: () => { sc.align = false; } }];
  const al = apt.align;
  const pts = app.alignPts?.get(apt.icao) || [];
  const done = () => { saveAlign(apt); sc.align = false; app.response = `${apt.icao} ALIGN SAVED`; app.wins?.push(app.response); };
  return [
    { w: 2.4, label: "DRAG MAP TO LINE UP", active: true, click: () => {} },
    { w: 1.4, label: `ROT ${al.rot >= 0 ? "+" : ""}${al.rot.toFixed(2)}\u00b0`, adjust: (d) => { al.rot += d * 0.25; applyAlign(apt); } },
    { w: 1.4, label: `SIZE ${(al.scale * 100).toFixed(1)}%`, adjust: (d) => { al.scale = Math.max(0.5, Math.min(2, al.scale * (1 + d * 0.005))); applyAlign(apt); } },
    { w: 1.5, label: `AUTO (${pts.length} PTS)`, click: () => {
      const r = autoAlign(apt, pts);
      app.response = r ? `AUTO ALIGN OK, ${r.used} PTS, AVG ERR ${Math.round(r.err)} STUDS` : `NEED MORE DATA: WATCH ${Math.max(0, 12 - pts.length)}+ MORE TAKEOFF/LANDING ROLL PTS`;
      app.wins?.push(app.response);
    } },
    { w: 1.3, label: "COPY VALUES", click: () => {
      const t = `${apt.icao} align dx=${al.dx.toFixed(1)} dy=${al.dy.toFixed(1)} rot=${al.rot.toFixed(3)} scale=${al.scale.toFixed(4)}`;
      try { navigator.clipboard.writeText(t); } catch {}
      app.response = t; app.wins?.push(t);
    } },
    { label: "RESET", click: () => { Object.assign(al, { dx: 0, dy: 0, rot: 0, scale: 1 }); applyAlign(apt); } },
    { label: "SAVE", click: done },
  ];
}

function tbDefs(sc, app) {
  const s = sc.set;
  const tog = (k, label) => ({ label, active: s[k], click: () => { s[k] = !s[k]; } });
  if (sc.align) return alignDefs(sc, app);
  return [
    { w: 1.4, label: `RANGE ${sc.view.range.toFixed(1)}`, adjust: (d) => { sc.view.range = clamp(+(sc.view.range * (d > 0 ? 1.15 : 1 / 1.15)).toFixed(2), 0.2, 8); } },
    { w: 1.4, label: `ROTATE ${pad(Math.round(sc.view.rot), 3)}`, adjust: (d) => { sc.view.rot = (sc.view.rot + d * 5 + 360) % 360; } },
    { label: "CENTER", click: () => { const a = app.focusApt(); if (a) { sc.view.cx = a.x; sc.view.cy = a.y; } } },
    { label: "ALIGN", click: () => { sc.align = true; } },
    tog("tags", "TAGS"), tog("airborne", "ARR AIR"), tog("labels", "RWY LBL"), tog("voice", "VOICE"),
    { label: `BRT ${s.bright}`, adjust: (d) => { s.bright = clamp(s.bright + d * 5, 20, 100); } },
    { label: "HELP", click: () => app.toggleHelp() },
  ];
}

function plane(ctx, x, y, hdg, size, color, rot) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((hdg - rot) * D2R);
  ctx.scale(size / 10, size / 10);
  ctx.beginPath();
  ctx.moveTo(0, -10);
  ctx.lineTo(1.6, -6);
  ctx.lineTo(1.6, -2);
  ctx.lineTo(9, 3);
  ctx.lineTo(9, 5);
  ctx.lineTo(1.6, 2.5);
  ctx.lineTo(1.2, 7);
  ctx.lineTo(4, 9);
  ctx.lineTo(4, 10.5);
  ctx.lineTo(0, 9.5);
  ctx.lineTo(-4, 10.5);
  ctx.lineTo(-4, 9);
  ctx.lineTo(-1.2, 7);
  ctx.lineTo(-1.6, 2.5);
  ctx.lineTo(-9, 5);
  ctx.lineTo(-9, 3);
  ctx.lineTo(-1.6, -2);
  ctx.lineTo(-1.6, -6);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function onRunway(t, rw, margin = 60) {
  const rel = { x: t.x - rw.center.x, y: t.y - rw.center.y };
  const along = rel.x * rw.dir.x + rel.y * rw.dir.y;
  const cross = Math.abs(rel.x * -rw.dir.y + rel.y * rw.dir.x);
  return Math.abs(along) <= rw.len / 2 + margin && cross <= rw.width / 2 + margin;
}

export function runwayAlerts(store, apt) {
  const out = [];
  if (!apt) return out;
  const tracks = [...store.tracks.values()].filter((t) => !t.coast);
  for (const rw of apt.rwys) {
    const occ = tracks.filter((t) => t.onGround && onRunway(t, rw));
    for (const id of rw.ids) {
      const thr = rw.thr[id];
      const arrivals = tracks.filter((t) => {
        if (t.onGround || t.alt > 1300) return false;
        const d = dist(t, thr);
        if (d > 2.2 * STUDS_PER_NM || d < 30) return false;
        return angDiff(t.hdg, thr.hdg) < 30 && angDiff(bearing(t, thr), thr.hdg) < 15;
      });
      if (arrivals.length && occ.length) {
        out.push({ key: `occ-${id}`, rwy: id, text: `RWY ${id} OCCUPIED  ${arrivals.map((a) => store.acid(a)).join(" ")}`, voice: `Warning, runway ${spokenRunway(id)} occupied`, tracks: [...arrivals, ...occ] });
      }
    }
    const fast = occ.filter((t) => t.gs > 40);
    if (fast.length && occ.length >= 2) {
      out.push({ key: `col-${rw.ids[0]}`, rwy: rw.ids[0], text: `RWY ${rw.ids.join("/")} TRAFFIC  ${occ.map((a) => store.acid(a)).join(" ")}`, voice: `Warning, runway ${spokenRunway(rw.ids[0])}, traffic`, tracks: occ });
    }
  }
  return out;
}

export function drawAsde(ctx, sc, app) {
  const { store } = app;
  const r = sc.rect;
  const s = sc.set;
  const apt = app.focusApt();
  const scope = { x: r.x, y: r.y + TB_H, w: r.w, h: r.h - TB_H };
  const view = sc.view;
  const scale = view.scale(scope);
  const now = Date.now();
  const blink = Math.floor(now / 400) % 2 === 0;

  ctx.save();
  ctx.fillStyle = COL.bg;
  ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.beginPath();
  ctx.rect(scope.x, scope.y, scope.w, scope.h);
  ctx.clip();
  ctx.globalAlpha = s.bright / 100;

  const alerts = runwayAlerts(store, apt);
  const alertRwys = new Set(alerts.map((a) => a.rwy));
  const alertTracks = new Set(alerts.flatMap((a) => a.tracks));

  drawBase(ctx, { ...sc, rect: scope }, app.nav, { land: true, fir: false, gnd: true, labels: s.labels, landFill: "#1b1b1b", landStroke: "#3a3a3a", labelColor: "#cfcfcf" });
  for (const a of app.nav.airports) {
    if (Math.hypot(a.x - view.cx, a.y - view.cy) > (view.range + 3) * STUDS_PER_NM) continue;
    const charted = !!(a.chart && a.chart.image.naturalWidth);
    for (const rw of a.rwys) {
      const [i1, i2] = rw.ids;
      const p1 = view.toScreen(rw.thr[i1], scope);
      const p2 = view.toScreen(rw.thr[i2], scope);
      const w = Math.max(4, rw.width * scale);
      const hot = alertRwys.has(i1) || alertRwys.has(i2);
      if (charted) {
        if (hot && blink) {
          ctx.strokeStyle = "rgba(255,40,40,0.55)";
          ctx.lineWidth = w + 4;
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.stroke();
          ctx.lineWidth = 1;
        }
      } else {
      ctx.lineCap = "butt";
      ctx.strokeStyle = COL.rwyEdge;
      ctx.lineWidth = w + 2;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      ctx.strokeStyle = hot && blink ? "#7a1f1f" : COL.rwy;
      ctx.lineWidth = w;
      ctx.stroke();
      ctx.lineWidth = 1;
      ctx.strokeStyle = "rgba(255,255,255,0.35)";
      ctx.setLineDash([Math.max(4, 40 * scale), Math.max(4, 40 * scale)]);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      ctx.setLineDash([]);
      }
      if (s.labels) {
        ctx.fillStyle = COL.label;
        ctx.font = "bold 13px Segoe UI, Arial, sans-serif";
        ctx.textAlign = "center";
        for (const id of rw.ids) {
          const thr = rw.thr[id];
          const back = dirVec(thr.hdg + 180);
          const lp = view.toScreen({ x: thr.x + back.x * 160, y: thr.y + back.y * 160 }, scope);
          ctx.fillText(id, lp.x, lp.y + 5);
        }
        ctx.textAlign = "left";
      }
    }
  }

  sc.hits = [];
  const size = clamp(scale * 120, 9, 26);
  for (const t of store.tracks.values()) {
    if (!t.onGround && (!s.airborne || t.alt > 3000)) continue;
    const p = view.toScreen(t, scope);
    if (p.x < scope.x - 30 || p.x > scope.x + scope.w + 30 || p.y < scope.y - 30 || p.y > scope.y + scope.h + 30) continue;
    const isDep = apt && t.fp?.dep === apt.icao;
    const isArr = apt && t.fp?.arr === apt.icao;
    let c = !t.onGround ? COL.air : isDep ? COL.dep : isArr ? COL.arr : COL.other;
    if (alertTracks.has(t) && blink) c = COL.alert;
    if (t.flash > now && blink) c = "#ffff00";
    plane(ctx, p.x, p.y, t.hdg, size, c, view.rot);
    let box = null;
    if (s.tags) {
      ctx.font = "12px Consolas, 'Lucida Console', monospace";
      const l1 = t.onGround ? store.acid(t) : `${store.acid(t)} ${store.flStr(t)}`;
      const l2 = t.onGround ? `${t.type} ${Math.round(t.gs)}` : `${t.type} ${pad(clamp(Math.round(t.alt / 100), 0, 999), 3)}`;
      const ox = p.x + size + 6;
      const oy = p.y - size - 4;
      ctx.strokeStyle = "rgba(220,220,220,0.6)";
      ctx.beginPath();
      ctx.moveTo(p.x + size * 0.5, p.y - size * 0.5);
      ctx.lineTo(ox - 2, oy + 4);
      ctx.stroke();
      ctx.fillStyle = c === COL.alert ? COL.alert : "#ffffff";
      ctx.fillText(l1, ox, oy);
      ctx.fillStyle = "#b9c3cc";
      ctx.fillText(l2, ox, oy + 14);
      box = { x: ox, y: oy - 12, w: Math.max(ctx.measureText(l1).width, ctx.measureText(l2).width), h: 28 };
    }
    sc.hits.push({ t, x: p.x, y: p.y, r: size, box });
  }
  ctx.globalAlpha = 1;

  if (alerts.length) {
    ctx.fillStyle = blink ? "rgba(170,0,0,0.92)" : "rgba(110,0,0,0.92)";
    ctx.fillRect(scope.x + scope.w / 2 - 260, scope.y + 10, 520, 28 + (alerts.length - 1) * 20);
    ctx.fillStyle = "#fff";
    ctx.font = "bold 15px Segoe UI, Arial, sans-serif";
    ctx.textAlign = "center";
    alerts.forEach((a, i) => ctx.fillText("WARNING  " + a.text, scope.x + scope.w / 2, scope.y + 30 + i * 20));
    ctx.textAlign = "left";
    if (s.voice) for (const a of alerts) say(a.key, a.voice);
    else if (blink && now % 2000 < 40) beep(1100, 120);
  }
  ctx.restore();

  drawSide(ctx, sc, app, scope, apt);
  layoutButtons(sc, tbDefs(sc, app), r.x + 4, r.y + 3, Math.max(48, Math.min(80, (r.w - 8) / 12)), TB_H - 6);
  drawButtons(ctx, sc, STYLE);
}

function drawSide(ctx, sc, app, scope, apt) {
  const { store } = app;
  const u = utc();
  ctx.font = "12px Segoe UI, Arial, sans-serif";
  ctx.fillStyle = "rgba(20,26,33,0.9)";
  ctx.fillRect(scope.x + 8, scope.y + 8, 210, 46);
  ctx.fillStyle = "#e8e8e8";
  ctx.font = "bold 16px Segoe UI, Arial, sans-serif";
  ctx.fillText(`${apt?.icao || "----"}  ${u.hh}:${u.mm}:${u.ss}Z`, scope.x + 16, scope.y + 28);
  ctx.font = "12px Segoe UI, Arial, sans-serif";
  const atis = apt ? store.atis.get(apt.icao) : null;
  ctx.fillText(`ATIS ${atis?.letter || "-"}   ${store.wind ? "WIND " + store.wind : ""}`, scope.x + 16, scope.y + 46);

  ctx.fillStyle = "#dfe6ec";
  ctx.font = "12px Consolas, monospace";
  const py = scope.y + scope.h - 30;
  if (app.response) ctx.fillText(app.response, scope.x + 14, py);
  ctx.fillText("> " + app.preview + (Math.floor(Date.now() / 500) % 2 ? "_" : ""), scope.x + 14, py + 16);
}

export function asdeHelp() {
  return [
    "ASDE-X (GROUND) CONTROLS",
    "Right-drag ..................... pan   |  Wheel ... zoom  |  Left-drag ... heading line",
    "RANGE / ROTATE buttons ......... wheel or left/right click to adjust",
    "Blue = departure, yellow = arrival, green = airborne nearby",
    "Red flashing runway + voice .... runway incursion / occupied alert",
    "Double-click target ............ quick assign menu",
    "FIND DAL123 + Enter ............ flash and center a target",
  ];
}
