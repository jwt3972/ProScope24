const EVENTS = ["acft", "acftc", "meta", "plan", "plans", "controllers", "atis", "status", "fplstatus"];

export function webFeed() {
  const handlers = new Map();
  let es = null;
  let lastMsg = 0;
  const meta = new Map();
  const emit = (ch, d) => (handlers.get(ch) || []).forEach((cb) => cb(d));
  return {
    on(channel, cb) {
      if (!handlers.has(channel)) handlers.set(channel, []);
      handlers.get(channel).push(cb);
    },
    start(server) {
      if (es) es.close();
      meta.clear();
      es = new EventSource(`api/stream?server=${encodeURIComponent(server)}`);
      for (const ev of EVENTS) {
        es.addEventListener(ev, (m) => {
          lastMsg = Date.now();
          let d;
          try { d = JSON.parse(m.data); } catch { return; }
          if (ev === "meta") {
            for (const [id, v] of Object.entries(d)) meta.set(+id, v);
            return;
          }
          if (ev === "acftc") {
            const out = {};
            for (const [id, x, y, h, alt, gs, f] of d.a || []) {
              const m = meta.get(id);
              if (!m) continue;
              out[m[0]] = { position: { x, y }, heading: h, altitude: alt, groundSpeed: gs, speed: gs, isOnGround: f & 4 ? undefined : !!(f & 1), isEmergencyOccuring: !!(f & 2), aircraftType: m[1], playerName: m[2], wind: d.w };
            }
            emit("feed:acft", out);
            return;
          }
          emit("feed:" + ev, d);
        });
      }
      es.onerror = () => emit("feed:status", { state: "RECONNECTING" });
      setInterval(() => { if (Date.now() - lastMsg > 15000) emit("feed:status", { state: "FEED LOST" }); }, 5000);
    },
  };
}
