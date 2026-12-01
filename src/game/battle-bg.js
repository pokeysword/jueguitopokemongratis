// Fondos de combate del decomp de pret/pokefirered. Cada terreno se guarda como
// sus tiles (assets/battle/<terreno>.png), el trozo de tilemap que se ve en el
// combate (assets/battle/<terreno>.map, 30x14 casillas de 8x8 = 240x112 px) y su
// paleta (assets/battle/<terreno>.pal o <terreno>-<variante>.pal cuando el juego
// repinta el mismo terreno para gimnasios, líderes o la Liga).
import { T } from "./world.js";

const TILE = 8, COLS = 30, ROWS = 14;
export const BATTLE_W = COLS * TILE, BATTLE_H = ROWS * TILE;
const TERRAINS = ["grass", "longgrass", "cave", "water", "sand", "building", "indoor"];

// La capa animada del decomp (anim.png/anim.bin) es la banda de primer plano del
// campo: olas en el agua, rocas en la cueva, matojos en la hierba. Se mueve
// meciéndose, con amplitud en casillas de 8 px y periodo en ms.
const ANIM = {
  water: { axis: "x", amp: 12, ms: 3000 },
  sand: { axis: "x", amp: 5, ms: 5600 },
  grass: { axis: "x", amp: 3, ms: 5200 },
  longgrass: { axis: "x", amp: 4, ms: 4600 },
  cave: { axis: "y", amp: 1, ms: 3800 }
};

// Fondo de combate según el mapa y la casilla donde empieza el combate: los
// gimnasios y la Liga tienen sus paletas (como en el original, sobre el terreno
// de edificio/interior) y en las rutas manda la zona y el suelo que se pisa.
// `foe` es el rival del Alto Mando (`palette` en story.js): en la Liga cada
// miembro pelea con su repintado del terreno de interior.
export function terrainFor(map, x, y, foe = null) {
  const id = map?.id || "";
  if (map?.kind === "interior" || id.startsWith("int:")) {
    const type = id.split(":")[2];
    if (type === "gimnasio") return "building:gym";
    if (type === "liga") return foe?.palette ? `indoor:${foe.palette}` : "indoor:champion";
    if (type === "torre") return "indoor:2";
    return "indoor:1";
  }
  const zone = map?.zone || map?.def?.zone || "";
  if (zone === "cueva_gris") return "cave";
  if (zone === "ruta_mar") return "water";
  if (zone === "ruta_costa") return "sand";
  const tile = map?.tiles?.[y]?.[x];
  if (tile === T.SAND) return "sand";
  if (tile === T.TALL) return "longgrass";
  return "grass";
}

const cache = new Map();
// assets/battle/index.json lo escribe tools/import-battle-bg.mjs: terrenos que
// tienen capa animada en el decomp.
const animIndex = fetch("assets/battle/index.json")
  .then(r => (r.ok ? r.json() : []))
  .catch(() => []);
const loadImage = src => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = reject;
  img.src = src;
});

// terrain.pal es una JASC-PAL: cabecera de tres líneas y luego triples RGB.
const parsePal = text => text.trim().split(/\r?\n/).slice(3)
  .map(line => line.split(/\s+/).map(Number).slice(0, 3));

// Copia de los tiles con los colores de otro banco de la paleta: el tilemap del
// combate alterna paletas (el suelo y la plataforma del jugador van con una más
// oscura que el resto del campo).
function reColor(src, from, to) {
  const cv = document.createElement("canvas");
  cv.width = src.width; cv.height = src.height;
  const c = cv.getContext("2d");
  c.drawImage(src, 0, 0);
  const data = c.getImageData(0, 0, cv.width, cv.height);
  const px = data.data;
  const index = new Map(from.map((rgb, i) => [rgb.join(","), i]));
  for (let i = 0; i < px.length; i += 4) {
    if (!px[i + 3]) continue;
    const at = index.get(`${px[i]},${px[i + 1]},${px[i + 2]}`);
    const dst = at === undefined ? null : to[at];
    if (!dst) continue;
    px[i] = dst[0]; px[i + 1] = dst[1]; px[i + 2] = dst[2];
  }
  c.putImageData(data, 0, 0);
  return cv;
}

// Pinta un tilemap en un lienzo (30x14 el campo, 32x14 la capa animada).
function compose(img, banks, map, cols, rows) {
  const cv = document.createElement("canvas");
  cv.width = cols * TILE; cv.height = rows * TILE;
  const c = cv.getContext("2d");
  c.imageSmoothingEnabled = false;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const e = map[row * cols + col];
      const idx = e & 0x3ff;
      if (!idx) continue;
      const src = banks[Math.min(2, Math.max(0, ((e >> 12) & 0xf) - 2))];
      c.save();
      c.translate(col * TILE + TILE / 2, row * TILE + TILE / 2);
      if (e & 0x800) c.scale(1, -1);
      if (e & 0x400) c.scale(-1, 1);
      c.drawImage(src, (idx % 8) * TILE, Math.floor(idx / 8) * TILE, TILE, TILE, -TILE / 2, -TILE / 2, TILE, TILE);
      c.restore();
    }
  }
  return cv;
}

// Compone el campo de combate una sola vez por terreno+paleta y lo cachea.
export function battleBg(key) {
  const [terrain, variant] = String(key || "grass").split(":");
  const tiles = TERRAINS.includes(terrain) ? terrain : "grass";
  const skin = variant ? `${tiles}-${variant}` : tiles;
  if (cache.has(skin)) return cache.get(skin);
  const rec = { ready: false, canvas: null, anim: null, animStyle: null, sky: "#123a2c", ground: "#2e6b47" };
  cache.set(skin, rec);
  (async () => {
    const [img, buf, palText] = await Promise.all([
      loadImage(`assets/battle/${tiles}.png`),
      fetch(`assets/battle/${tiles}.map`).then(r => {
        if (!r.ok) throw new Error(`sin mapa de combate: ${tiles}`);
        return r.arrayBuffer();
      }),
      fetch(`assets/battle/${skin}.pal`).then(r => {
        if (!r.ok) throw new Error(`sin paleta de combate: ${skin}`);
        return r.text();
      })
    ]);
    const map = new Uint16Array(buf);
    const pal = parsePal(palText);
    // La paleta que trae el PNG (banco 0) puede ser la de otro terreno: se
    // recolorea con la de este, y también los bancos 1 y 2 si cambian.
    const pngPal = await fetch(`assets/battle/${tiles}-base.json`)
      .then(r => (r.ok ? r.json() : null)).catch(() => null);
    const from = pngPal || pal.slice(0, 16);
    const same = to => to.length >= 16 && to.slice(0, 16).every((c, i) => from[i] && c[0] === from[i][0] && c[1] === from[i][1] && c[2] === from[i][2]);
    const banks = [0, 1, 2].map(k => {
      const to = pal.slice(k * 16, k * 16 + 16);
      return !to.length || same(to) ? img : reColor(img, from, to);
    });

    const cv = compose(img, banks, map, COLS, ROWS);
    const c = cv.getContext("2d");
    // Colores para los bordes que quedan fuera de la escena original.
    const px = (x, y) => {
      const d = c.getImageData(x, y, 1, 1).data;
      return `rgb(${d[0]},${d[1]},${d[2]})`;
    };
    rec.sky = px(1, 1);
    rec.ground = px(BATTLE_W - 3, BATTLE_H - 3);
    rec.canvas = cv;
    rec.ready = true;

    // Capa animada (32x14 casillas, 256x112 px: 16 px de más para mecerse).
    const hasAnim = (await animIndex).includes(tiles);
    const animPng = hasAnim ? await loadImage(`assets/battle/${tiles}-anim.png`).catch(() => null) : null;
    const animMap = hasAnim ? await fetch(`assets/battle/${tiles}-anim.map`)
      .then(r => (r.ok ? r.arrayBuffer() : null)).catch(() => null) : null;
    if (animPng && animMap) {
      rec.anim = compose(animPng, banks, new Uint16Array(animMap), COLS + 2, ROWS);
      rec.animStyle = ANIM[tiles] || null;
    }
  })().catch(() => { /* si falla se queda el fondo pintado a mano */ });
  return rec;
}
