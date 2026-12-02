// Prueba automática de los fondos de combate, sin navegador.
//
// Compone cada terreno (assets/battle/<terreno>.png + .map) con cada una de sus
// paletas (<terreno>[-<variante>].pal) igual que hace src/game/battle-bg.js y
// comprueba lo que antes se miraba a ojo en partida:
//   - el mapa mide 30x14 casillas (840 B) y no tiene casillas vacías,
//   - cada índice de tile existe en la hoja de sprites,
//   - ninguna casilla, fila ni columna queda en negro o transparente (la franja
//     que se colaba cuando el fondo no llegaba a la caja de texto),
//   - todas las paletas de un mismo terreno usan el mismo mapa (la geometría,
//     con las plataformas, no cambia al repintar),
//   - están todas las paletas que pide el juego y los repintados de la Liga no
//     son copias del interior base.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { decodePng } from "./png-decode.mjs";

const TILE = 8, COLS = 30, ROWS = 14;
const W = COLS * TILE, H = ROWS * TILE;
const dir = new URL("../assets/battle/", import.meta.url);
const file = name => new URL(name, dir);

// Paletas que el juego usa de verdad (terrainFor + los repintados de la Liga).
const REQUIRED = [
  "grass", "longgrass", "cave", "water", "sand", "building", "building-gym",
  "indoor-1", "indoor-2",
  "indoor-lorelei", "indoor-bruno", "indoor-agatha", "indoor-lance", "indoor-champion"
];

const parsePal = text => text.trim().split(/\r?\n/).slice(3)
  .map(line => line.trim().split(/\s+/).map(Number).slice(0, 3));

const failures = [];
const fail = (skin, msg) => failures.push(`${skin}: ${msg}`);

// Índice de paleta de cada píxel del PNG (el decoder devuelve RGBA).
function pngIndices(png) {
  const plte = png.palette;
  const byColor = new Map();
  if (plte) {
    for (let i = 0; i * 3 + 2 < plte.length; i++) {
      const key = `${plte[i * 3]},${plte[i * 3 + 1]},${plte[i * 3 + 2]}`;
      if (!byColor.has(key)) byColor.set(key, i);
    }
  }
  const idx = new Uint8Array(png.width * png.height);
  for (let i = 0, p = 0; i < idx.length; i++, p += 4) {
    idx[i] = byColor.get(`${png.rgba[p]},${png.rgba[p + 1]},${png.rgba[p + 2]}`) ?? 0;
  }
  return idx;
}

// Mismo algoritmo que compose() de battle-bg.js: bank por bits 12-15, volteos
// con 0x800 (vertical) y 0x400 (horizontal), y casillas 1..n de la hoja.
function compose(pngIdx, pngW, banks, map) {
  const rgb = new Uint8Array(W * H * 3);
  const alpha = new Uint8Array(W * H);
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const e = map[row * COLS + col];
      const idx = e & 0x3ff;
      if (!idx) continue;
      const bank = banks[Math.min(2, Math.max(0, ((e >> 12) & 0xf) - 2))];
      const sx = (idx % (pngW / TILE)) * TILE, sy = Math.floor(idx / (pngW / TILE)) * TILE;
      for (let y = 0; y < TILE; y++) {
        for (let x = 0; x < TILE; x++) {
          const px = (e & 0x400) ? TILE - 1 - x : x;
          const py = (e & 0x800) ? TILE - 1 - y : y;
          const src = (sy + py) * pngW + (sx + px);
          const color = bank[pngIdx[src]];
          const at = ((row * TILE + y) * W + (col * TILE + x));
          rgb[at * 3] = color[0]; rgb[at * 3 + 1] = color[1]; rgb[at * 3 + 2] = color[2];
          alpha[at] = 255;
        }
      }
    }
  }
  return { rgb, alpha };
}

const painted = (img, x, y) => {
  const at = y * W + x;
  return img.alpha[at] > 0 && (img.rgb[at * 3] + img.rgb[at * 3 + 1] + img.rgb[at * 3 + 2]) > 0;
};

const digest = img => {
  let h = 2166136261;
  for (let i = 0; i < img.rgb.length; i++) { h ^= img.rgb[i]; h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16);
};

const palettes = readdirSync(dir).filter(f => f.endsWith(".pal")).sort();
const mapsByTerrain = new Map();
const digestBySkin = new Map();
let composed = 0;

for (const name of palettes) {
  const skin = name.replace(/\.pal$/, "");
  const terrain = skin.split("-")[0];
  try {
    if (!existsSync(file(`${terrain}.png`))) { fail(skin, `falta ${terrain}.png`); continue; }
    if (!existsSync(file(`${terrain}.map`))) { fail(skin, `falta ${terrain}.map`); continue; }

    const mapBuf = readFileSync(file(`${terrain}.map`));
    if (mapBuf.length !== COLS * ROWS * 2) fail(skin, `el mapa mide ${mapBuf.length} B y deberían ser ${COLS * ROWS * 2}`);
    const map = new Uint16Array(mapBuf.buffer, mapBuf.byteOffset, Math.floor(mapBuf.length / 2));
    if (map.length !== COLS * ROWS) { fail(skin, `el mapa tiene ${map.length} casillas y deberían ser ${COLS * ROWS}`); continue; }

    const empty = [];
    for (let i = 0; i < map.length; i++) if (!(map[i] & 0x3ff)) empty.push(`${i % COLS},${Math.floor(i / COLS)}`);
    if (empty.length) fail(skin, `${empty.length} casillas vacías (${empty.slice(0, 4).join(" ")})`);

    const png = decodePng(readFileSync(file(`${terrain}.png`)));
    if (png.width % TILE || png.height % TILE) fail(skin, `la hoja mide ${png.width}x${png.height}, no es múltiplo de ${TILE}`);
    const tiles = (png.width / TILE) * (png.height / TILE);
    for (let i = 0; i < map.length; i++) {
      const idx = map[i] & 0x3ff;
      if (idx >= tiles) { fail(skin, `tile ${idx} fuera de la hoja (${tiles} tiles)`); break; }
    }

    const pal = parsePal(readFileSync(file(name), "utf8"));
    if (pal.length < 48) fail(skin, `la paleta tiene ${pal.length} colores y deberían ser 48 (3 bancos)`);
    if (pal.some(c => c.length !== 3 || c.some(v => !Number.isFinite(v) || v < 0 || v > 255))) fail(skin, "colores fuera de 0-255");

    const pngIdx = pngIndices(png);
    const banks = [0, 1, 2].map(k => {
      const bank = pal.slice(k * 16, k * 16 + 16);
      return bank.length === 16 ? bank : pal.slice(0, 16);
    });
    const img = compose(pngIdx, png.width, banks, map);
    composed++;

    // Ninguna casilla, fila ni columna puede quedar en negro.
    const deadCells = [];
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        let any = false;
        for (let y = 0; y < TILE && !any; y++) for (let x = 0; x < TILE && !any; x++) {
          if (painted(img, col * TILE + x, row * TILE + y)) any = true;
        }
        if (!any) deadCells.push(`${col},${row}`);
      }
    }
    if (deadCells.length) fail(skin, `${deadCells.length} casillas en negro (${deadCells.slice(0, 4).join(" ")})`);
    const deadRows = [], deadCols = [];
    for (let y = 0; y < H; y++) { let any = false; for (let x = 0; x < W && !any; x++) if (painted(img, x, y)) any = true; if (!any) deadRows.push(Math.floor(y / TILE)); }
    for (let x = 0; x < W; x++) { let any = false; for (let y = 0; y < H && !any; y++) if (painted(img, x, y)) any = true; if (!any) deadCols.push(Math.floor(x / TILE)); }
    if (deadRows.length) fail(skin, `filas negras: ${[...new Set(deadRows)].join(",")}`);
    if (deadCols.length) fail(skin, `columnas negras: ${[...new Set(deadCols)].join(",")}`);

    const prev = mapsByTerrain.get(terrain);
    if (prev && !prev.equals(mapBuf)) fail(skin, `la geometría de ${terrain} cambia respecto a otra paleta`);
    else if (!prev) mapsByTerrain.set(terrain, mapBuf);
    digestBySkin.set(skin, digest(img));
  } catch (err) {
    fail(skin, err.message);
  }
}

// Están todas las paletas que el juego pide.
for (const skin of REQUIRED) {
  if (!existsSync(file(`${skin}.pal`))) fail(skin, "paleta que el juego usa y no existe");
}

// Los cinco repintados de la Liga no pueden ser copias de los interiores base.
for (const variant of ["lorelei", "bruno", "agatha", "lance", "champion"]) {
  const skin = `indoor-${variant}`;
  const own = digestBySkin.get(skin);
  if (!own) continue;
  for (const base of ["indoor-1", "indoor-2"]) {
    if (digestBySkin.get(base) === own) fail(skin, `es idéntica a ${base} (repintado sin efecto)`);
  }
}

if (failures.length) {
  console.error(`Fondos de combate: ${failures.length} problema(s)\n`);
  for (const f of failures) console.error(" · " + f);
  process.exit(1);
}
console.log(`Fondos de combate OK: ${composed} paletas en ${mapsByTerrain.size} terrenos, ${W}x${H} px, sin casillas vacías ni filas negras.`);
