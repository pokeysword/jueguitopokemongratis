// Auditoría de los edificios: cada edificio del repositorio con puerta a la
// calle (`town` y `door` en data/kanto/firered.json) tiene que tener su puerta
// en el mapa de la ciudad o de la ruta, abrir su propio interior y salir a esa
// misma puerta. Y al revés: cada puerta del mapa abre el interior que le toca y
// está pegada a su fachada. (Qué edificio de qué ciudad puede abrir cada calle
// lo vigila tools/test-doors.mjs.)
//
// Uso:
//   node tools/audit-building-doors.mjs        (data/kanto/maps.json)
//   node tools/audit-building-doors.mjs -v     (una línea por edificio)
import { readFileSync } from "node:fs";
import { buildKantoInterior } from "../src/game/kanto.js";

const ROOT = new URL("../", import.meta.url);
const verbose = process.argv.includes("-v");
const { maps } = JSON.parse(readFileSync(new URL("data/kanto/maps.json", ROOT), "utf8"));
const firered = JSON.parse(readFileSync(new URL("data/kanto/firered.json", ROOT), "utf8"));

const fails = [];
const rows = [];
const porId = new Map(maps.map(m => [m.id, m]));

// 1. Cada edificio del repositorio: puerta en el mapa, interior correcto y
//    vuelta por la misma puerta.
let conPuerta = 0;
for (const [nombre, meta] of Object.entries(firered.maps)) {
  if (!meta.town || !meta.door) continue;
  conPuerta++;
  const sitio = `${meta.town} (${meta.door.x},${meta.door.y}) -> ${nombre}`;
  const town = porId.get(meta.town);
  if (!town) { fails.push(`${nombre}: el mapa «${meta.town}» no existe`); continue; }
  const puerta = (town.doors || []).find(d => d.x === meta.door.x && d.y === meta.door.y);
  if (!puerta) {
    fails.push(`${nombre}: no hay puerta en ${meta.town} (${meta.door.x},${meta.door.y})`);
    continue;
  }
  const tipo = puerta.type || "casa";
  const declarado = firered.doors[`${meta.town}:${meta.door.x},${meta.door.y}`];
  if (declarado !== nombre) fails.push(`${nombre}: la tabla de puertas dice «${declarado || "nada"}»`);

  const interior = buildKantoInterior(`int:${meta.town}:${tipo}:${meta.door.x},${meta.door.y}`);
  if (!interior) { fails.push(`${nombre}: el juego no construye el interior`); continue; }
  const abre = interior.tiled?.pretName || interior.name;
  if (abre !== nombre) fails.push(`${nombre}: el juego entra en «${abre}»`);
  // El frente lo guarda la puerta (la casilla de la calle delante del edificio);
  // en los mapas viejos se supone la de debajo.
  const frente = puerta.front || { x: meta.door.x, y: meta.door.y + 1 };
  const vuelta = (interior.warps || []).find(w => w.to === meta.town &&
    Math.abs((w.tx ?? -99) - frente.x) <= 1 && Math.abs((w.ty ?? -99) - frente.y) <= 1);
  if (!vuelta) fails.push(`${nombre}: no sale al frente de la puerta de ${meta.town}`);
  rows.push(`${sitio} ${tipo} ${abre === nombre ? "OK" : "MAL"}`);
}

// 2. Cada puerta del mapa: tiene que estar pegada a su edificio (el tile de
//    arriba es fachada), se pisa y si el repositorio tiene un edificio en esa
//    casilla, tiene que ser el que abre.
const capasEdificios = m => (m.layers || []).filter(l => l.name === "Buildings" || l.name === "Building");
const hayEdificio = (m, x, y) => capasEdificios(m).some(l => l.data[y * m.w + x]);
const solido = (m, x, y) => {
  if (x < 0 || y < 0 || x >= m.w || y >= m.h) return true;
  return String(m.solid?.[y * m.w + x]) === "1";
};
let puertas = 0;
// Los mapas del decomp no traen capa de edificios, pero sus puertas sí se
// revisan: cada una guarda la casilla de calle de delante y esa casilla tiene
// que pisarse y no ser otra puerta.
const decompMaps = new Set();
let decompPuertas = 0;
for (const m of maps) {
  if (m.kind !== "town" && m.kind !== "route") continue;
  for (const d of m.doors || []) {
    puertas++;
    const clave = `${m.id}:${d.x},${d.y}`;
    const repo = firered.doors[clave] || null;
    const tipo = d.type || "casa";
    if (m.decomp) {
      decompMaps.add(m.id);
      decompPuertas++;
      const f = d.front;
      if (!f) fails.push(`${m.id} (${d.x},${d.y}): puerta del decomp sin casilla de calle delante`);
      else {
        if (solido(m, f.x, f.y)) fails.push(`${m.id} (${d.x},${d.y}): el frente (${f.x},${f.y}) no se pisa`);
        if ((m.doors || []).some(o => o !== d && o.x === f.x && o.y === f.y)) {
          fails.push(`${m.id} (${d.x},${d.y}): el frente (${f.x},${f.y}) es otra puerta`);
        }
      }
    }
    if (capasEdificios(m).length && !hayEdificio(m, d.x, d.y - 1)) {
      fails.push(`${m.id} (${d.x},${d.y}): la puerta no tiene edificio encima`);
    }
    if (solido(m, d.x, d.y) && solido(m, d.x, d.y + 1)) {
      fails.push(`${m.id} (${d.x},${d.y}): no se puede pisar la puerta ni su frente`);
    }
    const interior = buildKantoInterior(`int:${m.id}:${tipo}:${d.x},${d.y}`);
    const abre = interior?.tiled?.pretName || interior?.name || null;
    if (repo && abre !== repo) fails.push(`${m.id} (${d.x},${d.y}): abre «${abre}» y debería abrir «${repo}»`);
    if (!repo && ["centro", "tienda", "gimnasio", "museo", "casino", "dojo", "silph", "bici", "laboratorio", "torre"].includes(tipo)) {
      fails.push(`${m.id} (${d.x},${d.y}): es ${tipo} y el repositorio no tiene edificio en esa casilla`);
    }
  }
}

if (verbose) console.log(rows.join("\n"));
if (fails.length) {
  console.error(`Edificios MAL: ${fails.length} problema(s)\n  ` + fails.join("\n  "));
  process.exit(1);
}
console.log(`Edificios OK: ${conPuerta} edificios del repositorio con puerta y ${puertas} puertas en los mapas (${decompPuertas} en ${decompMaps.size} mapas del decomp); todas abren su edificio y salen a su calle.`);
