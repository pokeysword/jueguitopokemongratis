// Comprueba que ninguna casilla de agua de los mapas sale negra o sin pintar
// al dibujarse, y que todas se pintan azules, tanto las de los mapas del decomp
// (los que traen `pretName`, convertidos con tools/build-firered.mjs) como las
// de los mapas propios. Sin navegador.
//
// Usa `bakeMap` de src/game/kanto.js, la misma función que pinta el mapa en el
// juego. Solo cambia el lienzo y la carga de imágenes por un lienzo de píxeles
// y los PNG decodificados con tools/png-decode.mjs. Una casilla de agua es la
// que marca la capa "Water" (1 = agua). En la Ruta 21 norte el agua venía
// partida en dos capas y 250 casillas quedaban transparentes o negras; en la
// Ruta 18 eran 539 y en la cueva de Celeste 75 (la paleta del agua era casi
// toda cero).
//
//  1. Ninguna casilla de agua puede salir negra: más de una octava parte de
//     sus píxeles (128 de 1024) sin pintar o en negro. Unos pocos píxeles
//     negros sueltos pueden ser sombras o bordes del dibujo (rocas, olas).
//  2. Cada casilla de agua, sea de un mapa del decomp o de uno propio, tiene
//     que ser azul: al menos 100 de sus 1024 píxeles con el canal azul por
//     encima del rojo y del verde. La casilla más floja del juego (una roca
//     sobre el agua) tiene 152. Así, si un relleno deja el agua gris, marrón o
//     de otro color, la prueba avisa y dice cuántas casillas fallan y en qué
//     mapa.
//
// Uso: node tools/test-water.mjs
import { readFileSync } from "node:fs";
import { KANTO_MAPS } from "../data/kanto/maps.js";
import { bakeMap, TILE } from "../src/game/kanto.js";
import { decodePng } from "./png-decode.mjs";

const ROOT = new URL("../", import.meta.url);

// Lienzo mínimo con lo que usa bakeMap: drawImage del mismo tamaño (32x32),
// getImageData y putImageData. El dibujo mezcla como el lienzo real
// (source-over); un píxel transparente de la hoja deja ver lo de debajo.
function lienzo(w, h) {
  const px = new Uint8ClampedArray(w * h * 4);
  const ctx = {
    imageSmoothingEnabled: false,
    drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh) {
      const src = img.data;
      for (let y = 0; y < dh; y++) {
        const iy = Math.floor(sy + (y * sh) / dh);
        for (let x = 0; x < dw; x++) {
          const ix = Math.floor(sx + (x * sw) / dw);
          const s = (iy * img.width + ix) * 4;
          const a = src[s + 3];
          if (!a) continue;
          const d = ((dy + y) * w + (dx + x)) * 4;
          if (a === 255) {
            px[d] = src[s]; px[d + 1] = src[s + 1]; px[d + 2] = src[s + 2]; px[d + 3] = 255;
            continue;
          }
          const sa = a / 255, da = px[d + 3] / 255;
          const oa = sa + da * (1 - sa);
          px[d] = (src[s] * sa + px[d] * da * (1 - sa)) / oa;
          px[d + 1] = (src[s + 1] * sa + px[d + 1] * da * (1 - sa)) / oa;
          px[d + 2] = (src[s + 2] * sa + px[d + 2] * da * (1 - sa)) / oa;
          px[d + 3] = Math.round(oa * 255);
        }
      }
    },
    getImageData(x, y, ww, hh) {
      const data = new Uint8ClampedArray(ww * hh * 4);
      for (let row = 0; row < hh; row++) {
        const o = ((y + row) * w + x) * 4;
        data.set(px.subarray(o, o + ww * 4), row * ww * 4);
      }
      return { width: ww, height: hh, data };
    },
    putImageData(img) { px.set(img.data.subarray(0, px.length)); }
  };
  return { width: w, height: h, getContext: () => ctx, pixels: px };
}

// Hojas de tiles: los PNG de assets se leen una vez y se guardan.
const hojas = new Map();
function cargarTile(src) {
  if (hojas.has(src)) return hojas.get(src);
  const rec = { ok: false, img: null };
  try {
    const png = decodePng(readFileSync(new URL("." + src, ROOT)));
    rec.img = { width: png.width, height: png.height, data: png.rgba };
    rec.ok = true;
  } catch (err) {
    rec.error = err.message;
  }
  hojas.set(src, rec);
  return rec;
}

// Píxeles sin pintar o negros que puede tener una casilla de agua antes de
// contar como casilla negra (una octava parte: 128 de 1024).
const UMBRAL_NEGRO = 128;
// Píxeles azules (azul por encima de rojo y de verde) que necesita cualquier
// casilla de agua para contar como azul (100 de 1024).
const UMBRAL_AZUL = 100;
const fallos = [];
let mapas = 0, casillas = 0, negras = 0;
let mapasDecomp = 0, casillasDecomp = 0, noAzules = 0;

for (const def of KANTO_MAPS) {
  const agua = def.layers?.find(l => l.name === "Water")?.data;
  if (!agua) continue;
  mapas++;
  // Los mapas convertidos del decomp traen `pretName`; los propios (Tiled) no.
  const delDecomp = !!def.pretName;
  if (delDecomp) mapasDecomp++;
  let base;
  try {
    base = bakeMap(def, { canvas: lienzo, tile: cargarTile }).base;
  } catch (err) {
    fallos.push(`${def.id}: no se pudo dibujar (${err.message})`);
    continue;
  }
  const px = base.pixels, W = base.width;
  const malas = [], grises = [];
  for (let i = 0; i < agua.length; i++) {
    if (!agua[i]) continue;
    casillas++;
    if (delDecomp) casillasDecomp++;
    const x0 = (i % def.w) * TILE, y0 = Math.floor(i / def.w) * TILE;
    let malos = 0, azules = 0;
    for (let y = y0; y < y0 + TILE; y++) for (let x = x0; x < x0 + TILE; x++) {
      const o = (y * W + x) * 4;
      const r = px[o], g = px[o + 1], b = px[o + 2];
      if (!px[o + 3] || (!r && !g && !b)) { malos++; continue; }
      if (b > r && b > g) azules++;
    }
    const donde = `(${i % def.w},${Math.floor(i / def.w)})`;
    if (malos > UMBRAL_NEGRO) {
      negras++;
      malas.push(`${donde} ${malos}px negros de 1024`);
    } else if (azules < UMBRAL_AZUL) {
      noAzules++;
      grises.push(`${donde} solo ${azules}px azules de 1024`);
    }
  }
  if (malas.length) {
    fallos.push(`${def.id}: ${malas.length} casilla(s) de agua negras o sin pintar: ${malas.slice(0, 5).join(", ")}${malas.length > 5 ? " …" : ""}`);
  }
  if (grises.length) {
    fallos.push(`${def.id}: ${grises.length} casilla(s) de agua que no son azules: ${grises.slice(0, 5).join(", ")}${grises.length > 5 ? " …" : ""}`);
  }
}

if (!mapas) fallos.push("no se encontró ningún mapa con capa de agua");
if (!mapasDecomp) fallos.push("no se encontró ningún mapa del decomp con capa de agua");
if (fallos.length) {
  console.error(`Agua MAL: ${fallos.length} problema(s) en el agua de los mapas:`);
  for (const f of fallos) console.error("  · " + f);
  process.exit(1);
}
console.log(`Agua OK: ${casillas} casillas de agua en ${mapas} mapas, ${negras} negras o sin pintar; ` +
  `todas azules (${noAzules} no azules), también las ${casillasDecomp} de los ${mapasDecomp} mapas del decomp.`);
