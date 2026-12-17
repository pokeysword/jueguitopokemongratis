// Comprueba las cuevas del repositorio (Monte Luna y Túnel Roca): que cada
// escalera y cada boca tenga destino y aterrice en una casilla pisable, que no
// haya dos warps en la misma casilla, y que desde las bocas de la ruta se
// llegue andando y por las escaleras a todas las plantas y a la otra boca.
//
// Las cuevas de Rojo Fuego no son un laberinto de una pieza: una planta puede
// tener varias zonas separadas por roca que solo se comunican bajando a otra
// planta y volviendo a subir. Por eso la conectividad se comprueba sobre el
// grafo de (mapa, zona pisable), no con un BFS dentro de un solo mapa.
import { readFileSync } from "node:fs";
import { SPECIAL_WARPS } from "../src/game/kanto-links.js";

const ROOT = new URL("../", import.meta.url);
const { maps } = JSON.parse(readFileSync(new URL("data/kanto/maps.json", ROOT), "utf8"));
const BY_ID = new Map(maps.map(m => [m.id, m]));
const CAVES = ["mtmoon", "mtmoon_b1f", "mtmoon_b2f", "rocktunnel", "rocktunnel_b1f"];
// Boca de superficie -> (mapa, planta, entrada) de cada cueva.
// Casillas de los warps de la Ruta 4 y la Ruta 10 que entran en cada cueva
// (map.json del decomp).
const MOUTHS = [
  { route: "route4", x: 19, y: 5, cave: "mtmoon" },
  { route: "route4", x: 32, y: 5, cave: "mtmoon_b1f" },
  { route: "route10", x: 8, y: 57, cave: "rocktunnel" },
  { route: "route10", x: 8, y: 19, cave: "rocktunnel" }
];

const fails = [];
const fail = msg => fails.push(msg);
const walkable = (m, x, y) => !!m && x >= 0 && y >= 0 && x < m.w && y < m.h && m.solid[y * m.w + x] === "0";

// Zonas pisables de cada mapa (componentes conexas por casillas contiguas).
const ZONES = new Map();
function zones(id) {
  if (ZONES.has(id)) return ZONES.get(id);
  const m = BY_ID.get(id);
  const comp = new Int32Array(m.w * m.h).fill(-1);
  const sizes = [];
  for (let i = 0; i < m.w * m.h; i++) {
    if (comp[i] >= 0 || m.solid[i] === "1") continue;
    const q = [i]; comp[i] = sizes.length;
    let n = 0;
    while (q.length) {
      const c = q.pop(); n++;
      const x = c % m.w, y = (c / m.w) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (!walkable(m, nx, ny)) continue;
        const j = ny * m.w + nx;
        if (comp[j] >= 0) continue;
        comp[j] = sizes.length; q.push(j);
      }
    }
    sizes.push(n);
  }
  const rec = { comp, sizes };
  ZONES.set(id, rec);
  return rec;
}
const zoneOf = (id, x, y) => {
  const m = BY_ID.get(id);
  return walkable(m, x, y) ? `${id}#${zones(id).comp[y * m.w + x]}` : null;
};

// 1. Las cinco plantas están, son cuevas y vienen del decomp.
for (const id of CAVES) {
  const m = BY_ID.get(id);
  if (!m) { fail(`${id}: no existe`); continue; }
  if (m.kind !== "cave") fail(`${id}: kind ${m.kind}`);
  if (!m.caveWarps?.length) fail(`${id}: sin escaleras`);
  if (!/^[01]+$/.test(m.solid) || m.solid.length !== m.w * m.h) fail(`${id}: máscara de colisión mal formada`);
  if (!m.tilesets?.[0]?.image?.includes("/firered/")) fail(`${id}: no usa el tileset del repositorio`);
  const z = zones(id);
  console.log(`${id}: ${m.w}x${m.h}, sólidos ${[...m.solid].filter(c => c === "1").length}, ` +
    `${m.caveWarps.length} warps, ${z.sizes.length} zona(s) pisable(s) (${z.sizes.sort((a, b) => b - a).slice(0, 3).join("/")})`);
}

// 2. Warps: casilla pisable, destino existente, aterrizaje pisable y sin
// duplicados en la misma casilla (en un mapa no puede haber dos).
const edges = [];
for (const id of CAVES) {
  const m = BY_ID.get(id);
  if (!m) continue;
  const seen = new Set();
  for (const w of m.caveWarps) {
    edges.push({ from: id, ...w });
    const key = `${w.x},${w.y}`;
    if (seen.has(key)) fail(`${id}: dos warps en (${key})`);
    seen.add(key);
    if (!walkable(m, w.x, w.y)) fail(`${id}: warp en roca (${key})`);
    const dest = BY_ID.get(w.to);
    if (!dest) { fail(`${id}: (${key}) apunta a ${w.to}, que no existe`); continue; }
    if (!walkable(dest, w.tx, w.ty)) fail(`${id}: (${key}) aterriza en roca de ${w.to} (${w.tx},${w.ty})`);
  }
}
for (const w of SPECIAL_WARPS) {
  // Los interiores (`int:ciudad:tipo:x:y`) se montan en tiempo de ejecución.
  if (String(w.to).startsWith("int:")) continue;
  edges.push({ ...w });
  if (!BY_ID.get(w.to)) fail(`especial de ${w.from}: ${w.to} no existe`);
  const dest = BY_ID.get(w.to);
  if (dest && !walkable(dest, w.tx, w.ty)) fail(`especial de ${w.from} (${w.x},${w.y}) aterriza en roca de ${w.to} (${w.tx},${w.ty})`);
  if (!walkable(BY_ID.get(w.from), w.x, w.y)) fail(`especial de ${w.from}: (${w.x},${w.y}) no es pisable`);
}

// 3. Grafo: desde cada boca se llega a todas las plantas de su cueva y a las
// demás bocas de esa misma cueva. Se guarda qué zonas alcanza cada cueva para
// comprobar luego que sus objetos del suelo se pueden recoger.
const reach = new Map();
for (const mouth of MOUTHS) {
  const start = zoneOf(mouth.route, mouth.x, mouth.y);
  if (!start) { fail(`${mouth.route}: la boca (${mouth.x},${mouth.y}) no es pisable`); continue; }
  const seen = new Set([start]);
  const q = [start];
  while (q.length) {
    const node = q.pop();
    for (const e of edges) {
      if (zoneOf(e.from, e.x, e.y) !== node) continue;
      const to = zoneOf(e.to, e.tx, e.ty);
      if (!to || seen.has(to)) continue;
      seen.add(to); q.push(to);
    }
  }
  const group = mouth.cave.startsWith("mtmoon") ? "mtmoon" : "rocktunnel";
  if (!reach.has(group)) reach.set(group, new Set());
  for (const z of seen) reach.get(group).add(z);
  const cave = CAVES.filter(id => id.startsWith(group));
  const missing = cave.filter(id => ![...seen].some(n => n.startsWith(id + "#")));
  if (missing.length) fail(`${mouth.route} (${mouth.x},${mouth.y}): no se llega a ${missing.join(", ")}`);
  const others = MOUTHS.filter(o => o !== mouth && o.cave.startsWith(cave[0].slice(0, 5)) && cave.includes(o.cave));
  for (const o of others) {
    if (!seen.has(zoneOf(o.route, o.x, o.y))) fail(`${mouth.route} (${mouth.x},${mouth.y}): no se llega a la boca ${o.route} (${o.x},${o.y})`);
  }
  console.log(`desde ${mouth.route}(${mouth.x},${mouth.y}): ${seen.size} zonas, cueva completa ${cave.length}/${cave.length}, bocas ${others.length + 1}`);
}

// 4. Objetos del suelo (bolas de objeto y fósiles del decomp): existen en
// data/items.json, están sobre suelo pisable, no se repiten de casilla y su
// zona se alcanza desde las bocas de su cueva.
const itemKeys = new Set(Object.values(JSON.parse(readFileSync(new URL("data/items.json", ROOT), "utf8"))).map(i => i.key || i.id));
for (const id of CAVES) {
  const m = BY_ID.get(id);
  if (!m) continue;
  const list = m.frItems || [];
  const seen = new Set();
  const group = id.startsWith("mtmoon") ? "mtmoon" : "rocktunnel";
  for (const it of list) {
    if (!itemKeys.has(it.key)) fail(`${id}: el objeto ${it.key} no está en data/items.json`);
    if (!walkable(m, it.x, it.y)) fail(`${id}: ${it.key} sobre roca (${it.x},${it.y})`);
    const key = `${it.x},${it.y}`;
    if (seen.has(key)) fail(`${id}: dos objetos en (${key})`);
    seen.add(key);
    const zone = zoneOf(id, it.x, it.y);
    if (!zone || !reach.get(group)?.has(zone)) fail(`${id}: ${it.key} en (${key}) fuera de las zonas que alcanzan las bocas`);
  }
  console.log(`${id}: ${list.length} objeto(s) del suelo (${list.map(i => i.key).join(", ") || "ninguno"})`);
}

// 5. Entrenadores de cueva: vienen del decomp con celda, equipo y frases en
// español, están sobre suelo pisable (ni sobre una escalera ni sobre un
// objeto) y, colocados, dejan comunicados todos los nudos de la cueva
// (escaleras, bocas, objetos y entrada) igual que antes de ponerlos.
const dexIds = new Set(JSON.parse(readFileSync(new URL("data/pokedex.json", ROOT), "utf8")).map(p => p.id));
const components = (m, taken) => {
  const comp = new Int32Array(m.w * m.h).fill(-1);
  let n = 0;
  for (let i = 0; i < m.w * m.h; i++) {
    if (comp[i] >= 0 || m.solid[i] === "1" || taken.has(i)) continue;
    const q = [i]; comp[i] = n;
    while (q.length) {
      const j = q.pop(), x = j % m.w, y = (j / m.w) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= m.w || ny >= m.h) continue;
        const k = ny * m.w + nx;
        if (comp[k] >= 0 || m.solid[k] === "1" || taken.has(k)) continue;
        comp[k] = n; q.push(k);
      }
    }
    n++;
  }
  return comp;
};
const reachSig = (m, taken, nodes) => {
  const comp = components(m, taken);
  let sig = "";
  for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
    const a = comp[nodes[i].y * m.w + nodes[i].x], b = comp[nodes[j].y * m.w + nodes[j].x];
    sig += a >= 0 && a === b ? "1" : "0";
  }
  return sig;
};
for (const id of CAVES) {
  const m = BY_ID.get(id);
  if (!m) continue;
  const list = m.frNpcs || [];
  if (!list.length) { console.log(`${id}: sin entrenadores`); continue; }
  const nodes = [
    ...(m.caveWarps || []).map(w => ({ x: w.x, y: w.y })),
    ...(m.items || []).map(i => ({ x: i.x, y: i.y })),
    ...(m.entry ? [m.entry] : [])
  ];
  const before = reachSig(m, new Set(), nodes);
  const cells = new Set();
  for (const n of list) {
    if (n.kind !== "trainer") fail(`${id}: ${n.name} no es entrenador`);
    if (!walkable(m, n.x, n.y)) fail(`${id}: ${n.name} en roca (${n.x},${n.y})`);
    if (m.caveWarps?.some(w => w.x === n.x && w.y === n.y)) fail(`${id}: ${n.name} sobre una escalera (${n.x},${n.y})`);
    if (m.frItems?.some(i => i.x === n.x && i.y === n.y)) fail(`${id}: ${n.name} sobre un objeto (${n.x},${n.y})`);
    if (cells.has(`${n.x},${n.y}`)) fail(`${id}: dos entrenadores en (${n.x},${n.y})`);
    cells.add(`${n.x},${n.y}`);
    if (!n.team?.length) fail(`${id}: ${n.name} sin equipo`);
    for (const [sp, lv] of n.team || []) {
      if (!dexIds.has(sp)) fail(`${id}: ${n.name} con especie ${sp}, que no existe`);
      if (!(lv >= 1 && lv <= 100)) fail(`${id}: ${n.name} con nivel ${lv}`);
    }
    if (!n.intro?.length || !n.post?.length) fail(`${id}: ${n.name} sin frases`);
    for (const page of [...(n.intro || []), ...(n.post || [])]) {
      if (/POKéMON|POKéDEX/.test(page)) fail(`${id}: ${n.name} conserva texto sin traducir: ${page}`);
    }
    if (!(n.reward > 0)) fail(`${id}: ${n.name} sin premio`);
  }
  const taken = new Set(list.map(n => n.y * m.w + n.x));
  if (reachSig(m, taken, nodes) !== before) fail(`${id}: los entrenadores cortan un paso`);
  console.log(`${id}: ${list.length} entrenador(es) (${list.map(n => `${n.name} Nv.${Math.max(...n.team.map(t => t[1]))}`).join(", ")})`);
}

if (fails.length) {
  console.error(`Cuevas: ${fails.length} fallo(s)\n  ` + fails.join("\n  "));
  process.exit(1);
}
console.log("Cuevas OK: 5 plantas del repositorio, warps y aterrizajes sobre suelo pisable, y las dos bocas de cada cueva se comunican.");
