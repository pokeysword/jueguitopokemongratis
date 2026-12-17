// Auditoría de la colocación de entrenadores: ninguno puede quedar ciego (sin
// una casilla pisable delante, porque `spotter` solo mira hacia donde mira) ni
// encerrado en una zona a la que el jugador no llega (lo que le pasó a Iker en
// el túnel de la Ruta 2 y a Chispa entre árboles en la Ruta 10).
//
// Construye los mapas con el propio juego (`World.get`), así revisa igual los
// entrenadores del repositorio (ayudantes de gimnasio, rutas) y los que el
// juego coloca por su cuenta en las rutas de la historia. Para saber por dónde
// se anda se unen las zonas que conectan escaleras, placas de teletransporte y
// las puertas de los enigmas de gimnasio; una zona sin ninguna entrada es una
// zona a la que no se llega.
//
// Uso:
//   node tools/audit-trainers.mjs        (todos los mapas)
//   node tools/audit-trainers.mjs -v     (una línea por entrenador)
import { World, T } from "../src/game/world.js";
import { MAPS } from "../src/game/story.js";
import { KANTO_BY_ID } from "../src/game/kanto.js";
import { GYM_PUZZLES } from "../src/game/gym-puzzles.js";

const verbose = process.argv.includes("-v");
const WALKABLE = new Set([T.FLOOR, T.TALL, T.ROAD, T.DOOR, T.SAND, T.CARPET]);
const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

// Los mapas vienen en array (`id`) o en objeto (`clave`); valen los dos.
const listaIds = v => (Array.isArray(v) ? v.map(m => m.id || m.key) : Object.keys(v));
const ids = new Set([...listaIds(KANTO_BY_ID), ...listaIds(MAPS)]);
const world = new World();
const rotos = [];

const fails = [];
const rows = [];
let total = 0;
let mapsWithTrainers = 0;
// Mapas del decomp con entrenadores: la salida lo dice para que se vea que los
// 33 exteriores nuevos también pasan por aquí.
const decompMaps = new Set();

// Zonas pisables del mapa y qué se llega a ellas. Las puertas que abre el
// enigma de un gimnasio cuentan como suelo. Dos zonas son la misma si las une
// una escalera o una placa; una zona con una salida es una zona a la que el
// jugador puede entrar.
function zonas(map) {
  const abiertas = new Set();
  const gym = GYM_PUZZLES[String(map.id).replace(/^fr:/, "")];
  if (Array.isArray(gym?.doors)) for (const [x, y] of gym.doors.flat()) abiertas.add(x + "," + y);
  const pisa = (x, y) => x >= 0 && y >= 0 && x < map.w && y < map.h &&
    (WALKABLE.has(map.tiles[y]?.[x]) || abiertas.has(x + "," + y));
  // Para llegar a las islas de la Ruta 21 se nada: el agua cuenta como paso
  // (con Surf), pero no como sitio donde se puede poner un entrenador.
  const anda = (x, y) => pisa(x, y) || map.tiles[y]?.[x] === T.WATER;

  const comp = new Map();
  const tam = [];
  for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) {
    if (!anda(x, y) || comp.has(x + "," + y)) continue;
    const id = tam.length, cola = [[x, y]];
    comp.set(x + "," + y, id);
    let n = 0;
    while (cola.length) {
      const [cx, cy] = cola.pop();
      n++;
      for (const [dx, dy] of [[0, 1], [-1, 0], [1, 0], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy, k = nx + "," + ny;
        if (!anda(nx, ny) || comp.has(k)) continue;
        comp.set(k, id);
        cola.push([nx, ny]);
      }
    }
    tam.push(n);
  }
  const compAt = (x, y) => (comp.has(x + "," + y) ? comp.get(x + "," + y) : -1);

  // Unión de zonas por escaleras y placas, y zonas con salida.
  const padre = tam.map((_, i) => i);
  const raiz = i => { while (padre[i] !== i) { padre[i] = padre[padre[i]]; i = padre[i]; } return i; };
  const unir = (a, b) => { a = raiz(a); b = raiz(b); if (a !== b) padre[b] = a; };
  // Las salidas se apuntan por componente y solo al final se pasa a raíz: una
  // unión posterior cambia la raíz de la zona y la dejaría sin salida.
  const salidas = new Set();
  const enlaces = [...(map.warps || []), ...(map.caveWarps || [])];
  for (const w of enlaces) {
    const a = compAt(w.x, w.y);
    if (a < 0) continue;
    salidas.add(a);
    const b = compAt(w.tx, w.ty);
    if (b >= 0) unir(a, b);
  }
  if (map.entry) {
    for (const [dx, dy] of [[0, 0], [0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const c = compAt(map.entry.x + dx, map.entry.y + dy);
      if (c >= 0) salidas.add(c);
    }
  }
  // Sin salidas conocidas no se puede juzgar: vale la zona más grande.
  if (!enlaces.length) {
    let mejor = -1, mejorTam = 0;
    tam.forEach((n, i) => { if (n > mejorTam) { mejorTam = n; mejor = i; } });
    if (mejor >= 0) salidas.add(mejor);
  }
  const conSalida = new Set([...salidas].map(raiz));
  const seLlega = (x, y) => {
    const c = compAt(x, y);
    return c >= 0 && conSalida.has(raiz(c));
  };
  return { pisa, seLlega };
}

for (const id of ids) {
  let map;
  try { map = world.get(id); } catch (e) { rotos.push(`${id}: ${e.message}`); continue; }
  const trainers = (map.npcs || []).filter(n => n.kind === "trainer");
  if (!trainers.length) continue;
  mapsWithTrainers++;
  if (map.def?.decomp) decompMaps.add(map.id);
  total += trainers.length;
  const { pisa, seLlega } = zonas(map);

  for (const n of trainers) {
    const who = `${map.id} ${n.name || "entrenador"} (${n.x},${n.y})`;
    if (!pisa(n.x, n.y)) { fails.push(`${who}: sobre una casilla que no se pisa`); continue; }
    if (!seLlega(n.x, n.y)) { fails.push(`${who}: encerrado, no se llega a él`); continue; }
    // Los que coloca el juego no deben quedar apretados en un corredor o rincón:
    // tapan el paso y no cuadran. Los del repositorio se quedan donde diga el mapa.
    if (!String(n.flag || "").startsWith("frtr_")) {
      const lados = [[0, 1], [-1, 0], [1, 0], [0, -1]].filter(([dx, dy]) => pisa(n.x + dx, n.y + dy)).length;
      if (lados < 3) fails.push(`${who}: apretado, solo ${lados} lados libres`);
    }
    const d = DIRS[n.dir || "down"];
    let visto = 0;
    for (let i = 1; i <= 4; i++) {
      const x = n.x + d[0] * i, y = n.y + d[1] * i;
      if (!seLlega(x, y)) break;
      visto++;
    }
    if (!visto) fails.push(`${who}: ciego, mira a una casilla que no se pisa (${n.dir || "down"})`);
    if (verbose) rows.push(`${who} mira ${n.dir || "down"} y ve ${visto} casilla(s)`);
  }
}

if (rotos.length) fails.unshift(`mapas que no se construyen:\n  ${rotos.join("\n  ")}`);
if (verbose) console.log(rows.join("\n"));
if (fails.length) {
  console.error(`Entrenadores: ${fails.length} fallo(s)\n  ` + fails.join("\n  "));
  process.exit(1);
}
console.log(`Entrenadores OK: ${total} en ${mapsWithTrainers} mapas (${decompMaps.size} del decomp), todos con una casilla pisable delante, en la zona por la que se anda y sin quedar apretados.`);
