// Iconos de los objetos (assets/items/<objeto>.png), sacados de
// graphics/items/icons de pret/pokefirered con su paleta ya cocida.
// Los objetos que el decomp no tiene (Megapiedras, piedras inventadas y el
// Mega-Aro) se dibujan con la gema de Rubí/Zafiro (assets/items/gema.png)
// repintando su paleta con el color del tipo de la mega. El símbolo de la
// categoría solo queda como respaldo mientras carga el sprite.
import { D, megaForm } from "../data/index.js";

const SYMBOL = {
  ball: "◓", heal: "✚", status: "✚", pp: "✚", stat: "◆",
  held: "◆", stone: "◆", mega: "◆", key: "★"
};

// Colores de tipo (tabla de Rojo Fuego) para teñir la gema.
const TYPE_RGB = {
  normal: [168, 168, 120], fire: [240, 128, 48], water: [104, 144, 240], electric: [248, 208, 48],
  grass: [120, 200, 80], ice: [152, 216, 216], fighting: [192, 48, 40], poison: [160, 64, 160],
  ground: [224, 192, 104], flying: [168, 144, 240], psychic: [248, 88, 136], bug: [168, 184, 32],
  rock: [184, 160, 56], ghost: [112, 88, 152], dragon: [112, 56, 248], dark: [112, 88, 72],
  steel: [184, 184, 208], fairy: [238, 153, 172]
};

// Piedras que el juego añade: no son de un tipo, así que llevan su propio color.
const STONE_RGB = {
  "piedra-alba": [255, 203, 112],
  "piedra-noche": [110, 96, 168],
  "piedra-hielo": [130, 216, 240],
  "piedra-brillo": [255, 219, 92],
  "piedra-vinculo": [240, 132, 168]
};
const ARO_RGB = [255, 208, 74];

const GEMA = "assets/items/gema.png";

// assets/items/index.json lo escribe tools/import-item-sprites.mjs.
let have = null;
const pending = new Set();
fetch("assets/items/index.json")
  .then(r => (r.ok ? r.json() : []))
  .then(list => {
    have = new Set(list);
    for (const el of pending) paint(el);
    pending.clear();
  })
  .catch(() => { have = new Set(); });

// Píxeles de la gema base y memoria de las versiones teñidas.
let gemPixels = null;
const gemReady = new Promise(resolve => {
  const g = new Image();
  g.onload = () => {
    const c = document.createElement("canvas");
    c.width = g.width; c.height = g.height;
    const x = c.getContext("2d", { willReadFrequently: true });
    x.drawImage(g, 0, 0);
    const data = x.getImageData(0, 0, g.width, g.height).data;
    let lo = 255, hi = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (!data[i + 3]) continue;
      const lum = (data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114) / 1000;
      lo = Math.min(lo, lum); hi = Math.max(hi, lum);
    }
    gemPixels = { w: g.width, h: g.height, data, lo, hi };
    resolve(gemPixels);
  };
  g.onerror = () => resolve(null);
  g.src = GEMA;
});
const tints = new Map();

// Color con el que se pinta cada objeto inventado, o null si no toca teñir.
function tintColorFor(key) {
  if (STONE_RGB[key]) return STONE_RGB[key];
  if (key === "megapiedra-aro") return ARO_RGB;
  const it = D.items?.[key];
  const mega = it?.effect?.mega;
  const form = mega ? megaForm(mega) : null;
  const type = form?.types?.[0];
  return type ? TYPE_RGB[type] || null : null;
}

const toHsl = ([r, g, b]) => {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
};
const fromHsl = ([h, s, l]) => {
  const f = (p, q, t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  if (!s) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  return [f(p, q, h + 1 / 3) * 255, f(p, q, h) * 255, f(p, q, h - 1 / 3) * 255];
};

// Recorre la gema y cambia cada píxel por el tono pedido, conservando la
// luminancia original en la claridad: así se mantienen brillos y facetas.
function tintURL(rgb, px) {
  const id = rgb.join(",");
  if (tints.has(id)) return tints.get(id);
  const [h, s] = toHsl(rgb);
  const sat = Math.max(s, 0.45);
  const out = new Uint8ClampedArray(px.data.length);
  const span = Math.max(1, px.hi - px.lo);
  for (let i = 0; i < px.data.length; i += 4) {
    if (!px.data[i + 3]) continue;
    const lum = (px.data[i] * 299 + px.data[i + 1] * 587 + px.data[i + 2] * 114) / 1000;
    const t = (lum - px.lo) / span;
    const c = fromHsl([h, sat, 0.14 + 0.6 * t]);
    out[i] = c[0]; out[i + 1] = c[1]; out[i + 2] = c[2];
    out[i + 3] = px.data[i + 3];
  }
  const c = document.createElement("canvas");
  c.width = px.w; c.height = px.h;
  c.getContext("2d").putImageData(new ImageData(out, px.w, px.h), 0, 0);
  const url = c.toDataURL();
  tints.set(id, url);
  return url;
}

function swap(el, src) {
  el.dataset.painted = "1";
  const img = new Image();
  img.className = "itemIco";
  img.width = img.height = 24;
  img.alt = "";
  img.decoding = "async";
  img.onload = () => { el.textContent = ""; el.append(img); };
  img.src = src;
}

function paint(el) {
  if (el.dataset.painted) return;
  if (!have) { pending.add(el); return; }
  const key = el.dataset.item;
  if (have.has(key)) return swap(el, `assets/items/${key}.png`);
  const rgb = tintColorFor(key);
  if (!rgb) return;
  gemReady.then(px => { if (px) swap(el, tintURL(rgb, px)); });
}

export function iconTag(key, category = "held", cls = "ico") {
  const symbol = SYMBOL[category] || "◆";
  return `<span class="${cls}" data-item="${key}">${symbol}</span>`;
}

// Cambia los símbolos por el sprite en cuanto el PNG está listo.
export function paintIcons(root) {
  for (const el of root.querySelectorAll("[data-item]")) paint(el);
}
