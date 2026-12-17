// Importa los iconos de objeto de pret/pokefirered. El decomp guarda cada icono
// como PNG indexado de 24x24 (4 bpp) y la paleta aparte, en
// graphics/items/icon_palettes/<nombre>.pal: varios objetos comparten dibujo y
// cambian solo de paleta (Poción, Superpoción, Hiperpoción y Poción Máxima son
// el mismo frasco). Aquí se sigue la tabla del propio juego
// (src/data/item_icon_table.h), se pinta cada icono con SU paleta y se guarda
// como PNG RGBA en assets/items/<objeto>.png, listo para usar con un <img>.
//
//   node tools/import-item-sprites.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { deflateSync, inflateSync } from "node:zlib";

const RAW = "https://raw.githubusercontent.com/pret/pokefirered/master";

// data/items.json (nuestro objeto) -> constante de objeto del decomp.
const ITEM_CONST = {
  pokeball: "ITEM_POKE_BALL", superball: "ITEM_GREAT_BALL", ultraball: "ITEM_ULTRA_BALL", masterball: "ITEM_MASTER_BALL",
  pocion: "ITEM_POTION", superpocion: "ITEM_SUPER_POTION", hiperpocion: "ITEM_HYPER_POTION", "pocion-maxima": "ITEM_MAX_POTION",
  revivir: "ITEM_REVIVE", "revivir-maximo": "ITEM_MAX_REVIVE",
  antidoto: "ITEM_ANTIDOTE", antiquemar: "ITEM_BURN_HEAL", antihielo: "ITEM_ICE_HEAL", despertar: "ITEM_AWAKENING",
  antiparalisis: "ITEM_PARALYZE_HEAL", "cura-total": "ITEM_FULL_HEAL", "restaurador-total": "ITEM_FULL_RESTORE",
  eter: "ITEM_ETHER", "eter-maximo": "ITEM_MAX_ETHER", elixir: "ITEM_ELIXIR", "elixir-maximo": "ITEM_MAX_ELIXIR",
  "mas-pp": "ITEM_PP_UP", pepita: "ITEM_NUGGET", "cuerda-huida": "ITEM_ESCAPE_ROPE", "caramelo-raro": "ITEM_RARE_CANDY",
  // Repelente normal, super y máximo.
  repelente: "ITEM_REPEL", "super-repelente": "ITEM_SUPER_REPEL", "repelente-maximo": "ITEM_MAX_REPEL",
  // El caramelo infinito del profesor usa el mismo sprite que el normal.
  "caramelo-infinito": "ITEM_RARE_CANDY",
  // Cañas de los Gurús Pesca y MT de los líderes de gimnasio.
  "caña-vieja": "ITEM_OLD_ROD", "caña-buena": "ITEM_GOOD_ROD", "supercaña": "ITEM_SUPER_ROD",
  // Movimientos ocultos: corte, vuelo, surf y buceo.
  "mo-corte": "ITEM_HM01", "mo-vuelo": "ITEM_HM02", "mo-surf": "ITEM_HM03", "mo-buceo": "ITEM_HM08",
  mt39: "ITEM_TM39", mt03: "ITEM_TM03", mt34: "ITEM_TM34", mt19: "ITEM_TM19",
  mt06: "ITEM_TM06", mt04: "ITEM_TM04", mt38: "ITEM_TM38", mt26: "ITEM_TM26",
  // MT del suelo: Ruta 12 (MT48), Ruta 24 (MT45) y Ruta 25 (MT43).
  mt43: "ITEM_TM43", mt45: "ITEM_TM45", mt48: "ITEM_TM48",
  // MT del suelo de Monte Luna, la Ruta 4, el Escondite Rocket, Silf. S.A. y la
  // Ruta 9.
  mt01: "ITEM_TM01", mt05: "ITEM_TM05", mt08: "ITEM_TM08", mt09: "ITEM_TM09",
  mt12: "ITEM_TM12", mt21: "ITEM_TM21", mt40: "ITEM_TM40", mt41: "ITEM_TM41",
  mt46: "ITEM_TM46", mt49: "ITEM_TM49",
  // Objetos de valor y fósiles de Monte Luna y Túnel Roca.
  perla: "ITEM_PEARL", "trocito-estrella": "ITEM_STAR_PIECE",
  "fosil-domo": "ITEM_DOME_FOSSIL", "fosil-helix": "ITEM_HELIX_FOSSIL",
  "seta-pequena": "ITEM_TINY_MUSHROOM", "seta-grande": "ITEM_BIG_MUSHROOM",
  proteina: "ITEM_PROTEIN", hierro: "ITEM_IRON", calcio: "ITEM_CALCIUM", zinc: "ITEM_ZINC", carbos: "ITEM_CARBOS", "mas-ps": "ITEM_HP_UP",
  "piedra-fuego": "ITEM_FIRE_STONE", "piedra-agua": "ITEM_WATER_STONE", "piedra-trueno": "ITEM_THUNDER_STONE",
  "piedra-hoja": "ITEM_LEAF_STONE", "piedra-lunar": "ITEM_MOON_STONE", "piedra-solar": "ITEM_SUN_STONE",
  // Bases para los objetos que el decomp no tiene: la gema de Rubí/Zafiro se
  // usa como forma de las Megapiedras (teñida por tipo en la interfaz) y la
  // caja de MT como aparato de la Pokédex.
  gema: "ITEM_RUBY", pokedex: "ITEM_TM_CASE",
  restos: "ITEM_LEFTOVERS", "baya-sitrus": "ITEM_SITRUS_BERRY", "baya-oran": "ITEM_ORAN_BERRY", "baya-lum": "ITEM_LUM_BERRY",
  "baya-aspear": "ITEM_ASPEAR_BERRY", "baya-leppa": "ITEM_LEPPA_BERRY",
  carbon: "ITEM_CHARCOAL", "agua-mistica": "ITEM_MYSTIC_WATER", "semilla-milagro": "ITEM_MIRACLE_SEED", iman: "ITEM_MAGNET",
  "cuchara-torcida": "ITEM_TWISTED_SPOON", "gafas-de-sol": "ITEM_BLACK_GLASSES", "pico-afilado": "ITEM_SHARP_BEAK",
  "punta-veneno": "ITEM_POISON_BARB", "arena-fina": "ITEM_SOFT_SAND", "piedra-dura": "ITEM_HARD_STONE",
  hechizo: "ITEM_SPELL_TAG", "colmillo-dragon": "ITEM_DRAGON_FANG", "cinta-negra": "ITEM_BLACK_BELT",
  "abrigo-metalico": "ITEM_METAL_COAT", "pañuelo-seda": "ITEM_SILK_SCARF", "garra-rapida": "ITEM_QUICK_CLAW",
  "cinta-focus": "ITEM_FOCUS_BAND", mapa: "ITEM_TOWN_MAP", "orbe-rojo": "ITEM_RED_ORB", "orbe-azul": "ITEM_BLUE_ORB"
};

const text = async url => {
  const r = await fetch(url);
  return r.ok ? await r.text() : null;
};
const bytes = async url => {
  const r = await fetch(url);
  return r.ok ? Buffer.from(await r.arrayBuffer()) : null;
};
const snake = s => s.replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2").replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();

// --- PNG indexado (8 o 4 bpp) -> índices de color ---
function decodePng(buf) {
  let o = 8, w = 0, h = 0, depth = 0, color = 0;
  const idat = [];
  while (o < buf.length) {
    const len = buf.readUInt32BE(o), type = buf.toString("ascii", o + 4, o + 8);
    const data = buf.subarray(o + 8, o + 8 + len);
    if (type === "IHDR") { w = data.readUInt32BE(0); h = data.readUInt32BE(4); depth = data[8]; color = data[9]; }
    else if (type === "IDAT") idat.push(data);
    o += 12 + len;
  }
  if (color !== 3) throw new Error("el icono no es un PNG indexado");
  const stride = Math.ceil(w * depth / 8);
  const raw = inflateSync(Buffer.concat(idat));
  const data = Buffer.alloc(stride * h);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    const cur = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let x = 0; x < stride; x++) {
      const a = x > 0 ? cur[x - 1] : 0, b = prev[x], c = x > 0 ? prev[x - 1] : 0;
      if (f === 1) cur[x] = (cur[x] + a) & 255;
      else if (f === 2) cur[x] = (cur[x] + b) & 255;
      else if (f === 3) cur[x] = (cur[x] + ((a + b) >> 1)) & 255;
      else if (f === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        cur[x] = (cur[x] + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
      }
    }
    cur.copy(data, y * stride);
    prev = cur;
  }
  return { w, h, depth, stride, data };
}

// --- PNG RGBA de 8 bpp ---
const CRC = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
const crc32 = buf => {
  let c = -1;
  for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4), crc = Buffer.alloc(4), t = Buffer.from(type, "ascii");
  len.writeUInt32BE(data.length);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, crc]);
};
function encodePng(w, h, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const stride = w * 4;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0))
  ]);
}

const table = await text(`${RAW}/src/data/item_icon_table.h`);
if (!table) throw new Error("no se pudo leer item_icon_table.h");
const icons = {};
for (const m of table.matchAll(/\[(ITEM_[A-Z0-9_]+)\]\s*=\s*\{\s*(gItemIcon_[A-Za-z0-9_]+),\s*(gItemIconPalette_[A-Za-z0-9_]+)\s*\}/g)) {
  icons[m[1]] = {
    // La MT comparte dibujo (`tm_hm.png`) y cambia la paleta según el tipo.
    icon: snake(m[2].replace(/^gItemIcon_/, "")).replace(/^tmhm$/, "tm_hm"),
    pal: snake(m[3].replace(/^gItemIconPalette_/, "")).replace(/tmhm$/, "tm_hm")
  };
}

mkdirSync("assets/items", { recursive: true });
const hechos = [], faltan = [];
for (const [key, constant] of Object.entries(ITEM_CONST)) {
  const entry = icons[constant];
  if (!entry) { faltan.push(`${key} (${constant} no está en la tabla)`); continue; }
  const [png, palTxt] = await Promise.all([
    bytes(`${RAW}/graphics/items/icons/${entry.icon}.png`),
    text(`${RAW}/graphics/items/icon_palettes/${entry.pal}.pal`)
  ]);
  if (!png || !palTxt) { faltan.push(`${key} (sin ${!png ? entry.icon + ".png" : entry.pal + ".pal"})`); continue; }
  const pal = palTxt.trim().split(/\r?\n/).slice(3).map(l => l.split(/\s+/).map(Number));
  const img = decodePng(png);
  const rgba = Buffer.alloc(img.w * img.h * 4);
  for (let y = 0; y < img.h; y++) {
    for (let x = 0; x < img.w; x++) {
      let idx;
      if (img.depth === 8) idx = img.data[y * img.stride + x];
      else {
        const byte = img.data[y * img.stride + (x >> 1)];
        idx = x % 2 ? byte & 0x0f : byte >> 4;
      }
      const i = (y * img.w + x) * 4;
      const c = idx === 0 ? null : pal[idx];          // el índice 0 es transparente
      if (!c) continue;
      rgba[i] = c[0]; rgba[i + 1] = c[1]; rgba[i + 2] = c[2]; rgba[i + 3] = 255;
    }
  }
  writeFileSync(`assets/items/${key}.png`, encodePng(img.w, img.h, rgba));
  hechos.push(key);
}

// Lista de objetos con sprite, para que la interfaz no pida los que no hay.
writeFileSync("assets/items/index.json", JSON.stringify(hechos.sort()));
console.log(`Iconos de objeto: ${hechos.length} importados en assets/items/`);
if (faltan.length) console.log(`Sin icono en el decomp (${faltan.length}): ${faltan.join(", ")}`);
