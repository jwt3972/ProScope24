export const THEMES = {
  modern: {
    name: "MODERN", style: "modern", barH: 44,
    bg: "#0f1419", land: "#1a232c", landStroke: "78,98,118", fir: "128,150,175",
    stars: { owned: "255,255,255", other: "110,225,170", map: "200,214,228", list: "150,230,190" },
    eram: { fdb: "242,244,248", ldb: "170,190,210", map: "130,150,170" },
    asde: { bg: "#0f1419", land: "#16202a", landStroke: "#283746", label: "#dde6ef" },
    keysOn: ["#3d8bfd", "#3d8bfd", "#ffffff"],
    ui: { bg: "#0b0f14", panel: "#121920", "panel-2": "#18212b", row: "#141c25", "row-alt": "#18212b", line: "#223041", "line-2": "#2e3f53", text: "#e8eef4", "text-2": "#a5b3c1", "text-3": "#6f8091", head: "#7cc4ff", key: "#1d2834", "key-hi": "#263444", "key-on": "#3d8bfd", "key-on-text": "#ffffff" },
  },
  classic: {
    name: "CLASSIC",
    bg: "#101010", land: "#222222", landStroke: "150,150,150", fir: "235,235,235",
    stars: { owned: "255,255,255", other: "0,255,0", map: "255,255,255", list: "0,255,0" },
    eram: { fdb: "238,238,170", ldb: "200,200,150", map: "150,150,150" },
    asde: { bg: "#111111", land: "#1b1b1b", landStroke: "#3a3a3a", label: "#cfcfcf" },
    ui: { bg: "#0d0e0f", panel: "#131416", "panel-2": "#191b1d", row: "#16181a", "row-alt": "#1b1d20", line: "#2a2d31", "line-2": "#3b3f44", text: "#d6d9dc", "text-2": "#9aa0a6", "text-3": "#6a7076", head: "#6cc4ec", key: "#24272a", "key-hi": "#2e3236", "key-on": "#c8ccd0" },
  },
  faa: {
    name: "FAA CLASSIC",
    bg: "#000000", land: "#000000", landStroke: "85,85,85", fir: "140,140,140",
    stars: { owned: "255,255,255", other: "0,255,0", map: "200,200,200", list: "0,255,0" },
    eram: { fdb: "232,232,200", ldb: "190,190,160", map: "130,130,130" },
    asde: { bg: "#050505", land: "#0c0c0c", landStroke: "#2a2a2a", label: "#e6e6e6" },
    ui: { bg: "#000000", panel: "#0a0a0a", "panel-2": "#141414", row: "#0a0a0a", "row-alt": "#111111", line: "#262626", "line-2": "#3a3a3a", text: "#e0e0e0", "text-2": "#a0a0a0", "text-3": "#6e6e6e", head: "#00d000", key: "#2b2b2b", "key-hi": "#383838", "key-on": "#c0c0c0" },
  },
  topsky: {
    name: "TOPSKY",
    bg: "#2e3840", land: "#38444d", landStroke: "96,110,120", fir: "160,174,184",
    stars: { owned: "242,242,242", other: "176,210,228", map: "190,200,208", list: "210,225,235" },
    eram: { fdb: "242,242,242", ldb: "170,196,212", map: "150,162,172" },
    asde: { bg: "#2e3840", land: "#36424b", landStroke: "#4a5862", label: "#e8eef2" },
    ui: { bg: "#232b31", panel: "#2a333a", "panel-2": "#323c44", row: "#2a333a", "row-alt": "#303a42", line: "#3d4952", "line-2": "#52606b", text: "#e6ecf0", "text-2": "#b0bcc5", "text-3": "#84929c", head: "#9fd4f0", key: "#3a4650", "key-hi": "#46535e", "key-on": "#d7e2ea" },
  },
  itec: {
    name: "iTEC NIGHT",
    bg: "#060a12", land: "#0e1626", landStroke: "44,64,100", fir: "86,116,168",
    stars: { owned: "232,240,255", other: "120,200,255", map: "120,150,200", list: "120,200,255" },
    eram: { fdb: "232,240,255", ldb: "140,172,214", map: "90,120,170" },
    asde: { bg: "#070b14", land: "#0d1524", landStroke: "#1f2f4c", label: "#d8e4f8" },
    ui: { bg: "#05080f", panel: "#0a1019", "panel-2": "#101827", row: "#0a1019", "row-alt": "#0e1522", line: "#1b2638", "line-2": "#2a3a55", text: "#d8e2f2", "text-2": "#93a5c2", "text-3": "#5f7190", head: "#78c8ff", key: "#14203a", "key-hi": "#1c2b4a", "key-on": "#b9d2ff" },
  },
  amber: {
    name: "CRT AMBER",
    bg: "#090600", land: "#150e03", landStroke: "112,76,20", fir: "176,118,32",
    stars: { owned: "255,196,72", other: "214,138,30", map: "200,140,50", list: "255,180,60" },
    eram: { fdb: "255,196,72", ldb: "204,142,44", map: "150,100,30" },
    asde: { bg: "#0b0802", land: "#140e04", landStroke: "#3a2810", label: "#ffcf80" },
    ui: { bg: "#070500", panel: "#0e0a02", "panel-2": "#161004", row: "#0e0a02", "row-alt": "#130d03", line: "#2c1f08", "line-2": "#4a340e", text: "#ffcf80", "text-2": "#c9964a", "text-3": "#8a6530", head: "#ffb000", key: "#22180a", "key-hi": "#2e2010", "key-on": "#ffb000" },
  },
};

THEMES.classic.keysOn = ["#00703c", "#7fffbf", "#ffffff"];
THEMES.faa.keysOn = ["#00703c", "#7fffbf", "#ffffff"];

export const theme = { id: "modern", ...THEMES.modern };

export function keyStyle(font, lh) {
  const u = theme.ui;
  const on = theme.keysOn || [u["key-on"], u["key-on"], u["key-on-text"] || u.bg];
  const modern = theme.style === "modern";
  return {
    bg: u.key, border: modern ? u.key : u["line-2"], text: u.text, activeBg: on[0], activeBorder: on[1], activeText: on[2],
    font: modern ? `600 ${parseInt(String(font).match(/(\d+)px/)?.[1] || "11", 10) + 1}px Inter, "Segoe UI", sans-serif` : font,
    lh: modern ? lh + 1 : lh, radius: modern ? 8 : 0, gap: modern ? 4 : 2,
  };
}
const listeners = [];

export function onTheme(fn) {
  listeners.push(fn);
  fn(theme);
}

export function setTheme(id) {
  const t = THEMES[id] || THEMES.modern;
  Object.assign(theme, { keysOn: null, style: "classic", barH: 28 }, t, { id: THEMES[id] ? id : "modern" });
  const root = document.documentElement.style;
  for (const [k, v] of Object.entries({ "key-on-text": theme.ui.bg, ...t.ui })) root.setProperty("--" + k, v);
  root.setProperty("--bar-h", theme.barH + "px");
  document.body.classList.toggle("ui-modern", theme.style === "modern");
  try { localStorage.setItem("theme", JSON.stringify(theme.id)); } catch {}
  for (const fn of listeners) fn(theme);
}

export function savedTheme() {
  try { return JSON.parse(localStorage.getItem("theme") || '"modern"'); } catch { return "modern"; }
}
