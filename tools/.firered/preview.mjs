// Compone una imagen de un mapa fr:* a partir de su hoja PNG (solo para revisar).
import { readFileSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { decodePng } from "../png-decode.mjs";

const maps = JSON.parse(readFileSync("data/kanto/maps.json", "utf8")).maps;
const byId = Object.fromEntries(maps.map(m => [m.id, m]));

const CRC = (() => { const t = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c; } return t; })();
const crc32 = b => { let c = -1; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ -1) >>> 0; };
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const b = Buffer.concat([Buffer.from(t, "ascii"), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(b)); return Buffer.concat([l, b, c]); };
function png(w, h, rgba) {
  const stride = w * 4, raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ih), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

for (const id of process.argv.slice(2)) {
  const def = byId[id];
  if (!def) { console.log("sin mapa", id); continue; }
  const T = 32, W = def.w * T, H = def.h * T;
  const out = Buffer.alloc(W * H * 4);
  for (let i = 0; i < W * H; i++) { out[i * 4] = 40; out[i * 4 + 1] = 40; out[i * 4 + 2] = 40; out[i * 4 + 3] = 255; }
  const ts = def.tilesets[0];
  const img = decodePng(readFileSync("assets" + ts.image.replace("/assets", "")));
  for (const layer of def.layers) {
    for (let i = 0; i < def.w * def.h; i++) {
      const gid = layer.data[i]; if (!gid) continue;
      const tid = gid - ts.firstgid;
      const sx = (tid % ts.columns) * T, sy = Math.floor(tid / ts.columns) * T;
      const dx = (i % def.w) * T, dy = Math.floor(i / def.w) * T;
      for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
        const si = ((sy + y) * img.width + sx + x) * 4;
        if (!img.rgba[si + 3]) continue;
        const di = ((dy + y) * W + dx + x) * 4;
        out[di] = img.rgba[si]; out[di + 1] = img.rgba[si + 1]; out[di + 2] = img.rgba[si + 2]; out[di + 3] = 255;
      }
    }
  }
  const file = `tools/.firered/preview/${id.replace(/[:\/]/g, "_")}.png`;
  writeFileSync(file, png(W, H, out));
  console.log(file, W + "x" + H);
}
