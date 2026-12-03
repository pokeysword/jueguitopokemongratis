// Comprueba el reparto de puertas de las ciudades: que cada una abra el
// edificio que le toca y no una casa. Vigila las tres cosas que se pueden
// torcer cuando el tipo se decide por el tejado (`quedaUna` en
// tools/build-kanto.mjs) o a mano (`DOOR_TYPES`, `EXTRA_DOORS`,
// `FORCED_TYPES`):
//
//  1. Que la puerta de un Centro, una tienda o un gimnasio caiga sobre el
//     edificio de su color: se vuelve a medir el tejado (los cuatro tiles de
//     edificio sobre la puerta) y se compara con el rojo del Centro, el azul
//     de la tienda y el tostado del gimnasio.
//  2. Que ninguna puerta de casa se quede con un tejado de esos tres: sería un
//     Centro o una tienda repartidos como casa.
//  3. Que el interior que abre cada puerta sea de su familia (`data/kanto/
//     firered.json`): el Centro abre un `_PokemonCenter_1F`, la tienda un
//     `_Mart` (o el centro comercial), el gimnasio un `_Gym`, y una casa no
//     abre ninguno de esos. Además, cada ciudad con Centro, tienda o gimnasio
//     en el repositorio tiene que tener su puerta, y solo una.
//
// Uso:
//   node tools/test-doors.mjs            (data/kanto/maps.json)
//   node tools/test-doors.mjs otro.json  (otra copia, para probar el propio test)
import { readFileSync } from "node:fs";
import { decodePng } from "./png-decode.mjs";
import { DOOR_TYPES } from "../src/game/kanto-links.js";
import { buildKantoInterior } from "../src/game/kanto.js";

const ROOT = new URL("../", import.meta.url);
const mapsFile = process.argv[2] ? new URL(process.argv[2], `file://${process.cwd()}/`) : new URL("data/kanto/maps.json", ROOT);
const { maps } = JSON.parse(readFileSync(mapsFile, "utf8"));
const firered = JSON.parse(readFileSync(new URL("data/kanto/firered.json", ROOT), "utf8"));

const fails = [];
const fail = msg => fails.push(msg);

// Tejados de Rojo Fuego: el mismo color y el mismo margen que usa el
// importador, para que la prueba mida lo que mide el reparto.
const REFS = { centro: [206, 126, 118], tienda: [120, 170, 215], gimnasio: [170, 154, 112] };
const MISMO = 34;
const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);

// Nombre del repositorio que abre cada tipo de puerta.
const FAMILIA = {
  centro: /_PokemonCenter_1F$/,
  tienda: /(_Mart|_DepartmentStore_1F)$/,
  gimnasio: /_Gym$/,
  museo: /_Museum_/,
  casino: /_GameCorner$/,
  dojo: /_Dojo$/,
  silph: /^SilphCo_/,
  bici: /_BikeShop$/,
  laboratorio: /(_ProfessorOaksLab|_PokemonLab_)/,
  torre: /^PokemonTower_/
};
// Tipos que abren un edificio con nombre propio y no una casa.
const ESPECIALES = new Set(Object.keys(FAMILIA));

// Ciudades sin calle con puerta al Centro: en la Meseta Añil el Centro del
// repositorio se abre desde dentro del edificio de la Liga, no desde la calle
// (la única puerta del mapa es la de la Liga, un warp fijo de `SPECIAL_WARPS`).
const SIN_PUERTA_DE_CALLE = new Set(["indigo"]);

// Prefijo de los mapas del repositorio de cada ciudad.
const CIUDADES = {
  pallet: "PalletTown", viridian: "ViridianCity", pewter: "PewterCity",
  cerulean: "CeruleanCity", vermilion: "VermilionCity", celadon: "CeladonCity",
  lavender: "LavenderTown", fuchsia: "FuchsiaCity", saffron: "SaffronCity",
  cinnabar: "CinnabarIsland", indigo: "IndigoPlateau"
};
const YA_EN_EL_REPO = new Set(Object.keys(firered.maps || {}).map(k => k.replace(/^fr:/, "")));

// Color medio de un tile del tileset, como en tools/build-kanto.mjs.
const pngCache = new Map();
function tilesetPng(path) {
  const file = new URL(path.replace(/^\//, ""), ROOT);
  if (!pngCache.has(path)) {
    try { pngCache.set(path, decodePng(readFileSync(file))); } catch { pngCache.set(path, null); }
  }
  return pngCache.get(path);
}
function tileRgb(tilesets, gid) {
  if (!gid) return null;
  let ts = tilesets[0];
  for (const s of tilesets) if (gid >= s.firstgid) ts = s;
  const p = tilesetPng(ts.image);
  if (!p) return null;
  const tid = gid - ts.firstgid;
  const sx = (tid % ts.columns) * ts.tilewidth, sy = Math.floor(tid / ts.columns) * ts.tileheight;
  let r = 0, g = 0, b = 0, n = 0;
  for (let y = 0; y < ts.tileheight; y++) for (let x = 0; x < ts.tilewidth; x++) {
    const i = ((sy + y) * p.width + (sx + x)) * 4;
    if (p.rgba[i + 3] < 200) continue;
    r += p.rgba[i]; g += p.rgba[i + 1]; b += p.rgba[i + 2]; n++;
  }
  return n ? [r / n, g / n, b / n] : null;
}

// Tejado de la puerta: media de los cuatro tiles de edificio que tiene encima.
function tejadoDe(m, d) {
  const layer = m.layers.find(l => l.name === "Buildings") || m.layers.find(l => l.name === "Building");
  if (!layer) return null;
  const gidAt = (x, y) => (x >= 0 && y >= 0 && x < m.w && y < m.h ? layer.data[y * m.w + x] : 0);
  let r = 0, g = 0, b = 0, n = 0;
  for (let k = 1; k <= 4; k++) {
    const c = tileRgb(m.tilesets, gidAt(d.x, d.y - k));
    if (!c) continue;
    r += c[0]; g += c[1]; b += c[2]; n++;
  }
  return n ? [r / n, g / n, b / n] : null;
}

const towns = maps.filter(m => m.kind === "town");
let revisadas = 0;
for (const m of towns) {
  const prefijo = CIUDADES[m.id];
  if (!prefijo) { fail(`${m.id}: no hay prefijo de mapas del repositorio para esta ciudad`); continue; }
  const doors = m.doors || [];
  const porTipo = new Map();
  for (const d of doors) {
    const tipo = d.type || "casa";
    revisadas++;
    if (!porTipo.has(tipo)) porTipo.set(tipo, []);
    porTipo.get(tipo).push(d);

    // 3. El interior que abre tiene que ser de la familia de la puerta.
    const abre = firered.doors[`${m.id}:${d.x},${d.y}`] || null;
    const sitio = `${m.id} (${d.x},${d.y}) ${tipo}`;
    // La tabla de puertas es la que usa el juego para volver al Centro al
    // perder: tiene que decir lo mismo que el mapa.
    const tabla = DOOR_TYPES[m.id]?.[`${d.x},${d.y}`];
    if (tabla && tabla !== tipo) fail(`${sitio}: la tabla de puertas dice «${tabla}»`);
    if (tipo !== "casa" && tipo !== "liga" && tabla !== tipo) fail(`${sitio}: la tabla de puertas no la marca como «${tipo}»`);
    if (tipo === "casa") {
      if (abre && [...ESPECIALES].some(t => FAMILIA[t].test(abre))) {
        fail(`${sitio}: es una puerta de casa pero abre «${abre}»`);
      }
    } else if (FAMILIA[tipo]) {
      if (!abre) fail(`${sitio}: no abre ningún interior del repositorio`);
      else if (!FAMILIA[tipo].test(abre)) fail(`${sitio}: debería abrir un interior de tipo «${tipo}» y abre «${abre}»`);
      // Y el edificio tiene que ser el de esa ciudad, no el de otra.
      else if (!abre.startsWith(prefijo) && !["torre", "silph"].includes(tipo)) {
        fail(`${sitio}: abre «${abre}», que no es un edificio de ${prefijo}`);
      }
    } else if (!["liga"].includes(tipo)) {
      fail(`${sitio}: tipo de puerta desconocido`);
    }

    // 1 y 2. El tejado tiene que ser el de su tipo, y una casa no puede llevar
    // el tejado de un Centro, una tienda o un gimnasio.
    const c = tejadoDe(m, d);
    const cerca = c ? Object.entries(REFS).filter(([, ref]) => dist(c, ref) < MISMO).map(([t]) => t) : [];
    // El centro comercial de Azulona es la tienda de la ciudad y no lleva el
    // tejado azul de las tiendas pequeñas: es la única tienda sin color.
    const esCentroComercial = abre === `${prefijo}_DepartmentStore_1F`;
    if (REFS[tipo] && !cerca.includes(tipo) && !(tipo === "tienda" && esCentroComercial)) {
      fail(`${sitio}: el tejado no es el de su tipo${cerca.length ? ` (parece ${cerca.join("/")})` : ""}`);
    }
    if (tipo === "casa" && cerca.length) {
      fail(`${sitio}: abre una casa pero su tejado es de ${cerca.join("/")}`);
    }
  }

  // Cada edificio con nombre del repositorio tiene que tener su puerta, y una.
  for (const tipo of ["centro", "tienda", "gimnasio"]) {
    const list = porTipo.get(tipo) || [];
    if (list.length > 1) fail(`${m.id}: ${list.length} puertas de ${tipo} (${list.map(d => `${d.x},${d.y}`).join(" · ")})`);
    const nombre = tipo === "tienda"
      ? [`${prefijo}_Mart`, `${prefijo}_DepartmentStore_1F`]
      : tipo === "centro" ? [`${prefijo}_PokemonCenter_1F`] : [`${prefijo}_Gym`];
    const hay = nombre.some(n => YA_EN_EL_REPO.has(n));
    if (hay && !list.length && !SIN_PUERTA_DE_CALLE.has(m.id)) {
      fail(`${m.id}: el repositorio tiene ${nombre.find(n => YA_EN_EL_REPO.has(n))} y la ciudad no tiene puerta de ${tipo}`);
    }
  }

  // Y al revés: la tabla no puede mandar puertas que el mapa no tiene.
  for (const coords of Object.keys(DOOR_TYPES[m.id] || {})) {
    if (!doors.some(d => `${d.x},${d.y}` === coords)) fail(`${m.id}: la tabla de puertas manda ${coords} y el mapa no tiene esa puerta`);
  }

  // Al perder un combate se vuelve al Centro con la coordenada de la tabla
  // (`int:<ciudad>:centro:<x>,<y>` en main.js): esa ruta tiene que abrir el
  // Centro de la ciudad, no la plantilla genérica ni otro edificio.
  for (const coords of Object.keys(DOOR_TYPES[m.id] || {}).filter(c => DOOR_TYPES[m.id][c] === "centro")) {
    const [cx, cy] = coords.split(",");
    const centro = buildKantoInterior(`int:${m.id}:centro:${cx}:${cy}`);
    const esperado = `${prefijo}_PokemonCenter_1F`;
    if (centro?.tiled?.pretName !== esperado) {
      fail(`${m.id}: la vuelta al Centro usa ${coords} y abre «${centro?.tiled?.pretName || centro?.name || "nada"}» en vez de ${esperado}`);
    }
  }
}

if (fails.length) {
  console.error(`Puertas MAL: ${fails.length} problema(s) en ${towns.length} ciudad(es).`);
  for (const f of fails) console.error(`  · ${f}`);
  process.exit(1);
}
console.log(`Puertas OK: ${revisadas} puerta(s) en ${towns.length} ciudad(es); cada Centro, tienda, gimnasio y edificio con nombre abre lo suyo y ninguna casa se queda con su tejado.`);
