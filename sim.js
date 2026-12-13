import { GAME_KT_TO_STUDS_S, STUDS_PER_NM, angDiff, bearing, dirVec, dist } from "./util.js";

const AIRLINES = ["DAL", "AAL", "UAL", "BAW", "DLH", "AFR", "SWA", "JBU", "QFA", "ANZ", "EZY", "RYR", "KLM", "UAE"];
const TYPES = ["Airbus A320", "Boeing 737", "Boeing 777", "Airbus A330", "Boeing 787", "ATR72", "Airbus A350", "Boeing 757"];
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export class Sim {
  constructor(nav, store, focus) {
    this.nav = nav;
    this.store = store;
    this.focus = focus;
    this.ac = new Map();
    this.timer = null;
    this.tick = 0;
  }

  start() {
    for (let i = 0; i < 12; i++) this.spawn(true);
    this.timer = setInterval(() => this.step(1), 1000);
    this.emit();
  }

  airports() {
    const big = this.nav.airports.filter((a) => a.rwys.some((r) => r.len >= 2500));
    return big.length ? big : this.nav.airports;
  }

  spawn(initial = false) {
    const aps = this.airports();
    const home = this.nav.aptMap.get(this.focus) || pick(aps);
    let dep = Math.random() < 0.5 ? home : pick(aps);
    let arr = pick(aps.filter((a) => a !== dep)) || home;
    if (dep !== home && arr !== home && Math.random() < 0.6) arr = home;
    let cs;
    do cs = pick(AIRLINES) + Math.floor(rnd(10, 9999)); while (this.ac.has(cs));
    const kind = Math.random() < 0.5 ? "dep" : "arr";
    if (kind === "dep" && Math.random() < 0.5) dep = home;
    if (arr === dep) arr = pick(aps.filter((x) => x !== dep)) || home;
    const a = { cs, dep: dep.icao, arr: arr.icao, type: pick(TYPES), cruise: Math.round(rnd(30, 120)) * 100, phase: "", x: 0, y: 0, hdg: 0, alt: 0, gs: 0, wait: 0, emerg: false };
    if (kind === "dep") {
      const rwy = pick(dep.rwys);
      const id = pick(rwy.ids);
      const thr = rwy.thr[id];
      const side = dirVec(thr.hdg + (Math.random() < 0.5 ? 90 : -90));
      const along = dirVec(thr.hdg);
      const k0 = rnd(0.1, 0.7) * rwy.len;
      const ramp = { x: thr.x + along.x * k0 + side.x * rnd(250, 450), y: thr.y + along.y * k0 + side.y * rnd(250, 450) };
      Object.assign(a, { x: ramp.x, y: ramp.y, hdg: bearing(ramp, thr), alt: 0, gs: 0, phase: "parked", wait: rnd(5, 70), thr, rwyHdg: thr.hdg });
      if (initial && Math.random() < 0.4) a.phase = "climb";
      if (a.phase === "climb") {
        const d = dirVec(thr.hdg);
        const k = rnd(2, 6) * STUDS_PER_NM;
        Object.assign(a, { x: thr.x + d.x * k, y: thr.y + d.y * k, alt: rnd(1500, 4000), gs: 240 });
      }
    } else {
      const target = this.nav.aptMap.get(a.arr);
      const ang = rnd(0, 360);
      const d = dirVec(ang);
      const r = rnd(8, 14) * STUDS_PER_NM;
      Object.assign(a, { x: target.x + d.x * r, y: target.y + d.y * r, alt: rnd(4000, 8000), gs: 260, phase: "inbound" });
      a.hdg = bearing(a, target);
    }
    if (Math.random() < 0.015) a.emerg = true;
    this.ac.set(cs, a);
    this.store.ingestPlan({ callsign: cs, realcallsign: cs, robloxName: "Sim" + cs.slice(3), aircraft: a.type, flightrules: Math.random() < 0.85 ? "IFR" : "VFR", departing: a.dep, arriving: a.arr, route: "GPS DIRECT", flightlevel: String(a.cruise / 100).padStart(3, "0") });
  }

  approachFix(a) {
    const apt = this.nav.aptMap.get(a.arr);
    if (!a.landRwy) {
      let best = null;
      for (const r of apt.rwys) for (const id of r.ids) {
        const thr = r.thr[id];
        const score = angDiff(bearing(a, thr), thr.hdg);
        if (!best || score < best.score) best = { thr, id, score };
      }
      a.landRwy = best;
    }
    const thr = a.landRwy.thr;
    const back = dirVec(thr.hdg + 180);
    return { thr, faf: { x: thr.x + back.x * 5 * STUDS_PER_NM, y: thr.y + back.y * 5 * STUDS_PER_NM } };
  }

  turnToward(a, hdg, dt, rate = 3) {
    const diff = ((((hdg - a.hdg) % 360) + 540) % 360) - 180;
    const step = Math.max(-rate * dt, Math.min(rate * dt, diff));
    a.hdg = (a.hdg + step + 360) % 360;
  }

  move(a, dt, tgtAlt, tgtSpd, rate = 1800) {
    a.gs += Math.max(-4 * dt, Math.min(4 * dt, tgtSpd - a.gs));
    a.alt += Math.max((-rate / 60) * dt, Math.min((rate / 60) * dt, tgtAlt - a.alt));
    const d = dirVec(a.hdg);
    const s = a.gs * GAME_KT_TO_STUDS_S * dt;
    a.x += d.x * s;
    a.y += d.y * s;
  }

  step(dt) {
    this.tick++;
    for (const a of [...this.ac.values()]) {
      const t = this.store.tracks.get(a.cs);
      const cmdAlt = t?.tempAlt ?? t?.assignedAlt;
      let cmdHdg = t?.aHdg ?? null;
      if (t?.direct) {
        const f = this.nav.fixMap.get(t.direct);
        if (f) cmdHdg = bearing(a, f);
      }
      const cmdSpd = t?.aSpd ?? null;
      if (a.phase === "parked") {
        a.wait -= dt;
        if (a.wait <= 0) a.phase = "taxi";
      } else if (a.phase === "taxi") {
        const d = dist(a, a.thr);
        this.turnToward(a, bearing(a, a.thr), dt, 20);
        a.gs = d < 60 ? 0 : Math.min(18, a.gs + 2 * dt);
        this.move(a, dt, 0, a.gs);
        if (d < 60) { a.hdg = a.thr.hdg; a.phase = "roll"; a.x = a.thr.x; a.y = a.thr.y; }
      } else if (a.phase === "roll") {
        a.gs = Math.min(a.gs + 6 * dt, 160);
        this.move(a, dt, 0, a.gs);
        if (a.gs >= 150) a.phase = "climb";
      } else if (a.phase === "climb") {
        if (cmdHdg != null) this.turnToward(a, cmdHdg, dt);
        else if (a.alt > 1800) this.turnToward(a, bearing(a, this.nav.aptMap.get(a.arr)), dt, 2);
        this.move(a, dt, cmdAlt ?? a.cruise, cmdSpd ?? 260, 2200);
        if (dist(a, this.nav.aptMap.get(a.arr)) < 14 * STUDS_PER_NM && dist(a, this.nav.aptMap.get(a.dep)) > 8 * STUDS_PER_NM) a.phase = "inbound";
      } else if (a.phase === "inbound") {
        const { faf, thr } = this.approachFix(a);
        if (cmdHdg != null) this.turnToward(a, cmdHdg, dt);
        else this.turnToward(a, bearing(a, faf), dt, 2);
        this.move(a, dt, cmdAlt ?? 2000, cmdSpd ?? 210, 1500);
        if (cmdHdg == null && dist(a, faf) < 1.2 * STUDS_PER_NM) a.phase = "final";
        if (cmdHdg != null && dist(a, thr) < 6 * STUDS_PER_NM && angDiff(a.hdg, thr.hdg) < 35 && angDiff(bearing(a, thr), thr.hdg) < 12) a.phase = "final";
      } else if (a.phase === "final") {
        const { thr } = this.approachFix(a);
        const d = dist(a, thr);
        this.turnToward(a, bearing(a, thr), dt, 4);
        const gp = (d / STUDS_PER_NM) * 318;
        this.move(a, dt, Math.max(0, gp), 150, 1200);
        if (d < 150 || a.alt < 20) Object.assign(a, { phase: "rollout", alt: 0, hdg: thr.hdg });
      } else if (a.phase === "rollout") {
        a.gs = Math.max(15, a.gs - 7 * dt);
        this.move(a, dt, 0, a.gs);
        if (a.gs <= 15 && ++a.wait > 20) this.ac.delete(a.cs);
      }
      if (Math.abs(a.x) > 60000 || Math.abs(a.y) > 60000) this.ac.delete(a.cs);
    }
    if (this.ac.size < 12 && this.tick % 20 === 0) this.spawn();
    if (this.tick % 3 === 0) this.emit();
  }

  emit() {
    const d = {};
    for (const a of this.ac.values()) {
      d[a.cs] = {
        heading: Math.round(a.hdg), playerName: "Sim" + a.cs.slice(3), altitude: Math.round(a.alt), aircraftType: a.type,
        position: { x: a.x, y: a.y }, speed: Math.round(a.gs), groundSpeed: Math.round(a.gs), wind: "270/08",
        isOnGround: a.alt < 5, isEmergencyOccuring: a.emerg,
      };
    }
    this.store.ingest(d, Date.now());
  }
}
