export const STUDS_PER_NM = 3307.14286;
export const ASSET_BASE = typeof window !== "undefined" && !window.feed && /^https?:$/.test(location.protocol) && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)
  ? "https://cdn.jsdelivr.net/gh/jwt3972/ProScope24@main/src/renderer/"
  : "";
export const GAME_KT_TO_STUDS_S = 0.5442765;
export const D2R = Math.PI / 180;

export const nm = (studs) => studs / STUDS_PER_NM;
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const bearing = (a, b) => (Math.atan2(b.x - a.x, -(b.y - a.y)) / D2R + 360) % 360;
export const dirVec = (hdg) => ({ x: Math.sin(hdg * D2R), y: -Math.cos(hdg * D2R) });
export const angDiff = (a, b) => Math.abs((((a - b) % 360) + 540) % 360 - 180);
export const pad = (n, l) => String(n).padStart(l, "0");
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const rwyHeading = (id) => (((parseInt(id, 10) || 36) * 10) % 360) || 360;
export const fmtHdg = (h) => pad(Math.round(h) % 360 || 360, 3);

export function utc() {
  const d = new Date();
  return { hh: pad(d.getUTCHours(), 2), mm: pad(d.getUTCMinutes(), 2), ss: pad(d.getUTCSeconds(), 2) };
}

export function predict(t, seconds) {
  const v = dirVec(t.hdg);
  const d = t.gs * GAME_KT_TO_STUDS_S * seconds;
  return { x: t.x + v.x * d, y: t.y + v.y * d };
}

export class View {
  constructor(cx = 0, cy = 0, range = 10, rot = 0) {
    this.cx = cx;
    this.cy = cy;
    this.range = range;
    this.rot = rot;
  }
  scale(r) {
    return Math.min(r.w, r.h) / 2 / (this.range * STUDS_PER_NM);
  }
  toScreen(p, r) {
    const s = this.scale(r);
    const dx = (p.x - this.cx) * s;
    const dy = (p.y - this.cy) * s;
    const a = -this.rot * D2R;
    return { x: r.x + r.w / 2 + dx * Math.cos(a) - dy * Math.sin(a), y: r.y + r.h / 2 + dx * Math.sin(a) + dy * Math.cos(a) };
  }
  toWorld(x, y, r) {
    const s = this.scale(r);
    const dx = x - r.x - r.w / 2;
    const dy = y - r.y - r.h / 2;
    const a = this.rot * D2R;
    return { x: this.cx + (dx * Math.cos(a) - dy * Math.sin(a)) / s, y: this.cy + (dx * Math.sin(a) + dy * Math.cos(a)) / s };
  }
  json() {
    return { cx: this.cx, cy: this.cy, range: this.range, rot: this.rot };
  }
}

export const LEADER_DIRS = {
  1: [-1, 1], 2: [0, 1], 3: [1, 1], 4: [-1, 0], 6: [1, 0], 7: [-1, -1], 8: [0, -1], 9: [1, -1],
};

export function drawBlock(ctx, lines, ax, ay, dir, lh) {
  const [dx, dy] = LEADER_DIRS[dir] || LEADER_DIRS[9];
  let w = 0;
  for (const l of lines) w = Math.max(w, ctx.measureText(l.text ?? l).width);
  const h = lines.length * lh;
  const x = dx < 0 ? ax - w - 2 : ax + 2;
  const y = dy < 0 ? ay - h + lh * 0.25 : dy > 0 ? ay + lh * 0.25 : ay - h / 2;
  lines.forEach((l, i) => {
    const text = l.text ?? l;
    if (l.color) ctx.fillStyle = l.color;
    if (!l.hidden) ctx.fillText(text, x, y + (i + 1) * lh - lh * 0.22);
  });
  return { x, y, w, h };
}

let audioCtx = null;
export function beep(freq = 880, ms = 160, vol = 0.08) {
  try {
    audioCtx = audioCtx || new AudioContext();
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = "square";
    o.frequency.value = freq;
    g.gain.value = vol;
    o.connect(g).connect(audioCtx.destination);
    o.start();
    o.stop(audioCtx.currentTime + ms / 1000);
  } catch {}
}

const spoken = new Map();
export function say(key, text, everyMs = 12000) {
  const now = Date.now();
  if ((spoken.get(key) || 0) > now - everyMs) return;
  spoken.set(key, now);
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1.05;
    speechSynthesis.speak(u);
  } catch {}
}

const SPOKEN_DIGITS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "niner"];
export function spokenRunway(id) {
  const m = /^(\d{1,2})([LCR]?)$/.exec(id) || [];
  const num = (m[1] || "").split("").map((d) => SPOKEN_DIGITS[+d]).join(" ");
  const side = { L: " left", C: " center", R: " right" }[m[2]] || "";
  return num + side;
}
