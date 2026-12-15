import { pad, utc, STUDS_PER_NM, dist } from "../core/util.js";
import { Ifr } from "./ifr.js";
import { theme } from "../core/theme.js";

const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const REQ = ["", "CLR", "PUSH", "TAXI", "T/O"];

const WINDOWS = {
  dep: { title: "Departure List", x: 250, y: 100, w: 780 },
  arr: { title: "Arrival List", x: 250, y: -230, w: 470 },
  stn: { title: "Station List", x: -232, y: 110, w: 222 },
  atis: { title: "ATIS List", x: -232, y: 300, w: 222 },
  ifr: { title: "IFR Clearance", x: -620, y: 100, w: 540, hidden: true },
  msg: { title: "System Log", x: -412, y: -160, w: 402, h: 110 },
};

export class Windows {
  static z = 10;

  constructor(app) {
    this.app = app;
    this.root = document.getElementById("wins");
    this.state = LS.get("wins", {});
    this.els = {};
    this.log = [];
    this.lastResponse = "";
    this.onlyUnstaffed = LS.get("wins.unstaffed", false);
    for (const [id, def] of Object.entries(WINDOWS)) this.make(id, def);
    this.ifr = new Ifr(app, this.els.ifr.querySelector(".win-b"));
    setInterval(() => this.update(), 1000);
    this.update();
  }

  make(id, def) {
    const st = this.state[id] || {};
    const el = document.createElement("div");
    el.className = `win win-${id}`;
    el.innerHTML = `<div class="win-h"><span>${def.title}</span><b class="win-c">${st.collapsed ? "▼" : "▲"}</b></div><div class="win-b"></div>`;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const valid = Number.isFinite(st.x) && Number.isFinite(st.y) && !(st.x === 0 && st.y === 0);
    const x = valid ? st.x : def.x < 0 ? W + def.x : def.x;
    const y = valid ? st.y : def.y < 0 ? H + def.y : def.y;
    Object.assign(el.style, { left: x + "px", top: y + "px", width: (st.w > 120 ? st.w : def.w) + "px" });
    if (def.h) el.querySelector(".win-b").style.height = def.h + "px";
    if (st.collapsed) el.classList.add("collapsed");
    if (st.hidden ?? def.hidden) el.classList.add("hidden");
    this.root.appendChild(el);
    this.els[id] = el;
    this.defs = this.defs || {};
    this.defs[id] = def;
    this.clamp(el);
    const head = el.querySelector(".win-h");
    head.addEventListener("mousedown", (e) => {
      if (e.target.classList.contains("win-c")) return;
      const ox = e.clientX - el.offsetLeft;
      const oy = e.clientY - el.offsetTop;
      const move = (m) => {
        el.style.left = Math.max(0, Math.min(window.innerWidth - 60, m.clientX - ox)) + "px";
        el.style.top = Math.max(theme.barH + 4, Math.min(window.innerHeight - 24, m.clientY - oy)) + "px";
      };
      const up = () => { window.removeEventListener("mousemove", move); window.removeEventListener("mouseup", up); this.save(); };
      window.addEventListener("mousemove", move);
      window.addEventListener("mouseup", up);
    });
    el.querySelector(".win-c").onclick = () => {
      el.classList.toggle("collapsed");
      el.querySelector(".win-c").textContent = el.classList.contains("collapsed") ? "▼" : "▲";
      this.save();
    };
    el.addEventListener("mousedown", () => { el.style.zIndex = String(++Windows.z); });
  }

  toggle(id) {
    this.els[id].classList.toggle("hidden");
    if (id === "ifr" && this.visible("ifr")) this.ifr.update(true);
    if (this.visible(id)) this.clamp(this.els[id]);
    this.save();
  }

  visible(id) { return !this.els[id].classList.contains("hidden"); }

  clamp(el) {
    const x = parseFloat(el.style.left) || 0;
    const y = parseFloat(el.style.top) || 0;
    const w = el.offsetWidth || parseFloat(el.style.width) || 200;
    el.style.left = Math.max(0, Math.min(window.innerWidth - w - 4, x)) + "px";
    el.style.top = Math.max(theme.barH + 4, Math.min(window.innerHeight - 30, y)) + "px";
  }

  clampAll() {
    for (const el of Object.values(this.els)) this.clamp(el);
  }

  reset() {
    LS.set("wins", {});
    const W = window.innerWidth;
    const H = window.innerHeight;
    for (const [id, el] of Object.entries(this.els)) {
      const def = this.defs[id];
      Object.assign(el.style, { left: (def.x < 0 ? W + def.x : def.x) + "px", top: (def.y < 0 ? H + def.y : def.y) + "px", width: def.w + "px", zIndex: "" });
      el.classList.remove("collapsed");
      el.classList.toggle("hidden", !!def.hidden);
      el.querySelector(".win-c").textContent = "\u25b2";
      this.clamp(el);
    }
    this.save();
  }

  save() {
    const out = {};
    for (const [id, el] of Object.entries(this.els)) {
      out[id] = { x: parseFloat(el.style.left) || 0, y: parseFloat(el.style.top) || 32, w: parseFloat(el.style.width) || this.defs[id].w, collapsed: el.classList.contains("collapsed"), hidden: el.classList.contains("hidden") };
    }
    LS.set("wins", out);
  }

  push(text) {
    if (!text) return;
    const u = utc();
    this.log.push(`${u.hh}:${u.mm}:${u.ss}  ${text}`);
    if (this.log.length > 200) this.log.shift();
  }

  busy(id) {
    const a = document.activeElement;
    return a && this.els[id].contains(a) && (a.tagName === "INPUT" || a.tagName === "SELECT");
  }

  airportsInScope() {
    const app = this.app;
    if (app.position === "CTR") return null;
    return new Set([app.focus]);
  }

  staffed(icao) {
    return this.app.store.controllers.some((c) => c.holder && c.airport === icao && (c.position === "TWR" || c.position === "GND"));
  }

  status(t) {
    if (t.depStatus) return t.depStatus;
    if (!t.onGround) return "AIRB";
    if (t.gs > 40) return "T/O";
    if (t.gs > 3) return "TAXI";
    return "PARKED";
  }

  update() {
    const app = this.app;
    const { store, nav } = app;
    if (!store) return;
    const scopeApts = this.airportsInScope();
    const inScope = (icao) => !scopeApts || scopeApts.has(icao);

    if (!this.busy("dep")) {
      const rows = [];
      for (const t of store.tracks.values()) {
        const fp = t.fp;
        if (!fp || !inScope(fp.dep)) continue;
        const dep = nav.aptMap.get(fp.dep);
        const near = dep ? dist(t, dep) < 4 * STUDS_PER_NM : true;
        if (!(t.onGround || (near && t.alt < 3000))) continue;
        if (this.onlyUnstaffed && this.staffed(fp.dep)) continue;
        rows.push(t);
      }
      rows.sort((a, b) => a.firstSeen - b.firstSeen);
      const body = this.els.dep.querySelector(".win-b");
      const head = ["TIME", "REQ", "C/S", "ATYP", "STAND", "ADEP", "ADES", "SID", "RWY", "CLMB", "aSSR", "DEL", "C", "FR", "STATUS", "RMK"];
      const html = [`<table class="lst"><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr>`];
      for (const t of rows) {
        const d = new Date(t.firstSeen);
        const stand = t.onGround ? nav.nearestStand(t, nav.aptMap.get(t.fp.dep))?.id ?? "" : "";
        const k = esc(t.key);
        html.push(`<tr data-k="${k}" class="${t.owner === "me" ? "own" : ""}">
          <td>${pad(d.getUTCHours(), 2)}${pad(d.getUTCMinutes(), 2)}</td>
          <td class="clk" data-f="req">${esc(t.req || "")}</td>
          <td class="cs" data-f="cs">${esc(store.acid(t))}</td>
          <td>${esc(t.type)}</td><td>${esc(stand)}</td><td>${esc(t.fp.dep)}</td><td>${esc(t.fp.arr)}</td>
          <td><input data-f="sid" value="${esc(t.sid || "")}" maxlength="8"></td>
          <td><input data-f="rwy" value="${esc(t.rwy || "")}" maxlength="3" class="s"></td>
          <td><input data-f="clmb" value="${t.assignedAlt != null ? pad(Math.round(t.assignedAlt / 100), 3) : ""}" maxlength="3" class="s"></td>
          <td><input data-f="code" value="${esc(t.code || "")}" maxlength="4" class="s" placeholder="${esc(store.beacon(t))}"></td>
          <td class="chk" data-f="del"><span class="cb${t.del ? " on" : ""}"></span></td>
          <td class="chk" data-f="clr"><span class="cb${t.clr ? " on" : ""}"></span></td>
          <td>${t.fp.rules === "VFR" ? "V" : "I"}</td>
          <td class="st st-${this.status(t).replace("/", "")}">${this.status(t)}</td>
          <td><input data-f="rmk" value="${esc(t.rmk || "")}" maxlength="20"></td></tr>`);
      }
      if (!rows.length) html.push(`<tr><td colspan="16" class="empty">${app.feedState === "FEED LOST" ? "Not connected" : "No departures"}</td></tr>`);
      html.push(`</table><label class="opt"><input type="checkbox" data-f="unstaffed" ${this.onlyUnstaffed ? "checked" : ""}> Only show departures where no local ATC is online</label>`);
      body.innerHTML = html.join("");
      this.bindList(body);
    }

    if (!this.busy("arr")) {
      const rows = [];
      for (const t of store.tracks.values()) {
        const fp = t.fp;
        if (!fp || !inScope(fp.arr)) continue;
        const arr = nav.aptMap.get(fp.arr);
        if (!arr) continue;
        if (t.onGround && dist(t, arr) < 3 * STUDS_PER_NM && t.gs < 3) continue;
        if (t.onGround && fp.dep === fp.arr) continue;
        if (t.onGround && dist(t, arr) > 3 * STUDS_PER_NM) continue;
        rows.push({ t, d: dist(t, arr) });
      }
      rows.sort((a, b) => a.d - b.d);
      const body = this.els.arr.querySelector(".win-b");
      const head = ["C/S", "ATYP", "W", "ADEP", "ADES", "RWY", "STAR", "STAND", "ETA"];
      const html = [`<table class="lst"><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr>`];
      for (const { t, d } of rows) {
        const spd = Math.max(60, t.gs) * 0.5442765;
        const eta = new Date(Date.now() + (d / spd) * 1000);
        const k = esc(t.key);
        html.push(`<tr data-k="${k}" class="${t.owner === "me" ? "own" : ""}">
          <td class="cs" data-f="cs">${esc(store.acid(t))}</td><td>${esc(t.type)}</td><td>${nav.wake(t.gameType)}</td>
          <td>${esc(t.fp.dep)}</td><td>${esc(t.fp.arr)}</td>
          <td><input data-f="arwy" value="${esc(t.arwy || "")}" maxlength="3" class="s"></td>
          <td><input data-f="star" value="${esc(t.star || "")}" maxlength="8"></td>
          <td><input data-f="astand" value="${esc(t.astand || "")}" maxlength="4" class="s"></td>
          <td>${t.onGround ? "LDG" : pad(eta.getUTCHours(), 2) + pad(eta.getUTCMinutes(), 2)}</td></tr>`);
      }
      if (!rows.length) html.push(`<tr><td colspan="9" class="empty">${app.feedState === "FEED LOST" ? "Not connected" : "No arrivals"}</td></tr>`);
      html.push("</table>");
      body.innerHTML = html.join("");
      this.bindList(body);
    }

    if (this.ifr && this.visible("ifr")) this.ifr.update();

    const stn = this.els.stn.querySelector(".win-b");
    const online = store.controllers.filter((c) => c.holder);
    stn.innerHTML = online.length
      ? `<table class="lst">${online.map((c) => `<tr><td class="pos-${esc(c.position)}">${esc(c.airport)}_${esc(c.position)}</td><td>${esc(c.holder)}</td></tr>`).join("")}</table>`
      : `<div class="empty">${app.feedState === "DEMO" ? "Demo mode" : app.feedState === "FEED LOST" ? "Not connected" : "Nobody online"}</div>`;

    const at = this.els.atis.querySelector(".win-b");
    const list = [...store.atis.values()].sort((a, b) => (a.airport === app.focus ? -1 : b.airport === app.focus ? 1 : a.airport.localeCompare(b.airport)));
    if (!this.busy("atis")) {
      at.innerHTML = list.length
        ? list.map((a) => `<details ${a.airport === app.focus ? "open" : ""}><summary><b>${esc(a.airport)}</b> INFO ${esc(a.letter || "-")}</summary><pre>${esc((a.lines && a.lines.length ? a.lines.join("\n") : a.content || "").slice(0, 600))}</pre></details>`).join("")
        : `<div class="empty">${app.feedState === "DEMO" ? "Demo mode" : "No ATIS"}</div>`;
    }

    const msg = this.els.msg.querySelector(".win-b");
    const html = this.log.slice(-60).map((l) => `<div>${esc(l)}</div>`).join("");
    if (msg.dataset.n !== String(this.log.length)) {
      msg.innerHTML = html || `<div class="empty">No messages</div>`;
      msg.dataset.n = String(this.log.length);
      msg.scrollTop = msg.scrollHeight;
    }
  }

  bindList(body) {
    const app = this.app;
    for (const td of body.querySelectorAll("td.cs")) {
      td.onclick = () => {
        const t = app.store.tracks.get(td.parentNode.dataset.k);
        if (!t) return;
        t.flash = Date.now() + 5000;
        if (app.active) { app.active.view.cx = t.x; app.active.view.cy = t.y; }
      };
    }
    for (const td of body.querySelectorAll("td.chk, td.clk")) {
      td.onclick = () => {
        const t = app.store.tracks.get(td.parentNode.dataset.k);
        if (!t) return;
        const f = td.dataset.f;
        if (f === "req") t.req = REQ[(REQ.indexOf(t.req || "") + 1) % REQ.length];
        else t[f] = !t[f];
        this.update();
      };
    }
    for (const inp of body.querySelectorAll("input[data-f]")) {
      if (inp.type === "checkbox") {
        inp.onchange = () => { this.onlyUnstaffed = inp.checked; LS.set("wins.unstaffed", inp.checked); this.update(); };
        continue;
      }
      const commit = () => {
        const t = app.store.tracks.get(inp.closest("tr").dataset.k);
        if (!t) return;
        const v = inp.value.trim().toUpperCase();
        if (inp.dataset.f === "clmb") t.assignedAlt = /^\d{1,3}$/.test(v) ? +v * 100 : null;
        else if (inp.dataset.f === "code") {
          if (!/^[0-7]{4}$/.test(v)) { inp.value = t.code || ""; app.wins.push("Squawk must be 4 digits 0-7"); inp.blur(); return; }
          if (t.code) app.store.codes.delete(t.code);
          t.code = v;
          app.store.codes.add(v);
          if (t.fp) t.fp.code = v;
        }
        else t[inp.dataset.f] = v;
        inp.blur();
      };
      inp.onkeydown = (e) => {
        e.stopPropagation();
        if (e.key === "Enter") commit();
        if (e.key === "Escape") inp.blur();
      };
      inp.onblur = () => {
        const t = app.store.tracks.get(inp.closest("tr").dataset.k);
        if (!t) return;
        const f = inp.dataset.f;
        if (f === "code") { if (inp.value.trim() !== (t.code || "")) commit(); }
        else if (f === "clmb") commit();
        else t[f] = inp.value.trim().toUpperCase();
      };
    }
  }
}
