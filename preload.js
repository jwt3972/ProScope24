const { contextBridge, ipcRenderer } = require("electron");

const channels = ["feed:acft", "feed:plan", "feed:plans", "feed:fplstatus", "feed:controllers", "feed:atis", "feed:status"];

contextBridge.exposeInMainWorld("feed", {
  start: (server) => ipcRenderer.send("feed:start", server),
  on: (channel, cb) => {
    if (channels.includes(channel)) ipcRenderer.on(channel, (_e, d) => cb(d));
  },
});
