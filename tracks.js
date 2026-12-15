import { STUDS_PER_NM, predict, dist } from "./util.js";

const COAST_MS = 12000;
const DROP_MS = 60000;
const HIST_MAX = 12;

export class TrackStore {
  constructor(nav) {
    this.nav = nav;
    this.tracks = new Map();
    this.plans = new Map();
    this.controllers = [];
    this.atis = new Map();
    this.cids = new Set();
    this.codes = new Set();
    this.nextCode = 0o201;
    this.conflicts = new Map();
    this.caNm = 1.5;
    this.caFt = 1000;
    this.lastScan = 0;
    this.wind = "";
  }

  allocCid() {
    for (let i = 0; i < 1000; i++) {
      const c = String(100 + Math.floor(Math.random() * 900));
      if (!this.cids.has(c)) { this.cids.add(c); return c; }
    }
    return "000";
  }

  allocCode() {
    for (let i = 0; i < 4096; i++) {
      let c = this.nextCode++;
      if (this.nextCode > 0o7677) this.nextCode = 0o201;
      if ((c & 0o77) === 0) continue;
      const s = c.toString(8).padStart(4, "0");
      if (["7500", "7600", "7700", "1200", "1000"].includes(s) || this.codes.has(s)) continue;
      this.codes.add(s);
      return s;
    }
    return "0000";
  }

  randomCode(exclude) {
    const used = new Set(this.codes);
    for (const p of this.plans.values()) if (p.code) used.add(p.code);
    for (let i = 0; i < 500; i++) {
      const s = [1 + Math.floor(Math.random() * 6), ...Array.from({ length: 3 }, () => Math.floor(Math.random() * 8))].join("");
      if (s.endsWith("00") || s === exclude || used.has(s) || ["1200", "2000", "7000"].includes(s)) continue;
      return s;
    }
    return this.allocCode();
  }

  clearance(plan, data) {
    if (plan.code && plan.code !== data.code) this.codes.delete(plan.code);
    Object.assign(plan, data, { cleared: Date.now() });
    this.codes.add(data.code);
    for (const t of this.tracks.values()) {
      if (t.fp !== plan) continue;
      if (t.code && t.code !== data.code) this.codes.delete(t.code);
      t.code = data.code;
      t.sid = data.sid && data.sid !== "VECTORS" ? data.sid : t.sid;
      t.rwy = data.rwy || t.rwy;
      t.del = true;
      const ft = parseInt(String(data.init).replace(/\D/g, ""), 10);
      if (ft) t.assignedAlt = /^FL/i.test(String(data.init).trim()) ? ft * 100 : ft;
    }
  }

  ingestPlan(p, bulk = false) {
    if (!p || typeof p !== "object") return;
    const key = p.realcallsign || p.callsign || p.robloxName;
    if (!key) return;
    const plan = {
      callsign: String(p.realcallsign || ""),
      acid: String(p.callsign || p.realcallsign || "").toUpperCase().replace(/[^A-Z0-9 \-]/g, "").replace(/\s+/g, " ").trim().slice(0, 14),
      type: String(p.aircraft || ""),
      rules: String(p.flightrules || "IFR").toUpperCase().startsWith("V") ? "VFR" : "IFR",
      dep: this.nav.findAirport(p.departing)?.icao || String(p.departing || "").toUpperCase().slice(0, 4),
      arr: this.nav.findAirport(p.arriving)?.icao || String(p.arriving || "").toUpperCase().slice(0, 4),
      route: String(p.route || "GPS DIRECT").toUpperCase(),
      fl: parseInt(String(p.flightlevel || "").replace(/\D/g, ""), 10) || null,
      pilot: String(p.robloxName || ""),
      raw: p,
      at: Number(p.filedAt) > 1e12 ? Number(p.filedAt) : Number(p.filedAt) > 1e9 ? Number(p.filedAt) * 1000 : Date.now(),
    };
    const prev = this.plans.get(key);
    if (bulk && prev && prev.at >= plan.at && prev.acid === plan.acid && prev.arr === plan.arr) return;
    const keep = p._clr || (prev && prev.cleared && prev.arr === plan.arr ? prev : null);
    if (keep) for (const k of ["code", "cleared", "sid", "rwy", "init"]) if (keep[k] != null) plan[k] = keep[k];
    this.plans.set(key, plan);
    const norm = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    const keys = new Set([norm(plan.callsign), norm(p.realcallsign)].filter(Boolean));
    const t = this.tracks.get(key) || [...this.tracks.values()].find((x) => keys.has(norm(x.key))) || [...this.tracks.values()].find((x) => plan.pilot && x.pilot === plan.pilot);
    if (t) this.attachPlan(t, plan);
  }

  savePlans() {
    const cut = Date.now() - 3 * 3600e3;
    const list = [...this.plans.values()].filter((p) => p.at > cut).map((p) => ({ ...p.raw, filedAt: p.at, _clr: p.cleared ? { code: p.code, cleared: p.cleared, sid: p.sid, rwy: p.rwy, init: p.init } : undefined }));
    try { localStorage.setItem("plans.cache", JSON.stringify(list.slice(-400))); } catch {}
  }

  loadPlans() {
    let list = [];
    try { list = JSON.parse(localStorage.getItem("plans.cache") || "[]"); } catch {}
    const cut = Date.now() - 3 * 3600e3;
    let n = 0;
    for (const p of list) if (Number(p.filedAt) > cut) { this.ingestPlan(p, true); n++; }
    return n;
  }

  attachPlan(t, plan) {
    t.fp = plan;
    if (plan.code) {
      if (t.code && t.code !== plan.code) this.codes.delete(t.code);
      t.code = plan.code;
      if (plan.cleared) { t.del = true; t.sid = t.sid || (plan.sid !== "VECTORS" ? plan.sid : ""); t.rwy = t.rwy || plan.rwy; }
    } else if (!t.code) t.code = this.allocCode();
  }

  ingest(dict, now = Date.now()) {
    if (!dict || typeof dict !== "object") return;
    this.lastScan = now;
    for (const [cs, a] of Object.entries(dict)) {
      if (!a || !a.position || !Number.isFinite(a.position.x)) continue;
      let t = this.tracks.get(cs);
      if (!t) {
        t = {
          key: cs, cid: this.allocCid(), code: null, fp: null, hist: [],
          owner: null, handoff: null, tempAlt: null, assignedAlt: null, scratch: "", freeText: "",
          ldr: null, ql: false, ptl: false, firstSeen: now, x: a.position.x, y: a.position.y,
          alt: a.altitude || 0, lastAltAt: now, vs: 0,
        };
        this.tracks.set(cs, t);
        const plan = this.plans.get(cs);
        if (plan) this.attachPlan(t, plan);
      } else if (Math.hypot(a.position.x - t.x, a.position.y - t.y) > 1) {
        t.hist.unshift({ x: t.x, y: t.y });
        if (t.hist.length > HIST_MAX) t.hist.pop();
      }
      const dt = (now - t.lastAltAt) / 60000;
      const newAlt = Number(a.altitude) || 0;
      if (dt > 0.02) {
        t.vs = t.vs * 0.4 + ((newAlt - t.alt) / dt) * 0.6;
        t.lastAltAt = now;
      }
      t.x = a.position.x;
      t.y = a.position.y;
      t.alt = newAlt;
      t.hdg = Number(a.heading) || 0;
      t.gs = Number(a.groundSpeed ?? a.speed) || 0;
      t.ias = Number(a.speed) || 0;
      t.gameType = a.aircraftType || "";
      t.type = this.nav.typeCode(a.aircraftType || t.fp?.type);
      t.onGround = a.isOnGround ?? t.alt < 30;
      t.emerg = !!(a.isEmergencyOccuring ?? a.isEmergencyOccurring);
      t.pilot = a.playerName || "";
      if (!t.fp) {
        const nk = String(cs).toUpperCase().replace(/[^A-Z0-9]/g, "");
        for (const p of this.plans.values()) {
          if ((t.pilot && p.pilot === t.pilot) || String(p.callsign || p.raw?.callsign).toUpperCase().replace(/[^A-Z0-9]/g, "") === nk) { this.attachPlan(t, p); break; }
        }
      }
      t.lastSeen = now;
      t.coast = false;
      if (a.wind) this.wind = a.wind;
    }
    for (const [k, t] of this.tracks) {
      const age = now - t.lastSeen;
      if (age > DROP_MS) {
        this.cids.delete(t.cid);
        if (t.code) this.codes.delete(t.code);
        this.tracks.delete(k);
      } else if (age > COAST_MS) t.coast = true;
    }
    this.detectConflicts();
  }

  ingestControllers(d) {
    if (Array.isArray(d)) this.controllers = d;
  }

  ingestAtis(d) {
    const list = Array.isArray(d) ? d : d && typeof d === "object" ? (d.airport ? [d] : Object.values(d)) : [];
    for (const a of list) if (a && a.airport) this.atis.set(String(a.airport).toUpperCase(), a);
  }

  acid(t) {
    if (t.fp?.acid) return t.fp.acid;
    return String(t.key).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8) || t.cid;
  }

  flStr(t) {
    if (t.coast) return "CST";
    if (t.onGround) return "GND";
    const cur = String(Math.max(0, Math.min(999, Math.round(t.alt / 100)))).padStart(3, "0");
    const target = t.tempAlt ?? t.assignedAlt ?? (t.fp?.fl ? t.fp.fl * 100 : null);
    const arrow = t.vs > 300 ? "\u2191" : t.vs < -300 ? "\u2193" : "";
    if (target == null || Math.abs(target - t.alt) < 250) return cur + arrow;
    return `${cur}${arrow || (target > t.alt ? "\u2191" : "\u2193")}${String(Math.round(target / 100)).padStart(3, "0")}`;
  }

  beacon(t) {
    if (t.emerg) return "7700";
    return t.code || (t.fp?.rules === "VFR" ? "1200" : "----");
  }

  find(flid) {
    const u = String(flid).toUpperCase();
    for (const t of this.tracks.values()) if (t.cid === u || this.acid(t) === u || t.code === u || String(t.key).toUpperCase() === u) return t;
    for (const t of this.tracks.values()) if (this.acid(t).startsWith(u)) return t;
    return null;
  }

  suppressed(t) {
    if (t.onGround || t.alt < 400) return true;
    const { apt, d } = this.nav.nearestAirport(t);
    return apt && d < 2.5 * STUDS_PER_NM && t.alt < 2500;
  }

  detectConflicts() {
    const list = [...this.tracks.values()].filter((t) => !t.coast && !this.suppressed(t));
    const sep = this.caNm * STUDS_PER_NM;
    const next = new Map();
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        if (Math.abs(a.alt - b.alt) >= this.caFt) continue;
        let hit = dist(a, b) < sep;
        if (!hit) {
          for (const s of [15, 30, 45]) {
            if (dist(predict(a, s), predict(b, s)) < sep * 0.8) { hit = true; break; }
          }
        }
        if (hit) {
          const key = [a.key, b.key].sort().join("|");
          next.set(key, { a, b, since: this.conflicts.get(key)?.since ?? Date.now() });
        }
      }
    }
    this.conflicts = next;
  }

  inConflict(t) {
    for (const c of this.conflicts.values()) if (c.a === t || c.b === t) return true;
    return false;
  }
}
