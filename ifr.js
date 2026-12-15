import { bearing, angDiff, pad } from "../core/util.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
const ROBLOX_CHAT_MAX = 200;

export class Ifr {
  constructor(app, body) {
    this.app = app;
    this.body = body;
    this.body.innerHTML = `
      <div class="ifr-top">
        <label><input type="checkbox" class="ifr-vfr"> Show VFR</label>
        <label><input type="checkbox" class="ifr-done"> Show cleared</label>
      </div>
      <div class="ifr-list"></div>
      <div class="ifr-form"></div>`;
    this.list = body.querySelector(".ifr-list");
    this.form = body.querySelector(".ifr-form");
    this.showVfr = LS.get("ifr.vfr", false);
    this.showDone = LS.get("ifr.done", true);
    const vfr = body.querySelector(".ifr-vfr");
    const done = body.querySelector(".ifr-done");
    vfr.checked = this.showVfr;
    done.checked = this.showDone;
    vfr.onchange = () => { this.showVfr = vfr.checked; LS.set("ifr.vfr", vfr.checked); this.update(true); };
    done.onchange = () => { this.showDone = done.checked; LS.set("ifr.done", done.checked); this.update(true); };
    this.sel = null;
  }

  plans() {
    const { store } = this.app;
    const apt = this.app.position === "CTR" ? null : this.app.focus;
    const cut = Date.now() - 3 * 3600e3;
    return [...store.plans.values()]
      .filter((p) => p.at > cut && (!apt || p.dep === apt) && (this.showVfr || p.rules === "IFR") && (this.showDone || !p.cleared))
      .sort((a, b) => (a.cleared ? 1 : 0) - (b.cleared ? 1 : 0) || b.at - a.at);
  }

  update(force = false) {
    const a = document.activeElement;
    if (!force && a && this.body.contains(a) && (a.tagName === "INPUT" || a.tagName === "SELECT" || a.tagName === "TEXTAREA")) return;
    const rows = this.plans();
    const html = [`<table class="lst"><tr><th>FILED</th><th>C/S</th><th>ATYP</th><th>ADEP</th><th>ADES</th><th>FL</th><th>FR</th><th>SQK</th><th>STS</th></tr>`];
    for (const p of rows) {
      const d = new Date(p.at);
      const on = this.sel === p;
      html.push(`<tr class="ifr-row${on ? " sel" : ""}" data-k="${esc(p.callsign || p.pilot)}">
        <td>${pad(d.getUTCHours(), 2)}${pad(d.getUTCMinutes(), 2)}</td><td class="cs">${esc(p.acid)}</td><td>${esc(this.app.nav.typeCode(p.type))}</td>
        <td>${esc(p.dep)}</td><td>${esc(p.arr)}</td><td>${p.fl ? pad(p.fl, 3) : "---"}</td><td>${p.rules === "VFR" ? "V" : "I"}</td>
        <td>${esc(p.code || "")}</td><td class="${p.cleared ? "st-AIRB" : "st-TAXI"}">${p.cleared ? "CLRD" : "PEND"}</td></tr>`);
    }
    if (!rows.length) html.push(`<tr><td colspan="9" class="empty">No ${this.showVfr ? "" : "IFR "}flight plans for ${esc(this.app.position === "CTR" ? "any airport" : this.app.focus)}</td></tr>`);
    html.push("</table>");
    this.list.innerHTML = html.join("");
    for (const tr of this.list.querySelectorAll("tr.ifr-row")) {
      tr.onclick = () => {
        const p = rows.find((x) => (x.callsign || x.pilot) === tr.dataset.k);
        if (p) this.open(p);
      };
    }
  }

  depRunway(apt) {
    const atis = this.app.store.atis.get(apt.icao);
    const m = /DEP(?:ARTURE)?\s+RWY\s+(\d{1,2}[LCR]?)/i.exec(atis?.content || "");
    if (m) {
      const want = m[1].replace(/^0/, "");
      for (const r of apt.rwys) for (const id of r.ids) if (id.replace(/^0/, "") === want) return id;
    }
    return apt.rwys[0]?.ids[0] || "";
  }

  bestSid(apt, rwy, arr) {
    const { nav } = this.app;
    const dest = nav.aptMap.get(arr);
    const norm = (s) => String(s).replace(/^0/, "");
    const sids = apt.sids.filter((s) => !s.runways?.length || s.runways.some((r) => norm(r) === norm(rwy)));
    if (!dest) return sids[0]?.name || "VECTORS";
    const want = bearing(apt, dest);
    let best = null;
    for (const s of sids) {
      const f = nav.fixMap.get(String(s.route[s.route.length - 1] || "").toUpperCase());
      if (!f) continue;
      const diff = angDiff(bearing(apt, f), want);
      if (!best || diff < best.diff) best = { name: s.name, diff };
    }
    return best && best.diff < 70 ? best.name : "VECTORS";
  }

  open(plan) {
    const { nav, store } = this.app;
    this.sel = plan;
    this.update(true);
    const apt = nav.aptMap.get(plan.dep);
    requestAnimationFrame(() => this.app.wins.clamp(this.body.closest(".win")));
    const cfg = { init: "3000FT", freq: "", style: "full", info: true, exp: "2", ...LS.get(`ifr.cfg.${plan.dep}`, {}) };
    const rwy = plan.rwy || (apt ? this.depRunway(apt) : "");
    const sid = plan.sid || (apt ? this.bestSid(apt, rwy, plan.arr) : "VECTORS");
    const track = [...store.tracks.values()].find((t) => t.fp === plan);
    const code = plan.code || track?.code || store.randomCode();
    const rwyOpts = apt ? apt.rwys.flatMap((r) => r.ids) : [];
    const sidOpts = apt ? apt.sids.map((s) => s.name) : [];
    this.form.innerHTML = `
      <div class="ifr-grid">
        <label>RWY</label><select class="f-rwy">${rwyOpts.map((r) => `<option ${r === rwy ? "selected" : ""}>${esc(r)}</option>`).join("")}${rwyOpts.includes(rwy) ? "" : `<option selected>${esc(rwy)}</option>`}</select>
        <label>SID</label><select class="f-sid"><option value="VECTORS" ${sid === "VECTORS" ? "selected" : ""}>RADAR VECTORS</option>${sidOpts.map((s) => `<option ${s === sid ? "selected" : ""}>${esc(s)}</option>`).join("")}</select>
        <label>CLIMB</label><input class="f-init" value="${esc(plan.init || cfg.init)}" maxlength="8">
        <label>EXPECT IN</label><div class="f-sq"><input class="f-exp" value="${esc(cfg.exp)}" maxlength="2"><span class="f-unit">MIN AFTER DEP</span></div>
        <label>DEP FREQ</label><input class="f-freq" value="${esc(cfg.freq)}" maxlength="8" placeholder="optional">
        <label>SQUAWK</label><div class="f-sq"><input class="f-code" value="${esc(code)}" maxlength="4"><button class="f-new" title="New code">NEW</button></div>
        <label>STYLE</label><select class="f-style"><option value="full" ${cfg.style === "full" ? "selected" : ""}>Full</option><option value="short" ${cfg.style === "short" ? "selected" : ""}>Short (chat)</option></select>
      </div>
      <label class="opt"><input type="checkbox" class="f-info" ${cfg.info ? "checked" : ""}> Include ATIS letter</label>
      <textarea class="f-text" rows="4" spellcheck="false"></textarea>
      <div class="ifr-btns"><span class="f-count"></span><button class="f-copy">COPY</button><button class="f-clear ok">COPY + CLEARED</button></div>`;
    const $ = (c) => this.form.querySelector(c);
    const fields = ["f-rwy", "f-sid", "f-init", "f-exp", "f-freq", "f-code", "f-style", "f-info"].map((c) => $("." + c));
    let edited = false;
    const build = () => {
      const r = $(".f-rwy").value;
      const s = $(".f-sid").value;
      const init = $(".f-init").value.trim().toUpperCase();
      const freq = $(".f-freq").value.trim();
      const sq = $(".f-code").value.trim();
      const atis = store.atis.get(plan.dep);
      const cs = String(plan.raw?.callsign || plan.acid || "").trim();
      const fl = plan.fl ? `FL${pad(plan.fl, 3)}` : "";
      const mins = Math.max(1, parseInt($(".f-exp").value, 10) || 2);
      const route = plan.route && !/^(N\/A|GPS DIRECT|DCT|DIRECT|NONE)?$/i.test(plan.route.trim()) ? plan.route.trim() : "";
      const via = s === "VECTORS" ? "radar vectors" : `the ${s} departure`;
      if ($(".f-style").value === "short") {
        return [`${cs} clrd ${plan.arr} via ${s === "VECTORS" ? "vectors" : s}`, route ? route : "", `rwy ${r}`, `climb ${init}`, fl ? `exp ${fl} ${mins}min after dep` : "", freq ? `dep ${freq}` : "", `sq ${sq}`].filter(Boolean).join(", ");
      }
      const parts = [`${cs}, cleared to ${plan.arr} via ${via}, then ${route ? route : "flight planned route"}.`, `Runway ${r}, climb and maintain ${init}${fl ? `, expect ${fl} ${mins} minute${mins === 1 ? "" : "s"} after departure` : ""}.`];
      if (freq) parts.push(`Departure frequency ${freq}.`);
      parts.push(`Squawk ${sq}.`);
      if ($(".f-info").checked && atis?.letter) parts.push(`Information ${atis.letter} is current.`);
      return parts.join(" ");
    };
    const refresh = () => {
      if (!edited) $(".f-text").value = build();
      const n = $(".f-text").value.length;
      $(".f-count").textContent = `${n}/${ROBLOX_CHAT_MAX}`;
      $(".f-count").className = "f-count" + (n > ROBLOX_CHAT_MAX ? " over" : "");
    };
    const save = () => LS.set(`ifr.cfg.${plan.dep}`, { init: $(".f-init").value.trim().toUpperCase() || cfg.init, exp: $(".f-exp").value.trim() || "2", freq: $(".f-freq").value.trim(), style: $(".f-style").value, info: $(".f-info").checked });
    for (const f of fields) {
      f.addEventListener("input", () => { edited = false; refresh(); });
      f.addEventListener("change", () => { edited = false; save(); refresh(); });
      f.addEventListener("keydown", (e) => e.stopPropagation());
    }
    $(".f-rwy").addEventListener("change", () => {
      if (apt) $(".f-sid").value = this.bestSid(apt, $(".f-rwy").value, plan.arr);
      refresh();
    });
    $(".f-text").addEventListener("input", () => { edited = true; refresh(); });
    $(".f-text").addEventListener("keydown", (e) => e.stopPropagation());
    $(".f-new").onclick = () => { $(".f-code").value = store.randomCode($(".f-code").value); edited = false; refresh(); };
    const copy = async () => {
      const text = $(".f-text").value;
      try { await navigator.clipboard.writeText(text); }
      catch { $(".f-text").select(); document.execCommand("copy"); }
      this.app.wins.push(`Copied clearance for ${plan.acid}`);
    };
    $(".f-copy").onclick = copy;
    $(".f-clear").onclick = async () => {
      const sq = $(".f-code").value.trim();
      if (!/^[0-7]{4}$/.test(sq)) { this.app.wins.push("Squawk must be 4 digits 0-7"); return; }
      await copy();
      save();
      store.clearance(plan, { code: sq, sid: $(".f-sid").value, rwy: $(".f-rwy").value, init: $(".f-init").value.trim().toUpperCase() });
      this.app.wins.push(`${plan.acid} cleared, squawk ${sq}`);
      this.sel = null;
      this.form.innerHTML = "";
      this.update(true);
      this.app.wins.update();
    };
    refresh();
  }
}
