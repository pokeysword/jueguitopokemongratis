// Qué GIDs del layer Objects caen en casillas transitables (solid=false) hoy.
// Uso: node tools/audit-objects-walk.mjs
import { readFileSync } from "node:fs";

const data = JSON.parse(readFileSync("data/kanto/maps.json", "utf8"));
const maps = data.maps.filter(m => m.kind === "town" || m.kind === "route");
const use = new Map();
for (const m of maps) {
  const objs = m.layers.find(l => l.name === "Objects");
  if (!objs) continue;
  for (let i = 0; i < m.w * m.h; i++) {
    const gid = objs.data[i];
    if (!gid || m.solid[i] === "1") continue;
    if (!use.has(gid)) use.set(gid, { gid, open: 0, cells: [] });
    const u = use.get(gid);
    u.open++;
    if (u.cells.length < 4) u.cells.push(`${m.id}@${i % m.w},${Math.floor(i / m.w)}`);
  }
}
for (const r of [...use.values()].sort((a, b) => b.open - a.open)) {
  console.log(`${String(r.gid).padStart(5)} ${String(r.open).padStart(4)}  ${r.cells.join(" ")}`);
}
console.log(`\n${use.size} GIDs sobre casillas transitables`);
