// Genera mapas propios en formato Tiled (TMX) y sus tilesets PNG:
// interiores (centro, tienda, gimnasio, casa, laboratorio, Liga), rutas 12/21/22/23,
// cuevas (Monte Luna, Túnel Roca) y Santuario Esmeralda.
// Todos se marcan como propios en PROGRESS.md y CREDITS.md.
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";

const W = 32;

// ---------- PNG mínimo (RGBA, sin filtros) ----------
const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))
  ]);
}
// ---------- pincel ----------
// Hoja de tiles. `scale` permite dibujar en una rejilla lógica más gruesa
// (16×16 con scale 2) para que el arte tenga la misma densidad de píxel que
// los tiles GBA del repositorio, que son de 16 px ampliados.
function sheet(cols, rows, paint, scale = 1) {
  const buf = Buffer.alloc(cols * W * rows * W * 4);
  const L = W / scale;
  const set = (x, y, [r, g, b, a = 255]) => {
    if (x < 0 || y < 0 || x >= cols * L || y >= rows * L) return;
    for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) {
      const X = x * scale + dx, Y = y * scale + dy;
      const i = (Y * cols * W + X) * 4;
      buf[i] = r; buf[i + 1] = g; buf[i + 2] = b; buf[i + 3] = a;
    }
  };
  const rect = (x, y, w, h, c) => { for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) set(xx, yy, c); };
  const tile = (i, fn) => {
    const ox = (i % cols) * L, oy = Math.floor(i / cols) * L;
    fn((x, y, c, w = 1, h = 1) => rect(ox + x, oy + y, w, h, c));
  };
  paint(tile, rect);
  return buf;
}

// ---------- tilesets ----------
function buildTilesets(outDir) {
  // Arte GBA: 16×16 lógico escalado ×2 (misma densidad de píxel que el exterior).
  // Interior: 0 suelo, 1 muro, 2 mostrador, 3 puerta, 4 alfombra, 5 mesa, 6 planta, 7 ventana
  const P = {
    floorA: [216, 190, 144], floorB: [200, 172, 124], floorC: [208, 180, 132],
    wallA: [226, 214, 178], wallB: [206, 192, 152], wainscot: [100, 118, 80], wainscot2: [76, 92, 60],
    ink: [46, 38, 26], shadow: [40, 32, 22, 120],
    wood: [146, 100, 56], woodHi: [190, 140, 86], woodLo: [98, 64, 34],
    counterTop: [236, 214, 164], counterHi: [252, 240, 202],
    doorA: [128, 80, 42], doorB: [98, 58, 28], doorHi: [162, 110, 62], knob: [246, 206, 94],
    glass: [166, 212, 230], glassHi: [228, 248, 254],
    plantA: [62, 136, 76], plantB: [100, 176, 98], plantC: [44, 102, 58], pot: [168, 96, 62], potHi: [200, 126, 84],
    rugA: [86, 128, 96], rugB: [62, 98, 72], rugC: [132, 176, 138],
    stoneA: [76, 68, 58], stoneB: [64, 56, 46], stoneC: [88, 80, 68],
    caveA: [50, 44, 38], caveB: [96, 86, 70], caveC: [66, 58, 50],
    waterA: [42, 88, 118], waterB: [62, 120, 152], waterC: [84, 146, 176],
    stepA: [122, 114, 98], stepB: [82, 76, 64]
  };
  const interior = sheet(8, 1, (tile) => {
    // Suelo de tabla larga: una junta por fila de tiles y veta suave
    tile(0, px => {
      px(0, 0, P.floorA, 16, 16);
      px(0, 0, P.floorC, 16, 1);
      px(0, 15, P.floorB, 16, 1);
      px(3, 7, P.floorC, 4, 1); px(10, 11, P.floorC, 3, 1);
    });
    // Muro: papel claro arriba y zócalo verde abajo
    tile(1, px => {
      px(0, 0, P.wallA, 16, 16);
      px(0, 0, P.wallB, 16, 1);
      px(0, 9, P.wallB, 16, 1);
      px(0, 10, P.wainscot, 16, 5);
      px(0, 10, P.wainscot2, 16, 1);
      px(0, 14, P.wainscot2, 16, 1);
      px(0, 15, P.ink, 16, 1);
    });
    // Mostrador
    tile(2, px => {
      px(0, 0, P.woodLo, 16, 16);
      px(0, 0, P.counterTop, 16, 6);
      px(0, 0, P.counterHi, 16, 2);
      px(0, 6, P.woodLo, 16, 1);
      px(0, 7, P.wood, 16, 8);
      px(1, 9, P.woodHi, 14, 1);
      px(0, 15, P.ink, 16, 1);
    });
    // Puerta
    tile(3, px => {
      px(0, 0, P.woodLo, 16, 16);
      px(1, 1, P.doorB, 14, 15);
      px(2, 2, P.doorA, 12, 13);
      px(2, 2, P.doorHi, 12, 1);
      px(4, 5, P.doorB, 8, 3);
      px(4, 10, P.doorB, 8, 3);
      px(11, 8, P.knob, 2, 2);
      px(0, 15, P.ink, 16, 1);
    });
    // Alfombra
    tile(4, px => {
      px(0, 0, P.rugB, 16, 16);
      px(1, 1, P.rugA, 14, 14);
      px(2, 2, P.rugC, 12, 1);
      px(2, 13, P.rugB, 12, 1);
      for (let y = 5; y < 12; y += 4) for (let x = 5; x < 12; x += 4) px(x, y, P.rugC, 2, 2);
    });
    // Mesa
    tile(5, px => {
      px(2, 11, P.shadow, 12, 2);
      px(1, 3, P.woodLo, 14, 8);
      px(2, 3, P.woodHi, 12, 2);
      px(2, 5, P.wood, 12, 5);
      px(3, 10, P.woodLo, 2, 4);
      px(11, 10, P.woodLo, 2, 4);
    });
    // Planta
    tile(6, px => {
      px(4, 13, P.shadow, 8, 2);
      px(5, 11, P.potHi, 6, 2);
      px(6, 13, P.pot, 4, 2);
      px(7, 8, P.plantC, 2, 4);
      px(4, 5, P.plantA, 8, 5);
      px(5, 3, P.plantB, 6, 3);
      px(6, 1, P.plantA, 4, 3);
      px(3, 7, P.plantB, 2, 2);
      px(11, 7, P.plantB, 2, 2);
    });
    // Ventana
    tile(7, px => {
      px(2, 2, P.woodLo, 12, 11);
      px(3, 3, P.glass, 10, 9);
      px(3, 3, P.glassHi, 10, 1);
      px(7, 3, P.woodLo, 1, 9);
      px(3, 7, P.woodLo, 10, 1);
      px(4, 4, P.glassHi, 2, 3);
      px(2, 13, P.woodLo, 12, 1);
    });
  }, 2);
  // Cueva: 0 suelo, 1 muro, 2 agua, 3 escalera
  const cave = sheet(4, 1, (tile) => {
    tile(0, px => {
      px(0, 0, P.stoneA, 16, 16);
      for (let i = 0; i < 6; i++) px((i * 5) % 13, (i * 7) % 13, P.stoneB, 3, 2);
      px(9, 4, P.stoneC, 3, 1); px(2, 10, P.stoneC, 3, 1);
    });
    tile(1, px => {
      px(0, 0, P.caveA, 16, 16);
      px(0, 0, P.caveB, 16, 2);
      px(2, 5, P.caveC, 4, 3); px(9, 9, P.caveC, 4, 3);
      px(0, 15, P.ink, 16, 1);
    });
    tile(2, px => {
      px(0, 0, P.waterA, 16, 16);
      px(0, 4, P.waterB, 16, 2);
      px(2, 9, P.waterC, 4, 1); px(9, 12, P.waterC, 3, 1);
      px(5, 1, P.waterB, 4, 1);
    });
    tile(3, px => {
      px(0, 0, P.stepA, 16, 16);
      for (let i = 0; i < 4; i++) px(1, 2 + i * 4, P.stepB, 14, 2);
      px(1, 14, P.stepB, 14, 1);
    });
  }, 2);
  const inter = { name: "Interiores propios", cols: 8, rows: 1, tiles: 8 };
  const cav = { name: "Cueva propia", cols: 4, rows: 1, tiles: 4 };
  writeFileSync(join(outDir, "interiores.png"), png(inter.cols * W, inter.rows * W, interior));
  writeFileSync(join(outDir, "cueva.png"), png(cav.cols * W, cav.rows * W, cave));
  const tsx = (name, img, info) => `<?xml version="1.0" encoding="UTF-8"?>
<tileset version="1.10" tiledversion="1.11.2" name="${name}" tilewidth="32" tileheight="32" tilecount="${info.tiles}" columns="${info.cols}">
 <image source="${img}" width="${info.cols * W}" height="${info.rows * W}"/>
</tileset>
`;
  writeFileSync(join(outDir, "interiores.tsx"), tsx(inter.name, "interiores.png", inter));
  writeFileSync(join(outDir, "cueva.tsx"), tsx(cav.name, "cueva.png", cav));
  return {
    inter: { firstgid: 1, name: inter.name, tilewidth: 32, tileheight: 32, columns: 8, tilecount: 8, image: "/assets/maps/custom/interiores.png", imagewidth: 256, imageheight: 32 },
    cave: { firstgid: 1, name: cav.name, tilewidth: 32, tileheight: 32, columns: 4, tilecount: 4, image: "/assets/maps/custom/cueva.png", imagewidth: 128, imageheight: 32 }
  };
}

// ---------- escritura TMX ----------
function tmx(map) {
  const layers = map.layers.map((l, i) => ` <layer id="${i + 1}" name="${l.name}" width="${map.w}" height="${map.h}">
  <data encoding="csv">
${(l.data.join(",").match(/.{1,120}/g) || []).join("\n")}
</data>
 </layer>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<map version="1.10" tiledversion="1.11.2" orientation="orthogonal" renderorder="right-down" width="${map.w}" height="${map.h}" tilewidth="32" tileheight="32" infinite="0" nextlayerid="${map.layers.length + 1}" nextobjectid="1">
 <tileset firstgid="1" source="${map.tileset}"/>
${layers}
</map>
`;
}
const grid = (w, h, fill = 0) => new Array(w * h).fill(fill);
function solidMask(layers, names) {
  const mask = new Array(layers[0].data.length).fill(false);
  for (const l of layers) if (names.has(l.name)) l.data.forEach((g, i) => { if (g) mask[i] = true; });
  return mask.map(Number).join("");
}
function grassMask(layer) { return layer ? layer.data.map(g => g ? 1 : 0).join("") : "0".repeat(layer?.data.length || 0); }

export function generateCustom(OUT, DATA) {
  const dir = join(OUT, "..", "custom");
  mkdirSync(dir, { recursive: true });
  const ts = buildTilesets(dir);
  const maps = [];

  // ----- Interiores -----
  const interiors = {
    centro: { name: "Centro Pokémon", w: 13, h: 9 },
    tienda: { name: "Tienda Pokémon", w: 13, h: 9 },
    gimnasio: { name: "Gimnasio Pokémon", w: 13, h: 11 },
    casa: { name: "Casa", w: 11, h: 8 },
    laboratorio: { name: "Laboratorio Pokémon", w: 13, h: 9 },
    liga: { name: "Sala de la Liga", w: 15, h: 11 }
  };
  for (const [id, def] of Object.entries(interiors)) {
    const { w, h } = def;
    const floor = grid(w, h, 0), walls = grid(w, h, 0), counter = grid(w, h, 0), details = grid(w, h, 0), door = grid(w, h, 0), carpet = grid(w, h, 0);
    const at = (arr, x, y, v) => { if (x >= 0 && y >= 0 && x < w && y < h) arr[y * w + x] = v; };
    for (let x = 0; x < w; x++) { at(walls, x, 0, 1); at(walls, x, h - 1, 1); }
    for (let y = 0; y < h; y++) { at(walls, 0, y, 1); at(walls, w - 1, y, 1); }
    // Boca de salida de 3 casillas en el borde inferior, como los huecos del
    // exterior: se puede pisar la última fila y se sale al chocar contra ella.
    const mouth = Math.floor(w / 2);
    for (const x of [mouth - 1, mouth, mouth + 1]) { at(walls, x, h - 1, 0); at(floor, x, h - 1, 1); }
    at(door, mouth, h - 1, 1);
    // Felpudo en la boca de salida (el centro lo tapa el arte de la puerta).
    for (const x of [mouth - 1, mouth, mouth + 1]) at(carpet, x, h - 1, 1);
    if (id === "centro" || id === "tienda") {
      for (let x = 3; x <= w - 4; x++) at(counter, x, 2, 1);
      at(details, 2, 3, 2); at(details, w - 3, 3, 2);
    }
    if (id === "gimnasio") {
      for (let y = 2; y <= h - 3; y++) for (let x = 2; x <= w - 3; x++) at(floor, x, y, 1);
      at(details, 2, 2, 1); at(details, w - 3, 2, 1);
    }
    if (id === "liga") {
      for (let x = 3; x <= w - 4; x++) { at(counter, x, 1, 1); }
      at(details, 2, 2, 2); at(details, w - 3, 2, 2);
    }
    if (id === "laboratorio") {
      for (let x = 3; x <= 6; x++) at(details, x, 2, 1);
      for (let x = 7; x <= 10; x++) at(details, x, 2, 1);
    }
    if (id === "casa") { at(details, 2, 2, 1); at(details, 3, 2, 1); at(details, w - 3, 3, 2); }
    // Ventanas en el muro del fondo (detalle 3 = ventana).
    at(details, Math.max(2, Math.floor(w / 2) - 4), 0, 3);
    at(details, Math.min(w - 3, Math.floor(w / 2) + 4), 0, 3);
    const remap = (arr, map) => arr.map(v => v ? (map[v] ?? v) : 0);
    const layers = [
      { name: "Floor", data: floor.map(() => 1) },
      { name: "Carpet", data: remap(carpet, { 1: 5 }) },
      { name: "Walls", data: remap(walls, { 1: 2 }) },
      { name: "Counter", data: remap(counter, { 1: 3 }) },
      { name: "Details", data: remap(details, { 1: 6, 2: 7, 3: 8 }) },
      { name: "Door", data: remap(door, { 1: 4 }) }
    ];
    const file = join(dir, `int_${id}.tmx`);
    writeFileSync(file, tmx({ w, h, tileset: "interiores.tsx", layers }));
    maps.push({
      id: `int_${id}`, name: def.name, file: "/assets/maps/custom/int_" + id + ".tmx",
      w, h, tilewidth: 32, tileheight: 32, kind: "interior", zone: null,
      tilesets: [ts.inter], layers,
      solid: solidMask(layers, new Set(["Walls", "Counter", "Details"])),
      grass: "0".repeat(w * h), interiorType: id, doors: []
    });
  }

  // ----- Rutas propias (tileset del repositorio) -----
  const OUT_TS = "../kanto/Tilesets/Outside1 Spring.tsx";
  const OUT_META = {
    firstgid: 1, name: "Outside1 Spring", tilewidth: 32, tileheight: 32, columns: 8, tilecount: 4544,
    image: "/assets/maps/kanto/Tilesets/Outside1 Spring.png", imagewidth: 256, imageheight: 18176
  };
  const G = { ground: 242, path: 347, grass: 247, tree: 682, water: 21, mountain: 1069, shore: 1010 };
  // `waypoints` dibuja un sendero serpenteante de dos casillas de ancho entre
  // los puntos dados (en vez del pasillo recto central), `lakes` son zonas de
  // agua y `cliffs` salientes de roca que estrechan el paso: así una ruta larga
  // no es un corredor vacío.
  function route({ id, name, w, h, edges, pond = null, cave = false, zone = "ruta1", rocks = false, waypoints = null, lakes = null, cliffs = null }) {
    const ground = grid(w, h, G.ground), paths = grid(w, h, 0), grass = grid(w, h, 0), trees = grid(w, h, 0), water = grid(w, h, 0), mountains = grid(w, h, 0);
    const at = (arr, x, y, v) => { if (x >= 0 && y >= 0 && x < w && y < h) arr[y * w + x] = v; };
    for (let x = 0; x < w; x++) { at(trees, x, 0, 1); at(trees, x, h - 1, 1); }
    for (let y = 0; y < h; y++) { at(trees, 0, y, 1); at(trees, w - 1, y, 1); }
    // camino principal según lados conectados
    const cx = Math.floor(w / 2);
    for (const e of edges) {
      if (e.side === "n") { for (let y = 0; y <= e.y + 3; y++) at(paths, e.x, y, 1); at(paths, e.x + 1, 1, 1); at(trees, e.x, 0, 0); }
      if (e.side === "s") { for (let y = e.y - 3; y < h; y++) at(paths, e.x, y, 1); at(trees, e.x, h - 1, 0); }
      if (e.side === "w") { for (let x = 0; x <= e.x + 4; x++) at(paths, x, e.y, 1); at(trees, 0, e.y, 0); }
      if (e.side === "e") { for (let x = e.x - 4; x < w; x++) at(paths, x, e.y, 1); at(trees, w - 1, e.y, 0); }
    }
    if (waypoints) {
      // Sendero serpenteante: cada tramo avanza en recto y el camino se marca
      // con la casilla y su vecina perpendicular, para que quepa gente al lado.
      const mark = (x, y) => { if (x > 0 && y > 0 && x < w - 1 && y < h - 1) at(paths, x, y, 1); };
      for (let i = 0; i < waypoints.length - 1; i++) {
        let [x, y] = waypoints[i];
        const [x1, y1] = waypoints[i + 1];
        const dx = Math.sign(x1 - x), dy = Math.sign(y1 - y);
        for (let guard = 0; guard <= w * h; guard++) {
          mark(x, y); mark(x + (dy ? 1 : 0), y + (dx ? 1 : 0));
          if (x === x1 && y === y1) break;
          if (x !== x1) x += dx; else y += dy;
        }
      }
    } else {
      // conexión central
      for (let y = 2; y < h - 2; y++) at(paths, cx, y, 1);
      for (const e of edges) {
        if (e.side === "w" || e.side === "e") {
          const y0 = Math.min(e.y, Math.floor(h / 2)), y1 = Math.max(e.y, Math.floor(h / 2));
          for (let y = y0; y <= y1; y++) at(paths, cx, y, 1);
        }
      }
    }
    // hierba
    for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
      if (paths[y * w + x] || trees[y * w + x]) continue;
      if (((x * 7 + y * 13) % 11) < 4) at(grass, x, y, 1);
    }
    if (pond) for (let y = pond.y; y < pond.y + pond.h; y++) for (let x = pond.x; x < pond.x + pond.w; x++) {
      if (x > 1 && x < w - 2 && y > 1 && y < h - 2 && !paths[y * w + x]) { at(water, x, y, 1); at(ground, x, y, 0); }
    }
    if (rocks) for (let y = 3; y < h - 3; y++) for (let x = 3; x < w - 3; x++) {
      if (!paths[y * w + x] && ((x * 5 + y * 3) % 17) < 2) at(mountains, x, y, 1);
    }
    for (const lk of lakes || []) for (let y = lk.y; y < lk.y + lk.h; y++) for (let x = lk.x; x < lk.x + lk.w; x++) {
      if (x > 1 && x < w - 2 && y > 1 && y < h - 2 && !paths[y * w + x] && !trees[y * w + x]) { at(water, x, y, 1); at(ground, x, y, 0); }
    }
    for (const rc of cliffs || []) for (let y = rc.y; y < rc.y + rc.h; y++) for (let x = rc.x; x < rc.x + rc.w; x++) {
      if (x > 1 && x < w - 2 && y > 1 && y < h - 2 && !paths[y * w + x] && !water[y * w + x]) at(mountains, x, y, 1);
    }
    const remap = (arr, gid) => arr.map(v => v ? gid : 0);
    const layers = [
      { name: "Ground", data: ground }, { name: "Water", data: remap(water, G.water) }, { name: "Shore", data: grid(w, h, 0) },
      { name: "Paths", data: remap(paths, G.path) }, { name: "Grass", data: remap(grass, G.grass) },
      { name: "Trees", data: remap(trees, G.tree) }, { name: "Mountains", data: remap(mountains, G.mountain) }
    ];
    writeFileSync(join(dir, `${id}.tmx`), tmx({ w, h, tileset: OUT_TS, layers }));
    return {
      id, name, file: `/assets/maps/custom/${id}.tmx`, w, h, tilewidth: 32, tileheight: 32,
      kind: "route", zone, tilesets: [OUT_META], layers,
      solid: solidMask(layers, new Set(["Trees", "Water", "Mountains"])), grass: grassMask({ data: grass }), edges, doors: []
    };
  }

  maps.push(route({ id: "route12", name: "Ruta 12", w: 24, h: 28, zone: "ruta_mar", pond: { x: 3, y: 4, w: 6, h: 5 }, edges: [{ side: "w", x: 0, y: 10 }, { side: "e", x: 23, y: 14 }] }));
  // Ruta 21 como en pret/pokefirered: dos tramos de 24x50 (Route21_North y
  // Route21_South) encadenados por su borde, no un único mapa corto.
  // La Ruta 21 son dos tramos de 24x50 unidos por el borde. En vez del pasillo
  // recto, cada tramo serpentea entre lagunas y salientes de roca, para que el
  // viaje tenga curvas, agua y obstáculos que sortear.
  maps.push(route({
    id: "route21n", name: "Ruta 21 (norte)", w: 24, h: 50, zone: "ruta_mar",
    waypoints: [[12, 0], [12, 9], [19, 9], [19, 20], [6, 20], [6, 31], [13, 31], [13, 41], [12, 41], [12, 49]],
    lakes: [{ x: 2, y: 12, w: 6, h: 7 }, { x: 2, y: 33, w: 7, h: 7 }, { x: 16, y: 32, w: 6, h: 6 }],
    cliffs: [{ x: 8, y: 22, w: 5, h: 4 }, { x: 15, y: 11, w: 3, h: 4 }],
    edges: [{ side: "n", x: 12, y: 0 }, { side: "s", x: 12, y: 49 }]
  }));
  maps.push(route({
    id: "route21s", name: "Ruta 21 (sur)", w: 24, h: 50, zone: "ruta_mar",
    waypoints: [[12, 0], [12, 7], [5, 7], [5, 17], [18, 17], [18, 28], [5, 28], [5, 38], [12, 38], [12, 49]],
    lakes: [{ x: 14, y: 9, w: 8, h: 6 }, { x: 2, y: 19, w: 7, h: 7 }, { x: 10, y: 30, w: 9, h: 6 }],
    cliffs: [{ x: 13, y: 19, w: 4, h: 5 }, { x: 8, y: 8, w: 4, h: 4 }],
    edges: [{ side: "n", x: 12, y: 0 }, { side: "s", x: 12, y: 49 }]
  }));
  maps.push(route({ id: "route22", name: "Ruta 22", w: 22, h: 20, zone: "ruta_anil", rocks: true, edges: [{ side: "e", x: 21, y: 10 }, { side: "n", x: 11, y: 0 }] }));
  maps.push(route({ id: "route23", name: "Ruta 23", w: 22, h: 30, zone: "ruta_anil", rocks: true, edges: [{ side: "s", x: 11, y: 29 }, { side: "n", x: 11, y: 0 }] }));

  // ----- Cuevas propias -----
  function caveMap(id, name) {
    const w = 24, h = 18;
    const floor = grid(w, h, 0), walls = grid(w, h, 0), water = grid(w, h, 0), stairs = grid(w, h, 0);
    const at = (arr, x, y, v) => { if (x >= 0 && y >= 0 && x < w && y < h) arr[y * w + x] = v; };
    for (let x = 0; x < w; x++) { at(walls, x, 0, 1); at(walls, x, h - 1, 1); }
    for (let y = 0; y < h; y++) { at(walls, 0, y, 1); at(walls, w - 1, y, 1); }
    for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
      if (((x * 11 + y * 7) % 23) < 5) at(walls, x, y, 1);
      if (((x * 13 + y * 5) % 31) < 2) at(water, x, y, 1);
    }
    for (let y = 2; y < h - 2; y++) { at(floor, 11, y, 0); at(walls, 11, y, 0); at(water, 11, y, 0); }
    for (let y = 12; y <= 15; y++) { at(floor, 10, y, 0); at(floor, 12, y, 0); at(walls, 10, y, 0); at(walls, 12, y, 0); at(water, 10, y, 0); at(water, 12, y, 0); }
    at(stairs, 11, 2, 1); at(stairs, 11, h - 3, 1);
    const remap = (arr, gid) => arr.map(v => v ? gid : 0);
    const layers = [
      { name: "Ground", data: floor.map(() => 1) }, { name: "Walls", data: remap(walls, 2) },
      { name: "Water", data: remap(water, 3) }, { name: "Stairs", data: remap(stairs, 4) }
    ];
    writeFileSync(join(dir, `${id}.tmx`), tmx({ w, h, tileset: "cueva.tsx", layers }));
    return {
      id, name, file: `/assets/maps/custom/${id}.tmx`, w, h, tilewidth: 32, tileheight: 32,
      kind: "cave", zone: "cueva_gris", tilesets: [ts.cave], layers,
      solid: solidMask(layers, new Set(["Walls", "Water"])), grass: "0".repeat(w * h), doors: []
    };
  }
  maps.push(caveMap("mtmoon", "Monte Luna"));
  maps.push(caveMap("rocktunnel", "Túnel Roca"));

  // ----- Santuario Esmeralda -----
  {
    const w = 15, h = 13;
    const ground = grid(w, h, G.ground), paths = grid(w, h, 0), trees = grid(w, h, 0), mountain = grid(w, h, 0), grass = grid(w, h, 0), water = grid(w, h, 0);
    const at = (arr, x, y, v) => { if (x >= 0 && y >= 0 && x < w && y < h) arr[y * w + x] = v; };
    for (let x = 0; x < w; x++) { at(trees, x, 0, 1); at(trees, x, h - 1, 1); }
    for (let y = 0; y < h; y++) { at(trees, 0, y, 1); at(trees, w - 1, y, 1); }
    for (let y = 3; y <= 10; y++) { at(paths, 7, y, 1); at(paths, 6, y, 1); at(paths, 8, y, 1); }
    for (let x = 5; x <= 9; x++) at(mountain, x, 2, 1);
    for (let y = 4; y <= 9; y++) for (let x = 2; x <= 4; x++) at(grass, x, y, 1);
    for (let y = 4; y <= 9; y++) for (let x = 10; x <= 12; x++) at(grass, x, y, 1);
    at(water, 3, 3, 1); at(water, 4, 3, 1); at(water, 11, 3, 1); at(water, 12, 3, 1);
    at(trees, 7, h - 1, 0); at(paths, 7, h - 1, 1);
    const remap = (arr, gid) => arr.map(v => v ? gid : 0);
    const layers = [
      { name: "Ground", data: ground }, { name: "Water", data: remap(water, G.water) }, { name: "Paths", data: remap(paths, G.path) },
      { name: "Grass", data: remap(grass, G.grass) }, { name: "Trees", data: remap(trees, G.tree) }, { name: "Mountain", data: remap(mountain, G.mountain) }
    ];
    writeFileSync(join(dir, "santuario.tmx"), tmx({ w, h, tileset: OUT_TS, layers }));
    maps.push({
      id: "santuario", name: "Santuario Esmeralda", file: "/assets/maps/custom/santuario.tmx",
      w, h, tilewidth: 32, tileheight: 32, kind: "sanctuary", zone: "santuario_esmeralda",
      tilesets: [OUT_META], layers, solid: solidMask(layers, new Set(["Trees", "Water", "Mountain"])),
      grass: grassMask({ data: grass }), altar: { x: 7, y: 2 }, doors: []
    });
  }

  // ----- Índice -----
  writeFileSync(join(DATA, "custom.json"), JSON.stringify({ maps }, null, 1));
  return maps;
}
