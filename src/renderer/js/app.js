import { View, beep, STUDS_PER_NM } from "./core/util.js";
import { loadNav, applyAlign, saveAlign } from "./core/nav.js";
import { TrackStore } from "./core/tracks.js";
import { Sim } from "./core/sim.js";
import { drawStars, STARS_DEFAULTS, starsHelp } from "./scopes/stars.js";
import { drawEram, ERAM_DEFAULTS, eramHelp } from "./scopes/eram.js";
import { drawAsde, ASDE_DEFAULTS, asdeHelp } from "./scopes/asde.js";
import { execute, flightPlan } from "./core/commands.js";
import { Windows } from "./ui/windows.js";
import { drawBase } from "./scopes/maps.js";
import { THEMES, theme, setTheme, savedTheme } from "./core/theme.js";
import { ASSET_BASE } from "./core/util.js";

(() => {
  const faces = [["Plex Mono", "plex-mono", [400, 500, 600]], ["Inter", "inter", [400, 500, 600, 700]]];
  const css = faces.flatMap(([fam, file, ws]) => ws.map((w) => {
    const local = `fonts/${file}-${w}.woff2`;
    const src = ASSET_BASE ? `url("${ASSET_BASE}${local}") format("woff2"), url("${local}") format("woff2")` : `url("${local}") format("woff2")`;
    return `@font-face { font-family: "${fam}"; src: ${src}; font-weight: ${w}; font-display: swap; }`;
  })).join("\n");
  const el = document.createElement("style");
  el.textContent = css;
  document.head.appendChild(el);
})();
import { webFeed } from "./core/webfeed.js";


const $ = (id) => document.getElementById(id);
const canvas = $("scope");
const ctx = canvas.getContext("2d");
const DEFAULTS = { stars: STARS_DEFAULTS, eram: ERAM_DEFAULTS, asde: ASDE_DEFAULTS };
const DRAW = { stars: drawStars, eram: drawEram, asde: drawAsde };
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
const deepMerge = (base, over) => {
  const out = structuredClone(base);
  for (const [k, v] of Object.entries(over || {})) out[k] = v && typeof v === "object" && !Array.isArray(v) && typeof out[k] === "object" ? { ...out[k], ...v } : v;
  return out;
};

const app = {
  nav: null, store: null, sim: null, scopes: [], active: null,
  preview: "", response: "", feedState: "INIT", focus: null, position: "APP",
  me: { letter: "A", sector: "A" }, server: "main", w: 0, h: 0,
  focusApt() { return this.nav.aptMap.get(this.focus) || null; },
  toggleHelp() {
    const help = $("help");
    if (help.classList.contains("hidden")) {
      const kind = this.active?.kind;
      const lines = kind === "eram" ? eramHelp() : kind === "asde" ? asdeHelp() : starsHelp();
      $("help-text").textContent = [...lines, "",
        "DISPLAY COMMANDS (type + Enter)",
        "RNG 10 · RR 2 · HIST 5 · PTL 1 · LDR 3 · CA 1.5 · ROT 250 (ASDE)",
        "MAP APT|RWY|FAC|FIX|SID|LBL · CTR KENED · FIND DAL123",
        "POS GND|TWR|APP|CTR · APT IRFD · WINRESET (move list windows back) · HELP",
        "",
        "KEYS: Esc clear · F1 help · Ctrl+1..4 switch position · F11 fullscreen",
        "Mouse: wheel range · wheel/left/right-click buttons to adjust",
        "Left-drag anywhere: heading line (heading at both ends, NM in middle). Drag from a plane = heading from that plane",
        "Shift + left-drag: line stays on screen · Right-click: clear lines · Right-drag or middle-drag: pan",
        "", "Press Esc or F1 to close"].join("\n");
      help.classList.remove("hidden");
    } else help.classList.add("hidden");
  },
  switchPosition(pos) { this.position = pos; this.saveSetup(); this.buildScopes(); },
  switchAirport(icao) { this.focus = icao; this.saveSetup(); this.buildScopes(); },
  saveSetup() { LS.set("setup", { pos: this.position, apt: this.focus, sector: this.me.sector, server: this.server }); },

  makeScope(kind, slot) {
    const apt = this.focusApt();
    const c = apt || { x: 0, y: 0 };
    const defView = {
      "GND:asde": [c.x, c.y, 0.75], "TWR:asde": [c.x, c.y, 0.75], "TWR:stars": [c.x, c.y, 6],
      "APP:stars": [c.x, c.y, 12], "CTR:eram": [-1000, 0, 16],
    }[`${this.position}:${kind}`] || [c.x, c.y, 10];
    const key = `${this.position}:${kind}:${this.focus}`;
    const sv = LS.get("view." + key, null);
    const view = sv ? new View(sv.cx, sv.cy, sv.range, sv.rot) : new View(...defView);
    const set = deepMerge(DEFAULTS[kind], LS.get(`set.${this.position}.${kind}`, {}));
    if (!LS.get(`set.${this.position}.${kind}`, null) && this.position === "TWR" && kind === "stars") set.rr = 1;
    return { kind, slot, key, view, set, rect: { x: 0, y: 0, w: 0, h: 0 }, hits: [], buttons: [], listHits: [], rbls: [], rblDraft: null, placing: null, menu: null, rrCenter: apt ? { x: apt.x, y: apt.y } : null };
  },

  buildScopes() {
    const layout = { GND: ["asde"], TWR: ["stars", "asde"], APP: ["stars"], CTR: ["eram"] }[this.position];
    this.scopes = layout.map((k, i) => this.makeScope(k, i));
    this.active = this.scopes[0];
    this.layout();
    document.title = `ATC24 Pro Scope  ${this.focus || ""} ${this.position}`;
    if (this.wins) { $("b-view").value = this.position; $("b-apt").value = this.focus; this.wins.update(); }
  },

  layout() {
    const dpr = window.devicePixelRatio || 1;
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    canvas.width = this.w * dpr;
    canvas.height = this.h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const top = this.wins ? theme.barH : 0;
    const h = this.h - top;
    if (this.scopes.length === 2) {
      const split = Math.round(this.w * 0.58);
      this.scopes[0].rect = { x: 0, y: top, w: split - 2, h };
      this.scopes[1].rect = { x: split + 2, y: top, w: this.w - split - 2, h };
    } else if (this.scopes[0]) this.scopes[0].rect = { x: 0, y: top, w: this.w, h };
  },

  persist() {
    for (const sc of this.scopes) {
      LS.set("view." + sc.key, sc.view.json());
      LS.set(`set.${this.position}.${sc.kind}`, sc.set);
    }
  },
};

function scopeAt(x, y) {
  return app.scopes.find((s) => x >= s.rect.x && x <= s.rect.x + s.rect.w && y >= s.rect.y && y <= s.rect.y + s.rect.h);
}
function buttonAt(sc, x, y) {
  return sc.buttons.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
}
function targetAt(sc, x, y) {
  for (let i = sc.hits.length - 1; i >= 0; i--) {
    const h = sc.hits[i];
    if (Math.hypot(h.x - x, h.y - y) <= h.r) return h.t;
  }
  for (let i = sc.hits.length - 1; i >= 0; i--) {
    const b = sc.hits[i].box;
    if (b && x >= b.x - 2 && x <= b.x + b.w + 2 && y >= b.y && y <= b.y + b.h) return sc.hits[i].t;
  }
  for (const l of sc.listHits || []) if (x >= l.x && x <= l.x + l.w && y >= l.y && y <= l.y + l.h) return l.t;
  return null;
}
function innerRect(sc) {
  const top = sc.kind === "stars" ? 54 : 34;
  return { x: sc.rect.x, y: sc.rect.y + top, w: sc.rect.w, h: sc.rect.h - top };
}

function run(text, target) {
  const res = execute(app, text, target);
  app.response = res || "";
  if (res && app.wins) app.wins.push(res);
  app.preview = "";
  if (res && /FORMAT|ILL|NO /.test(res) && app.active?.set?.sound) beep(300, 120);
}

let drag = null;
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
canvas.addEventListener("mousedown", (e) => {
  closeQa();
  const sc = scopeAt(e.clientX, e.clientY);
  if (!sc) return;
  app.active = sc;
  const b = buttonAt(sc, e.clientX, e.clientY);
  if (b) {
    if (e.button === 0) (b.click || (() => b.adjust?.(1)))();
    else if (e.button === 2 && b.adjust) b.adjust(-1);
    return;
  }
  const r = innerRect(sc);
  const world = sc.view.toWorld(e.clientX, e.clientY, r);
  const t = targetAt(sc, e.clientX, e.clientY);
  if (e.button === 2 || e.button === 1) {
    drag = { mode: "pan", sc, x: e.clientX, y: e.clientY, cx: sc.view.cx, cy: sc.view.cy, moved: false, clearOnClick: e.button === 2 };
    return;
  }
  if (e.button !== 0) return;
  if (sc.placing) {
    if (sc.placing === "cntr") { sc.view.cx = world.x; sc.view.cy = world.y; }
    else sc.rrCenter = world;
    sc.placing = null;
    return;
  }
  if (sc.kind === "asde" && sc.align && app.focusApt()) {
    const apt = app.focusApt();
    drag = { mode: "align", sc, apt, x: e.clientX, y: e.clientY, w0: world, dx0: apt.align.dx, dy0: apt.align.dy, moved: false };
    return;
  }
  drag = { mode: t ? "click" : "measure", sc, t, x: e.clientX, y: e.clientY, moved: false, pin: e.shiftKey };
  sc.rblDraft = null;
  drag.start = t ? { a: { x: t.x, y: t.y }, ta: t.key } : { a: world };
});
window.addEventListener("mousemove", (e) => {
  if (!drag) return;
  const sc = drag.sc;
  const r = innerRect(sc);
  if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 4) drag.moved = true;
  if (!drag.moved) return;
  if (drag.mode === "pan") {
    sc.view.cx = drag.cx; sc.view.cy = drag.cy;
    const p0 = sc.view.toWorld(drag.x, drag.y, r);
    const p1 = sc.view.toWorld(e.clientX, e.clientY, r);
    sc.view.cx = drag.cx - (p1.x - p0.x);
    sc.view.cy = drag.cy - (p1.y - p0.y);
    return;
  }
  if (drag.mode === "align") {
    const w1 = sc.view.toWorld(e.clientX, e.clientY, r);
    drag.apt.align.dx = drag.dx0 + (w1.x - drag.w0.x);
    drag.apt.align.dy = drag.dy0 + (w1.y - drag.w0.y);
    applyAlign(drag.apt);
    return;
  }
  if (drag.mode === "click") drag.mode = "measure";
  const t = targetAt(sc, e.clientX, e.clientY);
  sc.rblDraft = { ...drag.start, b: t && t.key !== drag.start.ta ? { x: t.x, y: t.y } : sc.view.toWorld(e.clientX, e.clientY, r), tb: t && t.key !== drag.start.ta ? t.key : undefined };
});
window.addEventListener("mouseup", (e) => {
  if (!drag) return;
  const { sc } = drag;
  if (drag.mode === "align") saveAlign(drag.apt);
  if (drag.mode === "pan") {
    if (!drag.moved && drag.clearOnClick) sc.rbls = [];
  } else if (drag.mode === "measure") {
    if (drag.moved && sc.rblDraft && (drag.pin || e.shiftKey)) { sc.rbls.push(sc.rblDraft); if (sc.rbls.length > 8) sc.rbls.shift(); }
    sc.rblDraft = null;
  } else if (drag.mode === "click" && !drag.moved) {
    run(app.preview, drag.t);
  }
  drag = null;
});
canvas.addEventListener("dblclick", (e) => {
  const sc = scopeAt(e.clientX, e.clientY);
  if (!sc || buttonAt(sc, e.clientX, e.clientY)) return;
  const t = targetAt(sc, e.clientX, e.clientY);
  if (t) openQa(t, e.clientX, e.clientY);
});
canvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  const sc = scopeAt(e.clientX, e.clientY);
  if (!sc) return;
  const d = e.deltaY < 0 ? 1 : -1;
  const b = buttonAt(sc, e.clientX, e.clientY);
  if (b?.adjust) return b.adjust(d);
  const v = sc.view;
  if (sc.kind === "asde") v.range = Math.max(0.2, Math.min(8, v.range * (d > 0 ? 1 / 1.15 : 1.15)));
  else if (sc.kind === "eram") v.range = Math.max(2, Math.min(80, v.range - d * 2));
  else v.range = Math.max(1, Math.min(60, v.range - d));
}, { passive: false });

window.addEventListener("keydown", (e) => {
  if (!$("setup").classList.contains("hidden")) return;
  if (document.activeElement && document.activeElement.tagName === "INPUT") return;
  if (e.key === "F1") { e.preventDefault(); app.toggleHelp(); return; }
  if (e.key === "Escape") {
    if (!$("help").classList.contains("hidden")) return app.toggleHelp();
    app.preview = ""; app.response = "";
    for (const s of app.scopes) { s.placing = null; s.menu = null; }
    return;
  }
  if (e.ctrlKey && /^[1-4]$/.test(e.key)) { app.switchPosition(["GND", "TWR", "APP", "CTR"][+e.key - 1]); return; }
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  if (e.key === "Enter") { run(app.preview, null); return; }
  if (e.key === "Backspace") { app.preview = app.preview.slice(0, -1); e.preventDefault(); return; }
  if (e.key.length === 1 && app.preview.length < 40) { app.preview += e.key.toUpperCase(); e.preventDefault(); }
});
window.addEventListener("resize", () => { app.layout(); app.wins?.clampAll(); });

let qaTrack = null;
function openQa(t, x, y) {
  qaTrack = t;
  const qa = $("qa");
  $("qa-title").textContent = `${app.store.acid(t)}  ${t.type}  CID ${t.cid}`;
  $("qa-hdg").value = t.aHdg != null ? String(t.aHdg).padStart(3, "0") : "";
  $("qa-alt").value = (t.tempAlt ?? t.assignedAlt) != null ? String(Math.round((t.tempAlt ?? t.assignedAlt) / 100)).padStart(3, "0") : "";
  $("qa-spd").value = t.aSpd ?? "";
  $("qa-dct").value = t.direct ?? "";
  $("qa-track").textContent = t.owner === "me" ? "DROP" : "TRACK";
  $("qa-fp").textContent = flightPlan(app, t);
  qa.classList.remove("hidden");
  qa.style.left = Math.min(x + 16, window.innerWidth - 250) + "px";
  qa.style.top = Math.min(y - 10, window.innerHeight - 270) + "px";
  $("qa-hdg").focus();
}
function closeQa() { $("qa").classList.add("hidden"); qaTrack = null; canvas.focus?.(); }
function applyQa() {
  const t = qaTrack;
  if (!t) return;
  const out = [];
  const hdg = $("qa-hdg").value.trim();
  const alt = $("qa-alt").value.trim();
  const spd = $("qa-spd").value.trim();
  const dct = $("qa-dct").value.trim().toUpperCase();
  const isEram = app.active?.kind === "eram";
  if (alt) out.push(execute(app, isEram ? `QZ ${alt.padStart(3, "0")}` : alt.padStart(3, "0"), t));
  if (dct) out.push(execute(app, `D ${dct}`, t));
  else if (hdg) out.push(execute(app, `H${hdg}`, t));
  else if (t.aHdg != null) t.aHdg = null;
  if (spd) out.push(execute(app, `S${spd}`, t)); else t.aSpd = null;
  app.response = out.filter(Boolean).join("  ");
  closeQa();
}
$("qa").addEventListener("keydown", (e) => {
  if (e.key === "Enter") { e.preventDefault(); applyQa(); }
  if (e.key === "Escape") closeQa();
  e.stopPropagation();
});
$("qa-ok").onclick = applyQa;
$("qa-clr").onclick = () => { if (qaTrack) app.response = execute(app, "CLR", qaTrack); closeQa(); };
$("qa-track").onclick = () => {
  const t = qaTrack;
  if (!t) return;
  if (t.owner === "me") { t.owner = null; t.handoff = null; app.response = `DROP ${app.store.acid(t)}`; }
  else { t.owner = "me"; app.response = `TRACK ${app.store.acid(t)}`; }
  closeQa();
};
for (const b of document.querySelectorAll(".qa-turns button")) {
  b.onclick = () => { if (qaTrack) app.response = execute(app, b.dataset.t, qaTrack); closeQa(); };
}

function frame() {
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, app.w, app.h);
  for (const sc of app.scopes) {
    const r = sc.rect;
    const draw = DRAW[sc.kind];
    const saved = sc.rect;
    draw(ctx, sc, app);
    sc.rect = saved;
    if (app.scopes.length > 1 && sc === app.active) {
      ctx.strokeStyle = "#3a6b52";
      ctx.lineWidth = 2;
      ctx.strokeRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);
      ctx.lineWidth = 1;
    }
  }
  maybeAlarm();
  requestAnimationFrame(frame);
}

let lastCa = 0;
function maybeAlarm() {
  const now = Date.now();
  const sound = app.active?.set?.sound;
  if (!sound || now - lastCa < 2500) return;
  const n = app.store.conflicts.size + [...app.store.tracks.values()].filter((t) => t.emerg && t.owner === "me").length;
  if (n) { lastCa = now; beep(950, 140); setTimeout(() => beep(700, 140), 180); }
}

function collectAlignPoints() {
  app.alignPts = app.alignPts || new Map();
  for (const t of app.store.tracks.values()) {
    if (!t.onGround || t.coast || t.gs < 45) continue;
    const { apt, d } = app.nav.nearestAirport(t);
    if (!apt?.base || d > 3 * 3307) continue;
    const list = app.alignPts.get(apt.icao) || [];
    const last = list[list.length - 1];
    if (last && Math.hypot(last.x - t.x, last.y - t.y) < 40) continue;
    list.push({ x: t.x, y: t.y });
    if (list.length > 800) list.shift();
    app.alignPts.set(apt.icao, list);
  }
}

function startFeed() {
  setInterval(collectAlignPoints, 1000);
  const feed = window.feed || webFeed();
  app.web = !window.feed;
  if (app.server === "demo") {
    app.feedState = "DEMO";
    app.sim = new Sim(app.nav, app.store, app.focus);
    app.sim.start();
    return;
  }
  feed.on("feed:acft", (d) => app.store.ingest(d, Date.now()));
  const cached = app.server === "main" ? app.store.loadPlans() : 0;
  app.fpl = { relay: "wait", count: 0, error: "", live: false, cached };
  if (cached) app.wins.push(`Loaded ${cached} saved flight plans from last session`);
  setInterval(() => app.store.savePlans(), 30000);
  window.addEventListener("beforeunload", () => app.store.savePlans());
  feed.on("feed:fplstatus", (s) => {
    if (s.recorded != null && app.fpl.recorded == null) { app.fpl.recorded = s.recorded; app.wins.push(`Server has ${s.recorded} recorded flight plans`); }
    if (s.relay === "none" || s.relay == null && !s.live) return;
    if (s.live) { if (!app.fpl.live) app.wins.push("Live flight plan feed working"); app.fpl.live = true; return; }
    const was = app.fpl.relay;
    Object.assign(app.fpl, s);
    if (was !== s.relay) app.wins.push(s.relay === "ok" ? `Flight plan relay OK: ${s.count} filed plans loaded` : `Flight plan relay failed: ${s.error}`);
  });
  feed.on("feed:plan", (d) => app.store.ingestPlan(d));
  feed.on("feed:plans", (list) => { for (const p of list) app.store.ingestPlan(p, true); });
  feed.on("feed:controllers", (d) => app.store.ingestControllers(d));
  feed.on("feed:atis", (d) => app.store.ingestAtis(d));
  feed.on("feed:status", (s) => { app.feedState = s.state; });
  feed.start(app.server);
}

function setupBar() {
  $("bar").classList.remove("hidden");
  if (!window.feed) $("b-dl").classList.remove("hidden");
  const aptSel = $("b-apt");
  for (const a of [...app.nav.airports].sort((x, y) => x.icao.localeCompare(y.icao))) {
    const o = document.createElement("option");
    o.value = a.icao;
    o.textContent = `${a.icao} ${a.name}`;
    aptSel.appendChild(o);
  }
  aptSel.onchange = () => { app.switchAirport(aptSel.value); aptSel.blur(); };
  $("b-view").onchange = () => { app.switchPosition($("b-view").value); $("b-view").blur(); };
  $("b-help").onclick = () => app.toggleHelp();
  const th = $("b-theme");
  for (const [id, t] of Object.entries(THEMES)) {
    const o = document.createElement("option");
    o.value = id;
    o.textContent = t.name;
    th.appendChild(o);
  }
  th.value = theme.id;
  th.onchange = () => { setTheme(th.value); th.blur(); app.layout(); app.wins.clampAll(); };
  for (const b of document.querySelectorAll("#bar button[data-w]")) {
    b.onclick = () => { app.wins.toggle(b.dataset.w); paintBar(); };
  }
  $("b-srv").textContent = { main: "MAIN SRV", event: "EVENT SRV", demo: "DEMO" }[app.server] || "";
  setInterval(paintBar, 500);
  paintBar();
}

function paintBar() {
  const u = new Date();
  $("b-clock").textContent = `${String(u.getUTCHours()).padStart(2, "0")}:${String(u.getUTCMinutes()).padStart(2, "0")}:${String(u.getUTCSeconds()).padStart(2, "0")}Z`;
  const st = $("b-status");
  st.querySelector("b").textContent = app.feedState;
  st.className = "cell st " + (/LIVE|DEMO/.test(app.feedState) ? "ok" : /LOST|RECONNECT/.test(app.feedState) ? "bad" : "warn");
  const apt = app.focusApt();
  const pos = app.position === "APP" ? "APP" : app.position === "CTR" ? "CTR" : app.position;
  $("b-pos").textContent = `${app.focus || "----"}_${pos}`;
  $("b-freq").textContent = (app.position === "GND" ? apt?.gndFreq || apt?.twrFreq : apt?.twrFreq) || "---.---";
  $("b-trk").textContent = `${app.store.tracks.size} TRK`;
  const tracks = [...app.store.tracks.values()];
  const matched = tracks.filter((t) => t.fp).length;
  const f = app.fpl || {};
  const fpl = $("b-fpl");
  fpl.textContent = `FPL ${matched}/${tracks.length}`;
  fpl.className = "cell " + (app.server === "demo" ? "ok" : f.relay === "ok" || f.live || f.recorded > 0 ? "ok" : f.relay === "fail" ? "bad" : "warn");
  fpl.title = app.server === "demo" ? "Demo flight plans" : `Planes with a flight plan: ${matched} of ${tracks.length}\nRelay: ${f.relay === "ok" ? "OK, " + f.count + " plans" : f.relay === "fail" ? "failed (" + f.error + ")" : "waiting"}\nLive feed: ${f.live ? "receiving" : "no new plans yet"}\nSaved from last session: ${f.cached || 0}${f.recorded != null ? "\\nRecorded by server: " + f.recorded : ""}`;
  for (const b of document.querySelectorAll("#bar button[data-w]")) b.classList.toggle("on", app.wins.visible(b.dataset.w));
}

let started = false;

function drawBackdrop() {
  app.layout();
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, app.w, app.h);
  const sc = { view: new View(-1500, 0, 15.5), rect: { x: 0, y: 0, w: app.w, h: app.h } };
  drawBase(ctx, sc, app.nav, { land: true, fir: true, gnd: false, landFill: theme.land, landStroke: `rgba(${theme.landStroke},0.45)`, firColor: `rgba(${theme.fir},0.25)` });
}

function setupScreen() {
  const saved = LS.get("setup", {});
  const sel = $("apt");
  for (const a of [...app.nav.airports].sort((x, y) => x.name.localeCompare(y.name))) {
    const o = document.createElement("option");
    o.value = a.icao;
    o.textContent = `${a.icao}  ${a.name.toUpperCase()}`;
    sel.appendChild(o);
  }
  sel.value = saved.apt && app.nav.aptMap.has(saved.apt) ? saved.apt : "IRFD";
  $("sector").value = saved.sector || "A";
  $("server").value = saved.server || "main";
  let pos = saved.pos || "APP";
  const segs = [...document.querySelectorAll("#pos button")];
  const paint = () => segs.forEach((b) => b.classList.toggle("on", b.dataset.v === pos));
  segs.forEach((b) => (b.onclick = () => { pos = b.dataset.v; paint(); }));
  paint();
  const srvKeys = [...document.querySelectorAll("#srv button")];
  const paintSrv = () => srvKeys.forEach((b) => b.classList.toggle("on", b.dataset.v === $("server").value));
  srvKeys.forEach((b) => (b.onclick = () => { $("server").value = b.dataset.v; paintSrv(); }));
  paintSrv();
  if (!window.feed) $("so-dl").classList.remove("hidden");
  drawBackdrop();
  window.addEventListener("resize", () => { if (!started) drawBackdrop(); });
  const list = $("fixlist");
  for (const f of app.nav.fixes) { const o = document.createElement("option"); o.value = f.id; list.appendChild(o); }
  $("signon").onsubmit = (e) => {
    e.preventDefault();
    started = true;
    app.focus = sel.value;
    app.position = pos;
    app.server = $("server").value;
    const sec = ($("sector").value || "A").toUpperCase().replace(/[^A-Z0-9]/g, "") || "A";
    app.me = { sector: sec, letter: (sec.match(/[A-Z]/) || ["A"])[0] };
    app.saveSetup();
    $("setup").classList.add("hidden");
    app.wins = new Windows(app);
    setupBar();
    app.buildScopes();
    startFeed();
    requestAnimationFrame(frame);
    setInterval(() => app.persist(), 3000);
  };
}

(async () => {
  setTheme(savedTheme());
  app.nav = await loadNav();
  app.store = new TrackStore(app.nav);
  window.__app = app;
  app.layout();
  setupScreen();
  void STUDS_PER_NM;
})();
