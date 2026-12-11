// Importa los mapas de Shipairtime/Pokemon-Kanto-Tiled-Maps a assets/maps/kanto
// y genera data/kanto/maps.json con capas, tilesets y colisiones derivadas.
// Uso: node tools/build-kanto.mjs
import { readFileSync, writeFileSync, mkdirSync, cpSync, existsSync } from "node:fs";
import { join, dirname, basename, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { generateFirered, generateCaves, generateRoutes, repoRouteGroundItems, repoRouteNpcs, repoRouteTrees } from "./build-firered.mjs";
import { decodePng } from "./png-decode.mjs";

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
import { DOOR_TYPES, LINKS } from "../src/game/kanto-links.js";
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
  const ledge = new Array(w * h).fill(false);
  const propPass = new Set((PROP_PASS[id] || []).map(([x, y]) => y * w + x));
  for (const layer of layers) {
    for (let i = 0; i < w * h; i++) {
      const g = layer.data[i];
      if (!g) continue;
      if (SOLID_LAYERS.has(layer.name)) solid[i] = true;
      if (layer.name === "Objects" && isPropGid(g) && !propPass.has(i)) solid[i] = true;
      if (GRASS_LAYERS.has(layer.name)) grass[i] = true;
      if (layer.name === "Objects" && LEDGE_GIDS.has(g)) ledge[i] = true;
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
  for (let i = 0; i < w * h; i++) if (ledge[i] && solid[i]) ledge[i] = false;
  // Bordes: nunca sólidos en las celdas de salida (se abren en el cargador si hay enlace).
  maps.push({
    id, name, file: "/" + relative(ROOT, join(OUT, relative(SRC, file))).split("\\").join("/"),
    w, h, tilewidth: tw, tileheight: th, kind: id.startsWith("route") ? "route" : "town",
    zone: ZONES[id] || null, tilesets, layers, doors,
    open: OPEN_PATHS[id] || [],
    roof: roof.map(Number).join(""),
    solid: solid.map(Number).join(""),
    grass: grass.map(Number).join(""),
    ledge: ledge.map(Number).join("")
  });
}
const custom = generateCustom(OUT, DATA);
maps.push(...custom);

// Interiores reales de pret/pokefirered: cada puerta del juego apunta al mapa
// del repositorio que le corresponde (laboratorio del Prof. Oak, gimnasios,
// centros, tiendas, casas...).
const firered = await generateFirered(join(ROOT, "assets", "maps", "firered"), DATA, maps.filter(m => m.kind === "town"), maps.filter(m => m.kind === "route"));
maps.push(...firered.entries);


// Cuevas reales del repositorio (Monte Luna y Túnel Roca): sustituyen a las
// salas propias de un piso y traen sus plantas y escaleras del decomp.
const caves = await generateCaves(join(ROOT, "assets", "maps", "firered"), DATA);
for (const entry of caves.entries) {
  const i = maps.findIndex(m => m.id === entry.id);
  if (i >= 0) maps[i] = entry; else maps.push(entry);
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

const routeGround = await repoRouteGroundItems();
const routeItemsLeft = [];
for (const r of routeGround) {
  const def = maps.find(m => m.id === r.id);
  if (!def) { routeItemsLeft.push(`${r.pret} (sin mapa en el juego)`); continue; }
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
  if (!def) continue;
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
  if (!def) continue;
  // Las bolas ya ocupan su casilla: nadie se pone encima. La celda del decomp se
  // lleva a la escala del mapa Tiled y, si cae en un árbol o en el agua, se
  // busca la pisable más cercana sin cortar las bocas del mapa.
  const avoid = new Set((def.frItems || []).map(it => it.y * def.w + it.x));
  const placed = placeRouteSpots(def, r.people, r.decW, r.decH, avoid);
  if (placed.length) def.frPeople = placed;
}
const fireredDoors = {};
for (const [key, name] of Object.entries(firered.doors)) {
  const m = firered.meta[name];
  if (!m) continue;                       // interior que el repo no deja convertir
  fireredDoors[key] = { name, entry: m.entry };
}

maps.sort((a, b) => (a.kind === b.kind ? a.id.localeCompare(b.id) : a.kind === "town" ? -1 : 1));

const meta = {
  source: "https://github.com/Shipairtime/Pokemon-Kanto-Tiled-Maps",
  license: null,
  licenseNote: "El repositorio no declara licencia. Uso no comercial con crédito; ver CREDITS.md.",
  importedAt: new Date().toISOString(),
  tileSize: 32,
  mapCount: maps.length,
  objectLayers: 0
};
writeFileSync(join(DATA, "maps.json"), JSON.stringify({ meta, maps }, null, 1));
writeFileSync(join(DATA, "maps.js"), `// Generado por tools/build-kanto.mjs — no editar a mano.\nexport const KANTO_MAPS = ${JSON.stringify(maps)};\nexport const KANTO_META = ${JSON.stringify(meta)};\nexport const FIRERED_DOORS = ${JSON.stringify(fireredDoors)};\n`);
console.log(`Kanto: ${maps.length} mapas · repo: ${maps.filter(m => !m.interiorType && !m.file.includes("/custom/")).length} · propios: ${maps.filter(m => m.file.includes("/custom/")).length}`);
console.log(`Tilesets: ${[...new Set(maps.flatMap(m => m.tilesets.map(t => t.name)))].join(", ")}`);
for (const m of maps) console.log(` ${m.id.padEnd(9)} ${m.w}x${m.h} capas=${m.layers.length} solidos=${[...m.solid].filter(c => c === "1").length} hierba=${[...m.grass].filter(c => c === "1").length}`);
