// Genera una paleta de combate por gimnasio a partir de la del decomp.
//
// El decomp (pret/pokefirered) solo trae una paleta de gimnasio
// (graphics/battle_terrain/indoor/gym.pal, copiada aquí como
// assets/battle/building-gym.pal), así que todos los gimnasios se veían igual.
// Este script tiñe esa paleta hacia el color del tipo de cada líder conservando
// el brillo de cada color (para no romper el sombreado del terreno) y deja
// assets/battle/building-gym-<ciudad>.pal. El negro puro se queda negro.
//
//   node tools/build-gym-palettes.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { GYMS } from "../src/game/story.js";
import { TYPE_COLORS } from "../src/game/types.js";

const BASE = "assets/battle/building-gym.pal";
// Tono de cada gimnasio. Sale del tipo del líder, pero separado a mano donde dos
// tipos caían en el mismo amarillo (roca, eléctrico y tierra) para que los ocho
// se distingan de un vistazo: Plateada piedra, Carmín naranja, Azafrán ocre,
// Verde oliva.
const GYM_TINTS = {
  pewter: "#9a8f7a",
  cerulean: "#6890f0",
  vermilion: "#ef8020",
  celadon: "#78c850",
  fuchsia: "#c050b0",
  saffron: "#e0c040",
  cinnabar: "#e05030",
  viridian: "#5f8f45"
};
const HEX = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

const parsePal = text => text.trim().split(/\r?\n/).slice(3)
  .map(line => line.trim().split(/\s+/).map(Number).slice(0, 3));

const toHsl = ([r, g, b]) => {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
};

const fromHsl = ([h, s, l]) => {
  if (s === 0) { const v = Math.round(l * 255); return [v, v, v]; }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue = (t => {
    t = ((t % 1) + 1) % 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  });
  return [hue(h / 360 + 1 / 3), hue(h / 360), hue(h / 360 - 1 / 3)].map(v => Math.round(v * 255));
};

// Tinte: el tono del tipo, con la saturación mínima para que se note en los
// grises y un 6 % menos de brillo para que el color no se lave. Los negros puros
// no se tocan. La diferencia media con la paleta del decomp queda en 40-55 por
// color, en el mismo orden que los repintados de la Liga (37-57).
const tint = (rgb, hue, typeRgb) => {
  if (!rgb[0] && !rgb[1] && !rgb[2]) return rgb;
  const [, s, l] = toHsl(rgb);
  const sat = Math.min(1, Math.max(0.35, s * 0.9));
  const out = fromHsl([hue, sat, Math.min(1, l * 0.94)]);
  // El terreno es casi todo blanco, así que además se mezcla un 20 % del color
  // del gimnasio: los blancos quedan en pastel del tono (luz de la sala).
  return out.map((v, i) => Math.max(0, Math.min(255, Math.round(v * 0.8 + typeRgb[i] * 0.2))));
};

const base = parsePal(readFileSync(BASE, "utf8"));
if (base.length < 48) throw new Error(`${BASE} debería tener 48 colores y tiene ${base.length}`);

let made = 0;
for (const [town, gym] of Object.entries(GYMS)) {
  const hex = GYM_TINTS[town] || TYPE_COLORS[gym.type];
  if (!hex) { console.log(`${town}: tipo ${gym.type} sin color, se omite`); continue; }
  const [r, g, b] = HEX(hex);
  const [hue] = toHsl([r, g, b]);
  const colors = base.map(c => tint(c, hue, [r, g, b]));
  const text = ["JASC-PAL", "0100", String(colors.length), ...colors.map(c => c.join(" "))].join("\n") + "\n";
  writeFileSync(`assets/battle/building-gym-${town}.pal`, text);
  console.log(`building-gym-${town}.pal  ${gym.type} ${hex}`);
  made++;
}
console.log(`${made} paletas de gimnasio desde ${BASE}`);
