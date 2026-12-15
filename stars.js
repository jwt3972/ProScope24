import { LEADER_DIRS, GAME_KT_TO_STUDS_S, dirVec, drawBlock, pad, utc, clamp } from "../core/util.js";
import { theme, onTheme, keyStyle } from "../core/theme.js";
import { alpha, drawBase, drawMaps, drawRings, drawRbls, drawButtons, layoutButtons } from "./maps.js";

export const STARS_DEFAULTS = {
  rr: 2, ldr: 2, char: 2, hist: 5, ptl: 1, ptlAll: false, sound: true,
  maps: { land: true, fir: true, gnd: true, apt: true, rwy: true, fac: true, fix: false, sid: false, lbl: true },
  brite: { dcb: 100, fdb: 100, ldb: 85, map: 60, rr: 35, hst: 80, lst: 90 },
};

const HIST = ["30,80,255", "30,70,230", "30,60,200", "30,50,170", "25,40,140", "20,30,110", "15,25,90", "10,20,70", "10,15,60", "10,10,50"];
let WHITE = "255,255,255";
let GREEN = "0,255,0";
let MAPC = "255,255,255";
let LISTC = "0,255,0";
onTheme((t) => { WHITE = t.stars.owned; GREEN = t.stars.other; MAPC = t.stars.map; LISTC = t.stars.list; });
const RED = "255,40,40";
const YELLOW = "255,255,0";
const CHAR_PX = [10, 12, 13, 15, 17, 19];
const DCB_H = 54;

const DCB_STYLE = {
  bg: "#2b2b2b", border: "#5c5c5c", text: "#e6e6e6",
  activeBg: "#00703c", activeBorder: "#7fffbf", activeText: "#ffffff",
  font: "bold 10px Consolas, 'Lucida Console', monospace", lh: 13,
};

const font = (set) => `${CHAR_PX[set.char] || 13}px Consolas, 'Lucida Console', monospace`;

function altStr(t) {
  if (t.coast) return "CST";
  if (t.onGround) return "GND";
  return pad(clamp(Math.round(t.alt / 100), 0, 999), 3);
}

function assignLine(t) {
  const parts = [];
  if (t.aHdg != null) parts.push("H" + pad(Math.round(t.aHdg) % 360 || 360, 3));
  if (t.direct) parts.push("D" + t.direct);
  if (t.aSpd != null) parts.push("S" + t.aSpd);
  return parts.join(" ");
}

function dcbDefs(sc, app) {
  const s = sc.set;
  const num = (key, label, step, min, max) => ({
    label: `${label}\n${s[key]}`,
    adjust: (d) => { s[key] = clamp(+(s[key] + d * step).toFixed(2), min, max); },
  });
  const tog = (key, label) => ({ label, active: s.maps[key], click: () => { s.maps[key] = !s.maps[key]; } });
  if (sc.menu === "brite") {
    const b = (key, label) => ({ label: `${label}\n${s.brite[key]}`, adjust: (d) => { s.brite[key] = clamp(s.brite[key] + d * 5, 0, 100); } });
    return [b("dcb", "DCB"), b("map", "MAP"), b("fdb", "FDB"), b("ldb", "LDB"), b("lst", "LST"), b("rr", "RR"), b("hst", "HST"), { label: "DONE", click: () => { sc.menu = null; } }];
  }
  return [
    { label: `RANGE\n${sc.view.range}`, adjust: (d) => { sc.view.range = clamp(Math.round(sc.view.range + d), 1, 60); } },
    { label: "PLACE\nCNTR", active: sc.placing === "cntr", click: () => { sc.placing = sc.placing === "cntr" ? null : "cntr"; } },
    { label: "OFF\nCNTR", click: () => { const a = app.focusApt(); if (a) { sc.view.cx = a.x; sc.view.cy = a.y; sc.rrCenter = { x: a.x, y: a.y }; } } },
    num("rr", "RR", 1, 0, 20),
    { label: "PLACE\nRR", active: sc.placing === "rr", click: () => { sc.placing = sc.placing === "rr" ? null : "rr"; } },
    tog("land", "MAP\nLAND"), tog("fir", "MAP\nFIR"), tog("gnd", "MAP\nGND"), tog("apt", "MAP\nAPT"), tog("rwy", "MAP\nRWY"), tog("fac", "MAP\nFAC"), tog("fix", "MAP\nFIX"), tog("sid", "MAP\nSID"), tog("lbl", "MAP\nLABEL"),
    { label: "BRITE", click: () => { sc.menu = "brite"; } },
    num("ldr", "LDR", 1, 0, 7),
    num("char", "CHAR\nSIZE", 1, 0, 5),
    num("hist", "HIST", 1, 0, 10),
    num("ptl", "PTL\nLNTH", 0.5, 0, 5),
    { label: "PTL\nALL", active: s.ptlAll, click: () => { s.ptlAll = !s.ptlAll; } },
    { label: "SOUND", active: s.sound, click: () => { s.sound = !s.sound; } },
    { label: `CA\n${app.store.caNm}NM`, adjust: (d) => { app.store.caNm = clamp(+(app.store.caNm + d * 0.5).toFixed(1), 0.5, 10); } },
    { label: "HELP", click: () => app.toggleHelp() },
  ];
}

export function drawStars(ctx, sc, app) {
  const { store, nav } = app;
  const r = sc.rect;
  const s = sc.set;
  const now = Date.now();
  const blink = Math.floor(now / 500) % 2 === 0;
  const f = font(s);
  const lh = (CHAR_PX[s.char] || 13) + 2;
  const scope = { x: r.x, y: r.y + DCB_H, w: r.w, h: r.h - DCB_H };
  const vsc = { ...sc, rect: scope };

  ctx.save();
  ctx.fillStyle = theme.bg;
  ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.beginPath();
  ctx.rect(scope.x, scope.y, scope.w, scope.h);
  ctx.clip();

  drawBase(ctx, vsc, nav, { land: s.maps.land, fir: s.maps.fir, gnd: s.maps.gnd, labels: true, landFill: theme.land, landStroke: alpha(theme.landStroke, s.brite.map), firColor: alpha(theme.fir, Math.min(100, s.brite.map * 1.3)), gndAlpha: s.brite.map / 60 });
  drawRings(ctx, vsc, sc.rrCenter || { x: sc.view.cx, y: sc.view.cy }, s.rr, alpha(WHITE, s.brite.rr * 0.6));
  drawMaps(ctx, vsc, nav, MAPC, s.brite.map, `${(CHAR_PX[s.char] || 13) - 2}px Consolas, monospace`, app.focus);

  sc.hits = [];
  ctx.font = f;
  const ptlSec = s.ptl * 60;
  for (const t of store.tracks.values()) {
    const owned = t.owner === "me";
    if (t.onGround && !owned) continue;
    const p = sc.view.toScreen(t, scope);
    if (p.x < scope.x - 60 || p.x > scope.x + scope.w + 60 || p.y < scope.y - 60 || p.y > scope.y + scope.h + 60) continue;

    for (let i = Math.min(s.hist, t.hist.length) - 1; i >= 0; i--) {
      const h = sc.view.toScreen(t.hist[i], scope);
      ctx.fillStyle = alpha(HIST[i] || HIST[9], s.brite.hst);
      ctx.beginPath();
      ctx.arc(h.x, h.y, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    const ca = store.inConflict(t);
    const fdb = owned || t.ql || t.handoff;
    const base = owned ? WHITE : GREEN;
    const blk = fdb ? s.brite.fdb : s.brite.ldb;
    const col = alpha(t.flash > now && blink ? YELLOW : base, blk);

    if (ptlSec > 0 && (owned || s.ptlAll) && !t.onGround && t.gs > 0) {
      const d = dirVec(t.hdg);
      const len = t.gs * GAME_KT_TO_STUDS_S * ptlSec;
      const e = sc.view.toScreen({ x: t.x + d.x * len, y: t.y + d.y * len }, scope);
      ctx.strokeStyle = col;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(e.x, e.y);
      ctx.stroke();
    }

    ctx.fillStyle = col;
    ctx.textAlign = "center";
    const sym = owned ? app.me.letter : "*";
    ctx.fillText(sym, p.x, p.y + lh * 0.3);
    ctx.textAlign = "left";

    const dir = t.ldr || app.me.ldrDefault || 9;
    const [dx, dy] = LEADER_DIRS[dir];
    const n = Math.hypot(dx, dy);
    const L = s.ldr === 0 ? 0 : 8 + s.ldr * 11;
    const sx = p.x + (dx / n) * 7;
    const sy = p.y + (dy / n) * 7;
    const ax = p.x + (dx / n) * (7 + L);
    const ay = p.y + (dy / n) * (7 + L);
    if (L > 0) {
      ctx.strokeStyle = col;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ax, ay);
      ctx.stroke();
    }

    const alt = altStr(t);
    const spd = pad(clamp(Math.round(t.gs / 10), 0, 99), 2);
    const phaseB = Math.floor(now / 2000) % 2 === 1;
    const lines = [];
    const warn = t.emerg ? "EM" : ca ? "CA" : "";
    if (warn) lines.push({ text: warn, color: alpha(RED, 100), hidden: !blink });
    if (fdb) {
      const hoChar = t.handoff ? t.handoff.slice(-1) : " ";
      lines.push({ text: `${store.acid(t)} ${store.flStr(t)}${t.fp?.rules === "VFR" ? " V" : ""}`, color: col });
      const second = phaseB ? `${spd}${hoChar}${t.scratch || t.type}` : `${spd}${hoChar}${t.type}`;
      lines.push({ text: second, color: t.handoff && blink ? alpha(base, blk * 0.5) : col });
      const asg = assignLine(t);
      if (asg) lines.push({ text: asg, color: col });
    } else {
      lines.push({ text: `${store.acid(t)} ${store.flStr(t)}`, color: col });
      lines.push({ text: phaseB && t.scratch ? `${spd} ${t.scratch}` : `${spd} ${t.type}`, color: col });
    }
    const box = drawBlock(ctx, lines, ax, ay, dir, lh);
    sc.hits.push({ t, x: p.x, y: p.y, r: 12, box });
  }

  drawRbls(ctx, vsc, store, alpha(WHITE, 90), f);
  ctx.restore();

  drawLists(ctx, sc, app, scope, f, lh);

  const defs = dcbDefs(sc, app);
  const bw = Math.max(40, Math.min(74, (r.w - 8) / defs.length - 2));
  layoutButtons(sc, defs, r.x + 4, r.y + 3, bw, DCB_H - 6);
  ctx.globalAlpha = s.brite.dcb / 100;
  drawButtons(ctx, sc, keyStyle(DCB_STYLE.font, DCB_STYLE.lh));
  ctx.globalAlpha = 1;
}

function drawLists(ctx, sc, app, scope, f, lh) {
  const { store } = app;
  const s = sc.set;
  const col = alpha(LISTC, s.brite.lst);
  const red = alpha(RED, 100);
  ctx.font = f;
  ctx.fillStyle = col;
  let y = scope.y + lh + 6;
  const x = scope.x + 10;
  const u = utc();
  const apt = app.focus;
  const atis = apt ? store.atis.get(apt) : null;
  ctx.fillRect(x, y - lh + 4, 8, 8);
  ctx.fillText(`  ${u.hh}${u.mm}/${u.ss}  ${apt || ""} ${atis?.letter || ""}`, x, y);
  y += lh;
  ctx.fillText(`${app.feedState}  ${store.tracks.size} TRK`, x, y);
  y += lh;
  if (store.wind) { ctx.fillText(`WIND ${store.wind}`, x, y); y += lh; }
  ctx.fillText(`TCP ${app.me.sector}  RR ${s.rr}  PTL ${s.ptl}`, x, y);
  y += lh * 1.5;
  ctx.fillText("LA/CA/MCI", x, y);
  y += lh;
  ctx.fillStyle = red;
  for (const c of store.conflicts.values()) {
    ctx.fillText(`${store.acid(c.a)}*${store.acid(c.b)} CA`, x, y);
    y += lh;
  }
  for (const t of store.tracks.values()) if (t.emerg) { ctx.fillText(`${store.acid(t)} EM 7700`, x, y); y += lh; }

  sc.listHits = [];
  const py = scope.y + scope.h - lh * 3;
  ctx.fillStyle = col;
  if (app.response) ctx.fillText(app.response, x, py);
  ctx.fillText(app.preview + (Math.floor(Date.now() / 500) % 2 ? "_" : ""), x, py + lh * 1.2);
}

export function starsHelp() {
  return [
    "STARS (APPROACH / TOWER TDW) COMMANDS",
    "Click untracked target ......... start track (you own it)",
    "[3 digits] + click ............. assigned altitude (045 = 4,500)",
    "H270 / L20 / R30 + click ....... heading / turn left / right",
    "S210 + click ................... speed",
    "D KENED + click ................ direct to fix",
    "[1-9] + click .................. leader direction (numpad layout)",
    "[letters] + click .............. scratchpad (4 chars)",
    "/[sector] + click .............. initiate handoff",
    "QL + click ..................... quick look full data block",
    "* + click ...................... drop track",
    "Double-click target ............ quick assign menu",
    "Left-drag ...................... heading line (Shift = keep it), right-drag pans",
  ];
}
