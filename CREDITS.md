# Credits and data licenses

## Live data
- **ATC24 24data API** (`24data.ptfs.app`): aircraft positions, flight plans, controllers and ATIS.
- **AWDEV relay** (`ws.awdevsoftware.org/fpls`): list of currently filed flight plans.

## Navigation data
- **ptfst-db** by FormicAcid and awdev, licensed **CC BY-NC 4.0**.
  Airports, runways, SIDs, fixes and aircraft types in `src/renderer/data/navdata.js`.
  Because of this license the app must stay free and non-commercial.

## Maps
- **Treelon/ptfs-charts** and its chart authors, licensed **CC BY-SA 4.0**.
  Island outlines, sector boundaries (`src/renderer/data/mapdata.js`) and airport ground maps
  (`src/renderer/data/ground/`, `src/renderer/data/grounddata.js`) were adapted from these charts:
  recolored, cropped, text removed and repositioned to game coordinates.
  These adapted map files are shared under the same **CC BY-SA 4.0** license.

## Software
- [Inter](https://rsms.me/inter/) font, SIL Open Font License 1.1 (`src/renderer/fonts/OFL-Inter.txt`).
- [IBM Plex Mono](https://github.com/IBM/plex) font, SIL Open Font License 1.1 (`src/renderer/fonts/OFL.txt`).
- [Node.js](https://nodejs.org) for the website server.
- [Electron](https://www.electronjs.org) and [ws](https://github.com/websockets/ws) (MIT).

This project is not affiliated with or endorsed by ATC24 or Pilot Training Flight Simulator.
