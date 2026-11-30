// Genera las hojas de personajes del mundo a partir de pret/pokefirered.
// Uso: node tools/build-characters.mjs
// Requiere el clon disperso en tools/pokefirered (ver GDD/CREDITS).
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import { decodePng } from "./png-decode.mjs";

const SRC = "tools/pokefirered";
const OUT = "assets/characters";
const PIC_DIR = join(SRC, "graphics/object_events/pics/people");
const TABLES = join(SRC, "src/data/object_events/object_event_pic_tables.h");

// personajes usados por el juego (tabla del pic table -> archivo de salida)
const CHARS = {
  RedNormal: "red", Blue: "blue", Giovanni: "giovanni", RocketM: "rocket_m",
  ProfOak: "prof_oak", Mom: "mom", Nurse: "nurse", Clerk: "clerk", Scientist: "scientist",
  Man: "man", Woman1: "woman1", Woman2: "woman2", Woman3: "woman3",
  LittleBoy: "little_boy", LittleGirl: "little_girl",
  BugCatcher: "bug_catcher", Youngster: "youngster", Lass: "lass", Camper: "camper",
  Picnicker: "picnicker", Hiker: "hiker", Fisher: "fisher",
  SwimmerFLand: "swimmer_f_land", SwimmerMLand: "swimmer_m_land", Sailor: "sailor",
  CooltrainerM: "cooltrainer_m", CooltrainerF: "cooltrainer_f", Biker: "biker",
  Channeler: "channeler", WorkerF: "worker_f", WorkerM: "worker_m", Rocker: "rocker",
  Beauty: "beauty", Brock: "brock", Misty: "misty", LtSurge: "lt_surge", Erika: "erika",
  Koga: "koga", Sabrina: "sabrina", Blaine: "blaine",
  Lorelei: "lorelei", Bruno: "bruno", Agatha: "agatha", Lance: "lance",
  OldMan1: "old_man_1", OldWoman: "old_woman", Gentleman: "gentleman",
  Policeman: "policeman", Chef: "chef", BlackBelt: "black_belt", CrushGirl: "crush_girl",
  TuberF: "tuber_f", TuberMLand: "tuber_m_land", FatMan: "fat_man",
  BaldingMan: "balding_man", GymGuy: "gym_guy",
  MrFuji: "mr_fuji", Bill: "bill", Daisy: "daisy", Celio: "celio",
  Captain: "captain", MGDeliveryman: "mg_deliveryman",
  GBAKid: "gba_kid", TrainerTowerDude: "trainer_tower_dude"
};

// Asignación por rol/clase para el manifiesto y la documentación.
const ROLES = {
  player: "red", rival: "blue", champion: "malvo", villain: "malvo",
  nurse: "nurse", clerk: "clerk", scientist: "scientist", professor: "prof_oak", mom: "mom",
  brock: "brock", misty: "misty", lt_surge: "lt_surge", erika: "erika", koga: "koga",
  sabrina: "sabrina", blaine: "blaine", giovanni: "giovanni",
  lorelei: "lorelei", bruno: "bruno", agatha: "agatha", lance: "lance",
  bug_catcher: "bug_catcher", youngster: "youngster", lass: "lass", camper: "camper",
  picnicker: "picnicker", hiker: "hiker", fisher: "fisher", swimmer: "swimmer_f_land",
  sailor: "sailor", cooltrainer_m: "cooltrainer_m", cooltrainer_f: "cooltrainer_f",
  biker: "biker", channeler: "channeler", worker_f: "worker_f", worker_m: "worker_m",
  rocker: "rocker", beauty: "beauty", black_belt: "black_belt", crush_girl: "crush_girl",
  tuber: "tuber_f", gentleman: "gentleman", policeman: "policeman", chef: "chef",
  old_man: "old_man_1", old_woman: "old_woman", fat_man: "fat_man", balding_man: "balding_man",
  gym_guy: "gym_guy", mr_fuji: "mr_fuji", bill: "bill", daisy: "daisy",
  celio: "celio", captain: "captain", gba_kid: "gba_kid",
  rocket: "rocket_m", admin: "rocket_m",
  // Clases de entrenador del juego.
  "Joven": "youngster", "Colegiala": "lass", "Bicho": "bug_catcher", "Cazabichos": "bug_catcher",
  "Montañés": "hiker", "Excavadora": "worker_f", "Científico": "scientist", "Pescador": "fisher",
  "Bañista": "beauty", "Marinero": "sailor", "Domador": "cooltrainer_m", "Bombera": "worker_f",
  "Médium": "channeler", "Ladrón": "rocket_m", "Sirena": "swimmer_f_land", "Técnico": "worker_m",
  "Ingeniera": "worker_f", "Aprendiz": "camper", "Vulcanóloga": "cooltrainer_f",
  "Nadadora": "swimmer_f_land", "Veterana": "cooltrainer_f", "Entrenador del gimnasio": "cooltrainer_m",
  // PNJ con nombre propio.
  "Prof. Tejo": "prof_oak", "Mamá": "mom", "Maestra Hiedra": "erika", "Malvo": "malvo",
  "Capataz Umbral": "rocket_m", "Guardia de la Liga": "policeman"
};

const snake = s => s.replace(/([a-z0-9])([A-Z])/g, "$1_$2").replace(/([A-Z])([A-Z][a-z])/g, "$1_$2").replace(/([A-Za-z])(\d)/g, "$1_$2").toLowerCase();

// --- Tablas de fotogramas del código ---
const tablesText = readFileSync(TABLES, "utf8");
const tables = {};
for (const m of tablesText.matchAll(/sPicTable_(\w+)\[\] = \{([\s\S]*?)\};/g)) {
  const frames = [...m[2].matchAll(/overworld_frame\(gObjectEventPic_(\w+),\s*(\d+),\s*(\d+),\s*(\d+)\)/g)]
    .map(f => ({ pic: f[1], w: +f[2], h: +f[3], frame: +f[4] }));
  tables[m[1]] = frames;
}

// --- Codificador PNG RGBA ---
const crcTable = (() => {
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
  for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
};
function encodePng(w, h, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy ? rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4)
      : raw.set(rgba.subarray(y * w * 4, (y + 1) * w * 4), y * (w * 4 + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))
  ]);
}

// --- Recorte y composición ---
function crop(src, fw, fh, sx, sy) {
  const out = Buffer.alloc(fw * fh * 4);
  for (let y = 0; y < fh; y++) {
    const from = ((sy + y) * src.width + sx) * 4;
    src.rgba.copy ? src.rgba.copy(out, y * fw * 4, from, from + fw * 4)
      : out.set(src.rgba.subarray(from, from + fw * 4), y * fw * 4);
  }
  return out;
}

function tintMalvo(rgba) {
  for (let i = 0; i < rgba.length; i += 4) {
    if (!rgba[i + 3]) continue;
    const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
    rgba[i] = Math.min(255, Math.round(r * 0.72 + 18));
    rgba[i + 1] = Math.min(255, Math.round(g * 0.55 + 6));
    rgba[i + 2] = Math.min(255, Math.round(b * 0.95 + 34));
  }
}

const manifest = {
  source: "pret/pokefirered · graphics/object_events/pics/people",
  sourceTables: "src/data/object_events/object_event_pic_tables.h",
  note: "9 fotogramas por hoja en el orden de animación de pret: 0 abajo quieto, 1 arriba quieto, 2 lado oeste, 3/4 caminar abajo, 5/6 arriba, 7/8 lado; el lado este se refleja en el juego.",
  frame: { width: 16, height: 32, scale: 2 },
  characters: {},
  roles: ROLES
};

mkdirSync(OUT, { recursive: true });
const missing = [];
for (const [tableName, key] of Object.entries(CHARS)) {
  const frames = tables[tableName];
  if (!frames || !frames.length) { missing.push(tableName + " (tabla)"); continue; }
  const pic = frames[0].pic;
  const file = join(PIC_DIR, snake(pic) + ".png");
  if (!existsSync(file)) { missing.push(tableName + " (" + snake(pic) + ".png)"); continue; }
  const src = decodePng(readFileSync(file));
  const fw = frames[0].w * 8, fh = frames[0].h * 8;
  if (src.height !== fh) throw new Error(`${key}: alto ${src.height} != ${fh}`);
  // 9 fotogramas de animación según la tabla (se recortan los extra, p. ej. surf o bici).
  const seq = frames.slice(0, 9);
  while (seq.length < 9) seq.push(seq[seq.length - 1]);
  const out = Buffer.alloc(fw * 9 * fh * 4);
  seq.forEach((f, i) => {
    if (f.w * 8 !== fw || f.h * 8 !== fh) throw new Error(`${key}: tamaño de fotograma inconsistente`);
    const cropBuf = crop(src, fw, fh, f.frame * fw, 0);
    for (let y = 0; y < fh; y++) {
      cropBuf.copy(out, (y * fw * 9 + i * fw) * 4, y * fw * 4, (y + 1) * fw * 4);
    }
  });
  writeFileSync(join(OUT, key + ".png"), encodePng(fw * 9, fh, out));
  manifest.characters[key] = {
    sheet: key + ".png", frameWidth: fw, frameHeight: fh, frames: 9,
    anim: {
      down: { idle: 0, walk: [3, 4] }, up: { idle: 1, walk: [5, 6] },
      left: { idle: 2, walk: [7, 8] }, right: { idle: 2, walk: [7, 8], flip: true }
    }
  };
}

// Variante de Malvo: Giovanni recoloreado (villano/campeón propio).
if (manifest.characters.giovanni) {
  const g = manifest.characters.giovanni;
  const src = decodePng(readFileSync(join(OUT, g.sheet)));
  tintMalvo(src.rgba);
  writeFileSync(join(OUT, "malvo.png"), encodePng(src.width, src.height, Buffer.from(src.rgba)));
  manifest.characters.malvo = { ...g, sheet: "malvo.png", variantOf: "giovanni", note: "Recoloreado por código para el campeón/villano Malvo." };
}

writeFileSync(join(OUT, "characters-manifest.json"), JSON.stringify(manifest, null, 2));
const js = `// Generado por tools/build-characters.mjs. No editar a mano.\nexport const CHARACTERS = ${JSON.stringify(manifest.characters, null, 2)};\nexport const CHARACTER_FRAME = ${JSON.stringify(manifest.frame)};\nexport const CHARACTER_SOURCE = ${JSON.stringify(manifest.source)};\n`;
writeFileSync(join(OUT, "characters-data.js"), js);

console.log("personajes:", Object.keys(manifest.characters).length, "· hojas en", OUT);
if (missing.length) console.log("FALTAN:", missing.join(", "));
