// Auditoría de la colocación de los NPC de los mapas importados (`frNpcs`).
// Comprueba que ninguno quede sobre un muro, encima de otro, sobre una salida,
// en el frente de una puerta, sobre un objeto del suelo o un cartel, y que todos
// se puedan alcanzar desde una
// entrada del mapa o hablar con ellos a través del mostrador (lo que hace
// `World.npcInFront`: dos casillas con una pared en medio).
//
// Cubre cualquier mapa con `frNpcs` y rejilla `solid`, así que las plantas
// nuevas entran solas. Uso:
//   node tools/audit-kanto-npcs.mjs             (data/kanto/maps.json)
//   node tools/audit-kanto-npcs.mjs otro.json   (otra copia, para probar el test)
//   node tools/audit-kanto-npcs.mjs -v          (una línea por NPC revisado)
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { LINKS, SPECIAL_WARPS } from "../src/game/kanto-links.js";
import { GYM_PUZZLES } from "../src/game/gym-puzzles.js";

const ROOT = new URL("../", import.meta.url);
const verbose = process.argv.includes("-v");
const arg = process.argv.slice(2).find(a => !a.startsWith("-"));
const mapsFile = arg ? resolve(arg) : new URL("data/kanto/maps.json", ROOT);
const { maps } = JSON.parse(readFileSync(mapsFile, "utf8"));

// Objetos expuestos sobre una peana que el conversor importa como personaje y
// el jugador lee de frente (el ÁMBAR del Museo de Ciencias).
const EXPUESTOS = new Set(["fr:PewterCity_Museum_1F@22,3"]);

const fails = [];
const fail = msg => fails.push(msg);
const key = (x, y) => `${x},${y}`;
const at = (m, x, y) => (x >= 0 && y >= 0 && x < m.w && y < m.h ? y * m.w + x : -1);
const solid = (m, i) => i < 0 || m.solid[i] === "1";

// Casillas por las que el jugador puede entrar o salir del mapa: escaleras,
// puertas, salidas, enlaces, warps especiales y las puertas y placas del propio
// interior (`frWarps`). Una placa de teletransporte deja al jugador en `tx,ty`.
function exitsOf(m) {
  const out = new Map();
  const add = (x, y, why) => {
    if (typeof x !== "number" || typeof y !== "number") return;
    if (!out.has(key(x, y))) out.set(key(x, y), why);
  };
  for (const w of m.caveWarps || []) add(w.x, w.y, "escalera");
  for (const d of m.doors || []) add(d.x, d.y, "puerta");
  for (const e of m.exits || []) add(e.x, e.y, "salida");
  if (m.entry) add(m.entry.x, m.entry.y, "entrada");
  for (const l of LINKS) {
    if (l.from === m.id) add(l.x, l.y, `enlace a ${l.to}`);
    if (l.to === m.id) add(l.tx, l.ty, `enlace a ${l.from}`);
  }
  for (const w of SPECIAL_WARPS) {
    if (w.from === m.id) add(w.x, w.y, `warp a ${w.to}`);
    if (w.to === m.id) add(w.tx, w.ty, `warp desde ${w.from}`);
  }
  for (const w of m.frWarps || []) {
    add(w.x, w.y, "puerta");
    if (w.to === "self") add(w.tx, w.ty, "placa");
  }
  return out;
}

// Componentes de casillas pisables. `extraOpen` son las casillas que el enigma
// del gimnasio abre después: cuentan como suelo para ver si se llega al NPC.
function components(m, extraOpen = []) {
  const open = new Set(extraOpen);
  const comp = new Int32Array(m.w * m.h).fill(-1);
  let n = 0;
  for (let i = 0; i < m.w * m.h; i++) {
    if (comp[i] >= 0 || (m.solid[i] === "1" && !open.has(i))) continue;
    const q = [i];
    comp[i] = n;
    while (q.length) {
      const j = q.pop();
      const x = j % m.w, y = (j - x) / m.w;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const k = at(m, x + dx, y + dy);
        if (k < 0 || comp[k] >= 0 || (m.solid[k] === "1" && !open.has(k))) continue;
        comp[k] = n;
        q.push(k);
      }
    }
    n++;
  }
  return comp;
}

let total = 0, mapsWithNpcs = 0;
// Mapas del decomp revisados: se cuenta aparte para que la salida diga cuántos
// de los 33 exteriores nuevos han pasado por la auditoría.
const decompMaps = new Set();
const rows = [];

for (const m of maps) {
  // Los entrenadores del repo (`frNpcs`) y la gente de las rutas que solo habla
  // (`frPeople`): todos ocupan casilla y todos se auditan igual.
  const list = [...(m.frNpcs || []), ...(m.frPeople || [])];
  if (!list.length) continue;
  // Con personajes y sin rejilla no se puede comprobar nada: es un fallo, no
  // un mapa que se salta en silencio.
  if (!m.solid) { fail(`${m.id}: tiene ${list.length} personaje(s) y ninguna rejilla de colisiones`); continue; }
  mapsWithNpcs++;
  if (m.decomp) decompMaps.add(m.id);
  total += list.length;

  // Puertas del cuestionario de Canela: el jugador las abre al acertar.
  const gym = GYM_PUZZLES[String(m.id).replace(/^fr:/, "")];
  const doors = Array.isArray(gym?.doors) ? gym.doors.flat().map(([x, y]) => at(m, x, y)) : [];
  const comp = components(m, doors);
  const exits = exitsOf(m);

  // Zonas del jugador: las de todas las salidas pisables, más la casilla de
  // debajo de la entrada cuando la entrada cae en una puerta sólida (las salas
  // del Alto Mando entran por (6,2), que es la puerta).
  const here = new Set();
  const addHere = (x, y) => {
    const c = comp[at(m, x, y)];
    if (c >= 0) here.add(c);
  };
  for (const k of exits.keys()) addHere(+k.split(",")[0], +k.split(",")[1]);
  if (m.entry) for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) addHere(m.entry.x + dx, m.entry.y + dy);

  // Frentes de puerta: la casilla de la calle delante de cada puerta, con la
  // misma regla que `frentesDePuerta` en `src/game/world.js`. Un personaje ahí
  // tapa la entrada y, al salir del edificio, el jugador aparece encima de él.
  const fronts = new Map();
  for (const d of m.doors || []) {
    const f = d.front || (typeof d.y === "number" && d.y + 1 < m.h ? { x: d.x, y: d.y + 1 } : null);
    if (f && typeof f.x === "number" && typeof f.y === "number") fronts.set(key(f.x, f.y), `la puerta (${d.x},${d.y})`);
  }

  // Objetos y carteles del suelo: un NPC no puede compartir casilla con ellos.
  const objects = new Map();
  for (const it of m.frItems || []) objects.set(key(it.x, it.y), `el objeto ${it.key || ""}`.trim());
  for (const s of m.frSigns || []) if (!objects.has(key(s.x, s.y))) objects.set(key(s.x, s.y), "un cartel");

  const seen = new Map();
  for (const n of list) {
    const who = n.name || n.kind || "NPC";
    const k = key(n.x, n.y);
    if (typeof n.x !== "number" || typeof n.y !== "number") { fail(`${m.id}: ${who} sin coordenadas`); continue; }
    if (at(m, n.x, n.y) < 0) { fail(`${m.id}: ${who} fuera del mapa (${k})`); continue; }
    if (seen.has(k)) fail(`${m.id}: ${who} y ${seen.get(k)} en la misma casilla (${k})`);
    seen.set(k, who);
    if (exits.has(k)) fail(`${m.id}: ${who} sobre una salida (${k}, ${exits.get(k)})`);
    if (objects.has(k)) fail(`${m.id}: ${who} sobre ${objects.get(k)} (${k})`);
    if (fronts.has(k)) fail(`${m.id}: ${who} en el frente de ${fronts.get(k)} (${k})`);

    const i = at(m, n.x, n.y);
    if (solid(m, i)) {
      // Objetos expuestos que el conversor trae como personaje: se quedan sobre
      // su peana y se leen desde la casilla de al lado, como un cartel. Solo
      // valen los declarados aquí; si la peana deja de tener delante una
      // casilla de la que leerlos, es un fallo como cualquier otro.
      const readFrom = [[0, 1], [0, -1], [1, 0], [-1, 0]].some(([dx, dy]) => here.has(comp[at(m, n.x + dx, n.y + dy)]));
      if (EXPUESTOS.has(`${m.id}@${k}`) && readFrom) { rows.push(`${m.id} ${who} (${k}) expuesto`); continue; }
      fail(`${m.id}: ${who} sobre una casilla sólida (${k})`);
      continue;
    }

    // Alcanzable desde la entrada, o hablable a dos casillas con una pared en
    // medio (empleados tras el mostrador).
    let how = here.has(comp[i]) ? "alcanzable" : null;
    if (!how) {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const front = at(m, n.x + dx, n.y + dy);
        const stand = at(m, n.x + dx * 2, n.y + dy * 2);
        if (solid(m, front) && here.has(comp[stand])) { how = "tras el mostrador"; break; }
      }
    }
    if (!how) fail(`${m.id}: ${who} no se alcanza ni se habla desde una entrada (${k})`);
    rows.push(`${m.id} ${who} (${k}) ${how || "sin acceso"}`);
  }
}

if (verbose) console.log(rows.join("\n"));
if (fails.length) {
  console.error(`Posiciones de NPC: ${fails.length} fallo(s)\n  ` + fails.join("\n  "));
  process.exit(1);
}
const behind = rows.filter(r => r.endsWith("tras el mostrador")).length;
const exposed = rows.filter(r => r.endsWith("expuesto")).length;
console.log(`NPC OK: ${total} personajes en ${mapsWithNpcs} mapas (${decompMaps.size} del decomp), todos en suelo pisable, sin pisarse, fuera de salidas, frentes de puerta, objetos y carteles. ${behind} se hablan desde el mostrador y ${exposed} va expuesto sobre su peana.`);
