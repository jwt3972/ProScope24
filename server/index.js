const http = require("http");
const fs = require("fs");
const path = require("path");
const WebSocket = require("ws");

const PORT = Number(process.env.PORT) || 8080;
const UPSTREAM = process.env.UPSTREAM || "https://24data.ptfs.app";
const UPSTREAM_WSS = process.env.UPSTREAM_WSS || "wss://24data.ptfs.app/wss";
const RELAY = process.env.FPL_RELAY ?? "https://ws.awdevsoftware.org/fpls";
const ROOT = path.join(__dirname, "..", "src", "renderer");
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const PLAN_TTL = 3 * 3600e3;
const UA = "ATC24ProScope-Web/1.0";

const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".webp": "image/webp", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon",
};

const state = {
  main: { acft: null, acftAt: 0, plans: new Map() },
  event: { acft: null, acftAt: 0, plans: new Map() },
  controllers: [],
  atis: new Map(),
  ws: "CONNECTING",
  relay: { relay: "wait", count: 0, error: "" },
};
const clients = new Set();

const log = (...a) => console.log(new Date().toISOString(), ...a);

function planKey(p) {
  return String(p.realcallsign || p.callsign || p.robloxName || "");
}

function addPlan(srv, p, at = Date.now()) {
  if (!p || typeof p !== "object") return false;
  const key = planKey(p);
  if (!key) return false;
  const filedAt = Number(p.filedAt) > 1e12 ? Number(p.filedAt) : Number(p.filedAt) > 1e9 ? Number(p.filedAt) * 1000 : at;
  const prev = state[srv].plans.get(key);
  if (prev && prev.filedAt > filedAt) return false;
  const changed = !prev || JSON.stringify({ ...prev, filedAt: 0 }) !== JSON.stringify({ ...p, filedAt: 0 });
  state[srv].plans.set(key, { ...p, filedAt });
  return changed;
}

function prunePlans() {
  const cut = Date.now() - PLAN_TTL;
  for (const srv of ["main", "event"]) for (const [k, p] of state[srv].plans) if (p.filedAt < cut) state[srv].plans.delete(k);
}

function savePlans() {
  prunePlans();
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const out = { main: [...state.main.plans.values()], event: [...state.event.plans.values()] };
    fs.writeFileSync(path.join(DATA_DIR, "plans.json.tmp"), JSON.stringify(out));
    fs.renameSync(path.join(DATA_DIR, "plans.json.tmp"), path.join(DATA_DIR, "plans.json"));
  } catch (e) {
    log("save plans failed", e.message);
  }
}

function loadPlans() {
  try {
    const d = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "plans.json"), "utf8"));
    for (const srv of ["main", "event"]) for (const p of d[srv] || []) addPlan(srv, p, p.filedAt);
    prunePlans();
    log(`loaded ${state.main.plans.size + state.event.plans.size} saved plans`);
  } catch {}
}

function send(res, event, data) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function broadcast(event, data, srv = null) {
  for (const c of clients) if (!srv || c.srv === srv) send(c.res, event, data);
}

function feedState(srv) {
  const age = Date.now() - state[srv].acftAt;
  if (age < 8000) return state.ws === "OPEN" ? "LIVE" : "LIVE (POLL)";
  return state.ws === "OPEN" ? "WAITING" : state.ws === "CLOSED" ? "FEED LOST" : "CONNECTING";
}

function onAcft(srv, d) {
  state[srv].acft = d;
  state[srv].acftAt = Date.now();
  broadcast("acft", d, srv);
}

function onPlan(srv, d) {
  if (addPlan(srv, d)) broadcast("plan", d, srv);
  broadcast("fplstatus", { live: true }, srv);
}

let ws = null;
let wsRetry = 1000;
function connect() {
  if (ws) { ws.removeAllListeners(); try { ws.terminate(); } catch {} }
  state.ws = "CONNECTING";
  ws = new WebSocket(UPSTREAM_WSS, { handshakeTimeout: 10000, headers: { "User-Agent": UA } });
  ws.on("open", () => { state.ws = "OPEN"; wsRetry = 1000; log("upstream websocket open"); });
  ws.on("message", (buf) => {
    let m;
    try { m = JSON.parse(buf.toString()); } catch { return; }
    if (!m || typeof m.t !== "string") return;
    switch (m.t) {
      case "ACFT_DATA": return onAcft("main", m.d);
      case "EVENT_ACFT_DATA": return onAcft("event", m.d);
      case "FLIGHT_PLAN": return onPlan("main", m.d);
      case "EVENT_FLIGHT_PLAN": return onPlan("event", m.d);
      case "CONTROLLERS": if (Array.isArray(m.d)) { state.controllers = m.d; broadcast("controllers", m.d); } return;
      case "ATIS": if (m.d && m.d.airport) { state.atis.set(m.d.airport, m.d); broadcast("atis", m.d); } return;
    }
  });
  ws.on("close", () => {
    state.ws = "CLOSED";
    log(`upstream websocket closed, retry in ${wsRetry}ms`);
    setTimeout(connect, wsRetry);
    wsRetry = Math.min(wsRetry * 2, 30000);
  });
  ws.on("error", () => {});
}

async function getJson(url) {
  const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

async function pollAcft() {
  for (const srv of ["main", "event"]) {
    if (Date.now() - state[srv].acftAt < 8000) continue;
    if (srv === "event" && ![...clients].some((c) => c.srv === "event")) continue;
    try { onAcft(srv, await getJson(UPSTREAM + (srv === "event" ? "/acft-data/event" : "/acft-data"))); } catch {}
  }
}

async function pollControllers() {
  try {
    const d = await getJson(UPSTREAM + "/controllers");
    if (Array.isArray(d)) { state.controllers = d; broadcast("controllers", d); }
  } catch {}
}

async function pollAtis() {
  try {
    const d = await getJson(UPSTREAM + "/atis");
    if (Array.isArray(d)) { for (const a of d) if (a && a.airport) state.atis.set(a.airport, a); broadcast("atis", d); }
  } catch {}
}

async function pollRelay() {
  if (!RELAY) return;
  try {
    const list = await getJson(RELAY);
    if (!Array.isArray(list)) throw new Error("bad data");
    let added = 0;
    for (const p of list) if (addPlan("main", p)) added++;
    state.relay = { relay: list.length ? "ok" : "fail", count: list.length, error: list.length ? "" : "empty list" };
    if (added) broadcast("plans", [...state.main.plans.values()], "main");
  } catch (e) {
    state.relay = { relay: "fail", count: 0, error: String(e.message || e).slice(0, 60) };
  }
  broadcast("fplstatus", state.relay, "main");
}

function stream(req, res, url) {
  const srv = url.searchParams.get("server") === "event" ? "event" : "main";
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.write("retry: 3000\n\n");
  const c = { res, srv };
  clients.add(c);
  send(res, "status", { state: feedState(srv), server: srv });
  send(res, "plans", [...state[srv].plans.values()]);
  if (state.controllers.length) send(res, "controllers", state.controllers);
  if (state.atis.size) send(res, "atis", [...state.atis.values()]);
  if (state[srv].acft) send(res, "acft", state[srv].acft);
  send(res, "fplstatus", srv === "main" ? { ...state.relay, recorded: state.main.plans.size } : { relay: "none", recorded: state.event.plans.size });
  req.on("close", () => clients.delete(c));
}

function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel === "/" || rel === "") rel = "/index.html";
  const file = path.normalize(path.join(ROOT, rel));
  if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403); return res.end(); }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { "Content-Type": "text/plain" }); return res.end("Not found"); }
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Cache-Control": ext === ".webp" || rel.includes("/data/") ? "public, max-age=86400" : "no-cache",
      "X-Content-Type-Options": "nosniff",
    });
    fs.createReadStream(file).pipe(res);
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405); return res.end(); }
  if (url.pathname === "/api/stream") return stream(req, res, url);
  if (url.pathname === "/ping") {
    res.writeHead(200, { "Content-Type": "text/plain", "Cache-Control": "no-store" });
    return res.end("ok");
  }
  if (url.pathname === "/api/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ ws: state.ws, main: feedState("main"), clients: clients.size, plans: state.main.plans.size, relay: state.relay }));
  }
  serveStatic(req, res, url);
});

setInterval(() => {
  for (const c of clients) {
    c.res.write(": ping\n\n");
    send(c.res, "status", { state: feedState(c.srv), server: c.srv });
  }
}, 5000);

loadPlans();
connect();
pollControllers();
pollAtis();
pollRelay();
setInterval(pollAcft, 3000);
setInterval(pollControllers, 15000);
setInterval(pollAtis, 30000);
setInterval(pollRelay, 30000);
setInterval(savePlans, 60000);
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => { savePlans(); process.exit(0); });

server.listen(PORT, () => log(`ATC24 Pro Scope web running on http://localhost:${PORT}`));
