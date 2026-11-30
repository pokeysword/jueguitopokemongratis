// Decoder PNG mínimo (8/4/2/1 bits, color type 0/2/3/4/6, sin interlazado).
// Devuelve {width,height,rgba,palette}. Pensado para las hojas de pret.
import { inflateSync } from "node:zlib";

export function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error("No es PNG");
  let off = 8, w = 0, h = 0, depth = 0, color = 0, interlace = 0;
  let plte = null, trns = null;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString("ascii", off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === "IHDR") {
      w = data.readUInt32BE(0); h = data.readUInt32BE(4);
      depth = data[8]; color = data[9]; interlace = data[12];
    } else if (type === "PLTE") plte = Buffer.from(data);
    else if (type === "tRNS") trns = Buffer.from(data);
    else if (type === "IDAT") idat.push(Buffer.from(data));
    else if (type === "IEND") break;
    off += 12 + len;
  }
  if (interlace) throw new Error("PNG entrelazado no soportado");
  const raw = inflateSync(Buffer.concat(idat));
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[color];
  if (!channels) throw new Error("Color type no soportado: " + color);
  const bpp = Math.max(1, Math.ceil((channels * depth) / 8));
  const stride = Math.ceil((w * channels * depth) / 8);
  const out = Buffer.alloc(stride * h);
  let pos = 0;
  for (let y = 0; y < h; y++) {
    const filter = raw[pos++];
    const line = raw.subarray(pos, pos + stride); pos += stride;
    const dst = out.subarray(y * stride, (y + 1) * stride);
    const prev = y ? out.subarray((y - 1) * stride, y * stride) : Buffer.alloc(stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? dst[x - bpp] : 0;
      const b = prev[x], c = x >= bpp ? prev[x - bpp] : 0;
      let v = line[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      } else if (filter !== 0) throw new Error("Filtro PNG " + filter);
      dst[x] = v & 255;
    }
  }
  const rgba = new Uint8Array(w * h * 4);
  const maxv = (1 << depth) - 1;
  const sample = (y, x, ch) => {
    const bit = (x * channels + ch) * depth;
    const byte = out[y * stride + (bit >> 3)];
    if (depth === 8) return byte;
    if (depth === 16) return out[y * stride + ((x * channels + ch) * 2)];
    const shift = 8 - depth - (bit & 7);
    return (byte >> shift) & maxv;
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    let r, g, b, a = 255;
    if (color === 3) {
      const idx = sample(y, x, 0);
      if (!plte || idx * 3 + 2 >= plte.length) { r = g = b = 0; }
      else { r = plte[idx * 3]; g = plte[idx * 3 + 1]; b = plte[idx * 3 + 2]; }
      if (trns && idx < trns.length) a = trns[idx];
    } else if (color === 0 || color === 4) {
      r = g = b = sample(y, x, 0);
      if (color === 4) a = sample(y, x, 1);
    } else {
      r = sample(y, x, 0); g = sample(y, x, 1); b = sample(y, x, 2);
      if (color === 6) a = sample(y, x, 3);
    }
    if (depth === 16) { r >>= 8; g >>= 8; b >>= 8; a >>= 8; }
    rgba[i] = r; rgba[i + 1] = g; rgba[i + 2] = b; rgba[i + 3] = a;
  }
  return { width: w, height: h, rgba, palette: plte };
}
