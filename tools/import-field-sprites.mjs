// Importa los sprites de campo de los objetos del suelo desde
// pret/pokefirered: la bola de objeto (`OBJ_EVENT_GFX_ITEM_BALL`) y el fósil
// (`OBJ_EVENT_GFX_FOSSIL`), que en Rojo Fuego son dos PNG de 16x16 en
// graphics/object_events/pics/misc. Se escalan x2, como los personajes y los
// tiles del juego, y se guardan en assets/items/<nombre>.png.
//
//   node tools/import-field-sprites.mjs
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { decodePng } from "./png-decode.mjs";

const RAW = "https://raw.githubusercontent.com/pret/pokefirered/master/";
const CACHE = "tools/.firered/cache";
const OUT = "assets/items";
const SCALE = 2;
// archivo del decomp -> nombre del sprite en assets/items
const SPRITES = {
  "item_ball": "bola-suelo",
  "fossil": "fosil-suelo"
};

function crc32(buf) {
  let c = -1;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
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

async function fetchPng(name) {
  const file = `${CACHE}/field_${name}.png`;
  if (existsSync(file)) return readFileSync(file);
  const res = await fetch(`${RAW}graphics/object_events/pics/misc/${name}.png`);
  if (!res.ok) throw new Error(`${res.status} ${name}.png`);
  const buf = Buffer.from(await res.arrayBuffer());
  writeFileSync(file, buf);
  return buf;
}

mkdirSync(CACHE, { recursive: true });
mkdirSync(OUT, { recursive: true });
for (const [file, out] of Object.entries(SPRITES)) {
  const src = decodePng(await fetchPng(file));
  const w = src.width * SCALE, h = src.height * SCALE;
  const rgba = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const si = (Math.floor(y / SCALE) * src.width + Math.floor(x / SCALE)) * 4;
    const di = (y * w + x) * 4;
    rgba[di] = src.rgba[si];
    rgba[di + 1] = src.rgba[si + 1];
    rgba[di + 2] = src.rgba[si + 2];
    rgba[di + 3] = src.rgba[si + 3];
  }
  writeFileSync(`${OUT}/${out}.png`, encodePng(w, h, rgba));
  console.log(`${out}.png ${w}x${h} (desde ${file}.png ${src.width}x${src.height})`);
}
