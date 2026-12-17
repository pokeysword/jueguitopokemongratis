// Comprueba las zonas de buceo (MO Buceo) de todos los mapas y el fondo marino
// al que se baja, con las mismas funciones que usa el juego (`src/game/dive.js`):
//   - cada mapa con agua tiene las zonas esperadas y uno sin agua honda se
//     queda a cero (una zona perdida y una zona de más fallan),
//   - cada zona cae sobre agua honda (`DEEP_WATER`) y no toca la orilla,
//   - cada zona tiene su fondo, y el fondo devuelve a esa misma casilla,
//   - la subida es pisable y todo el borde del fondo es roca (no se sale),
//   - el objeto del fondo existe en `data/items.json`, no cae sobre roca y se
//     alcanza andando desde la subida.
// Igual que `tools/test-items.mjs`, acepta otra copia de los mapas para probar
// el propio test.
// Uso:
//   node tools/test-dive.mjs             (data/kanto/maps.json)
//   node tools/test-dive.mjs otro.json   (otra copia, para probar el propio test)
import { readFileSync } from "node:fs";
import { diveSpots, buildDiveMap, diveIdFor, DEEP_WATER } from "../src/game/dive.js";

const ROOT = new URL("../", import.meta.url);
const mapsFile = process.argv[2] ? new URL(process.argv[2], `file://${process.cwd()}/`) : new URL("data/kanto/maps.json", ROOT);
const { maps } = JSON.parse(readFileSync(mapsFile, "utf8"));
const itemsData = JSON.parse(readFileSync(new URL("data/items.json", ROOT), "utf8"));
const ITEM_KEYS = new Set(Object.values(itemsData).map(i => i.key || i.id));

// Números de casilla de `src/game/world.js` y `dive.js`.
const WATER = 3, ROCK = 8;

const fails = [];
const fail = msg => fails.push(msg);
const kindOf = m => (m.kind === "cave" ? "cueva" : m.kind === "route" ? "ruta" : m.kind);

// Casillas del juego a partir de los datos del mapa: el agua es la capa
// `Water`, lo demás es suelo o sólido.
function gameTiles(m) {
  const water = m.layers?.find(l => l.name === "Water")?.data || null;
  if (!water) return null;
  const tiles = [];
  for (let y = 0; y < m.h; y++) {
    const row = [];
    for (let x = 0; x < m.w; x++) {
      const i = y * m.w + x;
      row.push(water[i] > 0 ? WATER : m.solid[i] === "1" ? ROCK : 0);
    }
    tiles.push(row);
  }
  return tiles;
}

// Casillas a las que se puede andar en el fondo: ni roca ni agua.
const freeIn = d => (x, y) => x >= 0 && y >= 0 && x < d.w && y < d.h &&
  d.tiles[y][x] !== ROCK && d.tiles[y][x] !== WATER;

// Casillas alcanzables desde la subida. La casilla del objeto queda cerrada:
// bloquea el paso hasta que se coge.
function reachedFromAscent(d) {
  const free = freeIn(d);
  const item = (d.items || [])[0];
  const seen = new Set();
  const key = (x, y) => x + "," + y;
  if (!free(d.ascent.x, d.ascent.y)) return seen;
  const q = [{ x: d.ascent.x, y: d.ascent.y }];
  seen.add(key(d.ascent.x, d.ascent.y));
  while (q.length) {
    const c = q.pop();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = c.x + dx, ny = c.y + dy;
      if (seen.has(key(nx, ny)) || !free(nx, ny)) continue;
      if (item && nx === item.x && ny === item.y) continue;
      seen.add(key(nx, ny));
      q.push({ x: nx, y: ny });
    }
  }
  return seen;
}

// Zonas que debe tener cada mapa con agua. Un mapa que no esté en la lista
// tiene que quedarse sin zonas: así la prueba falla si una zona desaparece o si
// aparece una en agua poco honda.
// Zonas de fondo por mapa: solo en mar abierto (la masa de agua más grande del
// mapa tiene que llegar al borde). Las charcas cerradas se quedan sin zona, y
// por eso Verde, Ruta 17 y Ruta 23 no aparecen aquí: sus estanques no son mar.
const ESPERADAS = {
  cerulean: 1, cinnabar: 2, vermilion: 2,
  route12: 2, route13: 2, route14: 2, route18: 2, route19: 2,
  route20: 2, route21n: 2, route21s: 2, route24: 2, route25: 2
};

// Tamaño de la masa de agua de una casilla. Solo se usa para el mensaje de
// fallo, así que se calcula únicamente cuando hay un fallo.
function masaDe(agua, x, y) {
  const vistos = new Set([x + "," + y]);
  const cola = [[x, y]];
  while (cola.length) {
    const [cx, cy] = cola.pop();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, ny = cy + dy;
      if (!agua(nx, ny) || vistos.has(nx + "," + ny)) continue;
      vistos.add(nx + "," + ny);
      cola.push([nx, ny]);
    }
  }
  return vistos.size;
}

let zonas = 0, fondos = 0, mapas = 0;
const banderas = new Map();
const conAgua = new Set();
for (const m of maps) {
  const tiles = gameTiles(m);
  if (!tiles) continue;
  conAgua.add(m.id);
  const agua = (x, y) => x >= 0 && y >= 0 && x < m.w && y < m.h && tiles[y][x] === WATER;
  const spots = diveSpots({ id: m.id, kind: m.kind, w: m.w, h: m.h, tiles });
  const esperadas = ESPERADAS[m.id] ?? 0;
  if (spots.length !== esperadas) fail(`${m.id}: ${spots.length} zona(s) de buceo, se esperan ${esperadas}`);
  if (!spots.length) continue;
  mapas++;
  const lineas = [];
  for (const s of spots) {
    zonas++;
    if (!agua(s.x, s.y)) fail(`${m.id}: la zona de buceo (${s.x},${s.y}) no cae sobre agua`);
    // Vale el agua con un bloque hondo de `DEEP_WATER`.
    const honda = (sx, sy) => {
      for (let oy = 1 - DEEP_WATER; oy <= 0; oy++) for (let ox = 1 - DEEP_WATER; ox <= 0; ox++) {
        let llena = true;
        for (let dy = 0; dy < DEEP_WATER && llena; dy++) for (let dx = 0; dx < DEEP_WATER; dx++) {
          if (!agua(sx + ox + dx, sy + oy + dy)) { llena = false; break; }
        }
        if (llena) return true;
      }
      return false;
    };
    if (!honda(s.x, s.y)) {
      fail(`${m.id}: la zona (${s.x},${s.y}) está en agua de ${masaDe(agua, s.x, s.y)} casillas sin un bloque de ${DEEP_WATER}x${DEEP_WATER}, no en agua honda`);
    }
    // Mar abierto: la zona y sus ocho vecinas son agua, no una orilla.
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!agua(s.x + dx, s.y + dy)) fail(`${m.id}: la zona de buceo (${s.x},${s.y}) toca tierra en (${s.x + dx},${s.y + dy})`);
    }

    const id = diveIdFor(m.id, s.x, s.y);
    const d = buildDiveMap(id);
    fondos++;
    const free = freeIn(d);
    if (d.diveUp.to !== m.id || d.diveUp.x !== s.x || d.diveUp.y !== s.y) {
      fail(`${id}: la vuelta no lleva a la zona (${s.x},${s.y}) de ${m.id}`);
    }
    if (!free(d.ascent.x, d.ascent.y)) fail(`${id}: la subida (${d.ascent.x},${d.ascent.y}) no es pisable`);
    for (let x = 0; x < d.w; x++) {
      if (d.tiles[0][x] !== ROCK || d.tiles[d.h - 1][x] !== ROCK) fail(`${id}: el borde superior o inferior se puede cruzar en x=${x}`);
    }
    for (let y = 0; y < d.h; y++) {
      if (d.tiles[y][0] !== ROCK || d.tiles[y][d.w - 1] !== ROCK) fail(`${id}: el borde izquierdo o derecho se puede cruzar en y=${y}`);
    }

    const items = d.items || [];
    if (items.length !== 1) fail(`${id}: el fondo tiene ${items.length} objeto(s), debería tener 1`);
    for (const it of items) {
      if (!ITEM_KEYS.has(it.key)) fail(`${id}: ${it.key} no está en data/items.json`);
      if (!free(it.x, it.y)) fail(`${id}: ${it.key} cae sobre roca (${it.x},${it.y})`);
      if (banderas.has(it.flag)) fail(`${id}: la bandera ${it.flag} ya la usa ${banderas.get(it.flag)}`);
      banderas.set(it.flag, id);
      const reach = reachedFromAscent(d);
      const vecinos = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      if (free(it.x, it.y) && !vecinos.some(([dx, dy]) => reach.has((it.x + dx) + "," + (it.y + dy)))) {
        fail(`${id}: ${it.key} en (${it.x},${it.y}) no se alcanza desde la subida`);
      }
    }
    lineas.push(`${s.x},${s.y} → ${items[0]?.key || "sin objeto"}`);
  }
  console.log(`${m.id} (${kindOf(m)}): ${spots.length} zona(s) — ${lineas.join(" · ")}`);
}

for (const id of Object.keys(ESPERADAS)) {
  if (!conAgua.has(id)) fail(`${id}: tiene zonas de buceo esperadas pero no tiene capa de agua en los mapas`);
}

if (!zonas) console.log("Sin zonas de buceo: no hay agua en los mapas.");
if (fails.length) {
  console.error(`Buceo: ${fails.length} fallo(s)\n  ` + fails.join("\n  "));
  process.exit(1);
}
console.log(`Buceo OK: ${zonas} zona(s) en ${mapas} mapa(s), todas sobre agua, con su fondo y su objeto alcanzable.`);
