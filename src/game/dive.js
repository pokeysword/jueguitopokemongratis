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

// Tamaño mínimo de la masa de agua para que cuente como mar abierto. Una masa
// grande vale siempre (el mar de Carmín o de Canela, el agua de la Ruta 10);
// una más pequeña vale si es honda, con un bloque de `DEEP_WATER` x `DEEP_WATER`
// casillas de agua (el lago de Verde o el de la Ruta 12). Las charcas de dos a
// cuatro casillas de fondo (Paleta, Azulona, Fucsia) y el estanque y el arroyo
// de la Ruta 6 no llegan a ninguna de las dos y no se marcan con el aro de
// Buceo.
export const MIN_OPEN_WATER = 100;
export const DEEP_WATER = 5;

// Zonas de buceo de un mapa: casillas de mar abierto (la casilla y sus ocho
// vecinas son agua), separadas entre sí para que no se solapen. Se calculan una
// vez por mapa y se guardan en él.
export function diveSpots(map) {
  if (!map?.tiles?.length || map.kind === "dive") return [];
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
  // Tamaño de la masa de agua de cada casilla: solo vale el agua grande.
  const comp = new Int32Array(w * h).fill(-1);
  const size = (sx, sy) => {
    const start = sy * w + sx;
    if (comp[start] >= 0) return comp[start];
    const cola = [start];
    comp[start] = -2; // en curso
    const celdas = [start];
    for (let qi = 0; qi < cola.length; qi++) {
      const c = cola[qi], cx = c % w, cy = (c - cx) / w;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy;
        if (!water(nx, ny)) continue;
        const j = ny * w + nx;
        if (comp[j] !== -1) continue;
        comp[j] = -2;
        celdas.push(j);
        cola.push(j);
      }
    }
    for (const j of celdas) comp[j] = celdas.length;
    return celdas.length;
  };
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
  const abiertas = cands.filter(c => size(c.x, c.y) >= MIN_OPEN_WATER || honda(c.x, c.y));
  cands.length = 0;
  cands.push(...abiertas);
  // Primera zona: la más centrada del mar, para que no quede en una esquina
  // del mapa.
  const cx = (w - 1) / 2, cy = (h - 1) / 2;
  cands.sort((a, b) => (Math.abs(a.x - cx) + Math.abs(a.y - cy)) - (Math.abs(b.x - cx) + Math.abs(b.y - cy)) || a.y - b.y || a.x - b.x);
  const spots = [];
  if (cands.length) {
    spots.push(cands[0]);
    // La segunda, lo más lejos posible de la primera, para que el mapa tenga
    // más de un sitio donde bajar.
    let best = null, bestD = -1;
    for (const c of cands) {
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
