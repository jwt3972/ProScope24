import { generateAirports } from "ptfst-db/lib/data/Airport.js";
import { generateWaypoints, generateVORDMEs, generateVORTACs } from "ptfst-db/lib/data/Enroute.js";
import { generateAircraft } from "ptfst-db/lib/data/Aircraft.js";
import { airportGamePositions, fixGamePositions, chartToGame } from "ptfst-db/lib/data/GamePosition.js";
import { writeFileSync } from "node:fs";

const fix = (f, kind) => ({ id: f.name, kind, ...(fixGamePositions[f.name.toUpperCase()] ?? chartToGame(f)) });
const airports = generateAirports()
  .filter(a => airportGamePositions[a.code])
  .map(a => {
    const sids = new Map();
    for (const p of a.chartPacks ?? []) for (const s of p.sids ?? []) if (s.route && !sids.has(s.name)) sids.set(s.name, { name: s.name, runways: s.runways, route: s.route.split(/\s+/) });
    return {
      icao: a.code, name: a.friendlyName, ...airportGamePositions[a.code],
      twr: a.towerCallsigns?.[0] ?? "", gnd: a.groundCallsign ?? "",
      twrFreq: a.defaultTowerFrequency ?? "", gndFreq: a.defaultGroundFrequency ?? "",
      runways: (a.runwayInfo ?? []).map(r => ({ a: r.name1, b: r.name2, length: r.length ?? null, width: r.width ?? null, surface: r.type })),
      sids: [...sids.values()],
    };
  });
const fixes = [
  ...generateWaypoints().map(f => fix(f, "fix")),
  ...generateVORDMEs().map(f => fix(f, "vor")),
  ...generateVORTACs().map(f => fix(f, "vortac")),
];
const types = generateAircraft().filter(a => a.aircraftType).map(a => ({ game: a.aircraftType, icao: a.icao, cat: a.category ?? "" }));
writeFileSync(new URL("../src/renderer/data/navdata.js", import.meta.url), "export default " + JSON.stringify({ source: "ptfst-db (CC BY-NC 4.0) by FormicAcid & awdev", airports, fixes, types }) + ";\n");
console.log(airports.length, "airports", fixes.length, "fixes", types.length, "types");
