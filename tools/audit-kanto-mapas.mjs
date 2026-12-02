// Auditoría de los pueblos y rutas importados: que las salidas, las puertas y
// los enlaces sigan siendo alcanzables desde la calle principal del mapa.
// Uso: node tools/audit-kanto-mapas.mjs
import { readFileSync } from "node:fs";
import { LINKS } from "../src/game/kanto-links.js";

const data = JSON.parse(readFileSync("data/kanto/maps.json", "utf8"));
const maps = data.maps.filter(m => m.kind === "town" || m.kind === "route");
const byId = new Map(maps.map(m => [m.id, m]));

// Componentes de casillas transitables (4 direcciones).
function components(m) {
  const { w, h } = m;
  const solid = i => m.solid[i] === "1";
  const comp = new Int32Array(w * h).fill(-1);
  const sizes = [];
  for (let i = 0; i < w * h; i++) {
    if (comp[i] >= 0 || solid(i)) continue;
    const id = sizes.length;
    let n = 0;
    const st = [i]; comp[i] = id;
    while (st.length) {
      const c = st.pop(); n++;
      const cx = c % w, cy = Math.floor(c / w);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (comp[j] < 0 && !solid(j)) { comp[j] = id; st.push(j); }
      }
    }
    sizes.push(n);
  }
  return { comp, sizes };
}

const problems = [];
const report = [];
for (const m of maps) {
  const { comp, sizes } = components(m);
  // Calle principal: la que contiene más puntos de enlace; si no hay, la mayor.
  const votes = new Map();
  for (const l of LINKS) {
    if (l.from === m.id) { const c = comp[l.y * m.w + l.x]; if (c >= 0) votes.set(c, (votes.get(c) || 0) + 1); }
    if (l.to === m.id) { const c = comp[l.ty * m.w + l.tx]; if (c >= 0) votes.set(c, (votes.get(c) || 0) + 1); }
  }
  let main = -1;
  if (votes.size) main = [...votes.entries()].sort((a, b) => b[1] - a[1])[0][0];
  else main = sizes.indexOf(Math.max(...sizes));

  // Salidas del borde: una casilla transitable en el borde y su vecina hacia fuera.
  const edges = [];
  for (let x = 0; x < m.w; x++) {
    if (comp[x] === main) edges.push({ x, y: 0, side: "n" });
    const b = (m.h - 1) * m.w + x;
    if (comp[b] === main) edges.push({ x, y: m.h - 1, side: "s" });
  }
  for (let y = 0; y < m.h; y++) {
    const l = y * m.w;
    if (comp[l] === main) edges.push({ x: 0, y, side: "w" });
    const r = y * m.w + m.w - 1;
    if (comp[r] === main) edges.push({ x: m.w - 1, y, side: "e" });
  }
  // Puertas: la casilla de la puerta o su frente deben ser de la calle principal.
  const badDoors = m.doors.filter(d => {
    const front = d.y + 1 < m.h ? comp[(d.y + 1) * m.w + d.x] : -1;
    return comp[d.y * m.w + d.x] !== main && front !== main;
  });
  // Enlaces de este mapa: el extremo tiene que estar en la calle principal.
  const badLinks = LINKS.filter(l => {
    if (l.from === m.id) return comp[l.y * m.w + l.x] !== main;
    if (l.to === m.id) return comp[l.ty * m.w + l.tx] !== main;
    return false;
  });
  const other = sizes.map((s, i) => ({ i, s })).filter(c => c.i !== main && c.s > 3);
  report.push({ id: m.id, main: sizes[main] || 0, comps: sizes.length, other, edges: edges.length, doors: m.doors.length, badDoors: badDoors.map(d => d.x + "," + d.y), badLinks: badLinks.length });
  for (const l of badLinks) problems.push(`${m.id}: enlace ${l.from}/${l.to} fuera de la calle principal (${l.from === m.id ? l.x + "," + l.y : l.tx + "," + l.ty})`);
  for (const d of badDoors) problems.push(`${m.id}: puerta inalcanzable en ${d.x},${d.y}`);
  if (!sizes[main]) problems.push(`${m.id}: sin casillas transitables`);
}

for (const r of report) {
  const flags = [];
  if (r.badLinks) flags.push(`ENLACES=${r.badLinks}`);
  if (r.badDoors.length) flags.push(`PUERTAS=${r.badDoors.join(" ")}`);
  if (r.other.length) flags.push(`islas=${r.other.map(o => o.s).join("/")}`);
  console.log(`${r.id.padEnd(10)} calle=${String(r.main).padStart(5)} comps=${r.comps} salidas=${r.edges} puertas=${r.doors} ${flags.join(" ")}`);
}
if (problems.length) {
  console.log("\n" + problems.map(p => " · " + p).join("\n"));
  process.exitCode = 1;
} else {
  console.log("\nTodas las salidas, puertas y enlaces están en la calle principal.");
}
