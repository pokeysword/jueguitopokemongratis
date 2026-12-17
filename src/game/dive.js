// Buceo (MO Buceo): zonas de mar abierto en las que se puede bajar al fondo y
// el fondo marino al que se baja (un mapa pequeño por zona).
import { seeded } from "../core/rng.js";

// Números de casilla de `T` en world.js. No se importa `T` de vuelta porque
// world.js ya importa este módulo y se crearía un ciclo.
const TALL = 1, WATER = 3, ROCK = 8, SAND = 9;

export const DIVE_PREFIX = "dive:";
export const isDiveId = id => String(id).startsWith(DIVE_PREFIX);

// Un fondo marino por zona de buceo: `dive:<mapa>:<x>,<y>`.
export const diveIdFor = (mapId, x, y) => `${DIVE_PREFIX}${mapId}:${x},${y}`;

// El agua tiene que ser honda y de mar abierto: un bloque de `DEEP_WATER` x
// `DEEP_WATER` casillas de agua dentro de la masa de agua más grande del mapa,
// y esa masa tiene que llegar al borde del mapa. Así el mar de Carmín, Canela,
// las Rutas 19, 20 y 21 y la costa de la Ruta 13 tienen zona, y las charcas
// cerradas se quedan sin ella: el estanque de la Ruta 17, el de la Ruta 23, el
// de Verde, los del Cabo de Celeste y los canales de una casilla de ancho.
export const DEEP_WATER = 5;

// Zonas de buceo de un mapa: casillas de mar abierto (la casilla y sus ocho
// vecinas son agua), separadas entre sí para que no se solapen. Se calculan una
// vez por mapa y se guardan en él.
export function diveSpots(map) {
  // Solo exteriores: el agua de un interior (la piscina del gimnasio de
  // Celeste) no es mar abierto y no lleva a ningún fondo.
  if (!map?.tiles?.length || map.kind === "dive" || map.kind === "interior") return [];
  if (map.diveZones) return map.diveZones;
  const w = map.w, h = map.h;
  const water = (x, y) => x >= 0 && y >= 0 && x < w && y < h && map.tiles[y][x] === WATER;
  const cands = [];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    if (!water(x, y)) continue;
    let open = true;
    for (let dy = -1; dy <= 1 && open; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!water(x + dx, y + dy)) { open = false; break; }
    }
    if (open) cands.push({ x, y });
  }
  if (!cands.length) { map.diveZones = []; return map.diveZones; }
  // ¿Hay un bloque de agua de `DEEP_WATER` casillas que incluya esta casilla?
  const honda = (sx, sy) => {
    for (let oy = 1 - DEEP_WATER; oy <= 0; oy++) for (let ox = 1 - DEEP_WATER; ox <= 0; ox++) {
      let llena = true;
      for (let dy = 0; dy < DEEP_WATER && llena; dy++) for (let dx = 0; dx < DEEP_WATER; dx++) {
        if (!water(sx + ox + dx, sy + oy + dy)) { llena = false; break; }
      }
      if (llena) return true;
    }
    return false;
  };
  // Masa de agua de cada casilla, para quedarse solo con la mayor y exigir que
  // sea mar abierto (toca el borde del mapa).
  const comp = new Int32Array(w * h).fill(-1);
  const sizes = [];
  const enBorde = [];
  for (let i = 0; i < w * h; i++) {
    const x = i % w, y = (i - x) / w;
    if (comp[i] >= 0 || !water(x, y)) continue;
    const id = sizes.length, q = [i];
    let n = 0, borde = false;
    comp[i] = id;
    while (q.length) {
      const c = q.pop(); n++;
      const cx = c % w, cy = (c - cx) / w;
      if (cx === 0 || cy === 0 || cx === w - 1 || cy === h - 1) borde = true;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy;
        if (!water(nx, ny)) continue;
        const j = ny * w + nx;
        if (comp[j] < 0) { comp[j] = id; q.push(j); }
      }
    }
    sizes.push(n); enBorde.push(borde);
  }
  const mayor = sizes.length ? sizes.indexOf(Math.max(...sizes)) : -1;
  const marAbierto = mayor >= 0 && enBorde[mayor];
  const abiertas = marAbierto
    ? cands.filter(c => honda(c.x, c.y) && comp[c.y * w + c.x] === mayor)
    : [];
  // Primera zona: la más centrada del mar, para que no quede en una esquina
  // del mapa.
  const cx = (w - 1) / 2, cy = (h - 1) / 2;
  abiertas.sort((a, b) => (Math.abs(a.x - cx) + Math.abs(a.y - cy)) - (Math.abs(b.x - cx) + Math.abs(b.y - cy)) || a.y - b.y || a.x - b.x);
  const spots = [];
  if (abiertas.length) {
    spots.push(abiertas[0]);
    // La segunda, lo más lejos posible de la primera y a 6 casillas o más, para
    // que el mapa tenga más de un sitio donde bajar. Si no hay sitio, el mapa
    // se queda con una sola zona.
    let best = null, bestD = -1;
    for (const c of abiertas) {
      const d = Math.abs(c.x - spots[0].x) + Math.abs(c.y - spots[0].y);
      if (d > bestD) { bestD = d; best = c; }
    }
    if (best && bestD >= 6) spots.push(best);
  }
  map.diveZones = spots;
  return spots;
}

// Objeto del fondo: uno por zona, siempre el mismo.
const LOOT = ["perla", "trocito-estrella", "pepita"];

// Fondo marino de una zona: un arrecife pequeño con un pasillo despejado desde
// el punto de subida hasta el objeto. La hierba alta dibuja las algas y la roca
// los corales; el borde es roca para que no se salga del mapa.
export function buildDiveMap(id) {
  const rest = id.slice(DIVE_PREFIX.length);
  const cut = rest.lastIndexOf(":");
  const mapId = rest.slice(0, cut);
  const [sx, sy] = rest.slice(cut + 1).split(",").map(Number);
  const w = 17, h = 13;
  const tiles = [];
  for (let y = 0; y < h; y++) {
    const row = [];
    for (let x = 0; x < w; x++) row.push(x === 0 || y === 0 || x === w - 1 || y === h - 1 ? ROCK : SAND);
    tiles.push(row);
  }
  const rng = seeded("dive-" + mapId + ":" + sx + "," + sy);
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    // Pasillo central despejado: de la subida al objeto.
    if (Math.abs(x - 8) <= 1) continue;
    const r = rng();
    if (r < 0.16) tiles[y][x] = ROCK;
    else if (r < 0.42) tiles[y][x] = TALL;
  }
  // Arena limpia alrededor de la subida y del objeto.
  for (let y = h - 4; y <= h - 2; y++) for (let x = 6; x <= 10; x++) tiles[y][x] = SAND;
  for (let y = 1; y <= 3; y++) for (let x = 7; x <= 9; x++) tiles[y][x] = SAND;
  const key = LOOT[(mapId.length + sx + sy) % LOOT.length];
  return {
    id, name: "Fondo marino", kind: "dive", w, h, tiles,
    npcs: [], warps: [],
    items: [{ key, x: 8, y: 1, flag: `diveitem_${mapId}_${sx}_${sy}` }],
    music: "cave", zone: null,
    // Dónde se sale a la superficie (se sube pulsando el botón de acción) y
    // dónde se aparece al bajar.
    ascent: { x: 8, y: h - 2 },
    diveUp: { to: mapId, x: sx, y: sy },
    def: null
  };
}
