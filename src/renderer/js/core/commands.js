import { clamp } from "./util.js";

function assign(app, t, tok, rest) {
  const { store, nav } = app;
  let m;
  if ((m = /^H(\d{1,3})$/.exec(tok))) {
    const h = +m[1];
    if (h < 1 || h > 360) return "ILL HDG";
    t.aHdg = h; t.direct = null;
    return `HDG ${m[1].padStart(3, "0")} ${store.acid(t)}`;
  }
  if ((m = /^([LR])(\d{1,3})$/.exec(tok))) {
    const base = t.aHdg ?? t.hdg;
    t.aHdg = Math.round(((base + (m[1] === "L" ? -1 : 1) * +m[2]) % 360 + 360) % 360) || 360;
    t.direct = null;
    return `TURN ${m[1] === "L" ? "LEFT" : "RIGHT"} HDG ${String(t.aHdg).padStart(3, "0")} ${store.acid(t)}`;
  }
  if ((m = /^S(\d{2,3})$/.exec(tok))) {
    t.aSpd = +m[1];
    return `SPD ${m[1]} ${store.acid(t)}`;
  }
  if (tok === "D" || /^D[A-Z]{3,5}$/.test(tok)) {
    const id = tok === "D" ? rest[0] : tok.slice(1);
    const f = id && nav.fixMap.get(id);
    if (!f) return "ILL FIX";
    t.direct = f.id; t.aHdg = null;
    return `DCT ${f.id} ${store.acid(t)}`;
  }
  if (tok === "QL") { t.ql = !t.ql; return null; }
  if (tok === "*" || tok === "TERM") {
    t.owner = null; t.handoff = null; t.ql = false;
    return `TRK DROPPED ${store.acid(t)}`;
  }
  if ((m = /^\/(\w{1,3})$/.exec(tok))) {
    t.handoff = m[1];
    return `HANDOFF ${m[1]} ${store.acid(t)}`;
  }
  if (tok === "CLR") {
    Object.assign(t, { aHdg: null, aSpd: null, direct: null, tempAlt: null, assignedAlt: null, scratch: "", freeText: "" });
    return `CLEARED ${store.acid(t)}`;
  }
  return undefined;
}

function starsTrack(app, t, text) {
  const toks = text.trim().split(/\s+/).filter(Boolean);
  if (!toks.length) {
    if (!t.owner) { t.owner = "me"; t.handoff = null; return `TRACK ${app.store.acid(t)}`; }
    if (t.handoff) { t.handoff = null; return null; }
    return null;
  }
  const [tok, ...rest] = toks;
  const a = assign(app, t, tok, rest);
  if (a !== undefined) return a;
  if (/^\d{3}$/.test(tok)) { t.assignedAlt = +tok * 100; t.tempAlt = null; return `ALT ${tok} ${app.store.acid(t)}`; }
  if (/^[1-9]$/.test(tok) && tok !== "5") { t.ldr = +tok; return null; }
  if (/^[A-Z0-9]{1,4}$/.test(tok)) { t.scratch = tok === "." ? "" : tok; return null; }
  if (tok === ".") { t.scratch = ""; return null; }
  return "FORMAT";
}

function eramTrack(app, t, text) {
  const toks = text.trim().split(/\s+/).filter(Boolean);
  if (!toks.length) {
    app.response = flightPlan(app, t);
    return app.response;
  }
  const [tok, ...rest] = toks;
  const a = assign(app, t, tok, rest);
  if (a !== undefined) return a;
  const acid = app.store.acid(t);
  switch (tok) {
    case "QT":
      if (t.owner === "me") { t.owner = null; t.handoff = null; return `DROP ${acid}`; }
      t.owner = "me"; t.handoff = null;
      return `ACCEPT ${acid}`;
    case "QZ":
      if (!/^\d{3}$/.test(rest[0] || "")) return "ILL ALT";
      t.assignedAlt = +rest[0] * 100; t.tempAlt = null;
      return `QZ ${rest[0]} ${acid}`;
    case "QQ":
      if (rest[0] === undefined) { t.tempAlt = null; return `QQ CLR ${acid}`; }
      if (!/^\d{3}$/.test(rest[0])) return "ILL ALT";
      t.tempAlt = +rest[0] * 100;
      return `QQ ${rest[0]} ${acid}`;
    case "QB":
      t.freeText = rest.join(" ").slice(0, 8);
      return `QB ${acid}`;
    case "QF":
      return flightPlan(app, t);
  }
  if (/^\d{2}$/.test(tok)) { t.handoff = tok; return `HO ${tok} ${acid}`; }
  let m;
  if ((m = /^([1-9])\/$/.exec(tok))) { t.ldr = +m[1]; return null; }
  return "FORMAT";
}

export function flightPlan(app, t) {
  const fp = t.fp;
  const s = app.store;
  if (!fp) return `${s.acid(t)} ${t.type} NO FP  CID ${t.cid}`;
  return `${s.acid(t)} ${t.type} ${fp.rules} ${s.beacon(t)} ${fp.dep}-${fp.arr} FL${fp.fl ? String(fp.fl).padStart(3, "0") : "---"}\n${fp.route.slice(0, 60)}  PILOT ${fp.pilot}`;
}

function global(app, text) {
  const toks = text.trim().toUpperCase().split(/\s+/).filter(Boolean);
  const [cmd, a1, a2] = toks;
  const sc = app.active;
  if (!cmd) return undefined;
  const n = Number(a1);
  switch (cmd) {
    case "RNG": case "RANGE":
      if (!Number.isFinite(n)) return "ILL RANGE";
      sc.view.range = clamp(n, 0.2, 80); return null;
    case "RR": if (sc.kind === "asde") return undefined; sc.set.rr = clamp(n || 0, 0, 20); return null;
    case "HIST": if (sc.set.hist === undefined) return undefined; sc.set.hist = clamp(n || 0, 0, 10); return null;
    case "PTL": case "VECT": case "VECTOR":
      if (sc.kind === "stars") sc.set.ptl = clamp(n || 0, 0, 5);
      else if (sc.kind === "eram") sc.set.vec = clamp(n || 0, 0, 8);
      return null;
    case "LDR": if (sc.kind !== "stars") return undefined; sc.set.ldr = clamp(n || 0, 0, 7); return null;
    case "ROT": if (sc.kind !== "asde") return undefined; sc.view.rot = ((n || 0) % 360 + 360) % 360; return null;
    case "CA": app.store.caNm = clamp(n || 1.5, 0.5, 10); return `CA ${app.store.caNm}NM`;
    case "AF":
      if (sc.kind !== "eram") return undefined;
      sc.set.altLo = clamp(n || 0, 0, 999); sc.set.altHi = clamp(Number(a2) || 999, sc.set.altLo, 999);
      return `ALT FIL ${sc.set.altLo}-${sc.set.altHi}`;
    case "MAP": {
      const key = { APT: "apt", RWY: "rwy", FAC: "fac", FIX: "fix", SID: "sid", LBL: "lbl", LABEL: "lbl" }[a1];
      if (!key || !sc.set.maps) return "ILL MAP";
      sc.set.maps[key] = !sc.set.maps[key]; return null;
    }
    case "CTR": {
      const f = app.nav.fixMap.get(a1 || "");
      if (!f) return "ILL FIX";
      sc.view.cx = f.x; sc.view.cy = f.y; return null;
    }
    case "FIND": {
      const t = a1 && app.store.find(a1);
      if (!t) return "NO TRACK";
      t.flash = Date.now() + 6000; sc.view.cx = t.x; sc.view.cy = t.y;
      return `${app.store.acid(t)} ${t.type} ${Math.round(t.alt)}FT`;
    }
    case "POS": if (["GND", "TWR", "APP", "CTR"].includes(a1)) { app.switchPosition(a1); return null; } return "ILL POS";
    case "APT": { const ap = app.nav.aptMap.get(a1 || ""); if (!ap) return "ILL APT"; app.switchAirport(ap.icao); return null; }
    case "HELP": app.toggleHelp(); return null;
    case "WINRESET": case "RESETWIN": app.wins?.reset(); return "WINDOWS RESET";
  }
  return undefined;
}

export function execute(app, text, target) {
  const sc = app.active;
  const raw = text.trim().toUpperCase();
  if (!target) {
    const g = global(app, raw);
    if (g !== undefined) return g;
    const toks = raw.split(/\s+/);
    if (toks.length > 1) {
      const t = app.store.find(toks[toks.length - 1]);
      if (t) return execute(app, toks.slice(0, -1).join(" "), t);
    }
    if (toks.length === 1 && raw) {
      const t = app.store.find(raw);
      if (t && sc.kind === "eram") return flightPlan(app, t);
    }
    return raw ? "NO FLID / FORMAT" : null;
  }
  return sc.kind === "eram" ? eramTrack(app, target, raw) : starsTrack(app, target, raw);
}
