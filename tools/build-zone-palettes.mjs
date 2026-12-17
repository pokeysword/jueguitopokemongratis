// Genera las paletas de combate de las zonas que no son hierba normal: la ruta
// de ceniza, la zona rocosa de la Central Eléctrica y la Calle Victoria, y el
// Santuario Esmeralda. Salen de la paleta del decomp del terreno que les toca
// (`assets/battle/<terreno>.pal`), teñida o apagada para que el campo de combate
// se distinga de una ruta cualquiera. El brillo de cada color se conserva para
// no romper el sombreado del terreno; el negro puro se queda negro.
//
// Se leen en `battleBg` con la clave `terreno:variante` (`grass:ceniza`).
//
//   node tools/build-zone-palettes.mjs
import { readFileSync, writeFileSync } from "node:fs";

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
  const hue = t => {
    t = ((t % 1) + 1) % 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [hue(h / 360 + 1 / 3), hue(h / 360), hue(h / 360 - 1 / 3)].map(v => Math.round(v * 255));
};
const clamp = c => c.map(v => Math.max(0, Math.min(255, Math.round(v))));

// Paletas de zona: base del decomp, tono al que se llevan y cuánta saturación se
// deja (`sat`), cuánto brillo (`luz`) y cuánto se mezcla el tono (`mezcla`).
const ZONAS = [
  // Ruta de ceniza: verde apagado, casi gris, como un camino cubierto de polvo.
  { archivo: "grass-ceniza.pal", base: "grass.pal", tono: "#8e8c86", sat: 0.08, luz: 0.98, mezcla: 0.55 },
  // Zona rocosa (Ruta 9, Ruta 10, Calle Victoria): roca gris, sin verdor.
  { archivo: "cave-gris.pal", base: "cave.pal", tono: "#8d8f93", sat: 0.06, luz: 1.02, mezcla: 0.62 },
  // Santuario Esmeralda: hierba alta de bosque, mucho más verde y profunda.
  { archivo: "longgrass-santuario.pal", base: "longgrass.pal", tono: "#2fbf68", sat: 0.85, luz: 0.86, mezcla: 0.45 }
];

let hechas = 0;
for (const z of ZONAS) {
  const base = parsePal(readFileSync(`assets/battle/${z.base}`, "utf8"));
  if (base.length < 48) throw new Error(`assets/battle/${z.base} debería tener 48 colores y tiene ${base.length}`);
  const [r, g, b] = HEX(z.tono);
  const [hue] = toHsl([r, g, b]);
  const colors = base.map(c => {
    if (!c[0] && !c[1] && !c[2]) return c;   // el negro puro no se toca
    const [, s, l] = toHsl(c);
    const hsl = fromHsl([hue, Math.min(1, Math.max(z.sat, s * 0.5)), Math.min(1, l * z.luz)]);
    return clamp(hsl.map((v, i) => v * (1 - z.mezcla) + [r, g, b][i] * z.mezcla));
  });
  const text = ["JASC-PAL", "0100", String(colors.length), ...colors.map(c => c.join(" "))].join("\n") + "\n";
  writeFileSync(`assets/battle/${z.archivo}`, text);
  console.log(`${z.archivo}  desde ${z.base}  tono ${z.tono}`);
  hechas++;
}
console.log(`${hechas} paletas de zona`);
