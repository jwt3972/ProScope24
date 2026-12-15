import { LEADER_DIRS, GAME_KT_TO_STUDS_S, dirVec, drawBlock, pad, utc, clamp } from "../core/util.js";
import { theme, onTheme, keyStyle } from "../core/theme.js";
import { alpha, drawBase, drawMaps, drawRings, drawRbls, drawButtons, layoutButtons } from "./maps.js";

export const ERAM_DEFAULTS = {
  vec: 1, hist: 3, font: 2, altLo: 0, altHi: 999, rr: 0, sound: true,
  maps: { land: true, fir: true, gnd: true, apt: true, rwy: true, fac: false, fix: false, sid: false, lbl: true },
  brite: { tb: 100, fdb: 100, ldb: 80, map: 45, hst: 60 },
};

let FDB = "238,238,170";
let LDB = "200,200,150";
let MAP = "150,150,150";
onTheme((t) => { FDB = t.eram.fdb; LDB = t.eram.ldb; MAP = t.eram.map; });
const RED = "255,60,60";
const YEL = "255,255,0";
const FONT_PX = [10, 11, 12, 14, 16];
const TB_H = 34;
const STYLE = {
  bg: "#0b2735", border: "#37596b", text: "#d9e6ec",
  activeBg: "#1e5c78", activeBorder: "#9fd3ea", activeText: "#ffffff",
  font: "11px Consolas, 'Lucida Console', monospace", lh: 12,
};

const font = (s) => `${FONT_PX[s.font] || 12}px Consolas, 'Lucida Console', monospace`;

function altField(t) {
  if (t.coast) return "CST";
  const rep = pad(clamp(Math.round(t.alt / 100), 0, 999), 3);
  if (t.onGround) return "GND";
  const target = t.tempAlt ?? t.assignedAlt;
  if (target == null) return rep;
  const asg = pad(Math.round(target / 100), 3) + (t.tempAlt != null ? "T" : "");
  if (Math.abs(t.alt - target) < 250) return asg.replace("T", "") + "C";
  return `${asg}${t.alt < target ? "↑" : "↓"}${rep}`;
}

function fourth(t) {
  const parts = [];
  if (t.aHdg != null) parts.push(pad(Math.round(t.aHdg) % 360 || 360, 3) + "H");
  if (t.direct) parts.push("D-" + t.direct);
  if (t.aSpd != null) parts.push(t.aSpd + "S");
  if (t.freeText) parts.push(t.freeText);
  return parts.join(" ");
}

function tbDefs(sc, app) {
  const s = sc.set;
  const num = (key, label, step, min, max, w = 1) => ({ w, label: `${label} ${s[key]}`, adjust: (d) => { s[key] = clamp(s[key] + d * step, min, max); } });
  const tog = (key, label) => ({ label, active: s.maps[key], click: () => { s.maps[key] = !s.maps[key]; } });
  if (sc.menu === "brite") {
    const b = (key, label) => ({ w: 1.2, label: `${label} ${s.brite[key]}`, adjust: (d) => { s.brite[key] = clamp(s.brite[key] + d * 5, 0, 100); } });
    return [b("tb", "TBAR"), b("map", "MAP"), b("fdb", "FDB"), b("ldb", "LDB"), b("hst", "HIST"), { label: "DONE", click: () => { sc.menu = null; } }];
  }
  return [
    { w: 1.4, label: `RANGE ${sc.view.range}`, adjust: (d) => { sc.view.range = clamp(Math.round(sc.view.range + d * 2), 2, 80); } },
    num("vec", "VECTOR", 1, 0, 8, 1.3),
    num("hist", "HIST", 1, 0, 5),
    { w: 1.6, label: `ALT FIL ${pad(s.altLo, 3)}-${pad(s.altHi, 3)}`, adjust: (d) => { s.altHi = clamp(s.altHi + d * 10, s.altLo, 999); } },
    num("rr", "RR", 1, 0, 10),
    tog("land", "LAND"), tog("fir", "FIR"), tog("gnd", "GND"), tog("apt", "APT"), tog("rwy", "RWY"), tog("fix", "FIX"), tog("sid", "SID"), tog("fac", "FAC"), tog("lbl", "LABEL"),
    { label: "BRITE", click: () => { sc.menu = "brite"; } },
    num("font", "FONT", 1, 0, 4),
    { w: 1.2, label: `CA ${app.store.caNm}NM`, adjust: (d) => { app.store.caNm = clamp(+(app.store.caNm + d * 0.5).toFixed(1), 0.5, 10); } },
    { label: "SOUND", active: s.sound, click: () => { s.sound = !s.sound; } },
    { label: "HELP", click: () => app.toggleHelp() },
  ];
}

export function drawEram(ctx, sc, app) {
  const { store, nav } = app;
  const r = sc.rect;
  const s = sc.set;
  const now = Date.now();
  const blink = Math.floor(now / 500) % 2 === 0;
  const f = font(s);
  const lh = (FONT_PX[s.font] || 12) + 3;
  const scope = { x: r.x, y: r.y + TB_H, w: r.w, h: r.h - TB_H };
  const vsc = { ...sc, rect: scope };

  ctx.save();
  ctx.fillStyle = theme.bg;
  ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.beginPath();
  ctx.rect(scope.x, scope.y, scope.w, scope.h);
  ctx.clip();

  drawBase(ctx, vsc, nav, { land: s.maps.land, fir: s.maps.fir, gnd: s.maps.gnd, labels: true, landFill: theme.land, landStroke: alpha(theme.landStroke, s.brite.map * 1.4), firColor: alpha(theme.fir, Math.min(100, s.brite.map * 2)), gndAlpha: Math.min(1, s.brite.map / 45) });
  drawRings(ctx, vsc, { x: sc.view.cx, y: sc.view.cy }, s.rr, alpha(MAP, 30));
  drawMaps(ctx, vsc, nav, MAP, s.brite.map, `${(FONT_PX[s.font] || 12) - 1}px Consolas, monospace`, app.focus);

  sc.hits = [];
  ctx.font = f;
  ctx.lineWidth = 1;
  for (const t of store.tracks.values()) {
    const owned = t.owner === "me";
    if (t.onGround && !owned) continue;
    const hAlt = t.alt / 100;
    if (!owned && (hAlt < s.altLo || hAlt > s.altHi)) continue;
    const p = sc.view.toScreen(t, scope);
    if (p.x < scope.x - 80 || p.x > scope.x + scope.w + 80 || p.y < scope.y - 80 || p.y > scope.y + scope.h + 80) continue;

    for (let i = Math.min(s.hist, t.hist.length) - 1; i >= 0; i--) {
      const h = sc.view.toScreen(t.hist[i], scope);
      ctx.strokeStyle = alpha(MAP, s.brite.hst * (1 - i * 0.15));
      ctx.beginPath();
      ctx.moveTo(h.x - 2.5, h.y - 2.5);
      ctx.lineTo(h.x + 2.5, h.y + 2.5);
      ctx.stroke();
    }

    const ca = store.inConflict(t);
    const fdb = owned || t.ql || t.handoff;
    const col = alpha(t.flash > now && blink ? YEL : fdb ? FDB : LDB, fdb ? s.brite.fdb : s.brite.ldb);

    ctx.strokeStyle = col;
    ctx.lineWidth = owned ? 2 : 1.3;
    ctx.beginPath();
    if (owned || t.fp) {
      ctx.moveTo(p.x - 4, p.y - 4);
      ctx.lineTo(p.x + 4, p.y + 4);
    } else {
      ctx.moveTo(p.x - 4, p.y + 4);
      ctx.lineTo(p.x + 4, p.y - 4);
    }
    ctx.stroke();
    ctx.lineWidth = 1;

    if (s.vec > 0 && fdb && !t.onGround && t.gs > 0) {
      const d = dirVec(t.hdg);
      const len = t.gs * GAME_KT_TO_STUDS_S * s.vec * 60;
      const e = sc.view.toScreen({ x: t.x + d.x * len, y: t.y + d.y * len }, scope);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(e.x, e.y);
      ctx.stroke();
    }

    const dir = t.ldr || 9;
    const [dx, dy] = LEADER_DIRS[dir];
    const n = Math.hypot(dx, dy);
    const L = fdb ? 26 : 14;
    const ax = p.x + (dx / n) * L;
    const ay = p.y + (dy / n) * L;
    ctx.beginPath();
    ctx.moveTo(p.x + (dx / n) * 6, p.y + (dy / n) * 6);
    ctx.lineTo(ax, ay);
    ctx.stroke();

    const lines = [];
    const warn = t.emerg ? "EM 7700" : ca ? "CA" : "";
    if (fdb) {
      lines.push({ text: warn, color: alpha(RED, 100), hidden: !warn || !blink });
      lines.push({ text: `${store.acid(t)} ${altField(t)}`, color: col });
      const third = t.handoff ? `${t.cid} H${t.handoff}` : `${t.cid} ${pad(clamp(Math.round(t.gs), 0, 999), 3)}`;
      lines.push({ text: third, color: t.handoff && blink ? alpha(FDB, 50) : col });
      const l4 = fourth(t);
      if (l4) lines.push({ text: l4, color: col });
    } else {
      if (warn) lines.push({ text: warn, color: alpha(RED, 100), hidden: !blink });
      lines.push({ text: `${store.acid(t)} ${store.flStr(t)}`, color: col });
    }
    const box = drawBlock(ctx, lines, ax, ay, dir, lh);
    sc.hits.push({ t, x: p.x, y: p.y, r: 12, box });
  }
  drawRbls(ctx, vsc, store, alpha(FDB, 90), f);
  ctx.restore();

  drawViews(ctx, sc, app, scope, f, lh);

  const defs = tbDefs(sc, app);
  const total = defs.reduce((a, d) => a + (d.w || 1), 0);
  const bw = Math.max(44, Math.min(78, (r.w - 8) / total - 2));
  layoutButtons(sc, defs, r.x + 4, r.y + 3, bw, TB_H - 6);
  ctx.globalAlpha = s.brite.tb / 100;
  drawButtons(ctx, sc, keyStyle(STYLE.font, STYLE.lh));
  ctx.globalAlpha = 1;
}

function panel(ctx, x, y, w, h, title) {
  ctx.fillStyle = "rgba(0,0,0,0.85)";
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = "#37596b";
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  if (title) {
    ctx.fillStyle = "#0b2735";
    ctx.fillRect(x + 1, y + 1, w - 2, 15);
    ctx.fillStyle = "#d9e6ec";
    ctx.font = "11px Consolas, monospace";
    ctx.fillText(title, x + 5, y + 12);
  }
}

function drawViews(ctx, sc, app, scope, f, lh) {
  const { store } = app;
  const u = utc();
  const tw = 150;
  panel(ctx, scope.x + scope.w - tw - 8, scope.y + 8, tw, 40, null);
  ctx.fillStyle = alpha(FDB, 100);
  ctx.font = "bold 20px Consolas, monospace";
  ctx.fillText(`${u.hh}${u.mm} ${u.ss}`, scope.x + scope.w - tw + 6, scope.y + 35);

  ctx.font = f;
  const alerts = [...store.conflicts.values()];
  const em = [...store.tracks.values()].filter((t) => t.emerg);
  if (alerts.length || em.length) {
    const ay = scope.y + 8;
    const ax = scope.x + 8;
    panel(ctx, ax, ay, 230, 20 + (alerts.length + em.length) * lh, "ALERTS");
    ctx.fillStyle = alpha(RED, 100);
    let yy = ay + 16 + lh;
    for (const c of alerts) { ctx.fillText(`CA ${store.acid(c.a)} ${store.acid(c.b)}`, ax + 6, yy); yy += lh; }
    for (const t of em) { ctx.fillText(`EM ${store.acid(t)} 7700`, ax + 6, yy); yy += lh; }
  }

  const mw = 420;
  const mh = lh * 4 + 10;
  const mx = scope.x + 8;
  const my = scope.y + scope.h - mh - 8;
  panel(ctx, mx, my - lh * 2 - 6, mw, lh * 2 + 2, null);
  ctx.fillStyle = alpha(FDB, 90);
  ctx.font = f;
  const resp = (app.response || "").split("\n");
  resp.slice(0, 2).forEach((l, i) => ctx.fillText(l, mx + 6, my - lh - 6 + i * lh));
  panel(ctx, mx, my, mw, mh, null);
  ctx.fillStyle = alpha(FDB, 100);
  ctx.fillText(app.preview + (Math.floor(Date.now() / 500) % 2 ? "_" : ""), mx + 6, my + lh + 2);
  ctx.fillStyle = alpha(LDB, 70);
  ctx.fillText(`${app.feedState}  ${store.tracks.size} TRK  SECTOR ${app.me.sector}${store.wind ? "  WIND " + store.wind : ""}`, mx + 6, my + mh - 6);
}

export function eramHelp() {
  return [
    "ERAM (CENTER) COMMANDS  (type, then click a target or end with CID/callsign + Enter)",
    "QT ............................. start / drop track",
    "QZ 080 ......................... assigned altitude (080 = 8,000)",
    "QQ 050 ......................... interim altitude (shows T)",
    "H270 / L20 / R30 ............... assign heading / turn",
    "S250 ........................... assign speed",
    "D KENED ........................ direct to fix",
    "QB [text] ...................... 4th line free text",
    "QF ............................. show flight plan",
    "QL ............................. quick look (full data block)",
    "[sector #] ..................... handoff, e.g. 24 DAL123",
    "[1-9]/ ......................... leader direction",
    "AF 050 200 ..................... altitude filter (hundreds of ft)",
    "Double-click target ............ quick assign menu",
  ];
}
