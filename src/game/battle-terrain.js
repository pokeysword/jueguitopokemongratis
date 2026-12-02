// Composición del campo de combate a partir del tilemap del decomp, sin DOM ni
// canvas: la usan src/game/battle-bg.js (navegador) y tools/test-battle-bg.mjs
// (Node), para que la prueba no pueda desincronizarse del juego si cambia el
// formato del mapa, los bancos de paleta o los volteos.
//
// Formato de cada casilla del .map (16 bits, little-endian), como en GBA:
//   bits 0-9    índice de tile en la hoja (0 = casilla vacía)
//   bits 10-11  sin usar
//   bit  10     volteo horizontal (0x400)
//   bit  11     volteo vertical (0x800)
//   bits 12-15  banco de paleta: 2, 3 y 4 son los bancos 0, 1 y 2
export const TILE = 8;
export const COLS = 30;
export const ROWS = 14;
export const WIDTH = COLS * TILE;
export const HEIGHT = ROWS * TILE;

export const TILE_MASK = 0x3ff;
export const FLIP_H = 0x400;
export const FLIP_V = 0x800;

export const tileIndexOf = entry => entry & TILE_MASK;
export const isFlippedH = entry => !!(entry & FLIP_H);
export const isFlippedV = entry => !!(entry & FLIP_V);
// Bancos 2..4 del tilemap -> 0..2 de la paleta; cualquier otro valor cae en 0.
export const bankOf = entry => Math.min(2, Math.max(0, ((entry >> 12) & 0xf) - 2));

// Lee el .map tal cual lo guarda tools/import-battle-bg.mjs (mitad de 16 bits
// por casilla). Devuelve las casillas o el motivo del fallo, sin lanzar.
export function readMap(bytes, cols = COLS, rows = ROWS) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const expected = cols * rows * 2;
  if (view.length !== expected) {
    return { entries: null, error: `el mapa mide ${view.length} B y deberían ser ${expected}` };
  }
  const entries = new Uint16Array(cols * rows);
  for (let i = 0; i < entries.length; i++) entries[i] = view[i * 2] | (view[i * 2 + 1] << 8);
  return { entries, error: null };
}

// Los tiles se guardan como PNG sin índices, así que el único rastro del índice
// de paleta de un píxel es su color. Este mapa lo recupera: si un color aparece
// repetido en la paleta, gana el último, que es lo que hace un `Map` y lo que
// asume el repintado del juego (reColor).
export function colorIndexMap(palette) {
  const map = new Map();
  palette.forEach((rgb, i) => map.set(`${rgb[0]},${rgb[1]},${rgb[2]}`, i));
  return map;
}

// Pinta el campo: por cada casilla elige banco con `bankOf`, voltea las
// coordenadas del tile y pide el color a `sampleTile(tile, banco, x, y)`.
// `sampleTile` devuelve [r, g, b, a] o null si ese píxel no se pinta.
// Devuelve { width, height, rgba } con la imagen completa (RGBA).
export function composeField({ map, cols = COLS, rows = ROWS, sampleTile }) {
  const width = cols * TILE, height = rows * TILE;
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const entry = map[row * cols + col];
      const tile = tileIndexOf(entry);
      if (!tile) continue;
      const bank = bankOf(entry);
      const flipH = isFlippedH(entry), flipV = isFlippedV(entry);
      for (let y = 0; y < TILE; y++) {
        for (let x = 0; x < TILE; x++) {
          const color = sampleTile(tile, bank, flipH ? TILE - 1 - x : x, flipV ? TILE - 1 - y : y);
          if (!color) continue;
          const at = ((row * TILE + y) * width + (col * TILE + x)) * 4;
          rgba[at] = color[0];
          rgba[at + 1] = color[1];
          rgba[at + 2] = color[2];
          rgba[at + 3] = color.length > 3 ? color[3] : 255;
        }
      }
    }
  }
  return { width, height, rgba };
}
