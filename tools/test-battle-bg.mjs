// Prueba automática de los fondos de combate, sin navegador.
//
// Compone cada terreno (assets/battle/<terreno>.png + .map) con cada una de sus
// paletas (<terreno>[-<variante>].pal). El recorrido del mapa, los bancos de
// paleta y los volteos salen de composeField/readMap de
// src/game/battle-terrain.js, la misma función que usa el juego, así que la
// prueba no puede desincronizarse del formato del .map. Comprueba lo que antes
// se miraba a ojo en partida:
//   - el mapa mide 30x14 casillas (840 B) y no tiene casillas vacías,
//   - cada índice de tile existe en la hoja de sprites,
//   - ningún terreno que el juego sabe pedir (TERRAINS de battle-bg.js) se queda
//     sin hoja, mapa o paleta,
//   - ninguna casilla, fila ni columna queda en negro o transparente (la franja
//     que se colaba cuando el fondo no llegaba a la caja de texto),
//   - las dos plataformas (rival y jugador) están enteras y no se salen del
//     campo: si el recorte o el mapa se desplazan, hay huecos justo ahí. Sus
//     cajas no se escriben a mano: salen de FOE_PLATFORM (battle-bg.js) y de
//     las llamadas a drawMonSprite de main.js, y si el sprite y la losa se
//     separan la prueba avisa,
//   - todas las paletas de un mismo terreno usan el mismo mapa (la geometría,
//     con las plataformas, no cambia al repintar),
//   - el retoque de la plataforma por tipo (charco del acuático y sombra del
//     volador) sale de decoratePlatform, que ya no usa el lienzo: se comprueba
//     que cambia la zona de la plataforma del rival y no toca el resto,
//   - están todas las paletas que pide el juego y los repintados de la Liga no
//     son copias del interior base.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { decodePng } from "./png-decode.mjs";
// La composición (mapa, bancos y volteos) es la misma que usa el juego: si
// cambia el formato del .map, esta prueba cambia con ella sin tocar nada.
import { COLS, ROWS, TILE, WIDTH as W, HEIGHT as H, composeField, readMap, colorIndexMap } from "../src/game/battle-terrain.js";
import { FOE_PLATFORM, decoratePlatform } from "../src/game/battle-bg.js";
const dir = new URL("../assets/battle/", import.meta.url);
const file = name => new URL(name, dir);
const src = path => readFileSync(new URL(path, import.meta.url), "utf8");

// Terrenos que el juego sabe pedir (TERRAINS de src/game/battle-bg.js). Si se
// añade uno nuevo sin assets, esta prueba tiene que avisar.
function gameTerrains() {
  const src = readFileSync(new URL("../src/game/battle-bg.js", import.meta.url), "utf8");
  const m = src.match(/const TERRAINS = \[([^\]]+)\]/);
  if (!m) return null;
  return [...m[1].matchAll(/"([a-z]+)"/g)].map(x => x[1]);
}

// Paletas que el juego usa de verdad (terrainFor + los repintados de la Liga).
const REQUIRED = [
  "grass", "longgrass", "cave", "water", "sand", "building", "building-gym",
  "building-gym-pewter", "building-gym-cerulean", "building-gym-vermilion",
  "building-gym-celadon", "building-gym-fuchsia", "building-gym-saffron",
  "building-gym-cinnabar", "building-gym-viridian",
  "indoor-1", "indoor-2",
  "indoor-lorelei", "indoor-bruno", "indoor-agatha", "indoor-lance", "indoor-champion"
];

const parsePal = text => text.trim().split(/\r?\n/).slice(3)
  .map(line => line.trim().split(/\s+/).map(Number).slice(0, 3));

const failures = [];
const fail = (skin, msg) => failures.push(`${skin}: ${msg}`);

// Cajas de las plataformas, en píxeles del campo de 240x112. No son números
// sueltos: el rival sale del óvalo que pinta paintPlatform (FOE_PLATFORM) y el
// jugador del sitio donde drawBattle dibuja su sprite, que se lee del propio
// main.js. Así, si alguien mueve la losa o sube/baja al Pokémon, la prueba
// comprueba el sitio nuevo o avisa de que se han separado, en vez de seguir
// validando el de antes.
const CANVAS_SCALE = 2; // drawBattle pinta el campo de 240x112 al doble (480x320)
const mainSrc = src("../src/main.js");
const spriteCall = side => {
  const m = new RegExp(`drawMonSprite\\(b, "${side}", (-?\\d+), (-?\\d+), (-?\\d+)`).exec(mainSrc);
  return m ? { cx: +m[1], cy: +m[2], size: +m[3] } : null;
};
const foeSprite = spriteCall("f");
const playerSprite = spriteCall("p");
const foeFeet = /const FOE_FEET_Y = (-?\d+)/.exec(mainSrc);

const PLATFORMS = [];
if (!foeSprite || !playerSprite) {
  fail("src", "no se encontraron las llamadas a drawMonSprite del rival y del jugador en main.js");
} else {
  // Dentro del óvalo (0,7 del radio), para no exigir pintado en las esquinas
  // del óvalo, que quedan fuera de la losa.
  const K = 0.7;
  const hw = Math.round(FOE_PLATFORM.rx * K), hh = Math.round(FOE_PLATFORM.ry * K);
  PLATFORMS.push({
    name: "rival",
    x0: FOE_PLATFORM.cx - hw, y0: FOE_PLATFORM.cy - hh,
    x1: FOE_PLATFORM.cx + hw, y1: FOE_PLATFORM.cy + hh
  });
  // El sprite del rival y su plataforma comparten columna, y sus pies caen por
  // encima del centro de la losa (no debajo, ni flotando lejísimos).
  const foeCx = foeSprite.cx / CANVAS_SCALE;
  if (Math.abs(foeCx - FOE_PLATFORM.cx) > 2) {
    fail("src", `el rival se dibuja en x=${foeCx} y la plataforma está en x=${FOE_PLATFORM.cx}`);
  }
  if (!foeFeet) fail("src", "no se encontró FOE_FEET_Y en main.js (los pies del rival)");
  else {
    const feetY = +foeFeet[1] / CANVAS_SCALE;
    if (feetY > FOE_PLATFORM.cy || feetY < FOE_PLATFORM.cy - FOE_PLATFORM.ry * 2.5) {
      fail("src", `los pies del rival (y=${feetY}) no caen sobre la plataforma (centro y=${FOE_PLATFORM.cy}, ry=${FOE_PLATFORM.ry})`);
    }
  }
  // El jugador va centrado en su sprite, que queda medio fuera del campo: la
  // losa que se comprueba es la franja que queda bajo él.
  const pcx = playerSprite.cx / CANVAS_SCALE, pcy = playerSprite.cy / CANVAS_SCALE;
  if (pcy < 0 || pcy > H) fail("src", `el sprite del jugador se sale del campo (y=${pcy})`);
  PLATFORMS.push({
    name: "jugador",
    x0: Math.round(pcx - 25), y0: Math.round(pcy - 7),
    x1: Math.round(pcx + 25), y1: Math.min(H - 1, Math.round(pcy + 4))
  });
}

// Índice de paleta de cada píxel del PNG (el decoder devuelve RGBA). El índice
// se busca contra la paleta base del terreno, que es la que usa el repintado
// del juego (reColor) para pasar de un banco a otro.
function pngIndices(png, basePalette) {
  const byColor = colorIndexMap(basePalette);
  const idx = new Uint8Array(png.width * png.height);
  for (let i = 0, p = 0; i < idx.length; i++, p += 4) {
    idx[i] = byColor.get(`${png.rgba[p]},${png.rgba[p + 1]},${png.rgba[p + 2]}`) ?? 0;
  }
  return idx;
}

// Compone con la función pura del juego y devuelve la imagen en el formato que
// espera el resto de la prueba (rgb + alpha planos).
function compose(pngIdx, pngW, banks, map, pngAlpha) {
  const perRow = pngW / TILE;
  const field = composeField({
    map,
    sampleTile: (tile, bank, x, y) => {
      const px = (tile % perRow) * TILE + x;
      const py = Math.floor(tile / perRow) * TILE + y;
      const at = py * pngW + px;
      const color = banks[bank] && banks[bank][pngIdx[at]];
      // La transparencia del PNG se conserva, igual que al pintar los tiles.
      return color ? [color[0], color[1], color[2], pngAlpha[at]] : null;
    }
  });
  const rgb = new Uint8Array(W * H * 3);
  const alpha = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    rgb[i * 3] = field.rgba[i * 4];
    rgb[i * 3 + 1] = field.rgba[i * 4 + 1];
    rgb[i * 3 + 2] = field.rgba[i * 4 + 2];
    alpha[i] = field.rgba[i * 4 + 3];
  }
  return { rgb, alpha };
}

// Zona que puede tocar el retoque de plataforma: la del rival más el margen de
// la sombra de vuelo (rx + 9) y un par de píxeles de holgura. Todo lo que quede
// fuera de aquí tiene que salir intacto del retoque.
const DECO_ZONE = {
  x0: FOE_PLATFORM.cx - FOE_PLATFORM.rx - 11, x1: FOE_PLATFORM.cx + FOE_PLATFORM.rx + 11,
  y0: FOE_PLATFORM.cy - FOE_PLATFORM.ry - 11, y1: Math.min(H - 1, FOE_PLATFORM.cy + FOE_PLATFORM.ry + 11)
};

// El campo compuesto pasa al formato del juego (RGBA) para el retoque.
const toRgba = img => {
  const buf = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    buf[i * 4] = img.rgb[i * 3];
    buf[i * 4 + 1] = img.rgb[i * 3 + 1];
    buf[i * 4 + 2] = img.rgb[i * 3 + 2];
    buf[i * 4 + 3] = img.alpha[i];
  }
  return buf;
};

const painted = (img, x, y) => {
  const at = y * W + x;
  return img.alpha[at] > 0 && (img.rgb[at * 3] + img.rgb[at * 3 + 1] + img.rgb[at * 3 + 2]) > 0;
};

// Color medio de lo pintado: sirve para comprobar que dos paletas no se ven
// prácticamente iguales aunque sus bytes difieran.
const avgRgb = img => {
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < img.rgb.length; i += 3) {
    if (img.alpha[i / 3] === 0) continue;
    r += img.rgb[i]; g += img.rgb[i + 1]; b += img.rgb[i + 2]; n++;
  }
  return n ? [r / n, g / n, b / n] : [0, 0, 0];
};

const digest = img => {
  let h = 2166136261;
  for (let i = 0; i < img.rgb.length; i++) { h ^= img.rgb[i]; h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16);
};

const palettes = readdirSync(dir).filter(f => f.endsWith(".pal")).sort();
const mapsByTerrain = new Map();
const digestBySkin = new Map();
const avgBySkin = new Map();
let composed = 0;

for (const name of palettes) {
  const skin = name.replace(/\.pal$/, "");
  const terrain = skin.split("-")[0];
  try {
    if (!existsSync(file(`${terrain}.png`))) { fail(skin, `falta ${terrain}.png`); continue; }
    if (!existsSync(file(`${terrain}.map`))) { fail(skin, `falta ${terrain}.map`); continue; }

    const mapBuf = readFileSync(file(`${terrain}.map`));
    const { entries: map, error: mapError } = readMap(mapBuf);
    if (mapError) { fail(skin, mapError); continue; }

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

    // Paleta con la que se pintaron los tiles (la misma que lee el juego de
    // `<terreno>-base.json`, o el banco 0 si no hay fichero).
    const baseJson = existsSync(file(`${terrain}-base.json`))
      ? JSON.parse(readFileSync(file(`${terrain}-base.json`), "utf8"))
      : null;
    const pngIdx = pngIndices(png, baseJson || pal.slice(0, 16));
    const banks = [0, 1, 2].map(k => {
      const bank = pal.slice(k * 16, k * 16 + 16);
      return bank.length === 16 ? bank : pal.slice(0, 16);
    });
    const pngAlpha = new Uint8Array(png.width * png.height);
    for (let i = 0, p = 3; i < pngAlpha.length; i++, p += 4) pngAlpha[i] = png.rgba[p];
    const img = compose(pngIdx, png.width, banks, map, pngAlpha);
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

    // Filas y columnas completamente transparentes (sin ningún tile escrito).
    const clearRows = [], clearCols = [];
    for (let y = 0; y < H; y++) { let any = false; for (let x = 0; x < W && !any; x++) if (img.alpha[y * W + x] > 0) any = true; if (!any) clearRows.push(Math.floor(y / TILE)); }
    for (let x = 0; x < W; x++) { let any = false; for (let y = 0; y < H && !any; y++) if (img.alpha[y * W + x] > 0) any = true; if (!any) clearCols.push(Math.floor(x / TILE)); }
    if (clearRows.length) fail(skin, `filas transparentes: ${[...new Set(clearRows)].join(",")}`);
    if (clearCols.length) fail(skin, `columnas transparentes: ${[...new Set(clearCols)].join(",")}`);

    // Las dos plataformas tienen que estar enteras y dentro del lienzo.
    for (const box of PLATFORMS) {
      if (box.x0 < 0 || box.y0 < 0 || box.x1 > W || box.y1 > H) { fail(skin, `la plataforma del ${box.name} se sale del campo`); continue; }
      const holes = [];
      for (let y = box.y0; y <= box.y1; y++) {
        for (let x = box.x0; x <= box.x1; x++) if (!painted(img, x, y)) holes.push(`${x},${y}`);
      }
      if (holes.length) fail(skin, `la plataforma del ${box.name} tiene ${holes.length} huecos (${holes.slice(0, 3).join(" ")})`);
    }

    // El retoque de plataforma por tipo: el charco de los acuáticos y la sombra
    // de los voladores cambian la zona de la plataforma del rival y dejan el
    // resto del campo exactamente igual.
    const base = toRgba(img);
    for (const deco of ["water", "flying"]) {
      const retouched = new Uint8ClampedArray(base);
      decoratePlatform(retouched, deco, W, H);
      let inside = 0, outside = 0;
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const at = (y * W + x) * 4;
          if (retouched[at] === base[at] && retouched[at + 1] === base[at + 1] && retouched[at + 2] === base[at + 2]) continue;
          if (x >= DECO_ZONE.x0 && x <= DECO_ZONE.x1 && y >= DECO_ZONE.y0 && y <= DECO_ZONE.y1) inside++;
          else outside++;
        }
      }
      if (outside) fail(skin, `${deco}: cambia ${outside} píxeles fuera de la plataforma del rival`);
      if (inside < 80) fail(skin, `${deco}: apenas toca la plataforma del rival (${inside} píxeles)`);
    }

    const prev = mapsByTerrain.get(terrain);
    if (prev && !prev.equals(mapBuf)) fail(skin, `la geometría de ${terrain} cambia respecto a otra paleta`);
    else if (!prev) mapsByTerrain.set(terrain, mapBuf);
    digestBySkin.set(skin, digest(img));
    avgBySkin.set(skin, avgRgb(img));
  } catch (err) {
    fail(skin, err.message);
  }
}

// Todo terreno que el juego sabe pedir tiene hoja, mapa y al menos una paleta.
const terrains = gameTerrains();
if (!terrains) fail("src", "no se pudo leer TERRAINS de battle-bg.js");
else {
  for (const terrain of terrains) {
    if (!existsSync(file(`${terrain}.png`))) fail(terrain, "terreno del juego sin hoja de tiles");
    if (!existsSync(file(`${terrain}.map`))) fail(terrain, "terreno del juego sin mapa");
    if (!palettes.some(p => p === `${terrain}.pal` || p.startsWith(`${terrain}-`))) fail(terrain, "terreno del juego sin ninguna paleta");
  }
}

// Están todas las paletas que el juego pide.
for (const skin of REQUIRED) {
  if (!existsSync(file(`${skin}.pal`))) fail(skin, "paleta que el juego usa y no existe");
}

// Cada gimnasio tiene que verse distinto de los demás y del gimnasio genérico.
const gymSkins = ["pewter", "cerulean", "vermilion", "celadon", "fuchsia", "saffron", "cinnabar", "viridian"]
  .map(t => `building-gym-${t}`);
const seenGym = new Map([[digestBySkin.get("building-gym"), "building-gym"]]);
for (const skin of gymSkins) {
  const own = digestBySkin.get(skin);
  if (!own) continue;
  if (seenGym.has(own)) fail(skin, `se ve igual que ${seenGym.get(own)}`);
  else seenGym.set(own, skin);
}
// Y además el color medio tiene que separarse: dos tintes distintos en bytes
// pueden acabar en el mismo tono (pasaba con roca, eléctrico y tierra).
const gymAll = ["building-gym", ...gymSkins];
for (let i = 0; i < gymAll.length; i++) {
  for (let j = i + 1; j < gymAll.length; j++) {
    const a = avgBySkin.get(gymAll[i]), b = avgBySkin.get(gymAll[j]);
    if (!a || !b) continue;
    const d = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
    if (d < 12) fail(gymAll[j], `se parece demasiado a ${gymAll[i]} (color medio a ${d.toFixed(1)})`);
  }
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
