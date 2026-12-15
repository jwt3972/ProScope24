import { chartImage } from "../core/nav.js";
import { STUDS_PER_NM, dirVec, bearing, nm, fmtHdg } from "../core/util.js";

export const alpha = (rgb, pct) => `rgba(${rgb},${Math.max(0, Math.min(1, pct / 100)).toFixed(3)})`;

function onScreen(p, r, m = 40) {
  return p.x > r.x - m && p.x < r.x + r.w + m && p.y > r.y - m && p.y < r.y + r.h + m;
}

export function drawBase(ctx, sc, nav, o) {
  const { view, rect: r } = sc;
  ctx.save();
  if (o.land) {
    ctx.fillStyle = o.landFill;
    ctx.strokeStyle = o.landStroke;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const poly of nav.land) {
      poly.forEach(([x, y], i) => {
        const p = view.toScreen({ x, y }, r);
        if (i) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y);
      });
      ctx.closePath();
    }
    ctx.fill("evenodd");
    ctx.stroke();
  }
  if (o.gnd) {
    for (const a of nav.airports) {
      const c = a.chart;
      if (!c) continue;
      const p0 = view.toScreen({ x: c.o[0], y: c.o[1] }, r);
      const px = view.toScreen({ x: c.ux[0], y: c.ux[1] }, r);
      const py = view.toScreen({ x: c.uy[0], y: c.uy[1] }, r);
      const wpx = Math.hypot(px.x - p0.x, px.y - p0.y);
      if (wpx < 10) continue;
      const minX = Math.min(p0.x, px.x, py.x, px.x + py.x - p0.x);
      const maxX = Math.max(p0.x, px.x, py.x, px.x + py.x - p0.x);
      const minY = Math.min(p0.y, px.y, py.y, px.y + py.y - p0.y);
      const maxY = Math.max(p0.y, px.y, py.y, px.y + py.y - p0.y);
      if (maxX < r.x || minX > r.x + r.w || maxY < r.y || minY > r.y + r.h) continue;
      const im = chartImage(c);
      if (!im.complete || !im.naturalWidth) continue;
      ctx.save();
      ctx.globalAlpha = o.gndAlpha ?? 1;
      ctx.transform((px.x - p0.x) / c.w, (px.y - p0.y) / c.w, (py.x - p0.x) / c.h, (py.y - p0.y) / c.h, p0.x, p0.y);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(im, 0, 0);
      ctx.restore();
      if (o.labels && wpx > 700) {
        ctx.fillStyle = o.labelColor || "#d6d6d6";
        ctx.font = `${wpx > 1600 ? 12 : 10}px Consolas, 'Lucida Console', monospace`;
        ctx.textAlign = "center";
        for (const [t, x, y] of c.labels) {
          const p = view.toScreen({ x, y }, r);
          ctx.fillText(t, p.x, p.y + 4);
        }
        ctx.textAlign = "left";
      }
    }
  }
  if (o.fir) {
    ctx.strokeStyle = o.firColor;
    ctx.lineWidth = 1.2;
    for (const line of nav.fir) {
      ctx.beginPath();
      line.forEach(([x, y], i) => {
        const p = view.toScreen({ x, y }, r);
        if (i) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y);
      });
      ctx.stroke();
    }
  }
  ctx.restore();
}

export function drawMaps(ctx, sc, nav, rgb, bright, font, focus) {
  const { view, rect: r, set } = sc;
  const maps = set.maps;
  const col = alpha(rgb, bright);
  const dim = alpha(rgb, bright * 0.6);
  ctx.lineWidth = 1;
  ctx.font = font;
  ctx.textBaseline = "alphabetic";

  if (maps.sid) {
    ctx.setLineDash([2, 6]);
    ctx.strokeStyle = dim;
    for (const a of nav.airports) {
      if (focus && a.icao !== focus && view.range > 6) continue;
      for (const s of a.sidLines) {
        ctx.beginPath();
        let p = view.toScreen(a, r);
        ctx.moveTo(p.x, p.y);
        for (const f of s.pts) {
          p = view.toScreen(f, r);
          ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
      }
    }
    ctx.setLineDash([]);
  }

  if (maps.fac) {
    ctx.strokeStyle = dim;
    for (const a of nav.airports) {
      if (focus && a.icao !== focus) continue;
      if (!onScreen(view.toScreen(a, r), r, 400)) continue;
      for (const rw of a.rwys) {
        for (const id of rw.ids) {
          const thr = rw.thr[id];
          const back = dirVec(thr.hdg + 180);
          const side = dirVec(thr.hdg + 90);
          const len = 10;
          const p0 = view.toScreen(thr, r);
          const p1 = view.toScreen({ x: thr.x + back.x * len * STUDS_PER_NM, y: thr.y + back.y * len * STUDS_PER_NM }, r);
          ctx.setLineDash([6, 4]);
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();
          ctx.setLineDash([]);
          for (let n = 1; n <= len; n++) {
            const c = { x: thr.x + back.x * n * STUDS_PER_NM, y: thr.y + back.y * n * STUDS_PER_NM };
            const w = (n % 5 === 0 ? 0.35 : 0.15) * STUDS_PER_NM;
            const a1 = view.toScreen({ x: c.x + side.x * w, y: c.y + side.y * w }, r);
            const a2 = view.toScreen({ x: c.x - side.x * w, y: c.y - side.y * w }, r);
            ctx.beginPath();
            ctx.moveTo(a1.x, a1.y);
            ctx.lineTo(a2.x, a2.y);
            ctx.stroke();
          }
        }
      }
    }
  }

  if (maps.rwy) {
    ctx.strokeStyle = col;
    ctx.lineWidth = Math.max(2, Math.min(6, view.scale(r) * 70));
    for (const a of nav.airports) {
      if (a.chart && maps.gnd && view.range <= 5) continue;
      for (const rw of a.rwys) {
        const [i1, i2] = rw.ids;
        const p1 = view.toScreen(rw.thr[i1], r);
        const p2 = view.toScreen(rw.thr[i2], r);
        if (!onScreen(p1, r) && !onScreen(p2, r)) continue;
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
      }
    }
    ctx.lineWidth = 1;
  }

  if (maps.fix) {
    ctx.strokeStyle = dim;
    ctx.fillStyle = dim;
    for (const f of nav.fixes) {
      const p = view.toScreen(f, r);
      if (!onScreen(p, r, 0)) continue;
      ctx.beginPath();
      if (f.kind === "fix") {
        ctx.moveTo(p.x, p.y - 4);
        ctx.lineTo(p.x + 4, p.y + 3);
        ctx.lineTo(p.x - 4, p.y + 3);
      } else {
        ctx.rect(p.x - 4, p.y - 4, 8, 8);
        ctx.moveTo(p.x, p.y - 4);
        ctx.lineTo(p.x, p.y + 4);
      }
      ctx.closePath();
      ctx.stroke();
      if (maps.lbl) ctx.fillText(f.id, p.x + 6, p.y + 4);
    }
  }

  if (maps.apt) {
    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    for (const a of nav.airports) {
      const p = view.toScreen(a, r);
      if (!onScreen(p, r, 0)) continue;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
      ctx.stroke();
      if (maps.lbl) ctx.fillText(a.icao, p.x + 6, p.y - 6);
    }
  }
}

export function drawRings(ctx, sc, center, spacingNm, color) {
  if (!spacingNm) return;
  const { view, rect: r } = sc;
  const c = view.toScreen(center, r);
  const step = spacingNm * STUDS_PER_NM * view.scale(r);
  if (step < 6) return;
  const maxR = Math.hypot(r.w, r.h) + Math.hypot(c.x - r.x - r.w / 2, c.y - r.y - r.h / 2);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  for (let rad = step; rad < maxR; rad += step) {
    ctx.beginPath();
    ctx.arc(c.x, c.y, rad, 0, Math.PI * 2);
    ctx.stroke();
  }
}

export function drawRbls(ctx, sc, store, color, font) {
  const { view, rect: r } = sc;
  ctx.font = font;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  const all = [...sc.rbls];
  if (sc.rblDraft) all.push(sc.rblDraft);
  for (const l of all) {
    const a = l.ta ? store.tracks.get(l.ta) || l.a : l.a;
    const b = l.tb ? store.tracks.get(l.tb) || l.b : l.b;
    const p1 = view.toScreen(a, r);
    const p2 = view.toScreen(b, r);
    const len = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    if (len < 2) continue;
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
    const ux = (p2.x - p1.x) / len;
    const uy = (p2.y - p1.y) / len;
    const d = nm(Math.hypot(b.x - a.x, b.y - a.y));
    const endLabel = (p, txt, sx) => {
      const w = ctx.measureText(txt).width;
      ctx.fillText(txt, p.x + sx * (w / 2 + 10) - w / 2, p.y + 4);
    };
    endLabel(p1, `${fmtHdg(bearing(a, b))}\u00b0`, -ux >= 0 ? 1 : -1);
    endLabel(p2, `${fmtHdg(bearing(b, a))}\u00b0`, ux >= 0 ? 1 : -1);
    const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
    const dt = d < 10 ? d.toFixed(1) : String(Math.round(d));
    const tw = ctx.measureText(dt).width;
    ctx.fillText(dt, mid.x - tw / 2, mid.y - 6);
    void uy;
  }
}

export function drawButtons(ctx, sc, style) {
  ctx.font = style.font;
  ctx.textAlign = "center";
  for (const b of sc.buttons) {
    ctx.fillStyle = b.active ? style.activeBg : style.bg;
    ctx.strokeStyle = b.active ? style.activeBorder : style.border;
    if (style.radius) {
      ctx.beginPath();
      ctx.roundRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1, style.radius);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
    }
    ctx.fillStyle = b.active ? style.activeText : style.text;
    const lines = b.label.split("\n");
    const lh = style.lh;
    const y0 = b.y + b.h / 2 - ((lines.length - 1) * lh) / 2 + lh * 0.32;
    lines.forEach((l, i) => ctx.fillText(l, b.x + b.w / 2, y0 + i * lh));
  }
  ctx.textAlign = "left";
}

export function layoutButtons(sc, defs, x0, y0, bw, bh, gap = 2) {
  sc.buttons = [];
  let x = x0;
  for (const d of defs) {
    const w = (d.w || 1) * bw;
    if (x + w > sc.rect.x + sc.rect.w) break;
    sc.buttons.push({ ...d, x, y: y0, w, h: bh });
    x += w + gap;
  }
}
