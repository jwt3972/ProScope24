# ATC24 Pro Scope

Real-world style radar scopes for **ATC24 / PTFS**, as a Windows desktop app and a website.

| Position | Scope |
|---|---|
| Ground | ASDE-X surface radar with real airport layouts |
| Tower | STARS tower display + ASDE-X side by side |
| Approach | STARS |
| Center | ERAM |

## Features

- Live traffic from the ATC24 24data feed, with REST fallback if the WebSocket drops
- Filed flight plans load on startup, including plans filed before the app was opened
- Flight plan callsigns and altitude on every data block (`BAW1020 072↑080`)
- Islands, sector boundaries and airport ground maps (runways, taxiways, stands)
- Departure List, Arrival List, Station List, ATIS List and message log windows
- Themes (THEME in the top bar): Modern, a roomy beginner-friendly layout, plus Classic, FAA Classic,
  TopSky, iTEC Night and CRT Amber for the dense real-radar look
- IFR Clearance generator: picks the departure runway from ATIS, suggests a SID toward the destination,
  assigns a squawk and copies a ready-to-send clearance
- Heading line: left-drag anywhere for headings at both ends and distance in NM
- Double-click a plane to assign heading, altitude, speed or direct-to
- STARS-style and ERAM-style command entry, conflict alerts, emergency alerts
- ASDE-X runway incursion alerts with voice callouts
- Demo traffic mode for practicing vectors

## Website version

The website needs a small Node server, because 24data does not allow browsers to connect directly.
The server keeps **one** connection to 24data, caches the data and streams it to every visitor, so
it stays inside the 24data rate limits no matter how many people use the site. It also records every
flight plan it sees for 3 hours, so plans filed before someone opens the site still show up.

```bash
npm install --omit=dev
npm run web        # http://localhost:8080
```

| Setting (env var) | Default | Purpose |
|---|---|---|
| `PORT` | `8080` | Port to listen on |
| `DATA_DIR` | `server/data` | Where recorded flight plans are saved |
| `FPL_RELAY` | awdev relay | Extra source of filed plans, set empty to disable |

### Hosting on Render (free)

1. Push this repo to GitHub.
2. On [render.com](https://render.com), click **New** then **Blueprint**, pick this repo, and click **Apply**.
   `render.yaml` sets everything up.
3. Open the `.onrender.com` link Render gives you.

Render's free plan sleeps after 15 minutes with no visitors, which pauses flight plan recording.
For 24/7 recording use a paid plan or any always-on Node host (Railway, Fly.io, a VPS).

## Desktop app

1. Grab the latest `ATC24-Pro-Scope-win.zip` from Releases and unzip the whole folder.
2. Open `ATC24 Pro Scope.exe`. If SmartScreen appears, click **More info** then **Run anyway**.
3. Pick your position and airport, choose **ATC24 live (main server)**, and click **Open Scope**.

## Controls

| Input | Action |
|---|---|
| Left-drag anywhere | Heading line (heading at both ends, NM in the middle) |
| Left-drag from a plane | Heading from that plane to the cursor |
| Shift + left-drag | Heading line that stays on screen |
| Right-click | Clear heading lines |
| Right-drag / middle-drag | Pan |
| Mouse wheel | Zoom (range) |
| Click a plane | Run the typed command on it (or start track) |
| Double-click a plane | Quick assign menu |
| F1 | Full command list for the current scope |
| Ctrl + 1 / 2 / 3 / 4 | Switch to GND / TWR / APP / CTR |
| F11 | Fullscreen |
| `WINRESET` + Enter | Move all list windows back to their default spots |

## Build from source

Requires [Node.js](https://nodejs.org) 20 or newer.

```bash
npm install
npm start          # run in development
npm run dist       # build the Windows zip into dist/
```

### Regenerating data (optional)

```bash
npm run navdata    # airports, fixes, SIDs, aircraft types from ptfst-db
```

Map data is generated from a local clone of [Treelon/ptfs-charts](https://github.com/Treelon/ptfs-charts). Python 3 with `svgelements`, `numpy`, `pillow` and `playwright` is required.

```bash
git clone https://github.com/Treelon/ptfs-charts ../ptfs-charts
npm run maps       # set PTFS_CHARTS if the clone is somewhere else
```

## Project layout

```
server/              Website server (24data relay, flight plan recorder, static files)
src/
  main/              Electron main process (data feed) and preload bridge
  renderer/
    index.html
    css/             Styles
    js/
      app.js         Startup, layout, input
      core/          Tracks, nav data, commands, demo traffic, helpers
      scopes/        STARS, ERAM, ASDE-X renderers and shared map drawing
      ui/            Floating list windows
    data/            Generated nav, map and ground chart data
assets/              App icon
tools/               Data generation scripts
```

## Notes

- Track ownership, handoffs and assignments are local to your screen and do not sync between controllers.
- Pilots never see anything from this scope; it is a controller tool only.
- Map alignment is derived from community charts and may be slightly off in places.

## Credits

See [CREDITS.md](CREDITS.md). Not affiliated with ATC24 or PTFS.
