const { app, BrowserWindow, ipcMain, shell, Menu, net } = require("electron");
const path = require("path");
const WebSocket = require("ws");

const BASE = "https://24data.ptfs.app";
const WSS = "wss://24data.ptfs.app/wss";
const FPLS = "https://ws.awdevsoftware.org/fpls";

let win = null;
let server = "main";
let ws = null;
let wsRetry = 1000;
let lastAcft = 0;
let started = false;
const timers = [];

const send = (ch, data) => {
  if (win && !win.isDestroyed()) win.webContents.send(ch, data);
};

const status = (s) => send("feed:status", { state: s, server, at: Date.now() });

async function getJson(route) {
  const res = await fetch(BASE + route, { headers: { "User-Agent": "ATC24ProScope/1.0" } });
  if (!res.ok) throw new Error(`${route} ${res.status}`);
  return res.json();
}

function routeEvent(t, d) {
  const ev = server === "event";
  if (t === (ev ? "EVENT_ACFT_DATA" : "ACFT_DATA")) {
    lastAcft = Date.now();
    send("feed:acft", d);
    status("LIVE");
  } else if (t === (ev ? "EVENT_FLIGHT_PLAN" : "FLIGHT_PLAN")) {
    send("feed:plan", d);
    send("feed:fplstatus", { live: true });
  } else if (t === "CONTROLLERS") {
    send("feed:controllers", d);
  } else if (t === "ATIS") {
    send("feed:atis", d);
  }
}

function connect() {
  if (ws) {
    ws.removeAllListeners();
    try { ws.terminate(); } catch {}
  }
  status("CONNECTING");
  ws = new WebSocket(WSS, { handshakeTimeout: 10000 });
  ws.on("open", () => {
    wsRetry = 1000;
    status("WS OPEN");
  });
  ws.on("message", (buf) => {
    let msg;
    try { msg = JSON.parse(buf.toString()); } catch { return; }
    if (msg && typeof msg.t === "string") routeEvent(msg.t, msg.d);
  });
  const retry = () => {
    status("RECONNECTING");
    setTimeout(connect, wsRetry);
    wsRetry = Math.min(wsRetry * 2, 30000);
  };
  ws.on("close", retry);
  ws.on("error", () => {});
}

async function pollAcft() {
  if (Date.now() - lastAcft < 8000) return;
  try {
    const d = await getJson(server === "event" ? "/acft-data/event" : "/acft-data");
    lastAcft = Date.now();
    send("feed:acft", d);
    status("LIVE (POLL)");
  } catch {
    status("FEED LOST");
  }
}

async function pollControllers() {
  try { send("feed:controllers", await getJson("/controllers")); } catch {}
}

let fplState = "";
async function getPlans() {
  const attempts = [
    () => net.fetch(FPLS, { cache: "no-store" }),
    () => fetch(FPLS, { headers: { "User-Agent": "Mozilla/5.0 ATC24ProScope/1.0", Accept: "application/json" } }),
  ];
  let last = "no response";
  for (const go of attempts) {
    try {
      const res = await go();
      if (!res.ok) { last = `HTTP ${res.status}`; continue; }
      const list = await res.json();
      if (Array.isArray(list) && list.length) return { list };
      last = "empty list";
    } catch (e) {
      last = String(e && e.message ? e.message : e).slice(0, 60);
    }
  }
  return { error: last };
}

async function pollPlans() {
  if (server !== "main") return;
  const r = await getPlans();
  if (r.list) send("feed:plans", r.list);
  const state = r.list ? `RELAY OK ${r.list.length}` : `RELAY ${r.error}`;
  if (state !== fplState || r.list) send("feed:fplstatus", { relay: r.list ? "ok" : "fail", count: r.list ? r.list.length : 0, error: r.error || "" });
  fplState = state;
}

async function pollAtis() {
  try { send("feed:atis", await getJson("/atis")); } catch {}
}

function start() {
  if (started) return;
  started = true;
  connect();
  pollControllers();
  pollAtis();
  pollPlans();
  timers.push(setInterval(pollAcft, 3000), setInterval(pollControllers, 30000), setInterval(pollAtis, 60000), setInterval(pollPlans, 10000));
}

function createWindow() {
  Menu.setApplicationMenu(null);
  win = new BrowserWindow({
    width: 1600,
    height: 950,
    backgroundColor: "#000000",
    title: "ATC24 Pro Scope",
    icon: path.join(__dirname, "..", "..", "assets", "icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.loadFile(path.join(__dirname, "..", "renderer", "index.html"));
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("before-input-event", (e, input) => {
    if (input.type !== "keyDown") return;
    if (input.key === "F11") { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
    if (input.key === "F12" && input.control && input.shift) win.webContents.toggleDevTools();
  });
}

ipcMain.on("feed:start", (_e, s) => {
  if (s === "main" || s === "event") server = s;
  lastAcft = 0;
  start();
  pollAcft();
});

app.whenReady().then(createWindow);
app.on("window-all-closed", () => {
  timers.forEach(clearInterval);
  if (ws) try { ws.terminate(); } catch {}
  app.quit();
});
