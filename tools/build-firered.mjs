// Convierte los interiores de pret/pokefirered a mapas del juego.
//
// El repositorio guarda cada interior como bloques de 16 px (map.bin: id de
// metatil + colisión + elevación) más los tilesets GBA (metatiles.bin con 8
// entradas de 16 bits por metatil: 4 de la capa inferior y 4 de la superior,
// con giro horizontal/vertical y número de paleta). Aquí se compone cada
// metatil en 16x16, se escala x2 (32 px, como el resto del juego) y se emite
// una hoja PNG por mapa con los metatiles usados, más la entrada de datos que
// consume `src/game/kanto.js`.
//
// Las descargas se cachean en tools/.firered/cache.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";
import { decodePng } from "./png-decode.mjs";
import { CAVE_TRAINER_ES } from "./cave-trainers-es.js";
import { NPC_ES } from "./firered-npcs-es.js";
import { ROUTE_TRAINER_ES } from "./route-trainers-es.js";
import { GYM_PUZZLES } from "../src/game/gym-puzzles.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const CACHE = join(HERE, ".firered", "cache");
const warnings = [];
const RAW = "https://raw.githubusercontent.com/pret/pokefirered/master/";
const SCALE = 2;          // bloque GBA de 16 px -> 32 px del juego
const BLOCK = 16 * SCALE; // lado del bloque final
const PRIMARY_METATILES = 640; // metatiles del tileset primario en FRLG

// Gimnasio de Verde: las flechas del suelo empujan al jugador en su dirección y
// las casillas amarillas con cuadraditos frenan el empujón. El tileset del
// gimnasio (viridian_gym) trae las cuatro flechas como metatiles sueltos, así
// que se identifican por id; los demás mapas no usan esta tabla.
const SPIN_TILESET = "viridian_gym";
const SPIN_ARROWS = new Map([
  [649, "left"], [650, "right"], [651, "down"], [652, "up"],
  [699, "right"], [700, "right"]
]);
const SPIN_STOPS = new Set([653, 698, 702]);

mkdirSync(CACHE, { recursive: true });

// --------------------------------- Red ---------------------------------
const bufCache = new Map();
async function get(rel) {
  if (bufCache.has(rel)) return bufCache.get(rel);
  const file = join(CACHE, rel.replace(/[\\/]+/g, "__"));
  let buf;
  if (existsSync(file)) buf = readFileSync(file);
  else {
    const res = await fetch(RAW + rel);
    if (!res.ok) throw new Error(`${res.status} ${rel}`);
    buf = Buffer.from(await res.arrayBuffer());
    writeFileSync(file, buf);
  }
  bufCache.set(rel, buf);
  return buf;
}
const getJson = async rel => JSON.parse((await get(rel)).toString("utf8"));
const getText = async rel => {
  try { return (await get(rel)).toString("utf8"); } catch { return ""; }
};

// ------------------------------ Textos ----------------------------------
// Los mapas del decomp guardan el guion en scripts.inc y las frases en
// text.inc. Cada frase son líneas .string "..." con \n (salto), \p (página
// nueva) y \l (salto con espera), además de códigos de control entre llaves.
function parseInc(src) {
  const labels = new Map();
  let cur = null;
  for (const line of src.split(/\r?\n/)) {
    const head = /^([A-Za-z0-9_]+)::\s*$/.exec(line);
    if (head) { cur = { name: head[1], lines: [], strings: [] }; labels.set(head[1], cur); continue; }
    if (!cur) continue;
    const str = /^\s*\.string\s+"((?:[^"\\]|\\.)*)"\s*$/.exec(line);
    if (str) { cur.strings.push(str[1]); continue; }
    cur.lines.push(line);
  }
  return labels;
}

// Una frase del decomp -> páginas del diálogo del juego (una por \p).
function frPages(raw) {
  if (!raw) return [];
  const text = raw
    .replace(/\{PLAYER\}/g, "\u0001")
    .replace(/\{RIVAL\}/g, "\u0002")
    .replace(/\\x[0-9A-Fa-f]{2}/g, "")
    .replace(/\\c/g, "")
    .replace(/\\p/g, "\n\n")
    .replace(/\\l/g, "\n")
    .replace(/\\n/g, "\n")
    .replace(/\{[^}]*\}/g, "")
    .replace(/\$/g, "")
    .replace(/POK[éÉ]MON/gi, "Pokémon")
    .replace(/POK[éÉ]/gi, "Poké")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .replace(/\u0001/g, "{PLAYER}")
    .replace(/\u0002/g, "{RIVAL}");
  if (!text) return [];
  return text.split(/\n\n+/).map(p => p.trim()).filter(Boolean);
}

// Frases que dice un object_event: las de su propio script y, si termina en un
// goto (ramas como la del Gym Guy), las de la primera rama.
function scriptSpeech(labels, start) {
  const out = { intro: [], defeat: [], trainer: null, before: [], after: [], say: [] };
  const seen = new Set();
  // Recorre un bloque; las ramas (goto/call) solo se siguen si el bloque no
  // tiene frase propia, para no quedarse con la rama de después de ganar.
  const scan = (name, depth) => {
    if (!name || seen.has(name) || depth > 3) return;
    seen.add(name);
    const blk = labels.get(name);
    if (!blk) return;
    let found = false;
    const branches = [];
    for (const raw of blk.lines) {
      const t = raw.trim();
      if (!t || t.startsWith("@") || t.startsWith(".")) continue;
      let       m = /^msgbox\s+([A-Za-z0-9_]+)/.exec(t);
      if (m) { (out.trainer ? out.after : out.before).push(m[1]); found = true; continue; }
      // `message` es el msgbox de los guiones con menú (el dependiente de las
      // fichas del Casino, por ejemplo): su frase va en una caja aparte.
      m = /^message\s+([A-Za-z0-9_]+)/.exec(t);
      if (m) { out.say.push(m[1]); found = true; continue; }
      m = /^trainerbattle_(?:single|double|no_intro)\s+([A-Za-z0-9_]+)(?:\s*,\s*([A-Za-z0-9_]+))?(?:\s*,\s*([A-Za-z0-9_]+))?/.exec(t);
      if (m) {
        out.trainer = out.trainer || m[1];
        if (m[2] && m[2] !== "NO_INTRO") out.intro.push(m[2]);
        if (m[3]) out.defeat.push(m[3]);
        found = true;
        continue;
      }
      m = /^(?:goto|call)(?:_if_[a-z]+)?\s+(.+)$/.exec(t);
      if (m) {
        const arg = m[1].split(",").pop().trim();
        if (/^[A-Za-z0-9_]+$/.test(arg)) branches.push(arg);
      }
    }
    if (!found) for (const b of branches) scan(b, depth + 1);
  };
  scan(start, 0);
  return out;
}

// Carteles del repositorio: los `bg_events` de tipo `sign` no son objetos ni
// personas, son texto fijo que se lee al mirarlos de frente (`player_facing_dir`
// casi siempre es ANY). Su guion (`Mapa_EventScript_FloorSign`) enseña la frase
// con `msgbox` y esa frase está en el `text.inc` del mapa, así que se leen con
// el mismo recorrido que las de los NPC y se guardan con sus páginas.
async function interiorSigns(pretName, bgEvents) {
  // Los `bg_events` de los cubos de basura de Carmín y de las placas del
  // cuestionario de Canela también son de tipo `sign`, pero no son carteles: son
  // los interruptores del enigma que cierra el paso al líder. Si se convirtieran
  // en cartel, hablarles leería su texto y el enigma no se dispararía nunca, así
  // que se dejan libres para `puzzleNode` (`src/game/gym-puzzles.js`).
  const puzzle = GYM_PUZZLES[pretName];
  const puzzleCells = new Set();
  for (const n of puzzle?.cans || puzzle?.plaques || []) puzzleCells.add(`${n.x},${n.y}`);
  const signs = (bgEvents || []).filter(e => e.type === "sign" && e.script && !puzzleCells.has(`${e.x},${e.y}`));
  if (!signs.length) return [];
  const [scripts, texts] = await Promise.all([
    getText(`data/maps/${pretName}/scripts.inc`),
    getText(`data/maps/${pretName}/text.inc`)
  ]);
  if (!scripts) return [];
  const labels = parseInc(scripts);
  const textLabels = texts ? parseInc(texts) : new Map();
  const out = [];
  for (const s of signs) {
    const sp = scriptSpeech(labels, s.script);
    const pages = [];
    for (const label of sp.before) {
      const raw = textLabels.get(label)?.strings.join("") || "";
      pages.push(...frPages(raw));
    }
    if (!pages.length) {
      warnings.push(`${pretName}: cartel ${s.script} sin texto`);
      continue;
    }
    // Las tragamonedas del Casino se marcan para que el juego ofrezca jugar;
    // las averiadas, reservadas y las que tienen llaves detrás se leen y ya.
    const slot = /_EventScript_SlotMachine\d+$/.test(s.script) ? "play" : null;
    out.push({ x: s.x, y: s.y, text: pages, ...(slot ? { slot } : {}) });
  }
  return out;
}

// Diálogos de la mesa de cambio de fichas del Casino: el guion del dependiente
// es un menú ("message" + multichoice), así que sus frases no cuelgan de un
// `msgbox` del NPC y se leen aquí por su etiqueta del `text.inc`.
async function casinoCoinTexts(pretName) {
  const src = await getText(`data/maps/${pretName}/text.inc`);
  if (!src) return null;
  const labels = parseInc(src);
  const page = name => enEspanol(frPages(labels.get(`CeladonCity_GameCorner_Text_${name}`)?.strings.join("") || ""));
  const out = {
    welcome: page("WelcomeBuySomeCoins"),
    here: page("HereAreYourCoins"),
    full: page("CoinCaseIsFull"),
    poor: page("CantAffordCoins"),
    noCase: page("SorryDontHaveCoinCase"),
    needCase: page("CoinCaseIsRequired"),
    coins10: page("Received10CoinsFromMan"),
    coins10Full: page("DontNeedMyCoins"),
    winsComeAndGo: page("WinsComeAndGo")
  };
  return out.welcome.length ? out : null;
}

// Menú del ascensor del Centro Comercial: el decomp enseña una línea por planta
// (`CeladonCity_DepartmentStore_1F_Text_FloorDescriptions`), que aquí se usa como
// etiqueta de cada planta al elegir adónde ir.
let deptFloorsCache = null;
async function deptStoreFloorLabels() {
  if (deptFloorsCache) return deptFloorsCache;
  deptFloorsCache = new Map();
  const src = await getText("data/maps/CeladonCity_DepartmentStore_1F/text.inc");
  if (!src) return deptFloorsCache;
  const label = parseInc(src).get("CeladonCity_DepartmentStore_1F_Text_FloorDescriptions");
  const ingles = frPages(label?.strings.join("") || "");
  const espanol = enEspanol(ingles);
  ingles.forEach((p, i) => {
    const m = /^(\d+F|ROOFTOP)/.exec(p);
    if (m) deptFloorsCache.set(m[1] === "ROOFTOP" ? "Roof" : m[1], espanol[i]);
  });
  return deptFloorsCache;
}

// Nombres reales de los entrenadores ("LIAM" en src/data/trainers.h).
let trainerTable = null;
async function trainerNames() {
  if (trainerTable) return trainerTable;
  trainerTable = new Map();
  const src = await getText("src/data/trainers.h");
  const re = /\[(TRAINER_[A-Z0-9_]+)\]\s*=\s*\{([\s\S]*?)\n\s{0,8}\},/g;
  let m;
  while ((m = re.exec(src))) {
    const nm = /\.trainerName\s*=\s*_\("([^"]*)"\)/.exec(m[2]);
    if (nm && nm[1]) trainerTable.set(m[1], nm[1]);
  }
  return trainerTable;
}
const humanName = s => s.toLowerCase().replace(/(^|[\s\-'])([a-z])/g, (m, a, b) => a + b.toUpperCase());
// Nombres de oficio que el decomp deja en inglés. Los nombres propios
// (BILL, MR. FUJI, DAISY…) y los de los Pokémon se quedan como están.
const NPC_NAME_ES = {
  Man: "Hombre",
  Mom: "Mamá",
  Warden: "Alcaide",
  Grunt: "Recluta",
  Speary: "Pico"
};
const nombreNpc = n => NPC_NAME_ES[n] || n;

// Muchas frases del decomp empiezan por el nombre de quien habla ("BILL: ...",
// "MR. FUJI: ..."): se usa como nombre del NPC y se quita de la frase.
function takeSpeaker(pages) {
  if (!pages.length) return { pages, name: null };
  const m = /^([A-Z][A-Z0-9 .'\-]{1,20}):\s+/.exec(pages[0]);
  if (!m) return { pages, name: null };
  const first = pages[0].slice(m[0].length).trim();
  const rest = first ? [first, ...pages.slice(1)] : pages.slice(1);
  return { pages: rest, name: nombreNpc(humanName(m[1].trim())) };
}

// Cuelga de cada object_event su texto real: la frase al hablar y, en los
// entrenadores, la presentación y la frase tras el combate.
const textsByMap = new Map();
async function mapTexts(pretName) {
  if (!textsByMap.has(pretName)) {
    const [scripts, texts] = await Promise.all([
      getText(`data/maps/${pretName}/scripts.inc`),
      getText(`data/maps/${pretName}/text.inc`)
    ]);
    textsByMap.set(pretName, {
      scripts: scripts ? parseInc(scripts) : new Map(),
      texts: texts ? parseInc(texts) : new Map()
    });
  }
  return textsByMap.get(pretName);
}

async function attachTexts(pretName, objects) {
  if (!objects.length) return;
  const { scripts, texts } = await mapTexts(pretName);
  if (!scripts.size && !texts.size) return;
  const names = await trainerNames();
  const pages = label => frPages(label ? (texts.get(label)?.strings.join("") || "") : "");
  for (const o of objects) {
    if (!/^[A-Za-z0-9_]+$/.test(o.script)) continue;
    const sp = scriptSpeech(scripts, o.script);
    const isTrainer = /TRAINER_TYPE_(?!NONE)/.test(o.trainer);
    if (isTrainer) {
      const intro = pages(sp.intro[0]);
      const after = pages(sp.after[0]);
      const post = after.length ? after : pages(sp.defeat[0]);
      const introSpoken = takeSpeaker(intro);
      const postSpoken = takeSpeaker(post);
      if (introSpoken.pages.length) o.intro = introSpoken.pages;
      if (postSpoken.pages.length) o.post = postSpoken.pages;
      // Id del entrenador del decomp (`TRAINER_...`): de ahí salen su equipo y
      // su traducción.
      if (sp.trainer) o.trainerId = sp.trainer;
      const nm = sp.trainer && names.get(sp.trainer);
      if (nm) o.name = humanName(nm);
      else if (introSpoken.name) o.name = introSpoken.name;
      else if (postSpoken.name) o.name = postSpoken.name;
    } else {
      const own = pages(sp.before[0] || sp.say[0]);
      const spoken = takeSpeaker(own.length ? own : pages(sp.after[0]));
      if (spoken.name && !o.name) o.name = spoken.name;
      if (spoken.pages.length) o.text = spoken.pages;
    }
  }
}

// --------------------------------- PNG ---------------------------------
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function encodePng(w, h, rgba) {
  const stride = w * 4;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))
  ]);
}
// PNG indexado de pret -> valores de índice (0..15), sin pasar por colores.
function decodeIndexed(buf) {
  const png = decodePng(buf);
  const plte = png.palette;
  const lut = new Map();
  for (let i = 0; i * 3 < plte.length; i++) lut.set(plte[i * 3] * 65536 + plte[i * 3 + 1] * 256 + plte[i * 3 + 2], i);
  const data = new Uint8Array(png.width * png.height);
  for (let i = 0; i < data.length; i++) {
    const key = png.rgba[i * 4] * 65536 + png.rgba[i * 4 + 1] * 256 + png.rgba[i * 4 + 2];
    data[i] = lut.get(key) ?? 0;
  }
  return { w: png.width, h: png.height, data, palette: plte };
}
function parsePal(text) {
  const lines = text.split(/\r?\n/).filter(l => l.trim());
  const n = parseInt(lines[2], 10) || 16;
  const pal = new Uint8Array(16 * 4);
  for (let i = 0; i < n; i++) {
    const [r, g, b] = lines[3 + i].trim().split(/\s+/).map(Number);
    pal[i * 4] = r; pal[i * 4 + 1] = g; pal[i * 4 + 2] = b; pal[i * 4 + 3] = 255;
  }
  return pal;
}

// ------------------------------ Tilesets -------------------------------
const tileCache = new Map();
// Tilesets del decomp que no traen sus propios gráficos y los toman de otro
// (`tiles` y `palettes` en src/data/tilesets/headers.h: gTileset_SilphCo usa
// los de Condominiums). Sin esto, ni Silph S.A. ni el escondite Rocket ni el
// ascensor del centro comercial se podían convertir (404 en tiles.png).
const TILESET_GFX_ALIAS = { silph_co: "condominiums" };
// Tiles del tileset primario General que el juego sustituye en cada momento
// por un cuadro de animación (`src/tileset_anims.c`, QueueAnimTiles_General_*):
// el agua y sus bordes, la arena mojada y la flor. En `tiles.png` son dibujos
// de relleno grises, y el color sale de la paleta 6 del tileset secundario, que
// en PalletTown y CeladonCity es toda cero (y en ViridianCity e IndigoPlateau
// no existe). Por eso el agua salía negra o sin pintar. Aquí se carga el
// cuadro 0 de cada animación con su propia paleta.
const GENERAL_ANIMS = [
  { from: 416, count: 48, dir: "water_current_landwatersedge" },
  { from: 464, count: 18, dir: "sandwatersedge" },
  { from: 508, count: 4, dir: "flower" }
];
async function tileset(kind, dir) {
  const key = kind + "/" + dir;
  if (tileCache.has(key)) return tileCache.get(key);
  const base = `data/tilesets/${kind}/${dir}/`;
  const gfxBase = `data/tilesets/${kind}/${TILESET_GFX_ALIAS[dir] || dir}/`;
  const ts = {
    base,
    gfxBase,
    meta: await get(base + "metatiles.bin"),
    attrs: await get(base + "metatile_attributes.bin"),
    tiles: decodeIndexed(await get(gfxBase + "tiles.png")),
    pals: new Map(),
    anim: new Map()
  };
  if (kind === "primary" && dir === "general") {
    for (const a of GENERAL_ANIMS) {
      const frame = decodeIndexed(await get(`${base}anim/${a.dir}/0.png`));
      // Paleta del cuadro (el PNG trae los 16 colores en su PLTE).
      const pal = new Uint8Array(16 * 4);
      for (let i = 0; i < 16 && i * 3 + 2 < frame.palette.length; i++) {
        pal[i * 4] = frame.palette[i * 3]; pal[i * 4 + 1] = frame.palette[i * 3 + 1];
        pal[i * 4 + 2] = frame.palette[i * 3 + 2]; pal[i * 4 + 3] = 255;
      }
      for (let k = 0; k < a.count; k++) ts.anim.set(a.from + k, { frame, local: k, pal });
    }
  }
  tileCache.set(key, ts);
  return ts;
}
async function palette(ts, i) {
  if (ts.pals.has(i)) return ts.pals.get(i);
  let pal = null;
  try { pal = parsePal((await get(`${ts.gfxBase}palettes/${String(i).padStart(2, "0")}.pal`)).toString("utf8")); } catch { pal = null; }
  ts.pals.set(i, pal);
  return pal;
}

// Compone un metatil en un búfer 16x16 RGBA (sin escalar).
// El índice de tile es global al par de tilesets: 0..PRIMARY_TILES-1 son del
// primario y el resto del secundario. La paleta se elige por ranura: las 6
// primeras son del tileset primario y de la 6 en adelante del secundario.
function paintMetatile(dst, pTs, sTs, ts, id, primaryTiles, layer = "both") {
  const off = id * 16;
  if (off + 16 > ts.meta.length) return;
  const fromJ = layer === "upper" ? 4 : 0;
  const toJ = layer === "lower" ? 4 : 8;
  for (let j = fromJ; j < toJ; j++) {
    const v = ts.meta.readUInt16LE(off + j * 2);
    const tile = v & 0x3ff, hf = v & 0x400 ? 1 : 0, vf = v & 0x800 ? 1 : 0, p = (v >> 12) & 0xf;
    // Los tiles animados del primario se pintan con el cuadro de animación.
    const anim = tile < primaryTiles ? pTs.anim.get(tile) : null;
    const sheet = anim ? anim.frame : tile < primaryTiles ? pTs.tiles : sTs.tiles;
    const local = anim ? anim.local : tile < primaryTiles ? tile : tile - primaryTiles;
    if (local * 8 >= sheet.w * sheet.h / 8 * 8) continue;
    let pal = p < 6 ? pTs.pals.get(p) : sTs.pals.get(p);
    // Paleta del tileset que no sirve para el agua: sin ella, entera a cero
    // (pallet_town, celadon_city) o casi toda a cero (cerulean_cave tiene un
    // solo color). En ese caso se usa la del cuadro de animación.
    if (anim) {
      const negros = pal ? Array.from({ length: pal.length / 4 }, (_, i) =>
        !pal[i * 4] && !pal[i * 4 + 1] && !pal[i * 4 + 2] ? 1 : 0).reduce((a, b) => a + b, 0) : 16;
      if (negros >= 4) pal = anim.pal;
    }
    if (!pal) continue;
    const cols = sheet.w / 8;
    const dx = (j % 2) * 8, dy = (Math.floor(j / 2) % 2) * 8;
    for (let py = 0; py < 8; py++) for (let px = 0; px < 8; px++) {
      const sx = (local % cols) * 8 + (hf ? 7 - px : px);
      const sy = Math.floor(local / cols) * 8 + (vf ? 7 - py : py);
      if (sx >= sheet.w || sy >= sheet.h) continue;
      const pix = sheet.data[sy * sheet.w + sx];
      if (!pix) continue;
      const di = ((dy + py) * 16 + (dx + px)) * 4;
      dst[di] = pal[pix * 4]; dst[di + 1] = pal[pix * 4 + 1]; dst[di + 2] = pal[pix * 4 + 2]; dst[di + 3] = 255;
    }
  }
}

// ------------------------------- Layouts -------------------------------
let layoutsTable = null;
async function layouts() {
  if (!layoutsTable) layoutsTable = (await getJson("data/layouts/layouts.json")).layouts.filter(l => l && l.id);
  return layoutsTable;
}
let treePathsCache = null;
// Listado de ficheros del repositorio (cacheado en tools/.firered/tree.json).
async function treePaths() {
  if (treePathsCache) return treePathsCache;
  const local = join(HERE, ".firered", "tree.json");
  if (existsSync(local)) treePathsCache = JSON.parse(readFileSync(local, "utf8")).tree.map(x => x.path);
  else {
    const res = await fetch("https://api.github.com/repos/pret/pokefirered/git/trees/master?recursive=1");
    if (!res.ok) throw new Error(`tree ${res.status}`);
    treePathsCache = (await res.json()).tree.map(x => x.path);
  }
  return treePathsCache;
}

let tree = null;
async function tilesetDirs() {
  if (tree) return tree;
  const paths = await treePaths();
  tree = new Map();
  for (const p of paths) {
    const m = /^data\/tilesets\/(primary|secondary)\/([^/]+)\/metatiles\.bin$/.exec(p);
    if (m) tree.set(m[2].replace(/[^a-z0-9]/gi, "").toLowerCase(), { kind: m[1], dir: m[2] });
  }
  return tree;
}

// ------------------------------- Mapas ---------------------------------
// Los ascensores y las plantas del Escondite Rocket no tienen puerta propia a
// la calle, así que el tipo por nombre los dejaba en «Casa».
// Nombres propios de interiores que el tipo genérico dejaría en «Casa».
// Las casas sin nombre del decomp (CeruleanCity_House3, etc.) siguen en «Casa».
const INTERIOR_NAMES = new Map(Object.entries({
  CeladonCity_Condominiums_1F: "Condominios de Azulona",
  CeladonCity_Condominiums_2F: "Condominios de Azulona",
  CeladonCity_Hotel: "Hotel de Azulona",
  CeladonCity_Restaurant: "Restaurante de Azulona",
  CeruleanCave_1F: "Cueva Celeste",
  DiglettsCave_NorthEntrance: "Cueva Diglett",
  DiglettsCave_SouthEntrance: "Cueva Diglett",
  FuchsiaCity_SafariZone_Entrance: "Zona Safari",
  FuchsiaCity_SafariZone_Office: "Oficina de la Zona Safari",
  FuchsiaCity_WardensHouse: "Casa del Alcaide",
  LavenderTown_VolunteerPokemonHouse: "Casa de Voluntarios",
  PewterCity_Museum_2F: "Museo de Ciencias",
  PokemonMansion_1F: "Mansión Pokémon",
  PokemonMansion_2F: "Mansión Pokémon",
  PowerPlant: "Central Eléctrica",
  Route11_EastEntrance_1F: "Caseta de la Ruta 11",
  Route12_FishingHouse: "Casa de Pesca",
  Route12_NorthEntrance_1F: "Caseta de la Ruta 12",
  Route15_WestEntrance_1F: "Caseta de la Ruta 15",
  Route16_House: "Casa de la Ruta 16",
  Route16_NorthEntrance_1F: "Caseta de la Ruta 16",
  Route18_EastEntrance_1F: "Caseta de la Ruta 18",
  Route2_EastBuilding: "Edificio Este de la Ruta 2",
  Route2_House: "Casa de la Ruta 2",
  Route2_ViridianForest_NorthEntrance: "Caseta Norte del Bosque",
  Route2_ViridianForest_SouthEntrance: "Caseta Sur del Bosque",
  Route22_NorthEntrance: "Caseta de la Ruta 22",
  Route5_PokemonDayCare: "Guardería Pokémon",
  Route5_SouthEntrance: "Caseta de la Ruta 5",
  Route6_NorthEntrance: "Caseta de la Ruta 6",
  Route7_EastEntrance: "Caseta de la Ruta 7",
  Route8_WestEntrance: "Caseta de la Ruta 8",
  SaffronCity_CopycatsHouse_1F: "Casa de Copiona",
  SaffronCity_CopycatsHouse_2F: "Casa de Copiona",
  SaffronCity_MrPsychicsHouse: "Casa del Sr. Místico",
  SeafoamIslands_1F: "Islas Espuma",
  SSAnne_Exterior: "S.S. Anne",
  UndergroundPath_EastEntrance: "Paso Subterráneo",
  UndergroundPath_NorthEntrance: "Paso Subterráneo",
  UndergroundPath_SouthEntrance: "Paso Subterráneo",
  UndergroundPath_WestEntrance: "Paso Subterráneo"
}));
function mapName(pretName, type) {
  if (/_Elevator$/.test(pretName)) return "Ascensor";
  if (/^SilphCo_\d+F$/.test(pretName)) return "Silph S.A.";
  if (/^RocketHideout_B\d+F$/.test(pretName)) return "Escondite Rocket";
  if (/PokemonTrainerFanClub|PokemonFanClub/.test(pretName)) return "Club de Fans";
  if (/^ViridianCity_School$/.test(pretName)) return "Escuela";
  if (/^VictoryRoad_\d+F$/.test(pretName)) return "Calle Victoria";
  const own = INTERIOR_NAMES.get(pretName);
  if (own) return own;
  return labelFor(type);
}

// Orden de las plantas de un ascensor: los pisos por número y, tras ellos, los
// sótanos del más cercano a la calle al más profundo (B1F, B2F, B4F), que es el
// orden en el que se recorren. Lo que no sea una planta, al final.
function floorRank(label) {
  const basement = /^B(\d+)F$/.exec(label);
  if (basement) return 100 + parseInt(basement[1], 10);
  const n = parseInt(label, 10);
  return Number.isFinite(n) ? n : 99;
}

function labelFor(type) {
  return {
    centro: "Centro Pokémon", tienda: "Tienda Pokémon", gimnasio: "Gimnasio Pokémon",
    laboratorio: "Laboratorio Pokémon", torre: "Torre Pokémon", casa: "Casa", liga: "Sala de la Liga",
    museo: "Museo de Ciencias", casino: "Casino", dojo: "Dojo Karate", silph: "Silph S.A.",
    bici: "Tienda de Bicis"
  }[type] || "Interior";
}

// --------------------- Nombres y constantes del decomp -------------------
// map.json guarda los destinos como constantes (`MAP_PALLET_TOWN`); aquí se
// traducen al nombre de carpeta del mapa para poder encadenarlos.
function constOf(name) {
  return "MAP_" + name
    .replace(/(?<=[a-z])([A-Z])/g, "_$1")
    .replace(/(?<=[A-Za-z])([0-9])/g, "_$1")
    .toUpperCase();
}
let mapTable = null;
async function mapNames() {
  if (mapTable) return mapTable;
  const local = join(HERE, ".firered", "maps.txt");
  let names;
  if (existsSync(local)) names = readFileSync(local, "utf8").split(/\r?\n/).filter(Boolean);
  else {
    names = (await treePaths()).map(p => /^data\/maps\/([^/]+)\/map\.json$/.exec(p)?.[1]).filter(Boolean);
    writeFileSync(local, names.join("\n"));
  }
  const exact = new Map(), loose = new Map();
  for (const n of names) {
    exact.set(constOf(n), n);
    loose.set(n.replace(/_/g, "").toLowerCase(), n);
  }
  mapTable = { exact, loose };
  return mapTable;
}
function resolveMapName(table, constant) {
  if (!constant) return null;
  if (table.exact.has(constant)) return table.exact.get(constant);
  const clean = constant.replace(/^MAP_/, "");
  return table.loose.get(clean.replace(/_/g, "").toLowerCase()) || null;
}

// Tipo de interior a partir del nombre del mapa (para la etiqueta y los NPC).
function typeOfName(name) {
  if (/PokemonCenter/.test(name)) return "centro";
  if (/_Gym$/.test(name)) return "gimnasio";
  if (/_Mart$/.test(name) || /DepartmentStore/.test(name)) return "tienda";
  if (/_Lab|ProfessorOaksLab/.test(name)) return "laboratorio";
  if (/PokemonTower/.test(name)) return "torre";
  if (/^(PokemonLeague_|.*HallOfFame$)/.test(name)) return "liga";
  return "casa";
}

// Salas que no forman parte del edificio en un juego de un jugador: los salones
// de enlace (Union Room / Trade Center) no tienen salida propia al mapa, así que
// se quedan fuera para no dejar al jugador encerrado.
const LINK_ROOMS = /^(UnionRoom|TradeCenter|CableClub|BattleColosseum)/;

// El ascensor del centro comercial no se puede convertir (el decomp no trae el
// tiles.png de gTileset_SilphCo), pero sus casillas sí: cada planta que lleva al
// ascensor se enlaza con un selector de planta en el juego.
const ELEVATOR = /_Elevator$/;

// Un destino es interior si su layout usa el tileset de edificios.
const interiorFlag = new Map();
async function isInteriorMap(name) {
  if (interiorFlag.has(name)) return interiorFlag.get(name);
  let ok = false;
  try {
    const mj = await getJson(`data/maps/${name}/map.json`);
    const l = (await layouts()).find(x => x.id === mj.layout);
    ok = !!l && l.primary_tileset === "gTileset_Building";
  } catch { ok = false; }
  interiorFlag.set(name, ok);
  return ok;
}

// Genera un interior a partir del nombre de mapa del repositorio.
// `interiorNames` son los mapas del repositorio que también se convierten: un
// warp hacia uno de ellos es una escalera o una puerta interior, no la calle.
// Casillas que el mapa del repositorio exporta tapiadas y en el juego no lo
// están. Cada entrada dice la casilla que se abre y con qué arte se dibuja el
// hueco: `[x, y]` copia el suelo de esa vecina (un paso abierto sin más) y
// "p:123"/"s:123" piden un metatil concreto del tileset primario o secundario,
// que es como se remata el vano con una puerta o una alfombra. Hoy solo el
// Museo de Plateado: su ala derecha (los dos fósiles, el científico del ÁMBAR y
// su compañero) queda detrás del tabique dorado que separa las dos salas, sin
// comunicación con la entrada ni con su puerta de la calle.
const OPEN_CELLS = {
  PewterCity_Museum_1F: [[15, 4, "s:33"]],
  // Ruta 4: el mapa del decomp tiene dos tramos de tierra separados por la
  // roca (el de Celeste, x107, y el del Centro, la cueva y la Ruta 3, x0..21).
  // Se abre un pasillo de tierra de dos casillas de alto entre los dos para
  // que se pueda ir andando de un extremo al otro sin rodear por la cueva.
  // La última casilla de cada fila copia el borde beige→hierba de (39,6), que
  // ya usa el mapa: así el camino desemboca en la hierba con su onda y no con
  // un corte recto.
  Route4: [
    ...Array.from({ length: 7 }, (_, k) => [22 + k, 10, [21, 10]]),
    ...Array.from({ length: 7 }, (_, k) => [22 + k, 11, [21, 11]]),
    [29, 10, [39, 6]],
    [29, 11, [39, 6]]
  ]
};

async function buildInterior(pretName, type, outDir, interiorNames) {
  const mj = await getJson(`data/maps/${pretName}/map.json`);
  const layout = (await layouts()).find(l => l.id === mj.layout);
  if (!layout) throw new Error(`layout ${mj.layout} no encontrado para ${pretName}`);
  const w = layout.width, h = layout.height;
  const bin = await get(layout.blockdata_filepath);

  const dirs = await tilesetDirs();
  const resolve = ref => {
    const norm = ref.replace(/^gTileset_/, "").replace(/[^a-z0-9]/gi, "").toLowerCase();
    const hit = dirs.get(norm);
    if (!hit) throw new Error(`tileset ${ref} no encontrado`);
    return hit;
  };
  const pRef = resolve(layout.primary_tileset), sRef = resolve(layout.secondary_tileset);
  const pTs = await tileset(pRef.kind, pRef.dir);
  const sTs = await tileset(sRef.kind, sRef.dir);

  // Bloques: id de metatil, colisión (bits 10-11) y elevación.
  // En Rojo Fuego el tileset primario ocupa 640 metatiles; a partir de ahí
  // empieza el secundario del mapa.
  // Atributos de cada metatil (4 bytes en Rojo Fuego): el byte bajo es el
  // comportamiento, y de ahí sale el agua y la hierba alta sin adivinar por el
  // color. Sin ellos, el mar de la Ruta 21 o el de Canela quedaba como muro.
  const attributes = async ref => {
    try { return await get(`data/tilesets/${ref.kind}/${ref.dir}/metatile_attributes.bin`); }
    catch { return Buffer.alloc(0); }
  };
  const atP = await attributes(pRef), atS = await attributes(sRef);
  // Agua navegable: charca, rápida, profunda, cascada y mar. Los charcos
  // (0x16, 0x17) se quedan fuera porque se pisan a pie.
  const WATER_BEHAVIORS = new Set([0x10, 0x11, 0x12, 0x13, 0x15, 0x1a, 0x1b]);
  // Desniveles (`MB_JUMP_*` en include/constants/metatile_behaviors.h): el
  // metatil guarda la dirección en la que se salta por encima de él. En el
  // mapa se guarda como `d`/`u`/`l`/`r` (abajo, arriba, izquierda, derecha).
  const LEDGE_BEHAVIORS = new Map([[0x38, "r"], [0x39, "l"], [0x3a, "u"], [0x3b, "d"]]);
  const behaviorAt = (ts, id) => {
    const at = ts === pTs ? atP : atS;
    const off = id * 4;
    return off + 4 <= at.length ? at.readUInt32LE(off) & 0xff : 0;
  };
  const used = new Map(); // "p:123" -> { ts, id }
  const cells = [];
  const arrows = [], stops = [];
  const spins = sRef.dir === SPIN_TILESET;
  for (let i = 0; i < w * h; i++) {
    const v = bin.readUInt16LE(i * 2);
    const raw = v & 0x3ff;
    const ts = raw < PRIMARY_METATILES ? pTs : sTs;
    const id = raw < PRIMARY_METATILES ? raw : raw - PRIMARY_METATILES;
    const key = (ts === pTs ? "p" : "s") + ":" + id;
    if (!used.has(key)) used.set(key, { ts, id, key });
    const beh = behaviorAt(ts, id);
    cells.push({ key, solid: ((v >> 10) & 3) !== 0, water: WATER_BEHAVIORS.has(beh), grass: beh === 0x02, ledge: LEDGE_BEHAVIORS.get(beh) || "0" });
    if (spins) {
      const x = i % w, y = Math.floor(i / w);
      const ar = SPIN_ARROWS.get(raw);
      if (ar) arrows.push([x, y, ar]);
      else if (SPIN_STOPS.has(raw)) stops.push([x, y]);
    }
  }

  // Vanos: se resuelven antes de la hoja para que el metatil elegido entre en
  // ella como uno más (con sus paletas y su gid).
  const openSpecs = (OPEN_CELLS[pretName] || []).map(([x, y, from]) => {
    if (Array.isArray(from)) return { x, y, from };
    const [kind, idTxt] = String(from).split(":");
    const id = Number(idTxt);
    const ts = kind === "p" ? pTs : sTs;
    const key = kind + ":" + id;
    if (id * 16 + 16 > ts.meta.length) warnings.push(`${pretName}: vano en ${x},${y} pide el metatil ${key}, que no existe`);
    else if (!used.has(key)) used.set(key, { ts, id, key });
    return { x, y, key };
  });

  // Paletas que usan de verdad esos metatiles.
  const primaryTiles = pTs.tiles.w * pTs.tiles.h / 64;
  for (const { ts, id } of used.values()) {
    if (id * 16 + 16 > ts.meta.length) {
      warnings.push(`${pretName}: metatil ${id} fuera de rango (${ts.base} tiene ${ts.meta.length / 16})`);
      continue;
    }
    for (let j = 0; j < 8; j++) {
      const v = ts.meta.readUInt16LE(id * 16 + j * 2);
      const slot = (v >> 12) & 0xf;
      await palette(slot < 6 ? pTs : sTs, slot);
    }
  }

  // Hojas de metatiles usados, 16 por fila, ya escaladas x2. Los metatiles de
  // Rojo Fuego tienen dos capas (4 tiles abajo y 4 arriba): el suelo y los
  // objetos altos (tejados, árboles, muros). Se guardan en dos imágenes para
  // poder dibujar la capa alta por encima o por debajo de los personajes.
  const keys = [...used.keys()];
  const gidOf = new Map(keys.map((k, i) => [k, i + 1]));
  const cols = Math.min(16, keys.length);
  const rows = Math.ceil(keys.length / cols);
  const sheetW = cols * BLOCK, sheetH = rows * BLOCK;
  const sheet = Buffer.alloc(sheetW * sheetH * 4);
  const tmp = Buffer.alloc(16 * 16 * 4);
  const paintInto = (dst, dstW, ox, oy) => {
    for (let y = 0; y < BLOCK; y++) for (let x = 0; x < BLOCK; x++) {
      const si = ((y / SCALE | 0) * 16 + (x / SCALE | 0)) * 4;
      if (!tmp[si + 3]) continue;
      const di = ((oy + y) * dstW + ox + x) * 4;
      dst[di] = tmp[si]; dst[di + 1] = tmp[si + 1]; dst[di + 2] = tmp[si + 2]; dst[di + 3] = 255;
    }
  };
  const topHas = new Map();
  keys.forEach((key, i) => {
    const { ts, id } = used.get(key);
    tmp.fill(0);
    paintMetatile(tmp, pTs, sTs, ts, id, primaryTiles, "lower");
    paintInto(sheet, sheetW, (i % cols) * BLOCK, Math.floor(i / cols) * BLOCK);
    tmp.fill(0);
    paintMetatile(tmp, pTs, sTs, ts, id, primaryTiles, "upper");
    let any = false;
    for (let p = 3; p < tmp.length; p += 4) if (tmp[p]) { any = true; break; }
    topHas.set(key, any);
  });
  const topKeys = keys.filter(key => topHas.get(key));
  const topCols = topKeys.length ? Math.min(16, topKeys.length) : 0;
  const topRows = topKeys.length ? Math.ceil(topKeys.length / topCols) : 0;
  const topW = topCols * BLOCK, topH = topRows * BLOCK;
  const topSheet = topKeys.length ? Buffer.alloc(topW * topH * 4) : null;
  const topGidOf = new Map(topKeys.map((k, i) => [k, keys.length + 1 + i]));
  topKeys.forEach((key, i) => {
    const { ts, id } = used.get(key);
    tmp.fill(0);
    paintMetatile(tmp, pTs, sTs, ts, id, primaryTiles, "upper");
    paintInto(topSheet, topW, (i % topCols) * BLOCK, Math.floor(i / topCols) * BLOCK);
  });

  const file = `${pretName}.png`;
  writeFileSync(join(outDir, file), encodePng(sheetW, sheetH, sheet));
  const topFile = `${pretName}_top.png`;
  if (topKeys.length) writeFileSync(join(outDir, topFile), encodePng(topW, topH, topSheet));

  const data = cells.map(c => gidOf.get(c.key));
  const topData = topKeys.length ? cells.map(c => topGidOf.get(c.key) || 0) : null;
  // Un desnivel se salta: en el decomp su metatil suele venir con colisión,
  // pero en el juego la casilla tiene que ser pisable para que `beginStep`
  // aplique la regla del salto (como en los mapas de Tiled).
  const solidGrid = cells.map(c => (c.solid && c.ledge === "0" ? "1" : "0"));
  // Agua y hierba alta del decomp: la capa `Water` es la que lee el juego para
  // dejar surfear y para las zonas de buceo, y `grass` la que da encuentros.
  const waterCells = cells.map(c => c.water);
  const grassGrid = cells.map(c => (c.grass ? "1" : "0")).join("");
  for (const { x, y, from, key } of openSpecs) {
    const src = from ? from[1] * w + from[0] : null;
    data[y * w + x] = src != null ? data[src] : gidOf.get(key);
    if (topData) topData[y * w + x] = src != null ? topData[src] : (topGidOf.get(key) || 0);
    solidGrid[y * w + x] = "0";
  }
  const solid = solidGrid.join("");
  // Desniveles: solo cuentan donde la casilla se puede pisar.
  const ledgeGrid = cells.map((c, i) => (solid[i] === "0" ? c.ledge : "0")).join("");

  // Warps del mapa del repo, cada uno con su destino. La puerta a la calle es
  // el warp que no lleva a otro interior; la entrada se coloca delante de ella
  // (no del centro del mapa, que puede ser una escalera).
  const table = await mapNames();
  const warps = (mj.warp_events || []).map((e, i) => ({
    id: i, x: e.x, y: e.y, destId: e.dest_warp_id,
    dest: resolveMapName(table, e.dest_map)
  }));
  if (!warps.length) warnings.push(`${pretName}: sin warps en el repo`);
  // Objetos del mapa: se usan para colocar a la enfermera, el dependiente, el
  // líder del gimnasio y el profesor en su sitio exacto de Rojo Fuego.
  const objects = (mj.object_events || []).map(e => ({
    gfx: String(e.graphics_id || ""),
    script: String(e.script || ""),
    trainer: String(e.trainer_type || ""),
    movement: String(e.movement_type || ""),
    x: e.x, y: e.y,
    dir: /FACE_(UP|DOWN|LEFT|RIGHT)/.exec(e.movement_type || "")?.[1].toLowerCase() || null
  }));
  // Frases y nombres reales del decomp para estos object_events.
  await attachTexts(pretName, objects);
  // Caña del gurú de este mapa, si lo hay: el propio NPC la entrega y el juego
  // lee su guion de aquí (`ask`, `give`, `received`, `explain`, `no`, `again`).
  const rod = ROD_GIFTS[pretName];
  if (rod) {
    const guru = objects.find(o => o.script === rod.script);
    if (guru) {
      guru.gift = { item: rod.item, ...(await giftPages(pretName, rod.texts)) };
      if (!guru.name) guru.name = rod.name;
    }
    else warnings.push(`${pretName}: no encuentro al gurú de la caña (${rod.script})`);
  }
  // MT del líder de gimnasio: lo que en Rojo Fuego se paga junto a la medalla.
  const tm = GYM_TMS[pretName];
  const tmGift = tm ? { item: tm.item, ...(await giftPages(pretName, { received: tm.received, explain: tm.explain })) } : null;
  // Bolas de objeto y fósiles del suelo de este mapa.
  const items = await groundItems(pretName, objects, mj.bg_events);
  // Carteles del mapa del repositorio (`bg_events` de tipo `sign`).
  const signs = await interiorSigns(pretName, mj.bg_events);
  const street = warps.filter(c => !c.dest || !interiorNames.has(c.dest));
  const doorGroup = street.length ? street : warps;
  const door = doorGroup[Math.floor(doorGroup.length / 2)] || { x: Math.floor(w / 2), y: h - 2 };
  let entry = { x: door.x, y: door.y };
  for (let y = door.y - 1; y >= 0 && door.y - y <= 3; y--) {
    if (solid[y * w + door.x] === "0") { entry = { x: door.x, y }; break; }
  }

  const tilesets = [{
    firstgid: 1, name: `${pretName} tiles`, tilewidth: BLOCK, tileheight: BLOCK,
    columns: cols, tilecount: keys.length, image: `/assets/maps/firered/${file}`,
    imagewidth: sheetW, imageheight: sheetH
  }];
  const layers = [{ name: "Ground", data }];
  if (topKeys.length) {
    tilesets.push({
      firstgid: keys.length + 1, name: `${pretName} top tiles`, tilewidth: BLOCK, tileheight: BLOCK,
      columns: topCols, tilecount: topKeys.length, image: `/assets/maps/firered/${topFile}`,
      imagewidth: topW, imageheight: topH
    });
    layers.push({ name: "Upper", data: topData });
  }
  if (waterCells.some(Boolean)) layers.push({ name: "Water", data: waterCells.map(v => (v ? 1 : 0)) });
  return {
    entry: {
      id: "fr:" + pretName, pretName, name: mapName(pretName, type),
      file: `/assets/maps/firered/${file}`,
      w, h, tilewidth: BLOCK, tileheight: BLOCK, kind: "interior", zone: null,
      tilesets, layers,
      solid, grass: grassGrid, ledge: ledgeGrid, doors: [], exits: warps.map(c => ({ x: c.x, y: c.y })), entry,
      ...(tmGift ? { frTm: tmGift } : {})
    },
    w, h, door: { x: door.x, y: door.y }, warps, objects, items, signs,
    spin: { arrows, stops }
  };
}

// --------------------------- Regalos de guion ----------------------------
// Objetos que no salen de un `msgbox` del propio object_event, sino de la rama
// del guion (`giveitem_msg`, `msgreceiveditem`, `setflag`). Las tres cañas las
// entregan los Gurús Pesca de Rojo Fuego en su casa; las MT, los ocho líderes
// de gimnasio al dar la medalla. Cada regalo apunta a las etiquetas del
// `text.inc` del mapa, que se traducen con `firered-npcs-es.js`.
const ROD_GIFTS = {
  VermilionCity_House1: {
    script: "VermilionCity_House1_EventScript_FishingGuru",
    item: "caña-vieja",
    name: "Gurú Pesca",
    texts: {
      ask: "VermilionCity_House1_Text_ImFishingGuruDoYouLikeToFish",
      give: "VermilionCity_House1_Text_TakeThisAndFish",
      received: "VermilionCity_House1_Text_ReceivedOldRodFromFishingGuru",
      explain: "VermilionCity_House1_Text_FishingIsAWayOfLife",
      no: "VermilionCity_House1_Text_OhThatsSoDisappointing",
      again: "VermilionCity_House1_Text_HowAreTheFishBiting"
    }
  },
  FuchsiaCity_House2: {
    script: "FuchsiaCity_House2_EventScript_FishingGurusBrother",
    item: "caña-buena",
    name: "Gurú Pesca",
    texts: {
      ask: "FuchsiaCity_House2_Text_DoYouLikeToFish",
      give: "FuchsiaCity_House2_Text_LikeYourStyleTakeThis",
      received: "FuchsiaCity_House2_Text_ReceivedGoodRod",
      explain: "FuchsiaCity_House2_Text_GoodRodCanCatchBetterMons",
      no: "FuchsiaCity_House2_Text_OhThatsDisappointing",
      again: "FuchsiaCity_House2_Text_HowAreTheFishBiting"
    }
  },
  Route12_FishingHouse: {
    script: "Route12_FishingHouse_EventScript_FishingGuruBrother",
    item: "supercaña",
    name: "Gurú Pesca",
    texts: {
      ask: "Route12_FishingHouse_Text_DoYouLikeToFish",
      give: "Route12_FishingHouse_Text_TakeThisAndFish",
      received: "Route12_FishingHouse_Text_ReceivedSuperRod",
      explain: "Route12_FishingHouse_Text_IfYouCatchBigMagikarpShowMe",
      no: "Route12_FishingHouse_Text_OhThatsDisappointing",
      again: "Route12_FishingHouse_Text_TryFishingBringMeMagikarp"
    }
  }
};
const GYM_TMS = {
  PewterCity_Gym: { item: "mt39", received: "PewterCity_Gym_Text_ReceivedTM39FromBrock", explain: "PewterCity_Gym_Text_ExplainTM39" },
  CeruleanCity_Gym: { item: "mt03", received: "CeruleanCity_Gym_Text_ReceivedTM03FromMisty", explain: "CeruleanCity_Gym_Text_ExplainTM03" },
  VermilionCity_Gym: { item: "mt34", received: "VermilionCity_Gym_Text_ReceivedTM34FromLtSurge", explain: "VermilionCity_Gym_Text_ExplainTM34" },
  CeladonCity_Gym: { item: "mt19", received: "CeladonCity_Gym_Text_ReceivedTM19FromErika", explain: "CeladonCity_Gym_Text_ExplainTM19" },
  FuchsiaCity_Gym: { item: "mt06", received: "FuchsiaCity_Gym_Text_ReceivedTM06FromKoga", explain: "FuchsiaCity_Gym_Text_KogaExplainTM06" },
  SaffronCity_Gym: { item: "mt04", received: "SaffronCity_Gym_Text_ReceivedTM04FromSabrina", explain: "SaffronCity_Gym_Text_ExplainTM04" },
  CinnabarIsland_Gym: { item: "mt38", received: "CinnabarIsland_Gym_Text_ReceivedTM38FromBlaine", explain: "CinnabarIsland_Gym_Text_BlainePostBattle" },
  ViridianCity_Gym: { item: "mt26", received: "ViridianCity_Gym_Text_ReceivedTM26FromGiovanni", explain: "ViridianCity_Gym_Text_ExplainTM26" }
};

// Páginas ya traducidas de las etiquetas de un regalo (`{ ask, give, … }`).
async function giftPages(pretName, labels) {
  const { texts } = await mapTexts(pretName);
  const pages = label => enEspanol(frPages(texts.get(label)?.strings.join("") || ""));
  const out = {};
  for (const [k, label] of Object.entries(labels)) out[k] = pages(label);
  return out;
}

// -------------------------- Objetos del suelo ---------------------------
// Las bolas de objeto y los fósiles son `object_events` con su propio script:
// la bolas usan `finditem` (data/scripts/item_ball_scripts.inc) y los fósiles
// un `giveitem_msg` en el guion del mapa. Aquí se traduce la constante del
// decomp al objeto de data/items.json.
const ITEM_KEY = {
  ITEM_PARALYZE_HEAL: "antiparalisis",
  ITEM_POTION: "pocion",
  ITEM_RARE_CANDY: "caramelo-raro",
  ITEM_ESCAPE_ROPE: "cuerda-huida",
  ITEM_MOON_STONE: "piedra-lunar",
  ITEM_STAR_PIECE: "trocito-estrella",
  ITEM_REVIVE: "revivir",
  ITEM_ANTIDOTE: "antidoto",
  ITEM_PEARL: "perla",
  ITEM_MAX_ETHER: "eter-maximo",
  ITEM_DOME_FOSSIL: "fosil-domo",
  ITEM_HELIX_FOSSIL: "fosil-helix",
  ITEM_ETHER: "eter",
  ITEM_TINY_MUSHROOM: "seta-pequena",
  ITEM_BIG_MUSHROOM: "seta-grande",
  // Objetos que también salen en los interiores (Silph, Escondite Rocket, Torre
  // Pokémon y laboratorio de Canela), además de en las rutas.
  ITEM_ULTRA_BALL: "ultraball",
  ITEM_HYPER_POTION: "hiperpocion",
  ITEM_MAX_POTION: "pocion-maxima",
  ITEM_FULL_HEAL: "cura-total",
  ITEM_MAX_REVIVE: "revivir-maximo",
  ITEM_PROTEIN: "proteina",
  ITEM_IRON: "hierro",
  ITEM_CALCIUM: "calcio",
  ITEM_ZINC: "zinc",
  ITEM_CARBOS: "carbos",
  ITEM_HP_UP: "mas-ps",
  ITEM_SUPER_POTION: "superpocion",
  ITEM_BURN_HEAL: "antiquemar",
  ITEM_AWAKENING: "despertar",
  ITEM_GREAT_BALL: "superball",
  ITEM_ORAN_BERRY: "baya-oran",
  ITEM_SITRUS_BERRY: "baya-sitrus",
  ITEM_LUM_BERRY: "baya-lum",
  ITEM_FULL_RESTORE: "restaurador-total",
  ITEM_MAX_ELIXIR: "elixir-maximo",
  // Las MT tiradas por el suelo del mapa: Ruta 25 (MT43), Ruta 24 (MT45) y
  // Ruta 12 (MT48), más las de Monte Luna (09 y 46), la Ruta 4 (05), el
  // Escondite Rocket (12, 21 y 49), Silf. S.A. (01, 08 y 41) y la Ruta 9 (40).
  // Entran en la mochila como los demás objetos y se enseñan desde ella:
  // `handleBagItem` abre la pantalla de MT con `effect.tm`, que lista los
  // Pokémon compatibles y enseña el movimiento; la MT no se gasta.
  ITEM_TM01: "mt01",
  ITEM_TM05: "mt05",
  ITEM_TM08: "mt08",
  ITEM_TM09: "mt09",
  ITEM_TM12: "mt12",
  ITEM_TM21: "mt21",
  ITEM_TM40: "mt40",
  ITEM_TM41: "mt41",
  ITEM_TM43: "mt43",
  ITEM_TM45: "mt45",
  ITEM_TM46: "mt46",
  ITEM_TM48: "mt48",
  ITEM_TM49: "mt49",
  // Restos de la Ruta 12 y la Piedra Trueno de la Central Eléctrica.
  ITEM_LEFTOVERS: "restos",
  ITEM_THUNDER_STONE: "piedra-trueno",
  // Bayas de la Ruta 23.
  ITEM_ASPEAR_BERRY: "baya-aspear",
  ITEM_LEPPA_BERRY: "baya-leppa",
  // El juego no tiene objetos X ni repelente: esas bolas se quedan sin cargar
  // porque el objeto no se podría usar.
  ITEM_X_DEFEND: null,
  ITEM_REPEL: null,
  // Tampoco hay las bolas que no están en el catálogo, los objetos equipados
  // que faltan ni las llaves del repositorio (llave imán, llave de tarjeta,
  // Silph Scope): esas bolas se quedan fuera.
  ITEM_NUGGET: "pepita",
  ITEM_PP_UP: "mas-pp",
  ITEM_ELIXIR: "elixir",
  ITEM_NEST_BALL: null,
  ITEM_NET_BALL: null,
  ITEM_CLEANSE_TAG: null,
  ITEM_BLACK_GLASSES: null,
  ITEM_SOOTHE_BELL: null,
  ITEM_MACHO_BRACE: null,
  ITEM_SILPH_SCOPE: null,
  ITEM_LIFT_KEY: null,
  ITEM_CARD_KEY: null,
  ITEM_X_ACCURACY: null,
  ITEM_X_SPEED: null,
  ITEM_X_SPECIAL: null
};
// Etiqueta de script -> constante de objeto del decomp.
async function scriptItems(rel) {
  const src = await getText(rel);
  const out = new Map();
  let cur = null;
  for (const line of src.split(/\r?\n/)) {
    const head = /^([A-Za-z0-9_]+)::/.exec(line);
    if (head) { cur = head[1]; continue; }
    if (!cur) continue;
    if (!/^\s*(finditem|giveitem|giveitem_msg|checkitem)\b/.test(line)) continue;
    const item = /\b(ITEM_[A-Z0-9_]+)/.exec(line);
    if (item && !out.has(cur)) out.set(cur, item[1]);
  }
  return out;
}
let ballItems = null;
async function itemBallItems() {
  if (!ballItems) ballItems = await scriptItems("data/scripts/item_ball_scripts.inc");
  return ballItems;
}
// Bola de objeto (ITEM_BALL) o fósil (FOSSIL): los dos props del suelo que se
// recogen al pisarlos. El resto de props (rocas rompibles, piedras que empuja
// la Fuerza) no se importan porque el juego no tiene esas mecánicas.
// Una bola o un fósil sobre roca (los objetos ocultos del decomp están pegados
// a la pared) se coloca en la casilla pisable más cercana, como los NPC, para
// que se pueda recoger. En el juego la bola bloquea el paso hasta que se coge
// (ver `World.blocked`), así que tampoco puede quedarse en una casilla que
// corte el camino entre escaleras y bocas: si la de su `object_event` lo corta,
// se prueba la libre más cercana. Sin hueco en 6 casillas, el objeto se
// descarta.
function placeItems(entry, items, warps) {
  const { w, h } = entry;
  const warpsAt = new Set((warps || []).map(x => x.y * w + x.x));
  const entryAt = entry.entry ? entry.entry.y * w + entry.entry.x : -1;
  const nodes = [
    ...(warps || []).map(x => [x.x, x.y]),
    ...(entry.entry ? [[entry.entry.x, entry.entry.y]] : [])
  ];
  const baseSig = caveReachSig(entry, new Set(), nodes);
  const taken = new Set();
  const free = (x, y, blocked) => x > 0 && y > 0 && x < w - 1 && y < h - 1 &&
    entry.solid[y * w + x] === "0" && !blocked.has(y * w + x) &&
    !warpsAt.has(y * w + x) && y * w + x !== entryAt;
  // Casilla libre más cercana (hasta 6) en la que la bola se puede coger: no
  // corta el camino entre salidas y le queda al lado una casilla alcanzable.
  const findSpot = (it, blocked) => {
    const cands = [[it.x, it.y]];
    for (let r = 1; r <= 6; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) === r) cands.push([it.x + dx, it.y + dy]);
    }
    for (const [x, y] of cands) {
      if (!free(x, y, blocked)) continue;
      const next = new Set(blocked); next.add(y * w + x);
      if (caveReachSig(entry, next, nodes) !== baseSig) continue;
      if (!itemReachable(entry, next, nodes, x, y)) continue;
      return { x, y };
    }
    return null;
  };
  const out = [];
  for (const it of items) {
    const spot = findSpot(it, taken);
    if (!spot) { warnings.push(`${entry.pretName}: sin hueco para ${it.item}`); continue; }
    taken.add(spot.y * w + spot.x);
    out.push({ ...it, x: spot.x, y: spot.y });
  }
  // Las bolas se colocan una a una, así que una puede quedar encerrada por otra
  // que llegó después (las salas del Escondite Rocket tienen pasos de una
  // casilla): se reintenta con las demás ya puestas y, sin hueco, se descarta.
  for (let i = 0; i < out.length; i++) {
    const it = out[i];
    if (itemReachable(entry, taken, nodes, it.x, it.y)) continue;
    taken.delete(it.y * w + it.x);
    const spot = findSpot(it, taken);
    if (!spot) {
      warnings.push(`${entry.pretName}: ${it.item} encerrado por otros objetos`);
      out.splice(i, 1); i--;
      continue;
    }
    taken.add(spot.y * w + spot.x);
    out[i] = { ...it, x: spot.x, y: spot.y };
  }
  return out;
}

// ¿Se puede coger una bola de esa casilla? Hace falta una casilla libre al lado
// que sea alcanzable desde alguna salida (o desde la entrada).
function itemReachable(entry, taken, nodes, x, y) {
  const { w } = entry;
  const comp = caveComponents(entry, taken);
  const goals = new Set(nodes.map(([nx, ny]) => comp[ny * w + nx]).filter(c => c >= 0));
  return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
    const c = comp[(y + dy) * w + (x + dx)];
    return c !== undefined && c >= 0 && goals.has(c);
  });
}

async function groundItems(pretName, objects, bgEvents) {
  const shared = await itemBallItems();
  const own = await scriptItems(`data/maps/${pretName}/scripts.inc`);
  const out = [];
  for (const e of objects || []) {
    if (!/(^|_)(ITEM_BALL|FOSSIL)$/.test(e.gfx)) continue;
    const item = shared.get(e.script) || own.get(e.script) || null;
    if (!item || !Object.prototype.hasOwnProperty.call(ITEM_KEY, item)) continue;
    const key = ITEM_KEY[item];
    if (!key) continue;
    // Sprite de campo del propio repo: la bola de objeto o el fósil.
    const sprite = /FOSSIL$/.test(e.gfx) ? "fosil-suelo" : "bola-suelo";
    out.push({ x: e.x, y: e.y, item, key, sprite });
  }
  // Objetos ocultos del decomp (los que en Rojo Fuego se encuentran con el
  // Buscaobjetos): aquí no hay Buscaobjetos, así que se colocan como una bola
  // más para que el suelo de la cueva no quede vacío. Va marcado `hidden`.
  for (const e of bgEvents || []) {
    if (e.type !== "hidden_item" || !e.item) continue;
    if (!Object.prototype.hasOwnProperty.call(ITEM_KEY, e.item)) continue;
    const key = ITEM_KEY[e.item];
    if (!key) continue;
    out.push({ x: e.x, y: e.y, item: e.item, key, hidden: true, sprite: "bola-suelo" });
  }
  return out;
}

// --------------------------- Objetos de las rutas -----------------------
// Las rutas del juego son los mapas Tiled del repositorio de Kanto, que no
// miden lo mismo que los layouts del decomp, así que aquí solo se leen las
// coordenadas del repositorio y `build-kanto.mjs` las lleva a la casilla
// pisable más cercana sin cortar los enlaces (`placeRouteItems`). Se importan
// las bolas (`ITEM_BALL`) de los `object_events` y, como en las cuevas, los
// `bg_events` ocultos, que se ven porque el juego no tiene Buscaobjetos.
// Las rutas convertidas del decomp (21, 24 y 25) no están aquí: sus objetos
// entran en el propio mapa al generarlo (`generateRoutes`).
const REPO_ROUTES = [
  ["Route1", "route1"], ["Route2", "route2"], ["Route3", "route3"],
  ["Route4", "route4"], ["Route5", "route5"], ["Route6", "route6"],
  ["Route7", "route7"], ["Route8", "route8"], ["Route9", "route9"],
  ["Route10", "route10"], ["Route11", "route11"],
  // Las rutas 12 y 23 son mapas Tiled como las anteriores: las bolas del decomp
  // se reparten igual. La Ruta 12 trae un Hierro y la MT48, que entran en la
  // mochila y se enseñan desde ella como cualquier otra MT (ver `ITEM_KEY`); la
  // Ruta 23 solo trae objetos ocultos, que aquí se ven como bolas porque no hay
  // Buscaobjetos.
  ["Route12", "route12"], ["Route23", "route23"]
];

// Árboles cortables (`OBJ_EVENT_GFX_CUT_TREE`) de las rutas Tiled: se colocan
// como las bolas y bloquean su casilla hasta que se cortan con la MO Corte.
export async function repoRouteTrees() {
  const out = [];
  for (const [pret, id] of REPO_ROUTES) {
    let mj;
    try { mj = await getJson(`data/maps/${pret}/map.json`); } catch { continue; }
    const trees = (mj.object_events || [])
      .filter(e => /CUT_TREE/.test(String(e.graphics_id || "")))
      .map(e => ({ x: e.x, y: e.y }));
    if (!trees.length) continue;
    const layout = (await layouts()).find(l => l.id === mj.layout);
    out.push({ id, pret, decW: layout?.width || 0, decH: layout?.height || 0, trees });
  }
  return out;
}

export async function repoRouteGroundItems() {
  const out = [];
  for (const [pret, id] of REPO_ROUTES) {
    let mj;
    try { mj = await getJson(`data/maps/${pret}/map.json`); } catch { continue; }
    const layout = (await layouts()).find(l => l.id === mj.layout);
    const objects = (mj.object_events || []).map(e => ({
      gfx: String(e.graphics_id || ""),
      script: String(e.script || ""),
      x: e.x, y: e.y
    }));
    const items = await groundItems(pret, objects, mj.bg_events);
    if (!items.length) continue;
    out.push({ id, pret, decW: layout?.width || 0, decH: layout?.height || 0, items });
  }
  return out;
}

// ----------------------- Personas de las rutas --------------------------
// No todo el que está en una ruta es un combate. El repositorio tiene
// dependientes, excursionistas y vecinos que solo hablan (las pistas de los
// desniveles, el túnel de Celeste, el Geodude de la Ruta 4...). Se importan con
// su celda y su frase: así hay conversación entre los entrenadores y alguna
// pista que ayude a seguir la historia.
const NPC_SKIP = /(CutTree|BreakableRock|Strength|BerryTree|Item[A-Z]|Fossil|Snorlax|Rocket\d*$|EventScript_Sign)/;

function peopleOf(objects) {
  return (objects || [])
    .filter(o => !/TRAINER_TYPE_(?!NONE)/.test(o.trainer || "") &&
      !NPC_SKIP.test(o.script || "") && o.text?.length)
    .map(o => ({
      kind: "npc", gfx: String(o.gfx || "").replace(/^OBJ_EVENT_GFX_/, ""),
      x: o.x, y: o.y, dir: o.dir || "down", name: o.name ? nombreNpc(o.name) : null,
      text: enEspanol(o.text)
    }));
}

// Las personas de las rutas Tiled (de la Ruta 1 a la 23), con su celda del
// decomp. `build-kanto` las guarda en `frPeople` y el juego las coloca al
// cargar el mapa, como los carteles.
export async function repoRouteNpcs() {
  const out = [];
  for (const [pret, id] of REPO_ROUTES) {
    let mj;
    try { mj = await getJson(`data/maps/${pret}/map.json`); } catch { continue; }
    const objects = (mj.object_events || []).map(e => ({
      gfx: String(e.graphics_id || ""),
      script: String(e.script || ""),
      trainer: String(e.trainer_type || ""),
      x: e.x, y: e.y,
      dir: /FACE_(UP|DOWN|LEFT|RIGHT)/.exec(e.movement_type || "")?.[1].toLowerCase() || null
    }));
    await attachTexts(pret, objects);
    // El dependiente de la Ruta 1 reparte una muestra (una Poción) en su última
    // página; aquí solo habla, así que se queda sin esa frase para no prometer
    // un objeto que no da.
    for (const o of objects) if (o.script === "Route1_EventScript_MartClerk") o.text = o.text.slice(0, -1);
    const people = peopleOf(objects);
    if (!people.length) continue;
    const layout = (await layouts()).find(l => l.id === mj.layout);
    out.push({ id, pret, decW: layout?.width || 0, decH: layout?.height || 0, people });
  }
  return out;
}

// -------------------------- Entrenadores de cueva -----------------------
// Monte Luna y Túnel Roca traen entrenadores en sus `object_events`: el guion
// de cada uno da el `TRAINER_...` del decomp, y con ese id salen la clase y el
// equipo (`src/data/trainers.h` y `src/data/trainer_parties.h`, con los ids de
// `include/constants/species.h`, que son los números de la Pokédex nacional).
// Las frases van traducidas al español en `tools/cave-trainers-es.js`.
const CAVE_GFX_SPRITE = {
  LASS: "lass", BUG_CATCHER: "bug_catcher", SCIENTIST: "scientist",
  YOUNGSTER: "youngster", HIKER: "hiker", PICNICKER: "picnicker",
  POKE_MANIAC: "rocker", ROCKET_M: "rocket_m"
};
let speciesTable = null;
async function speciesIds() {
  if (speciesTable) return speciesTable;
  speciesTable = new Map();
  const src = await getText("include/constants/species.h");
  for (const m of src.matchAll(/^#define SPECIES_([A-Z0-9_]+)\s+(\d+)/gm)) speciesTable.set(m[1], +m[2]);
  return speciesTable;
}
let trainerClassRefsCache = null;
async function trainerClasses() {
  if (trainerClassRefsCache) return trainerClassRefsCache;
  trainerClassRefsCache = new Map();
  const src = await getText("src/data/trainers.h");
  const re = /\[(TRAINER_[A-Z0-9_]+)\]\s*=\s*\{([\s\S]*?)\n\s{0,8}\},/g;
  let m;
  while ((m = re.exec(src))) {
    const cls = /\.trainerClass\s*=\s*(TRAINER_CLASS_[A-Z0-9_]+)/.exec(m[2]);
    if (cls) trainerClassRefsCache.set(m[1], cls[1]);
  }
  return trainerClassRefsCache;
}
// Clases del decomp que salen en los interiores convertidos (gimnasios, Dojo,
// Silph S.A., Mansión, Calle Victoria...).
const TRAINER_CLASS_ES = {
  TRAINER_CLASS_YOUNGSTER: "Joven",
  TRAINER_CLASS_BUG_CATCHER: "Cazabichos",
  TRAINER_CLASS_LASS: "Colegiala",
  TRAINER_CLASS_SAILOR: "Marinero",
  TRAINER_CLASS_CAMPER: "Campista",
  TRAINER_CLASS_PICNICKER: "Excursionista",
  TRAINER_CLASS_POKEMANIAC: "Pokémaníaco",
  TRAINER_CLASS_SUPER_NERD: "Cerebrito",
  TRAINER_CLASS_HIKER: "Montañero",
  TRAINER_CLASS_BIKER: "Motorista",
  TRAINER_CLASS_BURGLAR: "Ladrón",
  TRAINER_CLASS_ENGINEER: "Ingeniero",
  TRAINER_CLASS_FISHERMAN: "Pescador",
  TRAINER_CLASS_SWIMMER_M: "Nadador",
  TRAINER_CLASS_SWIMMER_F: "Nadadora",
  TRAINER_CLASS_CUE_BALL: "Matón",
  TRAINER_CLASS_GAMER: "Jugador",
  TRAINER_CLASS_BEAUTY: "Bañista",
  TRAINER_CLASS_PSYCHIC: "Psíquico",
  TRAINER_CLASS_ROCKER: "Roquero",
  TRAINER_CLASS_JUGGLER: "Malabarista",
  TRAINER_CLASS_TAMER: "Domador",
  TRAINER_CLASS_BIRD_KEEPER: "Criapájaros",
  TRAINER_CLASS_BLACK_BELT: "Karateka",
  TRAINER_CLASS_RIVAL_EARLY: "Rival",
  TRAINER_CLASS_RIVAL_LATE: "Rival",
  TRAINER_CLASS_SCIENTIST: "Científico",
  TRAINER_CLASS_BOSS: "Jefe",
  TRAINER_CLASS_LEADER: "Líder de gimnasio",
  TRAINER_CLASS_TEAM_ROCKET: "Team Rocket",
  TRAINER_CLASS_COOLTRAINER: "Entrenador guay",
  TRAINER_CLASS_ELITE_FOUR: "Alto Mando",
  TRAINER_CLASS_CHAMPION: "Campeón",
  TRAINER_CLASS_GENTLEMAN: "Caballero",
  TRAINER_CLASS_CHANNELER: "Médium",
  TRAINER_CLASS_TWINS: "Gemelos",
  TRAINER_CLASS_COOL_COUPLE: "Pareja guay",
  TRAINER_CLASS_YOUNG_COUPLE: "Pareja joven",
  TRAINER_CLASS_CRUSH_KIN: "Pareja de forzudos",
  TRAINER_CLASS_SIS_AND_BRO: "Hermanos",
  TRAINER_CLASS_PKMN_PROF: "Profesor Pokémon",
  TRAINER_CLASS_PKMN_BREEDER: "Criador Pokémon",
  TRAINER_CLASS_PKMN_RANGER: "Ranger Pokémon",
  TRAINER_CLASS_AROMA_LADY: "Dama Aroma",
  TRAINER_CLASS_RUIN_MANIAC: "Arqueólogo",
  TRAINER_CLASS_LADY: "Dama",
  TRAINER_CLASS_PAINTER: "Pintor",
  TRAINER_CLASS_TUBER: "Bañista",
  TRAINER_CLASS_CRUSH_GIRL: "Chica fuerte",
  TRAINER_CLASS_PLAYER: "Entrenador"
};
// Plantas sin puerta a la calle que también reciben sus entrenadores del decomp.
const EXTRA_TRAINER_MAPS = new Set(["SilphCo_2F", "PokemonMansion_2F", "RocketHideout_B1F"]);
let trainerPartyRefsCache = null;
async function trainerPartyRefs() {
  if (trainerPartyRefsCache) return trainerPartyRefsCache;
  trainerPartyRefsCache = new Map();
  const src = await getText("src/data/trainers.h");
  const re = /\[(TRAINER_[A-Z0-9_]+)\]\s*=\s*\{([\s\S]*?)\n\s{0,8}\},/g;
  let m;
  while ((m = re.exec(src))) {
    const p = /\.party\s*=\s*(?:\w+\s*\(\s*)?(sParty_[A-Za-z0-9_]+)/.exec(m[2]);
    if (p) trainerPartyRefsCache.set(m[1], p[1]);
  }
  return trainerPartyRefsCache;
}
let partyTable = null;
async function trainerParties() {
  if (partyTable) return partyTable;
  partyTable = new Map();
  const src = await getText("src/data/trainer_parties.h");
  const dex = await speciesIds();
  const re = /(sParty_[A-Za-z0-9_]+)\[\]\s*=\s*\{([\s\S]*?)\n\};/g;
  let m;
  while ((m = re.exec(src))) {
    const team = [];
    // Cada Pokémon es un bloque `{ ... },`; el orden de los campos cambia
    // (especie y nivel no siempre van seguidos), así que se lee por bloques.
    for (const entry of m[2].split(/\n\s*\},/)) {
      const sp = /\.species\s*=\s*SPECIES_([A-Z0-9_]+)/.exec(entry);
      const lv = /\.lvl\s*=\s*(\d+)/.exec(entry);
      if (!sp || !lv) continue;
      const id = dex.get(sp[1]);
      if (id) team.push([id, +lv[1]]);
    }
    if (team.length) partyTable.set(m[1], team);
  }
  return partyTable;
}

// Entrenadores de una cueva, con la celda y el sprite de su `object_event` y
// el equipo del decomp. El nombre del decomp (IRIS, MARCOS…) se queda tal
// cual; la clase y las frases, en español.
async function caveTrainers(objects) {
  const parties = await trainerParties();
  const refs = await trainerPartyRefs();
  const out = [];
  for (const o of objects || []) {
    if (!/TRAINER_TYPE_(?!NONE)/.test(o.trainer || "")) continue;
    const gfx = o.gfx.replace(/^OBJ_EVENT_GFX_/, "");
    const es = CAVE_TRAINER_ES[o.trainerId];
    const team = parties.get(refs.get(o.trainerId) || "");
    if (!es || !team?.length) {
      warnings.push(`${o.script}: entrenador sin traducción o sin equipo en el decomp`);
      continue;
    }
    out.push({
      kind: "trainer", gfx, sprite: CAVE_GFX_SPRITE[gfx] || null,
      x: o.x, y: o.y, dir: o.dir || "down",
      name: es.name || nombreNpc(o.name) || "Entrenador", cls: es.cls, team,
      // Premio orientativo: como en Rojo Fuego, crece con el nivel del equipo.
      reward: 10 * Math.max(...team.map(t => t[1])),
      intro: es.intro, post: es.post
    });
  }
  return out;
}

// Componentes pisables de una cueva con una serie de casillas ocupadas.
function caveComponents(entry, taken) {
  const { w, h } = entry;
  const comp = new Int32Array(w * h).fill(-1);
  let n = 0;
  for (let i = 0; i < w * h; i++) {
    if (comp[i] >= 0 || entry.solid[i] === "1" || taken.has(i)) continue;
    const q = [i]; comp[i] = n;
    while (q.length) {
      const j = q.pop(), x = j % w, y = (j / w) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const k = ny * w + nx;
        if (comp[k] >= 0 || entry.solid[k] === "1" || taken.has(k)) continue;
        comp[k] = n; q.push(k);
      }
    }
    n++;
  }
  return comp;
}
// Firma de qué nudos (escaleras, bocas, objetos y entrada) siguen comunicados.
// Comparar las parejas alcanzables antes y después de poner a alguien es lo que
// garantiza que un entrenador no corta un paso.
function caveReachSig(entry, taken, nodes) {
  const { w } = entry;
  const comp = caveComponents(entry, taken);
  let sig = "";
  for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
    const a = comp[nodes[i][1] * w + nodes[i][0]], b = comp[nodes[j][1] * w + nodes[j][0]];
    sig += a >= 0 && a === b ? "1" : "0";
  }
  return sig;
}
// Coloca a los entrenadores en su celda del decomp. Si esa celda es roca, el
// hueco lo ocupa un objeto del suelo o su presencia cortaría el paso, se baja
// a la casilla libre más cercana (hasta 6 de radio).
function placeTrainers(entry, trainers, warps, items) {
  const { w, h } = entry;
  const warpsAt = new Set((warps || []).map(x => x.y * w + x.x));
  const itemsAt = new Set((items || []).map(x => x.y * w + x.x));
  const nodes = [
    ...(warps || []).map(x => [x.x, x.y]),
    ...(items || []).map(x => [x.x, x.y]),
    [entry.entry.x, entry.entry.y]
  ];
  const taken = new Set();
  const baseSig = caveReachSig(entry, taken, nodes);
  const free = (x, y) => x > 0 && y > 0 && x < w - 1 && y < h - 1 &&
    entry.solid[y * w + x] === "0" && !taken.has(y * w + x) &&
    !warpsAt.has(y * w + x) && !itemsAt.has(y * w + x);
  const out = [];
  for (const tr of trainers) {
    let spot = null;
    const cands = [[tr.x, tr.y]];
    for (let r = 1; r <= 6 && !spot; r++) {
      for (let dy = -r; dy <= r && !spot; dy++) for (let dx = -r; dx <= r && !spot; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        cands.push([tr.x + dx, tr.y + dy]);
      }
    }
    for (const [x, y] of cands) {
      if (!free(x, y)) continue;
      taken.add(y * w + x);
      if (caveReachSig(entry, taken, nodes) === baseSig) { spot = { x, y }; break; }
      taken.delete(y * w + x);
    }
    if (!spot) { warnings.push(`${entry.pretName}: sin hueco para ${tr.name}`); continue; }
    out.push({ ...tr, x: spot.x, y: spot.y });
  }
  return out;
}

// ------------------------------- Cuevas --------------------------------
// Monte Luna y Túnel Roca tal cual están en el decomp: todas sus plantas y
// escaleras, en vez de la sala propia de un solo piso. Se conservan los ids del
// juego (mtmoon, rocktunnel) para no tocar enlaces, zonas de encuentros ni
// historia; las plantas de abajo se añaden como mapas nuevos.
const CAVES = [
  { pret: "MtMoon_1F", id: "mtmoon", name: "Monte Luna 1F", zone: "cueva_gris" },
  { pret: "MtMoon_B1F", id: "mtmoon_b1f", name: "Monte Luna B1F", zone: "cueva_gris" },
  { pret: "MtMoon_B2F", id: "mtmoon_b2f", name: "Monte Luna B2F", zone: "cueva_gris" },
  { pret: "RockTunnel_1F", id: "rocktunnel", name: "Túnel Roca 1F", zone: "central_electrica" },
  { pret: "RockTunnel_B1F", id: "rocktunnel_b1f", name: "Túnel Roca B1F", zone: "central_electrica" }
];
// Bocas de superficie: el warp de dentro de la cueva dice a qué mapa sale
// (`Route4`, `Route10`) y con qué `dest_warp_id`. La casilla real de la boca es
// la de ese warp en el mapa de fuera, así que se lee del decomp y no se escribe
// a mano: Ruta 4 en (19,5) y (32,5); Ruta 10 en (8,19) y (8,57).
const surfaceIdOf = pret => OUTDOORS.find(o => o.pret === pret)?.id || null;
// Las puertas de fuera que llevan a Monte Luna o al Túnel Roca entran en su
// mapa de cueva (con todas sus plantas y escaleras), no en una copia de una
// sola sala: esas copias salían al pueblo por dentro.
const CAVE_BY_PRET = new Map(CAVES.map(c => [c.pret, c.id]));
export const CAVE_PRETS = new Set(CAVES.map(c => c.pret));

export async function generateCaves(outDir, dataDir) {
  const byPret = new Map(CAVES.map(c => [c.pret, c]));
  const built = new Map();
  for (const c of CAVES) {
    // `buildInterior` sirve igual: compone los metatiles del layout y sus
    // colisiones; aquí solo se cambia el tipo, el nombre y la zona.
    const rec = await buildInterior(c.pret, "cueva", outDir, new Set());
    rec.entry.id = c.id;
    rec.entry.name = c.name;
    rec.entry.kind = "cave";
    rec.entry.zone = c.zone;
    rec.entry.frType = null;
    rec.entry.frTown = null;
    rec.entry.frDoor = null;
    // Objetos del suelo del decomp: se colocan en el segundo recorrido, cuando
    // ya se conocen las escaleras y la entrada (bloquean el paso hasta que se
    // recogen, así que no pueden cortar un camino).
    built.set(c.pret, { c, rec });
  }
  const entries = [];
  for (const c of CAVES) {
    const { rec } = built.get(c.pret);
    const warps = [];
    for (const w of rec.warps) {
      const surfId = w.dest ? surfaceIdOf(w.dest) : null;
      if (surfId) {
        const dm = await getJson(`data/maps/${w.dest}/map.json`).catch(() => null);
        const we = dm?.warp_events?.[w.destId];
        if (!we) {
          warnings.push(`${c.pret} (${w.x},${w.y}): ${w.dest} no tiene el warp ${w.destId}`);
          continue;
        }
        warps.push({ x: w.x, y: w.y, to: surfId, tx: we.x, ty: we.y, dir: "down", surface: true });
        continue;
      }
      const target = byPret.get(w.dest);
      if (!target) continue;
      const tw = built.get(w.dest).rec.warps[w.destId];
      if (!tw) continue;
      warps.push({ x: w.x, y: w.y, to: target.id, tx: tw.x, ty: tw.y, dir: "up" });
    }
    rec.entry.caveWarps = warps;
    // Entrada desde la superficie: la casilla de la boca o, si es sólida, la
    // primera transitable hacia dentro.
    let entry = { x: 0, y: 0 };
    const mouth = warps.find(w => w.surface);
    if (mouth) {
      const mj0 = { x: mouth.x, y: mouth.y };
      delete mouth.surface;
      entry = { ...mj0 };
      for (let d = 1; d <= 3; d++) {
        const y = mj0.y - d;
        if (y >= 0 && rec.entry.solid[y * rec.entry.w + mj0.x] === "0") { entry = { x: mj0.x, y }; break; }
      }
    }
    for (const w of warps) delete w.surface;
    // Sin boca a la superficie (plantas de abajo) se entra por la primera
    // escalera: así `entry` nunca cae en (0,0), que es roca.
    if (!mouth && warps.length) {
      const w = warps[0];
      entry = { x: w.x, y: w.y };
      if (rec.entry.solid[w.y * rec.entry.w + w.x] === "1") {
        for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
          const nx = w.x + dx, ny = w.y + dy;
          if (nx < 0 || ny < 0 || nx >= rec.entry.w || ny >= rec.entry.h) continue;
          if (rec.entry.solid[ny * rec.entry.w + nx] === "0") { entry = { x: nx, y: ny }; break; }
        }
      }
    }
    rec.entry.entry = entry;
    // Objetos del suelo: en su celda del decomp o en la libre más cercana, sin
    // cortar el paso entre escaleras y bocas.
    rec.entry.frItems = placeItems(rec.entry, rec.items || [], rec.entry.caveWarps);
    // Entrenadores del decomp: su celda del mapa, su equipo y sus frases en
    // español. `placeTrainers` comprueba que nadie corta el paso entre
    // escaleras, objetos y entrada.
    rec.entry.frNpcs = placeTrainers(
      rec.entry,
      await caveTrainers(rec.objects),
      rec.entry.caveWarps,
      rec.entry.frItems
    );
    entries.push(rec.entry);
  }
  writeFileSync(
    join(dataDir, "caves.json"),
    JSON.stringify({
      generatedAt: new Date().toISOString(),
      maps: Object.fromEntries(CAVES.map(c => {
        const hit = entries.find(e => e.id === c.id);
        return [c.id, { entry: hit.entry, warps: hit.caveWarps.length }];
      }))
    }, null, 1)
  );
  return { entries };
}

// Entrenadores de las rutas convertidas del decomp: el `object_event` da la
// celda y el sprite, `route-trainers-es.js` la clase y las frases, y el equipo
// sale de `trainers.h` y `trainer_parties.h` con el id que fija esa tabla.
// El recluta del Puente Pepita no entra: es el bloqueo del puente y vive en
// `SCRIPTED_NPCS` (src/game/story.js).
async function routeTrainers(pretName, objects) {
  const parties = await trainerParties();
  const refs = await trainerPartyRefs();
  const out = [];
  for (const o of objects || []) {
    if (!/TRAINER_TYPE_(?!NONE)/.test(o.trainer || "")) continue;
    const who = /_EventScript_([A-Za-z0-9]+)$/.exec(o.script || "")?.[1];
    const es = who ? ROUTE_TRAINER_ES[who] : null;
    if (!es) {
      warnings.push(`${pretName}: entrenador sin traducción (${o.script})`);
      continue;
    }
    const team = parties.get(refs.get(es.trainer) || "");
    if (!team?.length) {
      warnings.push(`${pretName}: ${es.trainer} sin equipo en el decomp`);
      continue;
    }
    out.push({
      kind: "trainer", gfx: o.gfx.replace(/^OBJ_EVENT_GFX_/, ""), sprite: es.sprite,
      x: o.x, y: o.y, dir: o.dir || "down", name: nombreNpc(who), cls: es.cls, team,
      // Premio orientativo: como en Rojo Fuego, crece con el nivel del equipo.
      reward: 10 * Math.max(...team.map(t => t[1])),
      intro: es.intro, post: es.post
    });
  }
  return out;
}

// Rutas del decomp que se convierten enteras, con sus objetos y entrenadores en
// la casilla exacta del repositorio.
// - Ruta 21 (Route21_North + Route21_South, 24x50 cada una): sus rocas,
//   salientes y el canal central, en vez de los dos tramos dibujados a mano. En
//   Rojo Fuego se cruza surfeando, pero la colisión del repositorio deja el
//   agua pisable (solo las rocas y los bordes son sólidos), así que se recorre
//   a pie sin HM. Se conservan los ids del juego (route21n, route21s) para no
//   tocar enlaces, zonas de encuentros ni historia.
// - Ruta 24 (24x40) y Ruta 25 (72x20): el Puente Pepita, sus cinco entrenadores
//   y la casa de Bill, al norte de Ciudad Celeste.
// Guiones de casilla (`coord_events`) de esas rutas, con el nombre que tienen
// en `SCRIPTS` (src/game/story.js): al pisarlos se dispara la escena una sola
// vez. En la Ruta 24 son los dos disparadores del Puente Pepita, en la salida
// norte del puente, donde el recluta del Team Rocket te corta el paso.
const ROUTE_TRIGGERS = {
  Route24: {
    Route24_EventScript_RocketTriggerLeft: "pepita_puente",
    Route24_EventScript_RocketTriggerRight: "pepita_puente"
  }
};

// ------------------------------ Exteriores -------------------------------
// Ciudades, meseta y rutas tal cual están en el decomp: el layout, los
// metatiles, los objetos, los entrenadores y las puertas salen del propio
// repositorio, no del repo de Tiled. Las rutas 21, 24 y 25 ya se convierten
// con `generateRoutes` y no se repiten aquí.
const OUTDOORS = [
  { pret: "PalletTown", id: "pallet", name: "Pueblo Paleta", kind: "town", zone: null },
  { pret: "ViridianCity", id: "viridian", name: "Ciudad Verde", kind: "town", zone: null },
  { pret: "PewterCity", id: "pewter", name: "Ciudad Plateada", kind: "town", zone: null },
  { pret: "CeruleanCity", id: "cerulean", name: "Ciudad Celeste", kind: "town", zone: null },
  { pret: "VermilionCity", id: "vermilion", name: "Ciudad Carmín", kind: "town", zone: null },
  { pret: "CeladonCity", id: "celadon", name: "Ciudad Azulona", kind: "town", zone: null },
  { pret: "LavenderTown", id: "lavender", name: "Pueblo Lavanda", kind: "town", zone: null },
  { pret: "FuchsiaCity", id: "fuchsia", name: "Ciudad Fucsia", kind: "town", zone: null },
  { pret: "SaffronCity", id: "saffron", name: "Ciudad Azafrán", kind: "town", zone: null },
  { pret: "CinnabarIsland", id: "cinnabar", name: "Isla Canela", kind: "town", zone: null },
  { pret: "IndigoPlateau_Exterior", id: "indigo", name: "Meseta Añil", kind: "town", zone: null },
  { pret: "Route1", id: "route1", name: "Ruta 1", kind: "route", zone: "ruta1" },
  { pret: "Route2", id: "route2", name: "Ruta 2", kind: "route", zone: "ruta1" },
  { pret: "Route3", id: "route3", name: "Ruta 3", kind: "route", zone: "cueva_gris" },
  { pret: "Route4", id: "route4", name: "Ruta 4", kind: "route", zone: "cueva_gris" },
  { pret: "Route5", id: "route5", name: "Ruta 5", kind: "route", zone: "ruta_costa" },
  { pret: "Route6", id: "route6", name: "Ruta 6", kind: "route", zone: "ruta_costa" },
  { pret: "Route7", id: "route7", name: "Ruta 7", kind: "route", zone: "ruta_costa" },
  { pret: "Route8", id: "route8", name: "Ruta 8", kind: "route", zone: "ruta_ceniza" },
  { pret: "Route9", id: "route9", name: "Ruta 9", kind: "route", zone: "central_electrica" },
  { pret: "Route10", id: "route10", name: "Ruta 10", kind: "route", zone: "central_electrica" },
  { pret: "Route11", id: "route11", name: "Ruta 11", kind: "route", zone: "ruta_costa" },
  { pret: "Route12", id: "route12", name: "Ruta 12", kind: "route", zone: "ruta_mar" },
  { pret: "Route13", id: "route13", name: "Ruta 13", kind: "route", zone: "ruta_mar" },
  { pret: "Route14", id: "route14", name: "Ruta 14", kind: "route", zone: "ruta_mar" },
  { pret: "Route15", id: "route15", name: "Ruta 15", kind: "route", zone: "ruta_mar" },
  { pret: "Route16", id: "route16", name: "Ruta 16", kind: "route", zone: "ruta_sombra" },
  { pret: "Route17", id: "route17", name: "Ruta 17", kind: "route", zone: "ruta_sombra" },
  { pret: "Route18", id: "route18", name: "Ruta 18", kind: "route", zone: "ruta_sombra" },
  { pret: "Route19", id: "route19", name: "Ruta 19", kind: "route", zone: "ruta_mar" },
  { pret: "Route20", id: "route20", name: "Ruta 20", kind: "route", zone: "ruta_mar" },
  { pret: "Route22", id: "route22", name: "Ruta 22", kind: "route", zone: "ruta_anil" },
  { pret: "Route23", id: "route23", name: "Ruta 23", kind: "route", zone: "ruta_anil" }
];

// Tipo de puerta por el destino del decomp: el warp de una fachada apunta a su
// interior, así que la clase se lee del nombre y no del color del tejado.
function doorTypeOf(dest) {
  if (!dest) return "casa";
  if (/PokemonCenter/.test(dest)) return "centro";
  if (/_Gym$/.test(dest)) return "gimnasio";
  if (/_Mart$/.test(dest) || /DepartmentStore/.test(dest)) return "tienda";
  // `CinnabarIsland_PokemonLab_Entrance` no lleva guion bajo antes de «Lab».
  if (/ProfessorOaksLab|_Lab|PokemonLab/.test(dest)) return "laboratorio";
  if (/PokemonTower/.test(dest)) return "torre";
  if (/Museum/.test(dest)) return "museo";
  if (/GameCorner/.test(dest)) return "casino";
  if (/Dojo/.test(dest)) return "dojo";
  if (/SilphCo/.test(dest)) return "silph";
  if (/BikeShop/.test(dest)) return "bici";
  if (/PokemonLeague|HallOfFame/.test(dest)) return "liga";
  return "casa";
}

// Convierte un mapa exterior del decomp con el mismo conversor que los
// interiores y las rutas: hoja de metatiles, colisión, warps y objetos. Los
// warps que llevan a un interior apuntan a `fr:<mapa>` y usan la casilla del
// `dest_warp_id`; los que llevan a otro exterior se dejan para los enlaces
// (`kanto-links.js`), porque su casilla de llegada depende del mapa vecino.
export async function generateOutdoors(outDir, pretNames = null) {
  const list = pretNames ? OUTDOORS.filter(o => pretNames.includes(o.pret)) : OUTDOORS;
  const entries = [], info = [], doors = {}, built = [];
  for (const o of list) {
    try {
      const rec = await buildInterior(o.pret, o.kind === "town" ? "casa" : "ruta", outDir, new Set());
      const entry = rec.entry;
      entry.id = o.id;
      entry.name = o.name;
      entry.kind = o.kind;
      entry.zone = o.zone || null;
      entry.frType = null;
      entry.frTown = null;
      entry.frDoor = null;
      entry.pretName = o.pret;
      // Marca de origen: el juego usa los enlaces exactos del decomp para estos
      // mapas, sin repartir el borde en tramos como en los de Tiled.
      entry.decomp = true;
      entry.doors = [];
      // Entrenadores y gente del decomp, con su celda exacta.
      entry.frNpcs = await routeTrainers(o.pret, rec.objects || []);
      entry.frPeople = peopleOf(rec.objects || []);
      entry.frTrees = (rec.objects || [])
        .filter(x => /CUT_TREE/.test(x.gfx || ""))
        .map(x => ({ x: x.x, y: x.y }));
      const mj = await getJson(`data/maps/${o.pret}/map.json`);
      const warps = [];
      for (const w of rec.warps) {
        const dest = w.dest;
        if (!dest) continue;
        const dm = await getJson(`data/maps/${dest}/map.json`).catch(() => null);
        const isInterior = dm && !/^(Route\d+|PalletTown|ViridianCity|PewterCity|CeruleanCity|VermilionCity|CeladonCity|LavenderTown|FuchsiaCity|SaffronCity|CinnabarIsland|IndigoPlateau_Exterior)$/.test(dest);
        if (!isInterior) continue; // enlace de exterior: lo pone kanto-links.js
        const tw = (dm.warp_events || [])[w.destId] || null;
        const caveId = CAVE_BY_PRET.get(dest) || null;
        const to = caveId || "fr:" + dest;
        warps.push({ x: w.x, y: w.y, to, tx: tw?.x ?? 0, ty: tw?.y ?? 0, dir: "up" });
        const type = doorTypeOf(dest);
        // Cada puerta entra por la casilla de su propio warp del decomp: una
        // cueva con dos bocas (Ruta 4, Ruta 10) y una caseta con una puerta por
        // lado (Ruta 16) no comparten sitio de llegada.
        const boca = tw ? { entry: { x: tw.x, y: tw.y } } : {};
        entry.doors.push({ x: w.x, y: w.y, w: 1, h: 1, area: 1, type, to, ...boca });
        doors[`${o.id}:${w.x},${w.y}`] = { name: dest, entry: { x: warps[warps.length - 1].tx, y: warps[warps.length - 1].ty } };
      }
      entry.outdoorWarps = warps;
      entry.triggers = [];
      built.push({ o, entry, grid: [...entry.solid].map(c => c === "0"), mj });
      entries.push(entry);
      info.push({ pret: o.pret, id: o.id, w: entry.w, h: entry.h, doors: entry.doors.length, warps: warps.length, npcs: entry.frNpcs.length, trees: entry.frTrees.length });
    } catch (err) {
      warnings.push(`${o.pret}: ${err.message}`);
      info.push({ pret: o.pret, id: o.id, error: err.message });
    }
  }
  // Casetas de los bordes cerrados. Entre Azafrán y las Rutas 6 y 8, y entre la
  // Ruta 22 y la 23, el borde es una pared con una caseta en medio: no hay
  // casilla pisable en el límite, así que la unión va por dentro. El mapa de un
  // extremo abre la puerta de la caseta y la caseta sale al mapa de enfrente.
  // Esos pares dejan de ser enlaces y pasan a ser puertas.
  // Las cinco casetas del decomp. `SaffronCity_Connection` no se convierte: es
  // una copia entera del layout de Azafrán (48x40) sin warps ni enlace propio a
  // la ciudad, y entrar en ella dejaría al jugador en un Azafrán duplicado sin
  // salida. Las rutas 5, 6, 7 y 8 la usan solo para que el borde de su mapa
  // apunte a algo; aquí ese papel lo hacen las casetas.
  const GATES = [
    { pret: "Route5_SouthEntrance", id: "route5_gate", name: "Caseta de la Ruta 5" },
    { pret: "Route6_NorthEntrance", id: "route6_gate", name: "Caseta de la Ruta 6" },
    { pret: "Route7_EastEntrance", id: "route7_gate", name: "Caseta de la Ruta 7" },
    { pret: "Route8_WestEntrance", id: "route8_gate", name: "Caseta de la Ruta 8" },
    { pret: "Route22_NorthEntrance", id: "route22_gate", name: "Caseta de la Ruta 22" }
  ];
  const idOfPret = new Map(OUTDOORS.map(o => [o.pret, o.id]));
  // Casilla de delante de una boca: la primera pisable de su alrededor. Sirve
  // para no aparecer encima del propio warp, que volvería a dispararse.
  const frontOf = (entry, x, y) => {
    for (const [dx, dy] of [[0, 1], [0, -1], [-1, 0], [1, 0]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= entry.w || ny >= entry.h) continue;
      if (entry.solid[ny * entry.w + nx] === "0") return { x: nx, y: ny };
    }
    return { x, y };
  };
  // La casilla de una puerta se pisa aunque su metatil venga como sólido en el
  // decomp: sin esto no se puede entrar en el edificio.
  const pisableYa = (entry, x, y) => {
    if (x < 0 || y < 0 || x >= entry.w || y >= entry.h) return;
    const i = y * entry.w + x;
    if (entry.solid[i] === "0") return;
    entry.solid = entry.solid.slice(0, i) + "0" + entry.solid.slice(i + 1);
  };
  for (const e of entries) for (const d of e.doors) pisableYa(e, d.x, d.y);
  const gates = [];
  const gatePairs = [];
  for (const g of GATES) {
    try {
      const rec = await buildInterior(g.pret, "casa", outDir, new Set());
      const entry = rec.entry;
      entry.id = g.id;
      entry.name = g.name;
      entry.kind = "interior";
      entry.zone = null;
      entry.frType = "casa";
      entry.frTown = null;
      entry.frDoor = null;
      entry.doors = [];
      entry.frNpcs = [];
      entry.frPeople = peopleOf(rec.objects || []);
      entry.frTrees = [];
      entry.outdoorWarps = [];
      entry.triggers = [];
      entry.pretName = g.pret;
      const sides = new Set();
      const grupos = new Map(); // destino -> bocas de la caseta hacia ese mapa
      for (const w of rec.warps) {
        const destId = idOfPret.get(w.dest);
        const target = destId ? entries.find(e => e.id === destId) : null;
        if (!target) continue;
        sides.add(destId);
        const mj = built.find(b => b.o.id === destId)?.mj;
        const cell = (mj?.warp_events || [])[w.destId] || null;
        const from = cell ? { x: cell.x, y: cell.y } : { x: target.entry.x, y: target.entry.y };
        // Y la puerta en la pared del mapa de fuera, para entrar a la caseta.
        pisableYa(target, from.x, from.y);
        if (!target.doors.some(d => d.x === from.x && d.y === from.y)) {
          target.doors.push({ x: from.x, y: from.y, w: 1, h: 1, area: 1, type: "casa", to: g.id, entry: { x: w.x, y: w.y } });
          doors[`${destId}:${from.x},${from.y}`] = { name: g.pret, entry: { x: w.x, y: w.y } };
        }
        if (!grupos.has(destId)) grupos.set(destId, []);
        grupos.get(destId).push({ x: w.x, y: w.y, door: { ...from } });
      }
      // Cada boca sale hacia fuera y cae en el frente de su puerta: la primera
      // boca en el frente de la primera puerta, la segunda en el de la segunda…
      // Así tres salidas no se apilan en la misma casilla.
      for (const [destId, bocas] of grupos) {
        const target = entries.find(e => e.id === destId);
        if (!target) continue;
        // Puertas del mapa de fuera que dan a esta caseta (una por celda, aunque
        // vengan de dos bocas).
        const celdas = [];
        const add = c => { if (!celdas.some(o => o.x === c.x && o.y === c.y)) celdas.push(c); };
        for (const d of target.doors || []) {
          if (d.to === g.id || d.to === "fr:" + g.pret) add({ x: d.x, y: d.y });
        }
        for (const b of bocas) add(b.door);
        celdas.sort((a, b) => (a.y - b.y) || (a.x - b.x));
        if (!celdas.length) continue;
        const frentes = celdas.map(c => frontOf(target, c.x, c.y));
        const usadas = new Set();
        bocas.sort((a, b) => (a.y - b.y) || (a.x - b.x))
          .forEach((w, i) => {
            const j = Math.min(i, celdas.length - 1);
            const d = celdas[j];
            let f = frentes[j];
            // Si dos bocas comparten frente, la segunda sale a la casilla libre
            // de al lado: ninguna se apila en la misma casilla.
            if (usadas.has(`${f.x},${f.y}`)) {
              const alt = [[1, 0], [-1, 0], [0, 1], [0, -1]]
                .map(([dx, dy]) => ({ x: f.x + dx, y: f.y + dy }))
                .find(c => c.x >= 0 && c.y >= 0 && c.x < target.w && c.y < target.h &&
                  target.solid[c.y * target.w + c.x] === "0" &&
                  !usadas.has(`${c.x},${c.y}`) &&
                  !(target.doors || []).some(o => o.x === c.x && o.y === c.y));
              if (alt) f = alt;
            }
            usadas.add(`${f.x},${f.y}`);
            // Mirar hacia fuera: el lado de la puerta en el que queda el frente.
            const dir = f.y > d.y ? "down" : f.y < d.y ? "up" : f.x > d.x ? "right" : "left";
            entry.outdoorWarps.push({ x: w.x, y: w.y, to: destId, tx: f.x, ty: f.y, dir });
            // La puerta de fuera apunta a la caseta y entra por esta boca.
            const puerta = (target.doors || []).find(o => o.x === d.x && o.y === d.y);
            if (puerta) { puerta.to = g.id; puerta.entry = { x: w.x, y: w.y }; }
          });
      }
      const pair = [...sides];
      if (pair.length === 2) gatePairs.push({ a: pair[0], b: pair[1], gate: g.id });
      gates.push(entry);
      entries.push(entry);
      info.push({ pret: g.pret, id: g.id, w: entry.w, h: entry.h, doors: 0, warps: entry.outdoorWarps.length, npcs: 0, trees: 0, caseta: pair });
    } catch (err) {
      warnings.push(`${g.pret}: ${err.message}`);
    }
  }
  // Frente de cada puerta: la casilla de la calle a la que se sale del edificio.
  // Se calcula en el mapa de fuera y viaja con la puerta; si no, la salida caía
  // encima del propio warp y el jugador volvía a entrar (bucle de caseta).
  // El frente no puede ser otra puerta del mismo mapa (las de dos hojas
  // seguidas): si lo es, se prueba el lado siguiente.
  // Componente pisable más grande de un mapa de fuera: el frente de una puerta
  // tiene que dar a la calle, no a un jardín cerrado de dos casillas.
  const compsOf = e => {
    const w = e.w, h = e.h;
    const comp = new Int32Array(w * h).fill(-1);
    const sizes = [];
    for (let i = 0; i < w * h; i++) {
      if (comp[i] >= 0 || e.solid[i] !== "0") continue;
      const id = sizes.length, st = [i];
      comp[i] = id;
      let n = 0;
      while (st.length) {
        const c = st.pop(); n++;
        const cx = c % w, cy = (c / w) | 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cx + dx, ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          if (comp[j] < 0 && e.solid[j] === "0") { comp[j] = id; st.push(j); }
        }
      }
      sizes.push(n);
    }
    const main = sizes.length ? sizes.indexOf(Math.max(...sizes)) : -1;
    return { comp, main };
  };
  const calleDe = new Map();
  const calle = e => {
    if (!calleDe.has(e.id)) calleDe.set(e.id, compsOf(e));
    return calleDe.get(e.id);
  };
  // Frente de la puerta: la casilla de al lado por la que se sale. Se prefiere
  // la calle principal, luego cualquier casilla pisable y luego el agua (las
  // bocas de las Islas Espuma se alcanzan surfeando). Nunca otra puerta.
  const frenteLibre = (e, d) => {
    const { comp, main } = calle(e);
    const agua = e.layers?.find(l => l.name === "Water")?.data || null;
    const dentro = (nx, ny) => nx >= 0 && ny >= 0 && nx < e.w && ny < e.h;
    const esPuerta = (nx, ny) => e.doors.some(o => o !== d && o.x === nx && o.y === ny);
    const lados = [[0, 1], [0, -1], [-1, 0], [1, 0]];
    for (const [ox, oy] of lados) {
      const nx = d.x + ox, ny = d.y + oy;
      if (dentro(nx, ny) && e.solid[ny * e.w + nx] === "0" && comp[ny * e.w + nx] === main && !esPuerta(nx, ny)) {
        return { x: nx, y: ny };
      }
    }
    for (const [ox, oy] of lados) {
      const nx = d.x + ox, ny = d.y + oy;
      if (dentro(nx, ny) && e.solid[ny * e.w + nx] === "0" && !esPuerta(nx, ny)) return { x: nx, y: ny };
    }
    for (const [ox, oy] of lados) {
      const nx = d.x + ox, ny = d.y + oy;
      if (dentro(nx, ny) && agua && agua[ny * e.w + nx] > 0 && !esPuerta(nx, ny)) return { x: nx, y: ny };
    }
    return frontOf(e, d.x, d.y);
  };
  for (const e of entries) {
    // Una puerta de dos casillas seguidas abre dos veces el mismo edificio y su
    // frente cae en la otra hoja: se queda la que tiene calle delante.
    e.doors = e.doors.filter(d => {
      const f = d.front || frenteLibre(e, d);
      return !e.doors.some(o => o !== d && o.to === d.to && o.x === f.x && o.y === f.y);
    });
    for (const d of e.doors) {
      if (!d.front) d.front = frenteLibre(e, d);
      const key = `${e.id}:${d.x},${d.y}`;
      const prev = doors[key] || {};
      const dest = d.to || "";
      doors[key] = {
        name: prev.name || (dest.startsWith("fr:") ? dest.slice(3) : dest),
        entry: d.entry || prev.entry,
        front: d.front
      };
    }
  }
  // Portillo: si el frente de una puerta cae en un recinto cerrado (la valla de
  // la guardería de la Ruta 5, el patio de una casa), se abre la casilla sólida
  // que lo separa de la calle. Sin esto la puerta no se puede pisar.
  for (const e of entries) {
    const w = e.w, h = e.h;
    for (const d of e.doors) {
      if (!d.front) continue;
      for (let intento = 0; intento < 3; intento++) {
        const { comp, main } = compsOf(e);
        const pocket = comp[d.front.y * w + d.front.x];
        if (pocket < 0 || pocket === main) break;
        let abierta = false;
        for (let i = 0; i < w * h && !abierta; i++) {
          if (e.solid[i] !== "1") continue;
          const x = i % w, y = (i - x) / w;
          let toca = false, calle = false;
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nx = x + dx, ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
            const c = comp[ny * w + nx];
            if (c === pocket) toca = true;
            else if (c === main) calle = true;
          }
          if (toca && calle) {
            e.solid = e.solid.slice(0, i) + "0" + e.solid.slice(i + 1);
            abierta = true;
          }
        }
        if (!abierta) break;
      }
    }
  }
  // Los pares con caseta no son enlaces: quitarlos del cálculo del borde evita
  // los cuatro avisos de "sin casilla pisable".
  const porCaseta = new Set();
  for (const p of gatePairs) {
    porCaseta.add(p.a + ">" + p.b);
    porCaseta.add(p.b + ">" + p.a);
  }
  const links = outdoorLinks(built, porCaseta);
  return { entries, info, doors, links, gates, gatePairs, warnings: [...warnings] };
}

// Enlaces entre exteriores a partir de las conexiones del decomp. Cada mapa
// declara con qué mapa linda y en qué dirección; aquí se busca el tramo del
// borde en el que los dos mapas son pisables a la vez. El signo del `offset`
// del decomp no es fiable para todas las direcciones, así que se prueban los
// dos y gana el que más casillas comparte.
function outdoorLinks(built, skip = new Set()) {
  // El decomp nombra los mapas con constantes (MAP_ROUTE4) y aquí con el
  // nombre de carpeta (Route4): se comparan sin guiones y en mayúsculas.
  const norm = s => String(s).replace(/^MAP_/, "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  const byPret = new Map(built.map(b => [norm(b.o.pret), b]));
  const out = [];
  const seen = new Set();
  for (const { o, entry, grid, mj } of built) {
    for (const c of mj.connections || []) {
      const target = byPret.get(norm(c.map || ""));
      if (!target || target.o.id === o.id) continue;
      // Este par va por una caseta (puerta), no por el borde.
      if (skip.has(o.id + ">" + target.o.id)) continue;
      const raw = String(c.direction || "").toLowerCase();
      // El decomp dice up/down/left/right; aquí se trabaja con los puntos cardinales.
      const dir = { up: "north", down: "south", left: "west", right: "east" }[raw] || raw;
      const off = Number(c.offset || 0);
      const pair = { from: o.id, to: target.o.id, dir };
      if (seen.has(pair.from + ">" + pair.to)) continue;
      const which = dir === "north" || dir === "south" ? "y" : "x";
      let best = null;
      for (const sign of [1, -1]) {
        const cells = [];
        if (which === "y") {
          const ay = dir === "north" ? 0 : entry.h - 1;
          const by = dir === "north" ? target.entry.h - 1 : 0;
          for (let x = 1; x < entry.w - 1; x++) {
            const nx = x + off * sign;
            if (nx < 1 || nx >= target.entry.w - 1) continue;
            if (grid[ay * entry.w + x] && target.grid[by * target.entry.w + nx]) cells.push({ x, y: ay, tx: nx, ty: by });
          }
        } else {
          const ax = dir === "east" ? entry.w - 1 : 0;
          const bx = dir === "east" ? 0 : target.entry.w - 1;
          for (let y = 1; y < entry.h - 1; y++) {
            const ny = y + off * sign;
            if (ny < 1 || ny >= target.entry.h - 1) continue;
            if (grid[y * entry.w + ax] && target.grid[ny * target.entry.w + bx]) cells.push({ x: ax, y, tx: bx, ty: ny });
          }
        }
        if (!best || cells.length > best.length) best = cells;
      }
      if (!best || !best.length) {
        warnings.push(`${o.pret}: conexión con ${target.o.pret} sin casilla pisable en el borde`);
        continue;
      }
      // Casilla central del tramo: es la que se usa para entrar y salir.
      const mid = best[Math.floor(best.length / 2)];
      const back = best[Math.floor(best.length / 2)];
      const towards = { north: "up", south: "down", east: "right", west: "left" }[dir];
      const opposite = { up: "down", down: "up", left: "right", right: "left" }[towards];
      out.push({ from: o.id, x: mid.x, y: mid.y, to: target.o.id, tx: mid.tx, ty: mid.ty, dir: towards });
      out.push({ from: target.o.id, x: back.tx, y: back.ty, to: o.id, tx: back.x, ty: back.y, dir: opposite });
      seen.add(o.id + ">" + target.o.id);
      seen.add(target.o.id + ">" + o.id);
    }
  }
  return out;
}

const ROUTES = [
  { pret: "Route21_North", id: "route21n", name: "Ruta 21 (norte)", zone: "ruta_mar" },
  { pret: "Route21_South", id: "route21s", name: "Ruta 21 (sur)", zone: "ruta_mar" },
  // Las dos rutas del Puente Pepita comparten la hierba de la Ruta 1: son rutas
  // de campo, no de costa.
  { pret: "Route24", id: "route24", name: "Ruta 24", zone: "ruta1" },
  { pret: "Route25", id: "route25", name: "Ruta 25", zone: "ruta1" }
];

export async function generateRoutes(outDir) {
  const entries = [];
  for (const r of ROUTES) {
    // El mismo conversor que los interiores y las cuevas: compone los metatiles
    // del layout con sus paletas y saca la colisión de cada bloque.
    const rec = await buildInterior(r.pret, "ruta", outDir, new Set());
    const entry = rec.entry;
    entry.id = r.id;
    entry.name = r.name;
    entry.kind = "route";
    entry.zone = r.zone;
    entry.frType = null;
    entry.frTown = null;
    entry.frDoor = null;
    entry.doors = [];
    // Objetos del suelo y entrenadores, en su casilla del decomp: el mapa es el
    // propio layout, así que no hay que proyectar coordenadas como en las rutas
    // Tiled. La bola bloquea el paso hasta recogerse, de ahí `placeItems`.
    entry.frNpcs = await routeTrainers(r.pret, rec.objects || []);
    // Y las personas que no combaten: solo hablan y dan pistas.
    entry.frPeople = peopleOf(rec.objects || []);
    // Árboles cortables del mapa, con su casilla del decomp.
    entry.frTrees = (rec.objects || [])
      .filter(o => /CUT_TREE/.test(o.gfx || ""))
      .map(o => ({ x: o.x, y: o.y }));
    // Botones de guion de la ruta (coordenada del `coord_event` del decomp).
    const triggerNames = ROUTE_TRIGGERS[r.pret] || {};
    const mj = await getJson(`data/maps/${r.pret}/map.json`);
    entry.triggers = (mj.coord_events || [])
      .filter(e => e.type === "trigger" && triggerNames[e.script])
      .map(e => ({ x: e.x, y: e.y, script: triggerNames[e.script] }));
    // La ruta no tiene warps propios: se entra y se sale por los enlaces de
    // `kanto-links.js`. La casilla de entrada es la primera pisable del borde
    // norte, por si un warp de la ruta la necesita.
    const walkable = (x, y) => entry.solid[y * entry.w + x] === "0";
    const edge = (y, nx) => {
      for (let d = 0; d < entry.w; d++) {
        for (const x of [nx - d, nx + d]) {
          if (x < 0 || x >= entry.w) continue;
          if (walkable(x, y)) return { x, y };
        }
      }
      return null;
    };
    entry.entry = edge(1, Math.floor(entry.w / 2)) || emptyEntry(entry);
    // Las bolas se colocan después de fijar la entrada: `placeItems` mide si la
    // bola corta el camino desde ella, y sin entrada buena descartaba todas (a
    // la Ruta 25 le pasaba: su entrada por defecto caía en un árbol).
    entry.frItems = placeItems(entry, rec.items || [], []);
    entries.push(entry);
  }
  return { entries };
}

// Entrada de una ruta cuando el borde norte está cerrado: la primera casilla
// pisable del mapa (la Ruta 25 tiene árboles en toda la fila 1).
function emptyEntry(entry) {
  for (let y = 1; y < entry.h - 1; y++) {
    for (let x = 1; x < entry.w - 1; x++) {
      if (entry.solid[y * entry.w + x] === "0") return { x, y };
    }
  }
  return { x: Math.floor(entry.w / 2), y: Math.floor(entry.h / 2) };
}

// Personaje principal del edificio en el decomp: a quién representa el NPC
// (enfermera, dependiente, líder, profesor) y dónde está.
const LEADER_GFX = /(BROCK|MISTY|LT_SURGE|SURGE|ERIKA|KOGA|SABRINA|BLAINE|GIOVANNI)/;
function mainObject(objects, type, name = "") {
  if (!objects?.length) return null;
  if (type === "centro") return objects.find(o => /NURSE/.test(o.gfx)) || null;
  if (type === "tienda") return objects.find(o => /CLERK|MART_EMPLOYEE|RECEPTIONIST|WORKER_F/.test(o.gfx)) || null;
  if (type === "gimnasio") return objects.find(o => LEADER_GFX.test(o.gfx))
    || objects.find(o => LEADER_GFX.test(o.script)) || null;
  // Solo el laboratorio de Paleta tiene de dueño al profesor (Prof. Tejo). En
  // los demás laboratorios (el de Canela) la gente es del propio mapa, así que
  // no se toma a nadie como personaje principal: si no, el científico se perdía.
  if (type === "laboratorio") {
    if (!/^PalletTown_/.test(name)) return null;
    return objects.find(o => /PROF_OAK/.test(o.gfx)) || objects.find(o => /SCIENTIST/.test(o.gfx)) || null;
  }
  if (type === "torre") return objects.find(o => /CHANNELER|MEDIUM/.test(o.gfx)) || null;
  return null;
}

// Objetos que no son personas (objetos del suelo, muebles, carteles...).
// Los nombres van anclados a guion bajo: sin anclar, /ROCK/ se comía a los
// ROCKER y a los ROCKET_M (y /SEA/ a SEAGALLOP), que sí son personas.
const PROP_GFX = /(^|_)(ITEM_BALL|POKEDEX|CUT_TREE|BOULDER|SIGN|FOSSIL|TOWN_MAP|TV|CUSHION|FLOWER|ROCK|TREE|DOOR|STATUE|SEA|DECORATION|NOTEBOOK|CLIPBOARD|ZAPDOS|ARTICUNO|MOLTRES|MEWTWO|MEW)(_|$)/;
// Las aves legendarias y Mewtwo/Mew son `object_events` de encuentro, no
// personas: sin esto el Zapdos de la Central Eléctrica entraba como un vecino
// sin frase en mitad de la sala.

// El resto de personas del mapa (ayudantes, viandantes, entrenadores del
// gimnasio), sin el personaje principal, para poblar los interiores.
// Las frases del decomp llegan en inglés: se traducen con `firered-npcs-es.js`
// manteniendo el corte en páginas de las cajas del juego.
const enEspanol = arr => (Array.isArray(arr) ? arr.map(t => NPC_ES[t] ?? t) : arr);

// Personajes cuyo guion es un menú y no una frase suelta: el juego les da su
// propia pantalla (las fichas del Casino).
const NPC_ROLE = {
  CeladonCity_GameCorner_EventScript_CoinsClerk: "coins",
  CeladonCity_GameCorner_EventScript_Fisher: "coins10"
};

async function secondaryObjects(objects, main, name = "") {
  if (!objects?.length) return [];
  const parties = await trainerParties();
  const refs = await trainerPartyRefs();
  // Todos los entrenadores del repositorio traen su clase real de
  // `src/data/trainers.h` (gimnasios, Dojo, Silph S.A., Mansión, Calle
  // Victoria...), no el «Entrenador» genérico. Las plantas sin puerta a la
  // calle solo reciben entrenadores.
  const classes = await trainerClasses();
  const onlyTrainers = EXTRA_TRAINER_MAPS.has(name);
  return objects
    .filter(o => o !== main && o.gfx && o.gfx !== "0" && !PROP_GFX.test(o.gfx))
    .filter(o => !/INVISIBLE/.test(o.movement || ""))
    .filter(o => !onlyTrainers || /TRAINER_TYPE_(?!NONE)/.test(o.trainer))
    .map(o => {
      const trainer = /TRAINER_TYPE_(?!NONE)/.test(o.trainer);
      const team = trainer ? parties.get(refs.get(o.trainerId) || "") : null;
      // Clase del entrenador: los reclutas del Team Rocket y la Calle Victoria
      // dan el sprite y el nombre del combate (`npc.cls`).
      let cls = null;
      if (trainer) {
        const base = TRAINER_CLASS_ES[classes.get(o.trainerId)] || null;
        cls = base === "Entrenador guay" && /COOLTRAINER_F/.test(o.gfx) ? "Entrenadora guay" : base;
        if (!cls && /^TRAINER_TEAM_ROCKET/.test(o.trainerId || "")) cls = "Team Rocket";
      }
      return {
        kind: trainer ? "trainer" : "npc",
        gfx: o.gfx.replace(/^OBJ_EVENT_GFX_/, ""),
        ...(cls ? { cls } : {}),
        x: o.x, y: o.y, dir: o.dir,
        // Papel de guion de algunos personajes con menú propio (el Casino).
        ...(NPC_ROLE[o.script] ? { role: NPC_ROLE[o.script] } : {}),
        // Gurús Pesca: su guion entrega una caña con las páginas del decomp.
        ...(o.gift ? { role: "rod", gift: o.gift } : {}),
        // Equipo real de los entrenadores del decomp (Calle Victoria, etc.).
        ...(team?.length ? { team, reward: 10 * Math.max(...team.map(t => t[1])) } : {}),
        // Solo si el decomp trae texto/nombre para este personaje.
        ...(o.name ? { name: nombreNpc(o.name) } : {}),
        ...(o.text ? { text: enEspanol(o.text) } : {}),
        ...(o.intro ? { intro: enEspanol(o.intro) } : {}),
        ...(o.post ? { post: enEspanol(o.post) } : {})
      };
    });
}

// ------------------------- Reparto puerta -> mapa ----------------------
const TOWN = {
  pallet: "PalletTown", viridian: "ViridianCity", pewter: "PewterCity", cerulean: "CeruleanCity",
  vermilion: "VermilionCity", celadon: "CeladonCity", lavender: "LavenderTown",
  fuchsia: "FuchsiaCity", saffron: "SaffronCity", cinnabar: "CinnabarIsland"
};
const HOUSES = {
  pallet: ["PalletTown_PlayersHouse_1F", "PalletTown_RivalsHouse"],
  viridian: ["ViridianCity_House"],
  pewter: ["PewterCity_House1", "PewterCity_House2"],
  cerulean: ["CeruleanCity_House1", "CeruleanCity_House2", "CeruleanCity_House3", "CeruleanCity_House4", "CeruleanCity_House5"],
  vermilion: ["VermilionCity_House1", "VermilionCity_House2", "VermilionCity_House3"],
  celadon: ["CeladonCity_House1"],
  lavender: ["LavenderTown_House1", "LavenderTown_House2", "LavenderTown_VolunteerPokemonHouse"],
  fuchsia: ["FuchsiaCity_House1", "FuchsiaCity_House2", "FuchsiaCity_House3", "FuchsiaCity_WardensHouse"],
  saffron: ["SaffronCity_House", "SaffronCity_MrPsychicsHouse", "SaffronCity_CopycatsHouse_1F"],
  cinnabar: []
};
// Puertas de las casas, casetas y centros de las rutas: el mapa Tiled no dice
// qué edificio hay detrás de cada fachada, así que se declara aquí la del
// repositorio que le toca. Las que no están se abren con la plantilla genérica.
//
// Las cuatro casetas de paso quedan fuera a propósito: son túneles con una
// puerta en cada lado, y el lado de enfrente no lleva a nada de este juego. La
// entrada sur del Bosque Verde de la Ruta 2 (20,52) sale a `ViridianForest`,
// que no está importado; el edificio del este (33,47) sale a su otra puerta,
// más al norte de la Ruta 2, que el mapa Tiled no tiene; y `Route6_NorthEntrance`
// (27,7) y `Route8_WestEntrance` (14,8) salen a puertas de Azafrán que su mapa
// no dibuja, porque esas dos casetas solo están pintadas desde el lado de la
// ruta. Enlazadas, todas esas salidas caían en el respaldo `to: "town"` y
// devolvían al frente de la misma puerta por la que se entraba, así que cruzar
// no servía de nada. Con la plantilla genérica cada una tiene una sola salida a
// la ruta y funciona.
const ROUTE_DOORS = {
  // Centros Pokémon de las rutas 4 y 10 (con su enfermera, su planta alta y su
  // salida a la ruta).
  "route4:22,19": "Route4_PokemonCenter_1F",
  "route10:13,25": "Route10_PokemonCenter_1F",
  // La casa de pesca del repo (`Route12_FishingHouse`, la del hermano del gurú
  // con la SUPERCAÑA) se abre desde una puerta de pueblo, no de ruta: la Ruta 12
  // no dibuja ningún edificio y la casa suelta de la Ruta 6 está a dieciséis
  // casillas del agua, así que allí no había dónde pescar. Va a la casa de la
  // orilla de Ciudad Carmín (`TOWN_DOORS`), con el mar a una casilla.
  // Central Eléctrica: su portón da al mapa del repositorio (Zapdos y las
  // bolas de objeto de dentro).
  "route10:8,46": "PowerPlant"
};
// Puertas de pueblo que no abren su casa de plantilla, sino un interior del
// repositorio. La casa del gurú de pesca va a la orilla de Isla Canela: su
// puerta mira al mar y desde ahí se puede pescar. Es una casa de plantilla (la
// isla no tiene casas del repo), así que no se quita ninguna.
const TOWN_DOORS = {
  "cinnabar:11,9": "Route12_FishingHouse"
};
// Raíces de interior que no salen de ninguna puerta de pueblo. La Liga entera
// se siembra para que el límite de interiores no deje fuera ninguna sala del
// Alto Mando, la del Campeón ni el Salón de la Fama.
const EXTRA_ROOTS = [
  "PokemonLeague_LoreleisRoom",
  "PokemonLeague_BrunosRoom",
  "PokemonLeague_AgathasRoom",
  "PokemonLeague_LancesRoom",
  "PokemonLeague_ChampionsRoom",
  "PokemonLeague_HallOfFame"
];
// Plantas del Escondite Rocket que se llegan por dentro y no por una puerta
// de pueblo: se siembran para que entren antes del límite de interiores.
const ROCKET_HIDEOUT_ROOMS = [
  "RocketHideout_B2F", "RocketHideout_B3F", "RocketHideout_B4F", "RocketHideout_Elevator"
];

function pickFor(town, type, index) {
  const t = TOWN[town];
  if (!t) return null;
  if (type === "centro") return `${t}_PokemonCenter_1F`;
  if (type === "gimnasio") return `${t}_Gym`;
  if (type === "tienda") return town === "celadon" ? "CeladonCity_DepartmentStore_1F" : `${t}_Mart`;
  if (type === "laboratorio") return town === "pallet" ? "PalletTown_ProfessorOaksLab"
    : town === "cinnabar" ? "CinnabarIsland_PokemonLab_Entrance" : null;
  if (type === "torre") return "PokemonTower_1F";
  if (type === "bici") return town === "cerulean" ? "CeruleanCity_BikeShop" : null;
  // Edificios con nombre propio que el detector de fachada no ve: cada uno
  // lleva su mapa del repositorio (el Museo tiene planta baja y primera).
  if (type === "museo") return town === "pewter" ? "PewterCity_Museum_1F" : null;
  if (type === "casino") return town === "celadon" ? "CeladonCity_GameCorner" : null;
  if (type === "dojo") return town === "saffron" ? "SaffronCity_Dojo" : null;
  if (type === "silph") return town === "saffron" ? "SilphCo_1F" : null;
  // La Liga entra por la sala de Nívea: el resto del Alto Mando y la sala del
  // Campeón se encadenan desde sus warps, como en el juego original.
  if (type === "liga") return "PokemonLeague_LoreleisRoom";
  // Solo las casas de la propia ciudad. A las fachadas con casa de más les
  // toca la plantilla vacía; antes se rellenaban con casas de otras ciudades y
  // rutas, y en Azulona aparecía el gurú de pesca de la Ruta 12.
  return (HOUSES[town] || [])[index] ?? null;
}

export async function generateFirered(outDir, dataDir, towns, routes = [], preDoors = null) {
  mkdirSync(outDir, { recursive: true });
  const doors = {};                       // "ciudad:x,y" -> nombre del repo
  const townOf = new Map();               // nombre -> { town, x, y } de su puerta
  const wanted = new Map();               // nombre -> tipo (para la etiqueta)
  // Cada puerta del juego apunta al interior del repositorio que le toca. El
  // tipo (Centro, tienda, gimnasio, casa) lo pone tools/build-kanto.mjs mirando
  // el tejado de cada edificio, así que aquí solo se traduce a su mapa.
  // Puertas de los exteriores del decomp: el warp ya dice a qué mapa del
  // repositorio entra, así que no hay que repartir interiores por tejados.
  if (preDoors) {
    for (const [key, val] of Object.entries(preDoors)) {
      const name = typeof val === "string" ? val : val?.name;
      if (!name) continue;
      const [town, xy] = key.split(":");
      const [x, y] = String(xy || "").split(",").map(Number);
      if (!town || !Number.isFinite(x) || !Number.isFinite(y)) continue;
      const type = doorTypeOf(name);
      doors[key] = name;
      if (!wanted.has(name)) wanted.set(name, type);
      if (!townOf.has(name)) townOf.set(name, { town, x, y });
    }
  }
  for (const town of preDoors ? [] : towns) {
    let houseIndex = 0;
    for (const d of town.doors || []) {
      const type = d.type || "casa";
      const name = TOWN_DOORS[`${town.id}:${d.x},${d.y}`] || pickFor(town.id, type, houseIndex);
      if (!name) continue;
      if (type === "casa") houseIndex++;
      doors[`${town.id}:${d.x},${d.y}`] = name;
      if (!wanted.has(name)) wanted.set(name, type);
      if (!townOf.has(name)) townOf.set(name, { town: town.id, x: d.x, y: d.y });
    }
  }
  // Las rutas también tienen puertas: casetas del Paso Subterráneo, centros
  // Pokémon y la Central Eléctrica (`ROUTE_DOORS`). Se reparten igual que las
  // de pueblo, así que el interior sale al frente de su puerta y conserva sus
  // personajes del repositorio.
  for (const route of routes) {
    for (const d of route.doors || []) {
      const name = ROUTE_DOORS[`${route.id}:${d.x},${d.y}`];
      if (!name) continue;
      const type = d.type || "casa";
      doors[`${route.id}:${d.x},${d.y}`] = name;
      if (!wanted.has(name)) wanted.set(name, type);
      if (!townOf.has(name)) townOf.set(name, { town: route.id, x: d.x, y: d.y });
    }
  }

  // Salas que no cuelgan de una puerta de pueblo: la Liga de la Meseta Añil se
  // enlaza desde una casilla fija del mapa, así que se siembra a mano y el
  // recorrido de warps trae el resto del Alto Mando y la sala del Campeón.
  for (const name of EXTRA_ROOTS) if (!wanted.has(name)) wanted.set(name, "liga");
  for (const name of ROCKET_HIDEOUT_ROOMS) if (!wanted.has(name)) wanted.set(name, typeOfName(name));

  // Grafo de interiores: cada escalera, ascensor o puerta interior del repo
  // lleva a otro mapa (2F, 3F, azotea...). Se recorren todos los destinos para
  // que cada salida tenga su propio mapa y no se salga al pueblo por ellas.
  const MAX_INTERIORS = 130;
  const queue = [...wanted.keys()];
  const seen = new Set(queue);
  const repoWarps = new Map();            // nombre -> warps del repo
  while (queue.length) {
    const name = queue.shift();
    const mj = await getJson(`data/maps/${name}/map.json`);
    const table = await mapNames();
    const warps = (mj.warp_events || []).map((e, i) => ({
      id: i, x: e.x, y: e.y, destId: e.dest_warp_id,
      dest: resolveMapName(table, e.dest_map)
    }));
    repoWarps.set(name, warps);
    for (const w of warps) {
      if (!w.dest || seen.has(w.dest)) continue;
      if (LINK_ROOMS.test(w.dest)) continue;
      if (!(await isInteriorMap(w.dest))) continue;
      if (seen.size >= MAX_INTERIORS) {
        if (!warnings.includes("límite de interiores")) warnings.push("límite de interiores");
        continue;
      }
      seen.add(w.dest);
      if (!wanted.has(w.dest)) wanted.set(w.dest, typeOfName(w.dest));
      queue.push(w.dest);
    }
  }

  const interiorNames = new Set(wanted.keys());
  const built = new Map();
  const failed = new Set();
  for (const [name, type] of wanted) {
    try {
      built.set(name, await buildInterior(name, type, outDir, interiorNames));
    } catch (err) {
      failed.add(name);
      warnings.push(`${name}: ${err.message}`);
    }
  }

  // Plantas que llegan al mismo ascensor (cada una con su casilla de botón).
  const elevatorCells = new Map();
  for (const [name, b] of built) for (const w of b.warps) {
    if (!w.dest || !ELEVATOR.test(w.dest)) continue;
    if (!elevatorCells.has(w.dest)) elevatorCells.set(w.dest, []);
    elevatorCells.get(w.dest).push({ map: name, x: w.x, y: w.y });
  }

  const entries = [];
  const meta = {};
  for (const [name, b] of built) {
    const where = townOf.get(name) || null;
    const frWarps = [];
    // El ascensor no tiene salidas propias en el decomp (`MAP_DYNAMIC`, la lista
    // de plantas la abre el guion): su botón ofrece como plantas los mapas que
    // llevan a ese ascensor. Sin esto la cabina se quedaba sin warps y el
    // jugador que entraba en ella no podía salir.
    const elevatorFloors = [];
    if (ELEVATOR.test(name)) {
      const byMap = new Map(); // una planta por mapa: varias casillas de botón
      for (const c of elevatorCells.get(name) || []) {
        if (c.map === name || byMap.has(c.map)) continue;
        const label = (/(B?\d+F|Roof)$/.exec(c.map) || [c.map])[1];
        byMap.set(c.map, { label, to: "fr:" + c.map, tx: c.x, ty: c.y });
      }
      elevatorFloors.push(...[...byMap.values()].sort((a, b) => floorRank(a.label) - floorRank(b.label)));
    }
    for (const w of b.warps) {
      if (elevatorFloors.length) {
        frWarps.push({ x: w.x, y: w.y, to: "elevator", floors: elevatorFloors });
        continue;
      }
      // Warp dentro del mismo mapa (las placas del gimnasio de Azafrán): no es
      // una salida, es un teletransporte a otra placa.
      if (w.dest === name) {
        const self = built.get(name);
        const tw = self?.warps[w.destId];
        if (tw) frWarps.push({ x: w.x, y: w.y, to: "self", tx: tw.x, ty: tw.y });
        continue;
      }
      const target = w.dest && w.dest !== name ? built.get(w.dest) : null;
      if (target) {
        const tw = target.warps[w.destId] || null;
        frWarps.push({
          x: w.x, y: w.y, to: "fr:" + w.dest,
          tx: tw ? tw.x : target.entry.entry.x, ty: tw ? tw.y : target.entry.entry.y
        });
      } else if (w.dest && ELEVATOR.test(w.dest)) {
        const cells = (elevatorCells.get(w.dest) || []).filter(c => c.map !== name);
        if (cells.length) {
          const floors = cells
            .map(c => ({
              label: (/(\d+F)$/.exec(c.map) || [c.map])[1],
              to: "fr:" + c.map, tx: c.x, ty: c.y
            }))
            .sort((a, b) => floorRank(a.label) - floorRank(b.label));
          frWarps.push({ x: w.x, y: w.y, to: "elevator", floors });
        }
      } else if (w.dest && (failed.has(w.dest) || interiorFlag.get(w.dest) === true || LINK_ROOMS.test(w.dest))) {
        // Destino interior que no se convierte (salas de enlace multijugador
        // con tilesets que no están en el repositorio): sin warp, pero la
        // casilla sigue siendo pisable para no cortar el paso.
        continue;
      } else {
        frWarps.push({ x: w.x, y: w.y, to: "town" });
      }
    }
    const mainObj = mainObject(b.objects, wanted.get(name), name);
    // Las salas de la Liga no tienen puerta a la calle (se llega por dentro),
    // pero sí llevan a su líder: se marcan como `liga` para que el juego los
    // coloque en la casilla del object_event del repo.
    const leagueRoom = /^PokemonLeague_/.test(name);
    b.entry.frNpc = where && mainObj ? { x: mainObj.x, y: mainObj.y, dir: mainObj.dir } : null;
    // Las plantas sin puerta a la calle (EXTRA_TRAINER_MAPS: Escondite Rocket
    // B1F, Silph S.A. 2F y Mansión Pokémon 2F) también traen sus entrenadores.
    const conNpc = where || leagueRoom || EXTRA_TRAINER_MAPS.has(name);
    b.entry.frNpcs = conNpc ? await secondaryObjects(b.objects, mainObj, name) : [];
    b.entry.frWarps = frWarps;
    // El ascensor del Centro Comercial enseña en su menú lo que hay en cada
    // planta, con el texto del decomp; los demás ascendores usan su número.
    if (/DepartmentStore_Elevator/.test(name)) {
      const desc = await deptStoreFloorLabels();
      if (desc.size) for (const w of frWarps) for (const f of w.floors || []) {
        if (desc.has(f.label)) f.desc = desc.get(f.label);
      }
    }
    // Carteles del repo: cada `bg_events` de tipo `sign` con su texto, que el
    // juego coloca en su celda como los carteles de los mapas propios.
    b.entry.frSigns = (b.signs || []).map(s => ({
      x: s.x, y: s.y, text: enEspanol(s.text), ...(s.slot ? { slot: s.slot } : {})
    }));
    // Diálogos de la mesa de cambio de fichas del Casino.
    if (b.entry.frNpcs.some(n => n.role)) b.entry.frCoins = await casinoCoinTexts(name);
    // Bolas de objeto y fósiles del suelo de este interior (Silph, Escondite
    // Rocket, Torre Pokémon, laboratorio de Canela): la misma colocación que en
    // las cuevas, sin tapar salidas ni cortar el paso entre ellas.
    b.entry.frItems = placeItems(b.entry, b.items || [], b.warps.map(w => ({ x: w.x, y: w.y })));
    // Flechas y casillas que frenan (gimnasio de Verde), si el mapa las tiene.
    if (b.spin?.arrows.length) {
      b.entry.frSpins = b.spin.arrows;
      b.entry.frStops = b.spin.stops;
    }
    // Solo la planta de la puerta recibe NPC (enfermera, dependiente, líder) y
    // el pueblo de salida; las plantas altas se llegan por dentro.
    b.entry.frType = where ? wanted.get(name) : leagueRoom ? "liga" : null;
    b.entry.frTown = where ? where.town : null;
    b.entry.frDoor = where ? { x: where.x, y: where.y } : null;
    entries.push(b.entry);
    meta[name] = {
      entry: b.entry.entry, label: b.entry.name, type: b.entry.frType,
      town: b.entry.frTown, door: b.entry.frDoor, warps: frWarps,
      npc: b.entry.frNpc, npcs: b.entry.frNpcs
    };
  }
  writeFileSync(join(dataDir, "firered.json"), JSON.stringify({ generatedAt: new Date().toISOString(), doors, maps: meta }, null, 1));
  if (warnings.length) console.warn("Avisos:\n  " + warnings.slice(0, 12).join("\n  "));
  return { entries, doors, meta };
}
