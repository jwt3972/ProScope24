const EVENTS = ["acft", "plan", "plans", "controllers", "atis", "status", "fplstatus"];

export function webFeed() {
  const handlers = new Map();
  let es = null;
  let lastMsg = 0;
  const emit = (ch, d) => (handlers.get(ch) || []).forEach((cb) => cb(d));
  return {
    on(channel, cb) {
      if (!handlers.has(channel)) handlers.set(channel, []);
      handlers.get(channel).push(cb);
    },
    start(server) {
      if (es) es.close();
      es = new EventSource(`api/stream?server=${encodeURIComponent(server)}`);
      for (const ev of EVENTS) {
        es.addEventListener(ev, (m) => {
          lastMsg = Date.now();
          let d;
          try { d = JSON.parse(m.data); } catch { return; }
          emit("feed:" + ev, d);
        });
      }
      es.onerror = () => emit("feed:status", { state: "RECONNECTING" });
      setInterval(() => { if (Date.now() - lastMsg > 15000) emit("feed:status", { state: "FEED LOST" }); }, 5000);
    },
  };
}
