// Auditoría del layer Objects de los pueblos y rutas importados:
// qué GIDs se usan, en qué mapas y cuántas veces.
// Uso: node tools/audit-objects.mjs [--json]
import { readFileSync } from "node:fs";

const data = JSON.parse(readFileSync("data/kanto/maps.json", "utf8"));
const maps = data.maps.filter(m => m.kind === "town" || m.kind === "route");

const use = new Map();
for (const m of maps) {
  const objs = m.layers.find(l => l.name === "Objects");
  if (!objs) continue;
  for (let i = 0; i < m.w * m.h; i++) {
    const gid = objs.data[i];
    if (!gid) continue;
    const ts = [...m.tilesets].sort((a, b) => a.firstgid - b.firstgid).filter(s => gid >= s.firstgid).pop();
    const key = gid;
    if (!use.has(key)) use.set(key, { gid, ts: ts?.name, image: ts?.image, tid: gid - (ts?.firstgid || 0), count: 0, maps: new Map() });
    const u = use.get(key);
    u.count++;
    u.maps.set(m.id, (u.maps.get(m.id) || 0) + 1);
  }
}
const rows = [...use.values()].sort((a, b) => b.count - a.count);
if (process.argv.includes("--json")) {
  console.log(JSON.stringify(rows.map(r => ({ ...r, maps: Object.fromEntries(r.maps) })), null, 1));
} else {
  for (const r of rows) {
    console.log(`${String(r.gid).padStart(5)} ${String(r.count).padStart(4)}x ${(r.ts || "?").padEnd(22)} tid=${String(r.tid).padStart(4)}  ${[...r.maps.keys()].join(",")}`);
  }
  console.log(`\n${rows.length} GIDs distintos en ${maps.length} mapas`);
}
