// Importa los mapas de Shipairtime/Pokemon-Kanto-Tiled-Maps a assets/maps/kanto
// y genera data/kanto/maps.json con capas, tilesets y colisiones derivadas.
// Uso: node tools/build-kanto.mjs
import { readFileSync, writeFileSync, mkdirSync, cpSync, existsSync } from "node:fs";
import { join, dirname, basename, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { generateFirered, generateCaves, generateRoutes, generateOutdoors, repoRouteGroundItems, repoRouteNpcs, repoRouteTrees, CAVE_PRETS } from "./build-firered.mjs";
import { decodePng } from "./png-decode.mjs";
import { BUILD_ID } from "./kanto-build-id.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "tools", "kanto", "Pokemon-Kanto-Tiled-Maps-main");
const OUT = join(ROOT, "assets", "maps", "kanto");
const DATA = join(ROOT, "data", "kanto");
mkdirSync(DATA, { recursive: true });
mkdirSync(OUT, { recursive: true });

if (!existsSync(SRC)) {
  console.error("Falta el repositorio descargado en tools/kanto/Pokemon-Kanto-Tiled-Maps-main");
  process.exit(1);
}
// Copiamos conservando rutas relativas: los .tmx apuntan a ../../../Tilesets/*.tsx
for (const dir of ["Kanto maps", "Tilesets"]) cpSync(join(SRC, dir), join(OUT, dir), { recursive: true });

const read = p => readFileSync(p, "utf8");
const attr = (tag, name) => {
  const m = tag.match(new RegExp(name + '="([^"]*)"'));
  return m ? m[1] : null;
};
const slugify = s => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// Nombres e identificadores estables para el juego.
const IDS = {
  "Pallet Town Spring.tmx": ["pallet", "Pueblo Paleta"],
  "Viridian City Spring.tmx": ["viridian", "Ciudad Verde"],
  "Peweter City Spring.tmx": ["pewter", "Ciudad Plateada"],
  "Cerulean City Spring.tmx": ["cerulean", "Ciudad Celeste"],
  "Vermilion City Spring.tmx": ["vermilion", "Ciudad Carmín"],
  "Celadon City Spring.tmx": ["celadon", "Ciudad Azulona"],
  "Lavender Town Spring.tmx": ["lavender", "Pueblo Lavanda"],
  "Fuchsia City Spring.tmx": ["fuchsia", "Ciudad Fucsia"],
  "Saffron City Spring.tmx": ["saffron", "Ciudad Azafrán"],
  "Cinnabar Island Spring.tmx": ["cinnabar", "Isla Canela"],
  "Indigo Plateau Spring.tmx": ["indigo", "Meseta Añil"],
  "Kanto Route 1 Spring.tmx": ["route1", "Ruta 1"],
  "Kanto Route 2.tmx": ["route2", "Ruta 2"],
  "Kanto Route 3.tmx": ["route3", "Ruta 3"],
  "Kanto Route 4 Spring.tmx": ["route4", "Ruta 4"],
  "Kanto Route 5 Spring.tmx": ["route5", "Ruta 5"],
  "Kanto Route 6 Spring.tmx": ["route6", "Ruta 6"],
  "Kanto Route 7 Spring.tmx": ["route7", "Ruta 7"],
  "Kanto Route 8 Spring.tmx": ["route8", "Ruta 8"],
  "Kanto Route 9 Spring.tmx": ["route9", "Ruta 9"],
  "Kanto Route 10 Spring.tmx": ["route10", "Ruta 10"],
  "Kanto Route 11 Spring.tmx": ["route11", "Ruta 11"]
};

// Zonas salvajes por mapa (ids de especie reales ya presentes en data/zones.json).
const ZONES = {
  route1: "ruta1", route2: "bosque_verdoso", route3: "cueva_gris", route4: "cueva_gris",
  route5: "ruta_costa", route6: "ruta_costa", route7: "ciudad_azulona", route8: "ruta_sombra",
  route9: "ruta_ceniza", route10: "central_electrica", route11: "ruta_mar",
  viridian: "ruta1", pewter: "cueva_gris", cerulean: "ruta_costa", vermilion: "ruta_mar",
  celadon: "ciudad_azulona", lavender: "ruta_sombra", fuchsia: "ruta_mar",
  saffron: "ruta_sombra", cinnabar: "isla_canela", indigo: "ruta_anil", pallet: null
};

// Capas que bloquean el paso (se derivan de los tiles, no hay objetos en el repo).
const SOLID_LAYERS = new Set(["Buildings", "Building", "Trees", "Mountains", "Mountain", "Water", "Arch"]);
const GRASS_LAYERS = new Set(["Grass"]);

// Vallas del layer Objects (railings metálicos, vallas de madera y setos).
// No se marcan todos los Objects: flores, carteles, alfombras y caminos siguen
// siendo decorativos. Estos GIDs son los tramos/postes usados en los mapas.
const isFenceGid = gid =>
  (gid >= 1351 && gid <= 1734) || (gid >= 2369 && gid <= 2393) || gid === 951;
const isSignGid = gid => gid === 1305 || gid === 1306 || gid === 1307;
// Estatuas (pilar de piedra) y pedruscos de la explanada de la Meseta Añil:
// son props con volumen, así que bloquean el paso.
const isStatueGid = gid => gid === 1311;
const isRockGid = gid => gid === 1319 || gid === 1327;
// Resto de props con volumen del layer Objects repartidos por pueblos y rutas:
// setos, arbustos, piedras, vallas de ladrillo, postes, macetas, papeleras,
// bicicletas aparcadas y la boca de cueva decorativa de Ciudad Celeste. Antes
// se atravesaban a pie. Solo las decoraciones planas (flores 1309 y 1308,
// caminos, alfombras y el borde de ladrillo del suelo 1083/1087/1101) siguen
// siendo transitables; auditoría de qué GIDs aparecen en casillas pisables:
// tools/audit-objects-walk.mjs.
const PROP_GIDS = new Set([
  740, 921, 922, 923, 929, 930, 931, 937, 950, 952, 1300,          // setos y arbustos
  1066, 1067, 1070, 1074, 1077, 1078, 1081, 1084, 1088, 1092,
  1094, 1096, 1100, 1102,                                          // piedras y rocas
  1071, 1075,                                                      // boca de cueva (atrezo)
  1091, 1095, 1629,                                                // postes y vallas
  945, 946, 947, 1315, 1316, 1333, 1334, 1340, 1341, 1342, 1343,
  1344, 1345, 1346, 1347, 1348, 1349                               // macetas, papeleras, bicis
]);
// Borde de ladrillo del suelo: es el desnivel de una casilla del juego (lo que
// en Rojo Fuego se sube por un lado y se salta por el otro). Se guarda en la
// máscara `ledge` y el movimiento lo trata como escalón: no se sube ni se
// cruza de lado, y hacia abajo se salta por encima de la casilla. Sigue sin
// marcar colisión en `solid`, así las auditorías de calles y enlaces no cambian.
const LEDGE_GIDS = new Set([1083, 1087, 1101]);

// Props que deben seguir siendo pisables porque son el único paso entre dos
// zonas de la calle principal. Se calculan con tools/audit-kanto-mapas.mjs y el
// diagnóstico de corredores: aquí solo se dejan de marcar sólidos (el tile no se
// borra, así que el dibujo no cambia).
const PROP_PASS = {
  celadon: [[40, 41]],
  cerulean: [[21, 6]],
  fuchsia: [[18, 9], [31, 9], [43, 9], [33, 15], [4, 31]],
  saffron: [[50, 14], [4, 30]],
  vermilion: [[46, 16], [47, 16], [24, 24]],
  route2: [[25, 13], [32, 26], [29, 69]],
  route4: [[31, 22]],
  route8: [[48, 16]],
  route9: [[2, 13]]
};
// Cualquier prop con volumen: bloquea el paso y, si cae delante de una puerta,
// se retira para no dejar la entrada sin acceso.
const isPropGid = gid =>
  !!gid && (isFenceGid(gid) || isSignGid(gid) || isMailboxGid(gid) || isStatueGid(gid) ||
    isRockGid(gid) || PROP_GIDS.has(gid));
// Buzones de correos junto a las casas: son props con volumen, no decoración
// de suelo, así que también bloquean el paso.
const isMailboxGid = gid => gid === 1323 || gid === 1324;

// Tiles de puerta (arte de la fachada). Se usan para no colocar el warp en una
// ventana o en el hueco entre dos edificios. Los huecos de las tiendas grandes
// se detectan aparte cuando la fachada no contiene ninguno de estos tiles.
const DOOR_GIDS = new Set([
  1778, 1810, 1846, 1875, 1962, 2039, 2114, 2132, 2365, 2598, 2659,
  2721, 2722, 2746, 2786, 2860, 2995, 3027, 3188, 3300, 3476,
  3541, 3900
]);
const DOOR_EXCLUDE = {
  // La tienda de bicis no tiene puerta en la fachada; sus dos huecos son
  // soportes del toldo, no entradas.
  cerulean: new Set(["12,29", "15,29"]),
  fuchsia: new Set(["30,17"]),
  indigo: new Set(["11,6", "16,6"]),
  // 29,31 es arte de puerta de una fachada que en el juego no tiene entrada
  // (queda tras una maceta); al dar colisión a los props se abría de más y
  // desplazaba los interiores de las casas de la ciudad.
  saffron: new Set(["35,54", "42,39", "29,31"]),
  // 9,46 y 11,45 son cristaleras de la Central Eléctrica (Ruta 10), no puertas:
  // el detector no ve el portón dibujado y marcaba las ventanas del lateral. La
  // entrada buena se declara abajo, en `EXTRA_DOORS`.
  route10: new Set(["9,46", "11,45"]),
  // La caseta de la Ruta 6 (27,7) es el paso a Azafrán en Rojo Fuego, pero el
  // Azafrán convertido no tiene esa entrada, así que su puerta solo abría la
  // plantilla de casa. Se descarta: queda sólida (el portón pintado se lee
  // cerrado) y el cruce es solo el del borde del mapa.
  route6: new Set(["27,7"])
};

// Puertas que el detector por fachada no ve: la tienda de bicis de Ciudad
// Celeste tiene la suya bajo el toldo, entre los dos soportes, así que se
// declara aquí para poder entrar (interior CeruleanCity_BikeShop del repo).
const EXTRA_DOORS = {
  cerulean: [{ x: 13, y: 28, type: "bici" }],
  // El Dojo y la torre de Silph S.A. abren con puertas correderas que el
  // detector de fachada no reconoce, así que su entrada se declara aquí. Las
  // coordenadas salen del decomp (`warp_events` de SaffronCity) más el
  // desplazamiento del mapa: Dojo (40,12) → (40,13) y Silph (33,30) → (33,31).
  saffron: [
    { x: 40, y: 13, type: "dojo" },
    { x: 33, y: 31, type: "silph" }
  ],
  // La Central Eléctrica de la Ruta 10 no tiene una casilla de puerta en la
  // fachada (el portón va dibujado entre dos cristaleras), así que su entrada
  // se declara aquí: el umbral bajo el portón, con las dos hojas, abre el mapa
  // `PowerPlant` del repositorio.
  route10: [{ x: 8, y: 46, twinX: 7, w: 2, h: 1, area: 2, type: "planta" }]
};

// Tipos que manda el edificio y no el tejado: el Museo de Plateado y el Casino
// de Azulona tienen tejado de casa y la regla del color les daba un interior
// de casa. Se fijan aquí y el importador les pone su mapa del repositorio.
const FORCED_TYPES = {
  pewter: { "21,13": "museo" },
  celadon: { "34,27": "casino" }
};

// Color medio de un tile del tileset: sirve para leer el tejado de cada
// edificio y saber si es el Centro Pokémon o la tienda.
const pngCache = new Map();
function tilesetPng(path) {
  if (!pngCache.has(path)) {
    try { pngCache.set(path, decodePng(readFileSync(join(ROOT, path)))); } catch { pngCache.set(path, null); }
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
// Tejados de Rojo Fuego: rojo el del Centro Pokémon, azul el de la tienda y
// tostado el del gimnasio.
const TEJADO_CENTRO = [206, 126, 118], TEJADO_TIENDA = [120, 170, 215], TEJADO_GIMNASIO = [170, 154, 112];
const mismoTejado = (c, ref) =>
  c && Math.abs(c[0] - ref[0]) + Math.abs(c[1] - ref[1]) + Math.abs(c[2] - ref[2]) < 34;

// Tramos de bosque/montaña que se abren para que todas las salidas de una ruta
// pertenezcan a la misma zona transitable. Se eligen celdas de Trees/Mountains:
// al quitar el tile superior queda el suelo del mapa y se forma un sendero.
// (Auditoría de conectividad: tools/audit-kanto-mapas.mjs)
const OPEN_PATHS = {
  route2: [[29, 40], [29, 41], [29, 42], [29, 43], [29, 44], [29, 45], [29, 46], [29, 47], [29, 48]],
  route4: [[32, 22], [33, 22], [34, 22], [35, 22], [36, 22], [37, 22], [38, 22], [39, 22]],
  route5: [[28, 35], [28, 36], [28, 37], [28, 38], [28, 39]],
  route6: [[23, 0], [23, 1], [23, 2], [23, 3], [23, 4], [23, 5], [23, 6], [24, 0]],
  route10: [[1, 51], [1, 52], [1, 53], [1, 54], [1, 55], [2, 55], [3, 55], [3, 56], [3, 57], [3, 58], [3, 59], [3, 60], [3, 61], [3, 62]],
  saffron: [[31, 47], [31, 48], [31, 49], [31, 50], [31, 51], [31, 52], [31, 53]]
};

// Aberturas en las vallas: celdas donde el mapa necesita un acceso (cancelas).
// El resto de vallas del layer Objects sí bloquea.
const OPEN_GATES = {
  route5: [[28, 34]],
  route7: [[23, 21], [19, 20]],
  route8: [[4, 16], [5, 16], [6, 16], [0, 11], [8, 11], [9, 11]],
  celadon: [[30, 26], [30, 27]],
  route9: [[6, 11]],
  route10: [[17, 35]],
  saffron: [[31, 54], [32, 47], [61, 30], [62, 30], [63, 30], [64, 30], [65, 30], [6, 30], [5, 30], [14, 24], [57, 30], [58, 30], [59, 30], [60, 30], [32, 55]]
};

function parseTilesets(tmx, mapPath) {
  const out = [];
  for (const m of tmx.matchAll(/<tileset[^>]*>/g)) {
    const src = attr(m[0], "source"), first = attr(m[0], "firstgid");
    if (!src || !first) continue;
    const tsxPath = join(dirname(mapPath), src);
    const tsx = read(tsxPath);
    const head = tsx.match(/<tileset[^>]*>/)[0];
    const image = tsx.match(/<image[^>]*>/)[0];
    const relImg = join(dirname(tsxPath), attr(image, "source"));
    out.push({
      firstgid: +first,
      name: attr(head, "name"),
      tilewidth: +attr(head, "tilewidth"),
      tileheight: +attr(head, "tileheight"),
      columns: +attr(head, "columns"),
      tilecount: +attr(head, "tilecount"),
      image: "/" + relative(ROOT, join(OUT, relative(SRC, relImg))).split("\\").join("/"),
      imagewidth: +attr(image, "width"),
      imageheight: +attr(image, "height")
    });
  }
  return out;
}

function findMaps(dir, acc = []) {
  for (const e of require("node:fs").readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) findMaps(p, acc);
    else if (e.name.endsWith(".tmx")) acc.push(p);
  }
  return acc;
}
import { createRequire } from "node:module";
import { generateCustom } from "./kanto-custom.mjs";
import { DOOR_TYPES, LEGACY_LINKS as LINKS } from "../src/game/kanto-links.js";
const require = createRequire(import.meta.url);

const maps = [];
for (const file of findMaps(join(SRC, "Kanto maps"))) {
  const xml = read(file);
  const head = xml.match(/<map[^>]*>/)[0];
  const w = +attr(head, "width"), h = +attr(head, "height");
  const tw = +attr(head, "tilewidth"), th = +attr(head, "tileheight");
  const base = basename(file);
  const [id, name] = IDS[base] || [slugify(base.replace(".tmx", "")), base.replace(".tmx", "")];
  const tilesets = parseTilesets(xml, file);
  const layers = [];
  for (const lm of xml.matchAll(/<layer[^>]*>([\s\S]*?)<\/layer>/g)) {
    const open = lm[0].match(/<layer[^>]*>/)[0];
    const dataM = lm[1].match(/<data[^>]*>([\s\S]*?)<\/data>/);
    if (!dataM) continue;
    const data = dataM[1].split(",").map(n => +n.trim());
    layers.push({ name: attr(open, "name"), data });
  }
  // Senderos de conexión: quita árboles/montañas en las celdas auditadas.
  for (const [x, y] of OPEN_PATHS[id] || []) {
    if (x < 0 || y < 0 || x >= w || y >= h) continue;
    const i = y * w + x;
    for (const l of layers) if (/^(Trees|Mountains|Mountain)$/.test(l.name)) l.data[i] = 0;
  }
  // Cancelas: quita el tile de valla para dejar el paso abierto.
  for (const [x, y] of OPEN_GATES[id] || []) {
    if (x < 0 || y < 0 || x >= w || y >= h) continue;
    const i = y * w + x;
    for (const l of layers) if (l.name === "Objects") l.data[i] = 0;
  }
  // Colisión derivada: sólido si la capa superior con contenido es de edificios,
  // árboles, montaña o agua. Hierba alta = encuentros.
  const solid = new Array(w * h).fill(false);
  const grass = new Array(w * h).fill(false);
  const ledge = new Array(w * h).fill("0");
  const propPass = new Set((PROP_PASS[id] || []).map(([x, y]) => y * w + x));
  for (const layer of layers) {
    for (let i = 0; i < w * h; i++) {
      const g = layer.data[i];
      if (!g) continue;
      if (SOLID_LAYERS.has(layer.name)) solid[i] = true;
      if (layer.name === "Objects" && isPropGid(g) && !propPass.has(i)) solid[i] = true;
      if (GRASS_LAYERS.has(layer.name)) grass[i] = true;
      if (layer.name === "Objects" && LEDGE_GIDS.has(g)) ledge[i] = "d";
    }
  }
  // Puertas: cada fachada se detecta por su fila inferior. No se parte del
  // centro de un componente conexo porque dos casas pegadas pueden compartir
  // tejado y el centro cae en el hueco entre ambas.
  const doors = [];
  const occ = new Array(w * h).fill(0);
  const roof = new Array(w * h).fill(0);
  for (const l of layers) if (l.name === "Buildings" || l.name === "Building") for (let i = 0; i < w * h; i++) if (l.data[i]) occ[i] = 1;
  const isOcc = (x, y) => x >= 0 && y >= 0 && x < w && y < h && occ[y * w + x] === 1;
  const buildingGid = (x, y) => {
    const l = layers.find(l => (l.name === "Buildings" || l.name === "Building") && l.data[y * w + x]);
    return l ? l.data[y * w + x] : 0;
  };
  // Tejados: todo tile de edificio que tenga otro edificio debajo. La fila
  // superior sigue siendo transitable (así no se pierde la corrección anterior).
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (isOcc(x, y) && isOcc(x, y + 1)) roof[y * w + x] = 1;
  const seen = new Set();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i0 = y * w + x;
    if (!occ[i0] || seen.has(i0)) continue;
    const stack = [[x, y]], cells = []; seen.add(i0);
    while (stack.length) {
      const [cx, cy] = stack.pop(); cells.push([cx, cy]);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const ni = ny * w + nx;
        if (occ[ni] && !seen.has(ni)) { seen.add(ni); stack.push([nx, ny]); }
      }
    }
    if (cells.length < 12) continue;
    const y0 = Math.min(...cells.map(c => c[1]));
    // El tejado tenía una fila de colisión de más: se libera la fila superior.
    for (const [cx, cy] of cells) if (cy === y0) solid[cy * w + cx] = false;
  }

  // Fachadas: tramos de la fila inferior de edificios. Un hueco de 1 tile con
  // edificio encima es una puerta de tienda/portal, no una separación entre
  // casas; por eso primero se agrupan los tramos vecinos.
  const facadeGroups = [];
  for (let y = 0; y < h; y++) {
    let start = -1;
    for (let x = 0; x <= w; x++) {
      const edge = x < w && isOcc(x, y) && !isOcc(x, y + 1);
      if (edge && start < 0) start = x;
      if (!edge && start >= 0) { facadeGroups.push({ y, x0: start, x1: x - 1 }); start = -1; }
    }
  }
  facadeGroups.sort((a, b) => a.y - b.y || a.x0 - b.x0);
  const merged = [];
  for (const g of facadeGroups) {
    const last = merged[merged.length - 1];
    if (last && last.y === g.y && g.x0 - last.x1 <= 2) {
      let todoEdificio = true;
      for (let x = last.x1 + 1; x < g.x0; x++) if (!isOcc(x, g.y - 1)) todoEdificio = false;
      if (todoEdificio) { last.x1 = g.x1; continue; }
    }
    merged.push({ ...g });
  }
  for (const g of merged) {
    const tiles = [], gaps = [];
    for (let x = g.x0; x <= g.x1; x++) {
      if (isOcc(x, g.y)) tiles.push(x);
      else if (isOcc(x, g.y - 1)) gaps.push(x);
    }
    const doorTiles = tiles.filter(x => DOOR_GIDS.has(buildingGid(x, g.y)));
    const chosen = [], twins = new Map();
    if (doorTiles.length) {
      // Una puerta doble ocupa dos tiles de arte: el warp principal va en el
      // derecho y el izquierdo se guarda como `twinX` para que las dos hojas
      // teleporten al mismo interior.
      const runs = [];
      for (const x of doorTiles) {
        const last = runs[runs.length - 1];
        if (last && x === last[last.length - 1] + 1) last.push(x);
        else runs.push([x]);
      }
      for (const run of runs) {
        const right = run[run.length - 1];
        chosen.push(right);
        if (run.length === 2) twins.set(right, run[0]);
      }
    } else if (gaps.length) {
      // Portales de tiendas departamentales: cada hueco es una entrada.
      let run = [gaps[0]];
      for (const x of gaps.slice(1)) {
        if (x === run[run.length - 1] + 1) run.push(x);
        else { chosen.push(run[Math.floor(run.length / 2)]); run = [x]; }
      }
      chosen.push(run[Math.floor(run.length / 2)]);
    } else {
      // Último recurso: una puerta/alfombra de entrada única en el frente.
      const paths = layers.find(l => l.name === "Paths");
      if (paths) {
        const fronts = tiles.map(x => paths.data[(g.y + 1) * w + x] || 0);
        const counts = new Map();
        for (const p of fronts) if (p) counts.set(p, (counts.get(p) || 0) + 1);
        const unique = tiles.find((x, i) => fronts[i] && counts.get(fronts[i]) === 1);
        if (unique != null) chosen.push(unique);
      }
    }
    for (const x of chosen) {
      doors.push({
        x, y: g.y, w: g.x1 - g.x0 + 1, h: 1, area: g.x1 - g.x0 + 1,
        ...(twins.has(x) ? { twinX: twins.get(x) } : {})
      });
    }
  }

  // Descarta cornisas falsas: si la misma columna (o una contigua) ya tiene
  // una puerta una o dos filas más abajo, la entrada buena es la inferior.
  if (DOOR_EXCLUDE[id]) {
    for (let i = doors.length - 1; i >= 0; i--) if (DOOR_EXCLUDE[id].has(`${doors[i].x},${doors[i].y}`)) doors.splice(i, 1);
  }
  const keptDoors = [];
  doors.sort((a, b) => b.y - a.y || a.x - b.x);
  for (const d of doors) {
    if (keptDoors.some(k => k.y >= d.y && k.y <= d.y + 2 && Math.abs(k.x - d.x) <= 1)) continue;
    keptDoors.push(d);
  }
  doors.splice(0, doors.length, ...keptDoors);

  // Conserva el tipo de interior de DOOR_TYPES asignándolo a la puerta real más
  // cercana de la misma fachada. Si la coordenada curada ya no existe, se mueve
  // al tramo de fachada más próximo.
  for (const [coords, type] of Object.entries(DOOR_TYPES[id] || {})) {
    const [kx, ky] = coords.split(",").map(Number);
    let best = null, bestD = Infinity;
    for (const d of doors) {
      if (d.y !== ky) continue;
      const dist = Math.abs(d.x - kx);
      if (dist < bestD) { bestD = dist; best = d; }
    }
    if (best && bestD <= 4) best.type = type;
    else if (kx >= 0 && ky >= 0 && kx < w && ky < h) doors.push({ x: kx, y: ky, w: 1, h: 1, area: 1, type });
  }
  // Puertas declaradas a mano (la tienda de bicis).
  for (const e of EXTRA_DOORS[id] || []) {
    if (!doors.some(d => d.x === e.x && d.y === e.y)) doors.push({ x: e.x, y: e.y, w: 4, h: 1, area: 4, ...e });
  }
  // Cada edificio abre lo que enseña su tejado: el Centro Pokémon lleva el
  // rojo del Centro y la tienda el azul de la tienda. Así no queda una
  // enfermera en un edificio azul ni un dependiente en uno rojo; si una ciudad
  // no tiene ese color (no hay Centro o no hay tienda) no se toca nada.
  const tejado = d => {
    let r = 0, g = 0, b = 0, n = 0;
    for (let k = 1; k <= 4; k++) {
      const c = tileRgb(tilesets, buildingGid(d.x, d.y - k));
      if (!c) continue;
      r += c[0]; g += c[1]; b += c[2]; n++;
    }
    return n ? [r / n, g / n, b / n] : null;
  };
  const pintadas = doors.map(d => ({ d, c: tejado(d) }));
  const quedaUna = (ref, tipo) => {
    const cands = pintadas.filter(p => mismoTejado(p.c, ref)).sort((a, b) => (b.d.area || 1) - (a.d.area || 1));
    if (!cands.length) return;
    const win = cands[0].d;
    for (const d of doors) if (d !== win && d.type === tipo) d.type = "casa";
    win.type = tipo;
  };
  quedaUna(TEJADO_GIMNASIO, "gimnasio");
  quedaUna(TEJADO_CENTRO, "centro");
  quedaUna(TEJADO_TIENDA, "tienda");
  // El Museo y el Casino van después de la regla del tejado: su edificio manda
  // sobre el color y no deben acabar repartidos como Centro o tienda.
  for (const [xy, tipo] of Object.entries(FORCED_TYPES[id] || {})) {
    const d = doors.find(p => p.x + "," + p.y === xy);
    if (d) d.type = tipo;
  }
  // Solo la puerta queda transitable; el resto de la fachada sigue sólido. En
  // una puerta doble, las dos hojas.
  for (const d of doors) {
    solid[d.y * w + d.x] = false;
    if (d.twinX != null) solid[d.y * w + d.twinX] = false;
  }
  // La puerta necesita un acceso: si justo delante hay una valla, se abre una
  // cancela de fachada (el resto de la valla sigue bloqueando).
  for (const d of doors) {
    for (const fx of [d.x, ...(d.twinX != null ? [d.twinX] : [])]) {
      const fy = d.y + 1;
      if (fx < 0 || fy < 0 || fx >= w || fy >= h) continue;
      const i = fy * w + fx;
      const obj = layers.find(l => l.name === "Objects");
      if (obj && isPropGid(obj.data[i])) {
        obj.data[i] = 0;
        solid[i] = false;
      }
    }
  }
  // Puertas sin acceso real (frente de agua, edificio o cartel) no se crean:
  // sería un warp inalcanzable.
  for (let i = doors.length - 1; i >= 0; i--) {
    const d = doors[i], fy = d.y + 1;
    if (fy >= h || solid[fy * w + d.x]) doors.splice(i, 1);
    else if (d.twinX != null && (fy >= h || solid[fy * w + d.twinX])) delete d.twinX;
  }
  // Una puerta solo sirve si su celda pertenece a la calle principal del mapa.
  // Las que quedan en patios cerrados se omiten para no crear un bucle.
  const comp = new Int32Array(w * h).fill(-1);
  const comps = [];
  for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
    const i = yy * w + xx;
    if (comp[i] >= 0 || solid[i]) continue;
    const st = [i]; comp[i] = comps.length;
    while (st.length) {
      const c = st.pop(), cx = c % w, cy = Math.floor(c / w);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (comp[j] < 0 && !solid[j]) { comp[j] = comps.length; st.push(j); }
      }
    }
    comps.push(i);
  }
  const votes = new Map();
  for (const l of LINKS) for (const [lid, lx, ly] of [[l.from, l.x, l.y], [l.to, l.tx, l.ty]]) {
    if (lid !== id) continue;
    const c = comp[ly * w + lx];
    if (c >= 0) votes.set(c, (votes.get(c) || 0) + 1);
  }
  let main = 0;
  if (votes.size) main = [...votes.entries()].sort((a, b) => b[1] - a[1])[0][0];
  else {
    const sizes = new Map();
    for (let i = 0; i < comp.length; i++) if (comp[i] >= 0) sizes.set(comp[i], (sizes.get(comp[i]) || 0) + 1);
    main = [...sizes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
  }
  for (let i = doors.length - 1; i >= 0; i--) {
    if (comp[doors[i].y * w + doors[i].x] !== main) doors.splice(i, 1);
    // La hoja izquierda solo se abre si también da a la calle principal.
    else if (doors[i].twinX != null && comp[doors[i].y * w + doors[i].twinX] !== main) delete doors[i].twinX;
  }
  // Ningún tile con arte de puerta se queda pisable sin warp: si su puerta se
  // descartó (frente en el borde del mapa, en agua o fuera de la calle), la
  // casilla vuelve a ser sólida para no dejar un hueco que no lleva a ningún
  // sitio. Así toda puerta que se puede pisar teleporta.
  const doorCells = new Set();
  for (const d of doors) {
    doorCells.add(d.y * w + d.x);
    if (d.twinX != null) doorCells.add(d.y * w + d.twinX);
  }
  const building = layers.find(l => l.name === "Buildings" || l.name === "Building");
  if (building) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (solid[i] || doorCells.has(i)) continue;
      if (DOOR_GIDS.has(building.data[i])) solid[i] = true;
    }
  }
  // El desnivel solo existe donde se puede pisar: si otra capa cierra la
  // casilla (un árbol dibujado encima del borde, una valla), manda la colisión
  // y ahí no hay salto.
  for (let i = 0; i < w * h; i++) if (ledge[i] !== "0" && solid[i]) ledge[i] = "0";
  // Bordes: nunca sólidos en las celdas de salida (se abren en el cargador si hay enlace).
  maps.push({
    id, name, file: "/" + relative(ROOT, join(OUT, relative(SRC, file))).split("\\").join("/"),
    w, h, tilewidth: tw, tileheight: th, kind: id.startsWith("route") ? "route" : "town",
    zone: ZONES[id] || null, tilesets, layers, doors,
    open: OPEN_PATHS[id] || [],
    roof: roof.map(Number).join(""),
    solid: solid.map(Number).join(""),
    grass: grass.map(Number).join(""),
    ledge: ledge.join("")
  });
}
const custom = generateCustom(OUT, DATA);
maps.push(...custom);

// Exteriores del decomp: los 33 mapas de Rojo Fuego sustituyen a los de Tiled
// (ciudades, meseta y rutas), con sus casetas de paso incluidas. Cada uno trae
// su layout, sus objetos, sus entrenadores y sus puertas.
const outdoors = await generateOutdoors(join(ROOT, "assets", "maps", "firered"));
const outdoorIds = new Set(outdoors.entries.map(e => e.id));
for (let i = maps.length - 1; i >= 0; i--) if (outdoorIds.has(maps[i].id)) maps.splice(i, 1);
maps.push(...outdoors.entries);
console.log(`Exteriores del decomp: ${outdoors.entries.length} mapas · ${outdoors.links.length} enlaces · ${outdoors.warnings.filter(w => /casilla pisable/.test(w)).length} aviso(s) de borde`);
// Tipo de cada puerta por mapa, sacado de los warps del decomp ("x,y" -> tipo).
// Es la tabla que dice a qué Centro se vuelve al perder.
const doorTypes = {};
for (const e of outdoors.entries) {
  // Solo las ciudades: la tabla se usa para volver al Centro al perder.
  if (e.kind !== "town" || !e.doors?.length) continue;
  doorTypes[e.id] = {};
  for (const d of e.doors) doorTypes[e.id][`${d.x},${d.y}`] = d.type || "casa";
}

// Enlaces del juego: los del decomp para los 33 exteriores y los de siempre
// para lo que queda fuera de ellos (Rutas 21, 24 y 25, cuevas y Santuario).
const decompIds = new Set(outdoors.entries.filter(e => e.kind !== "interior").map(e => e.id));
// La casilla del enlace en el decomp a veces cae en el borde sólido del mapa
// (la fila 0 de una ciudad). Se lleva a la primera pisable a menos de tres
// casillas, hacia dentro del mapa.
// Componente pisable más grande de cada mapa: la calle principal. Un enlace
// tiene que caer en ella, no en un rincón cerrado del borde.
const calleDe = new Map();
const calle = m => {
  if (calleDe.has(m.id)) return calleDe.get(m.id);
  const comp = new Int32Array(m.w * m.h).fill(-1);
  const sizes = [];
  for (let i = 0; i < m.w * m.h; i++) {
    if (comp[i] >= 0 || m.solid[i] !== "0") continue;
    const id = sizes.length, q = [i];
    comp[i] = id;
    while (q.length) {
      const c = q.pop(), cx = c % m.w, cy = (c / m.w) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= m.w || ny >= m.h) continue;
        const j = ny * m.w + nx;
        if (comp[j] < 0 && m.solid[j] === "0") { comp[j] = id; q.push(j); }
      }
    }
    sizes.push(0);
    for (let k = 0; k < comp.length; k++) if (comp[k] === id) sizes[id]++;
  }
  const main = sizes.length ? sizes.indexOf(Math.max(...sizes)) : -1;
  calleDe.set(m.id, { comp, main });
  return calleDe.get(m.id);
};
const nearCell = (id, x, y) => {
  const m = outdoors.entries.find(e => e.id === id);
  if (!m) return { x, y };
  const { comp, main } = calle(m);
  // Hacia dentro del mapa desde el borde en el que cae la casilla.
  let ix = 0, iy = 0;
  if (y <= 2) iy = 1; else if (y >= m.h - 3) iy = -1;
  else if (x <= 2) ix = 1; else if (x >= m.w - 3) ix = -1;
  const libre = (nx, ny) => nx >= 0 && ny >= 0 && nx < m.w && ny < m.h && m.solid[ny * m.w + nx] === "0";
  for (let r = 0; r <= 12; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) + Math.abs(dy) !== r) continue;
        const nx = x + dx, ny = y + dy;
        // La casilla tiene que pisarse y llevar al interior del mapa, no a un
        // callejón de tres casillas como la punta de una calle cortada.
        if (!libre(nx, ny) || comp[ny * m.w + nx] !== main) continue;
        if (ix || iy) {
          const bx = nx + ix, by = ny + iy;
          if (libre(bx, by) && comp[by * m.w + bx] !== main) continue;
        }
        return { x: nx, y: ny };
      }
    }
  }
  return { x, y };
};
// Enlaces del decomp con bocas de distinto ancho (o desplazadas): las casillas
// que no caben enfrente se recortan en vez de pegarse al extremo de la otra
// boca. Son los mismos casos que el enlace de la Ruta 21 Sur con Canela.
const TRIM_LINKS = new Set([
  ["fuchsia", "route15"], // 4 casillas frente a 3: sobra la última de Fucsia
  ["pewter", "route3"],   // 4 y 4, pero desplazadas: sobra una en cada boca
  ["route9", "route10"]   // 2 casillas frente a 3: sobra la primera de la Ruta 10
].map(p => [...p].sort().join("|")));
// Celeste y la Ruta 4 comparten borde de tierra y agua: el enlace del decomp
// caía en el canal y se quedaba con una sola casilla de la Ruta 4. Se ancla en
// las bocas de tierra que encajan por el desplazamiento del mapa: Celeste
// x0, y=20..22 y Ruta 4 x107, y=10..12 (3 casillas en cada lado).
const LINK_FIXES = {
  "cerulean>route4": { x: 0, y: 20, tx: 107, ty: 10 },
  "route4>cerulean": { x: 107, y: 10, tx: 0, ty: 20 }
};
const kantoLinks = [
  ...outdoors.links,
  ...LINKS.filter(l => !(decompIds.has(l.from) && decompIds.has(l.to)))
].map(l => {
  const a = nearCell(l.from, l.x, l.y);
  const b = nearCell(l.to, l.tx, l.ty);
  const trim = l.trim || TRIM_LINKS.has([l.from, l.to].sort().join("|"));
  const fix = LINK_FIXES[`${l.from}>${l.to}`];
  return {
    ...l,
    x: fix?.x ?? a.x, y: fix?.y ?? a.y,
    tx: fix?.tx ?? b.x, ty: fix?.ty ?? b.y,
    ...(trim ? { trim: true } : {})
  };
});

// Interiores reales de pret/pokefirered: las puertas de los exteriores del
// decomp ya dicen a qué mapa del repositorio entran.
// Las puertas de las cuevas ya no piden una copia de una sala: Monte Luna y el
// Túnel Roca se construyen enteros en `generateCaves`, con sus escaleras.
const preDoors = Object.fromEntries(Object.entries(outdoors.doors).filter(([, v]) => !CAVE_PRETS.has(v.name)));
const firered = await generateFirered(join(ROOT, "assets", "maps", "firered"), DATA, [], [], preDoors);
maps.push(...firered.entries);


// Cuevas reales del repositorio (Monte Luna y Túnel Roca): sustituyen a las
// salas propias de un piso y traen sus plantas y escaleras del decomp.
const caves = await generateCaves(join(ROOT, "assets", "maps", "firered"), DATA);
for (const entry of caves.entries) {
  const i = maps.findIndex(m => m.id === entry.id);
  if (i >= 0) maps[i] = entry; else maps.push(entry);
}
// La puerta de la cueva deja al jugador en la primera casilla pisable por
// dentro de su boca, no encima del warp de salida: si cae sobre el warp, el
// juego tiene que apartarlo y puede hacerlo hacia un lado sin camino. Cada boca
// tiene la suya (el Túnel Roca tiene dos).
for (const m of outdoors.entries) {
  for (const d of m.doors || []) {
    const c = caves.entries.find(e => e.id === d.to);
    if (!c) continue;
    const boca = (c.caveWarps || []).find(w => w.to === m.id && w.tx === d.x && w.ty === d.y);
    if (!boca) continue;
    const water = c.layers?.find(l => l.name === "Water")?.data || null;
    const pisa = (x, y) => x >= 0 && y >= 0 && x < c.w && y < c.h && c.solid[y * c.w + x] === "0" && !(water && water[y * c.w + x] > 0);
    const antes = [[0, -1], [0, 1], [-1, 0], [1, 0]];
    const orden = boca.y > c.h / 2 ? antes : [[0, 1], [0, -1], [-1, 0], [1, 0]];
    for (const [dx, dy] of orden) {
      if (pisa(boca.x + dx, boca.y + dy)) { d.entry = { x: boca.x + dx, y: boca.y + dy }; break; }
    }
    if (!d.entry && c.entry) d.entry = { x: c.entry.x, y: c.entry.y };
  }
}
// Rutas reales del repositorio convertidas del decomp: la Ruta 21 (Route21_North
// y Route21_South) sustituye a los dos tramos dibujados a mano, y las Rutas 24
// y 25 traen el Puente Pepita con sus entrenadores.
const routes = await generateRoutes(join(ROOT, "assets", "maps", "firered"));
for (const entry of routes.entries) {
  const i = maps.findIndex(m => m.id === entry.id);
  if (i >= 0) maps[i] = entry; else maps.push(entry);
}
// Objetos del suelo de las rutas del repositorio: el decomp da la casilla y el
// objeto, y aquí se lleva a la casilla pisable más cercana del mapa Tiled sin
// cortar el camino entre sus enlaces, la misma protección que `placeItems` usa
// en las cuevas (la bola bloquea el paso hasta que se recoge).
function placeRouteSpots(def, list, decW, decH, avoid = new Set()) {
  const { w, h } = def;
  const walk = i => def.solid[i] === "0";
  const at = (x, y) => y * w + x;
  // Bocas del mapa: casillas de los enlaces que lo tocan (no se pisan).
  const links = [];
  for (const l of LINKS) {
    if (l.from === def.id) links.push([l.x, l.y]);
    if (l.to === def.id) links.push([l.tx, l.ty]);
  }
  const nodes = links.filter(([x, y]) => walk(at(x, y))).map(([x, y]) => at(x, y));
  if (!nodes.length) return [];
  const bfs = blocked => {
    const seen = new Set([nodes[0]]);
    const q = [nodes[0]];
    while (q.length) {
      const i = q.pop();
      const x = i % w, y = (i - x) / w;
      for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (seen.has(j) || blocked.has(j) || !walk(j)) continue;
        seen.add(j); q.push(j);
      }
    }
    return seen;
  };
  // `blocked` son las casillas ya cerradas (bolas y vecinos puestos antes) y
  // `taken` las que no se pueden elegir; las bocas solo están en la segunda,
  // porque hay que seguir llegando a ellas.
  const blocked = new Set(avoid);
  const taken = new Set([...nodes, ...avoid]);
  const out = [];
  for (const it of list) {
    const base = bfs(blocked);
    const tx = Math.round((it.x / Math.max(1, decW - 1)) * (w - 1));
    const ty = Math.round((it.y / Math.max(1, decH - 1)) * (h - 1));
    // Igual que en las cuevas, la bola no se pone en el borde del mapa.
    const inside = i => { const x = i % w, y = (i - x) / w; return x > 0 && y > 0 && x < w - 1 && y < h - 1; };
    const cands = [...base].filter(i => !taken.has(i) && inside(i));
    const dist = i => (i % w - tx) ** 2 + (((i - i % w) / w) - ty) ** 2;
    cands.sort((a, b) => dist(a) - dist(b) || a - b);
    let spot = null;
    for (const i of cands) {
      // La bola, y el vecino que solo habla, cierran su casilla: solo vale si
      // todas las bocas del mapa siguen siendo alcanzables.
      const after = bfs(new Set([...blocked, i]));
      if (!nodes.every(n => after.has(n))) continue;
      spot = i; break;
    }
    if (spot == null) continue;
    blocked.add(spot);
    taken.add(spot);
    out.push({ ...it, x: spot % w, y: (spot - (spot % w)) / w });
  }
  return out;
}

// Objetos de un mapa del decomp: se quedan tal cual si su casilla es pisable y
// no corta el paso entre las bocas del mapa. Las bolas de las paredes (objetos
// ocultos del original) se dejan fuera: aquí solo se recogen al pisarlas.
function placeDecompItems(def, list) {
  const { w, h } = def;
  const at = (x, y) => y * w + x;
  const walk = i => def.solid[i] === "0";
  const mouths = [];
  for (const l of kantoLinks) {
    if (l.from === def.id) mouths.push(at(l.x, l.y));
    if (l.to === def.id) mouths.push(at(l.tx, l.ty));
  }
  const nodes = mouths.filter(i => walk(i));
  if (!nodes.length) return [];
  const bfs = blocked => {
    const seen = new Set([nodes[0]]);
    const q = [nodes[0]];
    while (q.length) {
      const i = q.pop();
      const x = i % w, y = (i - x) / w;
      for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (seen.has(j) || blocked.has(j) || !walk(j)) continue;
        seen.add(j); q.push(j);
      }
    }
    return seen;
  };
  const out = [];
  const blocked = new Set();
  for (const it of list) {
    const i = at(it.x, it.y);
    if (!walk(i) || nodes.includes(i) || blocked.has(i)) continue;
    const after = bfs(new Set([...blocked, i]));
    if (!nodes.every(n => after.has(n))) continue;
    // Y el objeto tiene que quedar al lado de una casilla a la que se llegue:
    // si su celda era la única entrada del rincón, no se podría recoger.
    const touched = [[0, -1], [0, 1], [-1, 0], [1, 0]].some(([dx, dy]) => {
      const nx = it.x + dx, ny = it.y + dy;
      if (nx < 0 || ny < 0 || nx >= def.w || ny >= def.h) return false;
      return after.has(ny * def.w + nx);
    });
    if (!touched) continue;
    blocked.add(i);
    out.push({ ...it });
  }
  return out;
}

// Árboles cortables de los mapas del decomp: solo se quedan los que no cortan
// el paso. En el original algunos árboles cierran atajos hasta que se cortan;
// aquí la MO Corte existe, pero un árbol que separe dos puertas dejaría el mapa
// a medias si el jugador no la tiene todavía.
function placeDecompTrees(def, list) {
  const { w, h } = def;
  const at = (x, y) => y * w + x;
  const walk = i => def.solid[i] === "0";
  const mouths = [];
  const add = (x, y) => {
    for (const [dx, dy] of [[0, 0], [0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      if (walk(at(nx, ny))) { mouths.push(at(nx, ny)); return; }
    }
  };
  for (const l of kantoLinks) {
    if (l.from === def.id) add(l.x, l.y);
    if (l.to === def.id) add(l.tx, l.ty);
  }
  for (const d of def.doors || []) add(d.x, d.y);
  if (def.entry) add(def.entry.x, def.entry.y);
  const nodes = [...new Set(mouths)];
  if (!nodes.length) return [];
  const bfs = blocked => {
    const seen = new Set([nodes[0]]);
    const q = [nodes[0]];
    while (q.length) {
      const i = q.pop();
      const x = i % w, y = (i - x) / w;
      for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (seen.has(j) || blocked.has(j) || !walk(j)) continue;
        seen.add(j); q.push(j);
      }
    }
    return seen;
  };
  const out = [];
  // Los objetos del suelo también cierran su casilla: hay que seguir pudiendo
  // llegar a la de al lado para recogerlos.
  const items = (def.frItems || []).map(it => at(it.x, it.y));
  const blocked = new Set(items);
  const itemsOk = reach => (def.frItems || []).every(it => [[0, 1], [0, -1], [1, 0], [-1, 0]].some(([dx, dy]) => {
    const nx = it.x + dx, ny = it.y + dy;
    if (nx < 0 || ny < 0 || nx >= w || ny >= h) return false;
    return reach.has(at(nx, ny));
  }));
  for (const t of list) {
    if (!(t.x >= 0 && t.y >= 0 && t.x < w && t.y < h)) continue;
    const i = at(t.x, t.y);
    if (!walk(i) || nodes.includes(i) || blocked.has(i)) continue;
    const after = bfs(new Set([...blocked, i]));
    if (!nodes.every(n => after.has(n)) || !itemsOk(after)) continue;
    blocked.add(i);
    out.push({ x: t.x, y: t.y });
  }
  return out;
}

const routeGround = await repoRouteGroundItems();
const routeItemsLeft = [];
for (const r of routeGround) {
  const def = maps.find(m => m.id === r.id);
  if (!def) { routeItemsLeft.push(`${r.pret} (sin mapa en el juego)`); continue; }
  // Mapa del decomp: la casilla del objeto es ya la suya, no hay que llevarla
  // a la escala de un mapa Tiled.
  if (def.decomp) { def.frItems = placeDecompItems(def, r.items); continue; }
  const placed = placeRouteSpots(def, r.items, r.decW, r.decH);
  if (placed.length) def.frItems = placed;
  if (placed.length !== r.items.length) routeItemsLeft.push(`${r.pret}: ${r.items.length - placed.length} sin hueco`);
}
if (routeItemsLeft.length) console.log("Rutas sin todos sus objetos:", routeItemsLeft.join(" · "));
// Árboles cortables de las rutas Tiled: misma colocación que las bolas, y sin
// pisar los objetos ni las personas que ya están puestas ni ninguna salida
// (puertas de ruta, bocas de cueva, enlaces y entrada): un árbol sobre la
// casilla de una puerta la dejaría cerrada hasta cortarlo.
for (const r of await repoRouteTrees()) {
  const def = maps.find(m => m.id === r.id);
  if (!def || def.decomp) continue;
  const warps = [
    ...(def.doors || []),
    ...(def.caveWarps || []),
    ...(def.exits || []),
    ...(def.entry ? [def.entry] : [])
  ].filter(p => typeof p?.x === "number" && typeof p?.y === "number");
  // Tampoco en la casilla de al lado de una salida: un árbol ahí puede cerrar
  // el único acceso a una puerta.
  const nearWarps = [];
  for (const p of warps) {
    nearWarps.push(p);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = p.x + dx, ny = p.y + dy;
      if (nx >= 0 && ny >= 0 && nx < def.w && ny < def.h) nearWarps.push({ x: nx, y: ny });
    }
  }
  const avoid = new Set([
    ...(def.frItems || []), ...(def.frPeople || []), ...nearWarps
  ].map(it => it.y * def.w + it.x));
  const placed = placeRouteSpots(def, r.trees, r.decW, r.decH, avoid);
  if (placed.length) def.frTrees = placed;
}
// Personas de las rutas que no combaten (dependientes, excursionistas, vecinos):
// su celda y su frase vienen del decomp. El juego las coloca al cargar el mapa.
for (const r of await repoRouteNpcs()) {
  const def = maps.find(m => m.id === r.id);
  if (!def || def.decomp) continue;
  // Las bolas ya ocupan su casilla: nadie se pone encima. La celda del decomp se
  // lleva a la escala del mapa Tiled y, si cae en un árbol o en el agua, se
  // busca la pisable más cercana sin cortar las bocas del mapa.
  const avoid = new Set((def.frItems || []).map(it => it.y * def.w + it.x));
  const placed = placeRouteSpots(def, r.people, r.decW, r.decH, avoid);
  if (placed.length) def.frPeople = placed;
}
// Casetas de paso: la puerta de la ruta abre el mapa de la caseta (con sus dos
// salidas), no la copia del repositorio, y se aterriza en el lado de la ruta.
const gateByPret = new Map((outdoors.gates || []).map(g => [g.pretName, g]));
const gateById = new Map((outdoors.gates || []).map(g => [g.id, g]));
for (const def of maps) {
  for (const d of def.doors || []) {
    const pret = d.to?.startsWith("fr:") ? d.to.slice(3) : null;
    const gate = (pret ? gateByPret.get(pret) : null) || gateById.get(d.to) || null;
    if (!gate) continue;
    const back = (gate.outdoorWarps || []).find(w => w.to === def.id);
    d.to = gate.id;
    // Se aterriza al lado de la casilla que vuelve al mapa, no encima: una
    // llegada sobre un warp podría dispararlo otra vez.
    const warps = (gate.outdoorWarps || []).map(w => w.y * gate.w + w.x);
    const libre = (x, y) => x >= 0 && y >= 0 && x < gate.w && y < gate.h &&
      gate.solid[y * gate.w + x] === "0" && !warps.includes(y * gate.w + x);
    let entry = null;
    if (back) for (let r = 1; r <= 3 && !entry; r++) {
      for (let dy = -r; dy <= r && !entry; dy++) {
        for (let dx = -r; dx <= r && !entry; dx++) {
          if (Math.abs(dx) + Math.abs(dy) !== r) continue;
          if (libre(back.x + dx, back.y + dy)) entry = { x: back.x + dx, y: back.y + dy };
        }
      }
    }
    d.entry = entry || { ...gate.entry };
  }
}

const fireredDoors = {};
for (const [key, val] of Object.entries(firered.doors)) {
  const own = outdoors.doors[key];
  const name = own?.name || (typeof val === "string" ? val : val?.name);
  const m = firered.meta[name];
  const entry = own?.entry || m?.entry;
  if (!entry) continue;                   // interior que el repo no deja convertir
  fireredDoors[key] = { name, entry, front: own?.front || val?.front || null };
}
for (const m of maps) if (m.decomp && m.frTrees?.length) m.frTrees = placeDecompTrees(m, m.frTrees);

// NPC de un interior que cae en una zona sin salida (el muelle del Santa Ana se
// entra desde el barco, no desde la calle): se lleva a una zona que sí alcanza
// el jugador, a la casilla libre más cercana.
function placeReachableNpcs(def) {
  const list = def.frNpcs || [];
  if (!list.length) return;
  const w = def.w, h = def.h;
  const walk = i => def.solid[i] === "0";
  const comp = new Int32Array(w * h).fill(-1);
  for (let i = 0; i < w * h; i++) {
    if (comp[i] >= 0 || !walk(i)) continue;
    const id = i, q = [i];
    comp[i] = id;
    while (q.length) {
      const c = q.pop(), x = c % w, y = (c - x) / w;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (comp[j] < 0 && walk(j)) { comp[j] = id; q.push(j); }
      }
    }
  }
  // Zonas del jugador: la entrada y cada casilla de salida pisable.
  const ok = new Set();
  const addOk = (x, y) => {
    if (x == null || y == null) return;
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    if (comp[y * w + x] >= 0) ok.add(comp[y * w + x]);
  };
  if (def.entry) addOk(def.entry.x, def.entry.y);
  for (const d of def.doors || []) addOk(d.x, d.y);
  for (const wr of def.outdoorWarps || []) addOk(wr.x, wr.y);
  for (const wr of def.caveWarps || []) addOk(wr.x, wr.y);
  for (const wr of def.frWarps || []) addOk(wr.x, wr.y);
  if (!ok.size) return;
  const busy = new Set([
    ...list.map(n => n.y * w + n.x),
    ...(def.frItems || []).map(i => i.y * w + i.x),
    ...(def.frTrees || []).map(t => t.y * w + t.x),
    ...(def.doors || []).map(d => d.y * w + d.x),
    ...(def.outdoorWarps || []).map(x => x.y * w + x.x),
    ...(def.caveWarps || []).map(x => x.y * w + x.x),
    ...(def.frWarps || []).map(x => x.y * w + x.x),
    ...(def.entry ? [def.entry.y * w + def.entry.x] : [])
  ]);
  for (const n of list) {
    const here = comp[n.y * w + n.x];
    if (ok.has(here)) continue;
    let best = null, bestD = Infinity;
    for (let i = 0; i < w * h; i++) {
      if (!ok.has(comp[i]) || busy.has(i)) continue;
      const x = i % w, y = (i - x) / w;
      const d = Math.abs(x - n.x) + Math.abs(y - n.y);
      if (d < bestD) { bestD = d; best = { x, y }; }
    }
    if (!best) continue;
    busy.delete(n.y * w + n.x);
    busy.add(best.y * w + best.x);
    n.x = best.x; n.y = best.y;
  }
}
for (const m of maps) placeReachableNpcs(m);

// Ningún personaje delante de una puerta: tapa la entrada y, al salir del
// edificio, el jugador aparece encima de él. Es la misma regla que
// `frentesDePuerta` en `src/game/world.js`, pero en los datos: el que caiga en
// un frente de puerta se lleva a la casilla pisable más cercana que no tape otra
// puerta, una salida, un objeto, un cartel ni a otro personaje. La auditoría
// (`tools/audit-kanto-npcs.mjs`) falla si queda alguno.
function apartarDePuertas(def) {
  const fronts = new Set();
  for (const d of def.doors || []) {
    const f = d.front || (typeof d.y === "number" && d.y + 1 < def.h ? { x: d.x, y: d.y + 1 } : null);
    if (f && typeof f.x === "number" && typeof f.y === "number") fronts.add(f.y * def.w + f.x);
  }
  if (!fronts.size) return;
  const list = [...(def.frNpcs || []), ...(def.frPeople || [])];
  const ocupadas = new Set(list.map(n => n.y * def.w + n.x));
  const addAll = ps => { for (const p of ps || []) if (typeof p?.x === "number" && typeof p?.y === "number") ocupadas.add(p.y * def.w + p.x); };
  addAll(def.frItems); addAll(def.frSigns); addAll(def.doors); addAll(def.caveWarps);
  addAll(def.exits); addAll(def.outdoorWarps); addAll(def.entry ? [def.entry] : []);
  for (const n of list) {
    if (!fronts.has(n.y * def.w + n.x)) continue;
    let best = null;
    for (let r = 1; r <= 4 && !best; r++) {
      for (let dy = -r; dy <= r && !best; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = n.x + dx, y = n.y + dy;
        if (x < 0 || y < 0 || x >= def.w || y >= def.h) continue;
        const i = y * def.w + x;
        if (def.solid[i] !== "0" || ocupadas.has(i) || fronts.has(i)) continue;
        best = { x, y };
        break;
      }
    }
    if (!best) continue;
    ocupadas.delete(n.y * def.w + n.x);
    console.log(`Frente de puerta libre: ${def.id} ${n.name || n.kind || "npc"} (${n.x},${n.y}) → (${best.x},${best.y})`);
    n.x = best.x; n.y = best.y;
    ocupadas.add(best.y * def.w + best.x);
  }
}
for (const m of maps) apartarDePuertas(m);

const kantoSpecial = [];
for (const def of maps.filter(m => m.kind === "cave")) {
  for (const w of def.caveWarps || []) {
    const target = maps.find(m => m.id === w.to);
    if (!target || target.kind === "cave" || target.kind === "interior") continue;
    // La boca es la casilla del `warp_event` del decomp: la misma que usa el
    // mapa de fuera para entrar en la cueva. No se busca otra más cercana.
    const out = { x: w.tx, y: w.ty };
    const inn = { x: w.x, y: w.y };
    if (target.solid[out.y * target.w + out.x] !== "0") {
      console.warn(`boca fuera de camino: ${target.id} (${out.x},${out.y}) -> ${def.id}`);
    }
    if (def.solid[inn.y * def.w + inn.x] !== "0") {
      console.warn(`boca en roca: ${def.id} (${inn.x},${inn.y}) -> ${target.id}`);
    }
    kantoSpecial.push({ from: target.id, x: out.x, y: out.y, to: def.id, tx: inn.x, ty: inn.y, dir: "up" });
  }
}

// Zonas andables de cada mapa (el agua no se anda) y el grafo que las une por
// enlaces, puertas y escaleras. Un rincón no está cortado si se llega a él por
// dentro de otro mapa: la Ruta 4 cruza el Monte Luna, la Ruta 2 el Bosque Verde
// y la Ruta 23 la puerta de la Liga. Sin este grafo se avisaba de esas zonas.
// Cada boca de dentro vuelve al frente de su propia puerta. La salida se escribe
// con el mapa y la casilla, sin que el juego tenga que adivinarla. Si un interior
// tiene varias puertas a la misma calle, cada puerta se lleva una boca: no vale
// que todas salgan por el mismo sitio (pasaba en la caseta de la Ruta 16).
const puertasDeInterior = new Map();
for (const m of maps) {
  for (const d of m.doors || []) {
    if (!d.to || !d.entry) continue;
    const f = d.front || { x: d.x, y: d.y + 1 };
    if (!puertasDeInterior.has(d.to)) puertasDeInterior.set(d.to, []);
    puertasDeInterior.get(d.to).push({ town: m.id, x: d.x, y: d.y, front: f, entry: d.entry });
  }
}
const dirDeFrente = (d, f) => (f.y > d.y ? "down" : f.y < d.y ? "up" : f.x > d.x ? "right" : "left");
const ponerBoca = (w, p) => {
  w.to = p.town;
  w.tx = p.front.x;
  w.ty = p.front.y;
  w.dir = dirDeFrente(p, p.front);
};
for (const m of maps) {
  const bocas = (m.frWarps || []).filter(w => w.to === "town");
  if (!bocas.length) continue;
  const puertas = puertasDeInterior.get(m.id) || [];
  if (!puertas.length) continue;
  // Solo se reparten si todas las puertas del interior dan a la misma calle.
  const calle = puertas[0].town;
  if (puertas.some(p => p.town !== calle)) continue;
  // Una puerta puede compartir felpudo con su vecina del mismo muro. Se agrupan
  // por felpudo: cada grupo reparte sus bocas entre sus hojas.
  const grupos = new Map();
  for (const p of puertas) {
    const k = `${p.entry.x},${p.entry.y}`;
    if (!grupos.has(k)) grupos.set(k, { entry: p.entry, hojas: [], bocas: [] });
    grupos.get(k).hojas.push(p);
  }
  for (const w of bocas) {
    let mejor = null;
    for (const g of grupos.values()) {
      const d = Math.abs(w.x - g.entry.x) + Math.abs(w.y - g.entry.y);
      if (!mejor || d < mejor.d) mejor = { d, g };
    }
    mejor.g.bocas.push(w);
  }
  for (const g of grupos.values()) {
    if (!g.bocas.length) continue;
    // Las bocas se ordenan como las hojas: primero a la izquierda, y si no, arriba.
    const porX = new Set(g.hojas.map(p => p.front.x)).size > 1;
    const orden = (a, b) => (porX ? a.x - b.x : a.y - b.y) || a.y - b.y || a.x - b.x;
    g.bocas.sort(orden);
    g.hojas.sort(orden);
    // Cada hoja se lleva una boca; las que sobran van a la hoja de su altura.
    g.bocas.forEach((w, i) => ponerBoca(w, g.hojas[i % g.hojas.length]));
  }
}

// Las dos casetas del Bosque de la Ruta 2 (norte y sur) tienen todas sus
// salidas a la Ruta 2: el otro lado era el Bosque Verde, que no está. La calle
// tiene dos puertas seguidas y el pasillo dos carriles: izquierda (x=6) y
// derecha (x=7). Cada puerta entra por su carril y cada boca de abajo vuelve al
// frente de la misma puerta. La puerta de arriba no es salida: en la norte
// queda solo como entrada y en la sur se cierra porque daba al bosque.
const CASETAS_BOSQUE = new Map([
  ["fr:Route2_ViridianForest_NorthEntrance", { entradaArriba: true }],
  ["fr:Route2_ViridianForest_SouthEntrance", { entradaArriba: false }]
]);
for (const m of maps) {
  for (const [id, cfg] of CASETAS_BOSQUE) {
    const dentro = maps.find(x => x.id === id);
    if (!dentro) continue;
    let salidas = dentro.frWarps || [];
    if (!salidas.length || salidas.some(w => w.to !== m.id)) continue;
    // Puertas de la calle de la caseta, de izquierda a derecha.
    const hojas = (m.doors || []).filter(o => o.to === id && o.front)
      .sort((a, b) => a.front.x - b.front.x || a.front.y - b.front.y);
    if (hojas.length < 2) continue;
    // Dentro solo se sale por abajo: se quitan las bocas de arriba (y=1).
    salidas = salidas.filter(w => w.y !== 1);
    dentro.frWarps = salidas;
    const i6 = 1 * dentro.w + 6, i7 = 1 * dentro.w + 7;
    if (cfg.entradaArriba) {
      // La caseta norte usa la puerta de arriba como entrada: se abre el
      // segundo hueco (6,1) copiando el tile de la puerta (7,1).
      if (dentro.solid[i6] !== "0") {
        for (const l of dentro.layers || []) if (l.data) l.data[i6] = l.data[i7];
        dentro.solid = dentro.solid.slice(0, i6) + "0" + dentro.solid.slice(i6 + 1);
      }
    } else {
      // La caseta sur no tiene bosque al norte: el hueco de arriba se cierra
      // con la esquina izquierda (7) y el tramo recto (6) del tileset. A la
      // derecha ya está la esquina 14, así que el muro queda continuo.
      for (const l of dentro.layers || []) if (l.data) { l.data[i6] = 7; l.data[i7] = 6; }
      dentro.solid = dentro.solid.slice(0, i6) + "11" + dentro.solid.slice(i6 + 2);
    }
    // Cada puerta entra por su carril, una casilla dentro. La vuelta es la boca
    // de abajo del mismo carril; la extra (8,10) va con la puerta derecha.
    const carriles = [6, 7];
    hojas.forEach((hoja, i) => {
      const x = carriles[Math.min(i, carriles.length - 1)];
      hoja.entry = { x, y: cfg.entradaArriba ? 2 : 9 };
      hoja.return = { x, y: 10 };
    });
    for (const w of salidas) {
      const hoja = hojas[w.x === 6 ? 0 : 1];
      w.tx = hoja.front.x; w.ty = hoja.front.y;
      w.dir = cfg.entradaArriba ? "up" : "down";
    }
  }
}

const ZONAS = new Map();
const PORID = new Map(maps.map(m => [m.id, m]));
// La llegada de una puerta tiene que pisarse en el mapa de dentro. Un warp que
// se empuja contra un muro (la boca de las Islas Espuma) deja la llegada en el
// muro: se guarda la casilla pisable de al lado, que es donde aparece el jugador.
for (const m of maps) {
  for (const d of m.doors || []) {
    const dest = PORID.get(d.to);
    if (!dest || !d.entry) continue;
    const agua = dest.layers?.find(l => l.name === "Water")?.data || null;
    const pisa = (x, y) => x >= 0 && y >= 0 && x < dest.w && y < dest.h &&
      dest.solid[y * dest.w + x] === "0" && !(agua && agua[y * dest.w + x] > 0);
    if (pisa(d.entry.x, d.entry.y)) continue;
    let mejor = null;
    for (let r = 1; r <= 3 && !mejor; r++) {
      for (let dy = -r; dy <= r && !mejor; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          if (pisa(d.entry.x + dx, d.entry.y + dy)) { mejor = { x: d.entry.x + dx, y: d.entry.y + dy }; break; }
        }
      }
    }
    if (!mejor && dest.entry && pisa(dest.entry.x, dest.entry.y)) mejor = { x: dest.entry.x, y: dest.entry.y };
    if (mejor) d.entry = mejor;
    else delete d.entry;
  }
}
function zonasDe(m) {
  if (ZONAS.has(m.id)) return ZONAS.get(m.id);
  const w = m.w, h = m.h;
  const water = m.layers?.find(l => l.name === "Water")?.data || null;
  const anda = i => m.solid[i] === "0" && !(water && water[i] > 0);
  const comp = new Int32Array(w * h).fill(-1);
  const sizes = [];
  for (let i = 0; i < w * h; i++) {
    if (comp[i] >= 0 || !anda(i)) continue;
    const id = sizes.length, q = [i];
    comp[i] = id;
    let n = 0;
    while (q.length) {
      const c = q.pop(); n++;
      const cx = c % w, cy = (c / w) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (comp[j] < 0 && anda(j)) { comp[j] = id; q.push(j); }
      }
    }
    sizes.push(n);
  }
  const out = { comp, sizes };
  ZONAS.set(m.id, out);
  return out;
}
// Zona de una casilla. Si la casilla es sólida (una puerta, el borde del mapa)
// se usa la zona de al lado: allí se planta el jugador al salir.
function zonaDe(id, x, y) {
  const m = PORID.get(id);
  if (!m || x == null || y == null || x < 0 || y < 0 || x >= m.w || y >= m.h) return null;
  const { comp } = zonasDe(m);
  const i = y * m.w + x;
  if (comp[i] >= 0) return `${id}#${comp[i]}`;
  // Casilla sólida (una puerta, el borde del mapa o un warp que se empuja): se
  // usa la zona pisable más cercana, que es donde el juego deja al jugador.
  for (let r = 1; r <= 3; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= m.w || ny >= m.h) continue;
        const k = comp[ny * m.w + nx];
        if (k >= 0) return `${id}#${k}`;
      }
    }
  }
  return null;
}
const pasos = new Map();
const uneZonas = (a, b) => {
  if (!a || !b) return;
  if (!pasos.has(a)) pasos.set(a, new Set());
  if (!pasos.has(b)) pasos.set(b, new Set());
  pasos.get(a).add(b);
  pasos.get(b).add(a);
};
for (const l of kantoLinks) uneZonas(zonaDe(l.from, l.x, l.y), zonaDe(l.to, l.tx, l.ty));
// Puertas que abren cada interior: una casa vuelve a su frente y una caseta
// sale por la puerta de su otro lado.
const entradasA = new Map();
for (const m of maps) {
  for (const d of m.doors || []) {
    if (!d.to) continue;
    const frente = d.front || { x: d.x, y: d.y + 1 };
    if (!entradasA.has(d.to)) entradasA.set(d.to, []);
    entradasA.get(d.to).push({ town: m.id, front: frente, entry: d.entry || null });
  }
}
for (const m of maps) {
  for (const d of m.doors || []) {
    const dest = PORID.get(d.to);
    if (!dest) continue;
    const dentro = d.entry || dest.entry;
    uneZonas(zonaDe(m.id, d.x, d.y), dentro ? zonaDe(dest.id, dentro.x, dentro.y) : null);
  }
  // Salida de un interior a la calle: vuelve al frente de su puerta.
  for (const w of m.frWarps || []) {
    if (w.to !== "town") continue;
    const propias = entradasA.get(m.id) || [];
    const suya = propias.filter(p => p.entry && p.entry.x === w.x && p.entry.y === w.y);
    for (const p of suya.length ? suya : propias) {
      uneZonas(zonaDe(m.id, w.x, w.y), zonaDe(p.town, p.front.x, p.front.y));
    }
  }
  for (const w of [...(m.caveWarps || []), ...(m.outdoorWarps || [])]) {
    if (!PORID.has(w.to)) continue;
    uneZonas(zonaDe(m.id, w.x, w.y), zonaDe(w.to, w.tx, w.ty));
  }
}
// Recorrido desde la calle principal de cada pueblo y ruta: la zona que recibe
// más enlaces y, a igualdad, la más grande (lo mismo que mira la auditoría).
const alcanzable = new Set();
for (const m of maps) {
  const { comp, sizes } = zonasDe(m);
  if (!sizes.length) continue;
  const votes = new Map();
  for (const l of kantoLinks) {
    if (l.from === m.id) { const c = comp[l.y * m.w + l.x]; if (c >= 0) votes.set(c, (votes.get(c) || 0) + 1); }
    if (l.to === m.id) { const c = comp[l.ty * m.w + l.tx]; if (c >= 0) votes.set(c, (votes.get(c) || 0) + 1); }
  }
  const main = votes.size
    ? [...votes.entries()].sort((a, b) => (b[1] - a[1]) || (sizes[b[0]] - sizes[a[0]]))[0][0]
    : sizes.indexOf(Math.max(...sizes));
  alcanzable.add(`${m.id}#${main}`);
}
const colaZonas = [...alcanzable];
for (let k = 0; k < colaZonas.length; k++) {
  for (const v of pasos.get(colaZonas[k]) || []) {
    if (alcanzable.has(v)) continue;
    alcanzable.add(v);
    colaZonas.push(v);
  }
}

// Algunas puertas del decomp dan a un jardín cerrado por setos y algún enlace
// cae en un rincón sin salida a pie (el agua no se anda: hace falta Surf). Se
// abre un paso de como mucho cuatro casillas hasta la calle principal del mapa:
// setos, roca o una lengua de agua que pasa a ser un paso de tierra, copiando
// el suelo de la casilla anterior. Nunca toca la casilla de una puerta.
function abrirRincones() {
  const abiertos = [];
  // Sitios a los que no llega ni un hueco de dos setos (suelen ser puertas de
  // caseta o rincones al otro lado del agua): se avisan juntos, sin ruido.
  const sinSalida = [];
  abrirRincones.sinSalida = sinSalida;
  for (const m of maps) {
    if (!m.decomp || (m.kind !== "town" && m.kind !== "route")) continue;
    const w = m.w, h = m.h;
    const water = m.layers?.find(l => l.name === "Water")?.data || null;
    const anda = i => m.solid[i] === "0" && !(water && water[i] > 0);
    const comp = new Int32Array(w * h).fill(-1);
    const sizes = [];
    for (let i = 0; i < w * h; i++) {
      if (comp[i] >= 0 || !anda(i)) continue;
      const id = sizes.length, q = [i];
      let n = 0;
      comp[i] = id;
      while (q.length) {
        const c = q.pop(); n++;
        const cx = c % w, cy = (c / w) | 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cx + dx, ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          if (comp[j] < 0 && anda(j)) { comp[j] = id; q.push(j); }
        }
      }
      sizes.push(n);
    }
    if (sizes.length < 2) continue;
    const main = sizes.indexOf(Math.max(...sizes));
    // Masa de agua del mapa: la mayor que llega al borde. A su orilla se llega
    // nadando, así que un rincón que la toca no está cortado (la puerta este de
    // las Islas Espuma en la Ruta 20, por ejemplo).
    let mar = null;
    if (water) {
      const wc = new Int32Array(w * h).fill(-1);
      const tam = [], borde = [];
      for (let i = 0; i < w * h; i++) {
        if (wc[i] >= 0 || !(water[i] > 0)) continue;
        const id = tam.length, q = [i];
        wc[i] = id;
        let n = 0, enBorde = false;
        while (q.length) {
          const c = q.pop(); n++;
          const cx = c % w, cy = (c / w) | 0;
          if (cx === 0 || cy === 0 || cx === w - 1 || cy === h - 1) enBorde = true;
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nx = cx + dx, ny = cy + dy;
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
            const j = ny * w + nx;
            if (wc[j] < 0 && water[j] > 0) { wc[j] = id; q.push(j); }
          }
        }
        tam.push(n); borde.push(enBorde);
      }
      let mayor = -1;
      for (let i = 0; i < tam.length; i++) if (borde[i] && (mayor < 0 || tam[i] > tam[mayor])) mayor = i;
      if (mayor >= 0) mar = { wc, id: mayor };
    }
    const juntoAlMar = c0 => {
      if (!mar) return false;
      for (let i = 0; i < w * h; i++) {
        if (comp[i] !== c0) continue;
        const cx = i % w, cy = (i / w) | 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cx + dx, ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          if (water[j] > 0 && mar.wc[j] === mar.id) return true;
        }
      }
      return false;
    };
    const metas = [];
    for (const d of m.doors || []) {
      const f = d.front || (d.y + 1 < h ? { x: d.x, y: d.y + 1 } : null);
      if (f) metas.push({ x: f.x, y: f.y, que: `puerta ${d.x},${d.y}` });
    }
    for (const l of kantoLinks) {
      if (l.from === m.id) metas.push({ x: l.x, y: l.y, que: `enlace ${l.to}` });
      if (l.to === m.id) metas.push({ x: l.tx, y: l.ty, que: `enlace ${l.from}` });
    }
    for (const t of metas) {
      if (t.x < 0 || t.y < 0 || t.x >= w || t.y >= h) continue;
      const i0 = t.y * w + t.x;
      if (comp[i0] < 0 || comp[i0] === main) continue;
      const MAX = 4;
      const puertas = new Set((m.doors || []).map(d => d.y * w + d.x));
      const cost = new Int32Array(w * h).fill(-1);
      const prev = new Int32Array(w * h).fill(-1);
      const q = [i0];
      cost[i0] = 0;
      let fin = -1;
      while (q.length && fin < 0) {
        const c = q.shift();
        const cx = c % w, cy = (c / w) | 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cx + dx, ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          if (cost[j] >= 0 || puertas.has(j)) continue;
          const agua = !!water && water[j] > 0;
          const abre = m.solid[j] !== "0" || agua;
          const nc = cost[c] + (abre ? 1 : 0);
          if (nc > MAX) continue;
          cost[j] = nc;
          prev[j] = c;
          if (!abre && comp[j] === main) { fin = j; break; }
          q.push(j);
        }
      }
      // Si la zona se alcanza andando por otro mapa (la Ruta 4 por dentro del
      // Monte Luna), no es un rincón cortado y no se avisa.
      if (fin < 0) {
        if (!alcanzable.has(`${m.id}#${comp[i0]}`) && !juntoAlMar(comp[i0])) sinSalida.push(`${m.id} ${t.que} (${t.x},${t.y})`);
        continue;
      }
      const ground = m.layers?.find(l => l.name === "Ground")?.data || null;
      for (let c = fin; c !== i0 && c >= 0; c = prev[c]) {
        const agua = !!water && water[c] > 0;
        if (m.solid[c] === "0" && !agua) continue;
        const cx = c % w, cy = (c / w) | 0;
        m.solid = m.solid.slice(0, c) + "0" + m.solid.slice(c + 1);
        if (agua) {
          // Un paso de tierra sobre el agua: se dibuja con el suelo de la
          // casilla anterior y deja de contar como agua.
          water[c] = 0;
          if (ground && prev[c] >= 0) ground[c] = ground[prev[c]];
        }
        m.frTrees = (m.frTrees || []).filter(x => !(x.x === cx && x.y === cy));
        abiertos.push(`${m.id} (${cx},${cy})`);
      }
    }
  }
  return abiertos;
}
const huecos = abrirRincones();
if (huecos.length) console.warn(`Setos abiertos: ${huecos.join(" · ")}`);
if (abrirRincones.sinSalida.length) {
  console.warn(`Rincones sin salida a pie: ${abrirRincones.sinSalida.length} (${abrirRincones.sinSalida.join(" · ")})`);
}

maps.sort((a, b) => (a.kind === b.kind ? a.id.localeCompare(b.id) : a.kind === "town" ? -1 : 1));

const meta = {
  build: BUILD_ID,
  source: "https://github.com/Shipairtime/Pokemon-Kanto-Tiled-Maps",
  license: null,
  licenseNote: "El repositorio no declara licencia. Uso no comercial con crédito; ver CREDITS.md.",
  importedAt: new Date().toISOString(),
  // Rincones a los que no se llega a pie y que el conversor no pudo abrir (ver
  // `abrirRincones`). Tiene que quedar vacío: un rincón cortado deja una puerta
  // o un enlace sin salida. Los que tocan el mar no se apuntan: se llega
  // nadando. Lo vigila `tools/test-corners.mjs`.
  cutCorners: abrirRincones.sinSalida,
  tileSize: 32,
  mapCount: maps.length,
  objectLayers: 0
};
writeFileSync(join(DATA, "maps.json"), JSON.stringify({ meta, maps }, null, 1));
writeFileSync(join(DATA, "maps.js"), `// Generado por tools/build-kanto.mjs — no editar a mano.\nexport const KANTO_MAPS = ${JSON.stringify(maps)};\nexport const KANTO_META = ${JSON.stringify(meta)};\nexport const FIRERED_DOORS = ${JSON.stringify(fireredDoors)};\nexport const KANTO_LINKS = ${JSON.stringify(kantoLinks)};
export const KANTO_DOOR_TYPES = ${JSON.stringify(doorTypes)};\nexport const KANTO_SPECIAL = ${JSON.stringify(kantoSpecial)};\n`);
console.log(`Kanto: ${maps.length} mapas · repo: ${maps.filter(m => !m.interiorType && !m.file.includes("/custom/")).length} · propios: ${maps.filter(m => m.file.includes("/custom/")).length}`);
console.log(`Tilesets: ${[...new Set(maps.flatMap(m => m.tilesets.map(t => t.name)))].join(", ")}`);
for (const m of maps) console.log(` ${m.id.padEnd(9)} ${m.w}x${m.h} capas=${m.layers.length} solidos=${[...m.solid].filter(c => c === "1").length} hierba=${[...m.grass].filter(c => c === "1").length}`);
