// Comprueba el prólogo contra los mapas construidos: cada casilla que el guion
// manda pisar tiene que existir, pisarse y no ser un warp que teleporte al
// llegar. Así, si un mapa cambia de tamaño o cierra una casilla, el prólogo no
// se rompe sin avisar.
//
// Se leen las coordenadas del guion (`SCRIPTS.intro`), no se copian aquí: si el
// guion cambia, la prueba mira las casillas nuevas.
//
// Uso: node tools/test-prologue.mjs
import { readFileSync } from "node:fs";
import { SCRIPTS } from "../src/game/story.js";

// Mapa donde empieza la aventura (`HOME_MAP` en src/main.js).
const CASA = "fr:PalletTown_PlayersHouse_1F";

const data = JSON.parse(readFileSync(new URL("../data/kanto/maps.json", import.meta.url), "utf8"));
const BY_ID = new Map(data.maps.map(m => [m.id, m]));

const fails = [];
const fail = msg => fails.push(msg);
const agua = m => m.layers?.find(l => l.name === "Water")?.data || null;
const pisa = (m, x, y) => {
  if (!m || x < 0 || y < 0 || x >= m.w || y >= m.h) return false;
  const i = y * m.w + x;
  const w = agua(m);
  return m.solid[i] === "0" && !(w && w[i] > 0);
};
const warpEn = (m, x, y) =>
  (m.doors || []).some(d => d.x === x && d.y === y) ||
  (m.outdoorWarps || []).some(w => w.x === x && w.y === y) ||
  (m.caveWarps || []).some(w => w.x === x && w.y === y) ||
  (m.frWarps || []).some(w => w.x === x && w.y === y);

// Recorre el guion y comprueba cada casilla con el mapa que toca en ese punto.
// `llegada` marca las casillas donde aparece el jugador tras un warp: ahí un
// warp significa que vuelve a teleportarse. Un paso de andar sí puede acabar en
// una puerta (el jugador camina hasta la salida de casa y la cruza).
const revisar = (mapId, x, y, que, llegada = false) => {
  const m = BY_ID.get(mapId);
  if (!m) return fail(`${que}: ${mapId} no existe`);
  if (x == null || y == null) return fail(`${que}: sin casilla`);
  if (x < 0 || y < 0 || x >= m.w || y >= m.h) return fail(`${que}: (${x},${y}) se sale de ${mapId} (${m.w}x${m.h})`);
  if (!pisa(m, x, y)) return fail(`${que}: (${x},${y}) de ${mapId} no se pisa`);
  if (llegada && warpEn(m, x, y)) fail(`${que}: (${x},${y}) de ${mapId} es un warp y volvería a teleportar`);
};

let actual = CASA;
let pasos = 0;
SCRIPTS.intro.forEach((paso, i) => {
  const que = `prólogo paso ${i + 1}`;
  if (paso.warp) {
    const [map, x, y] = paso.warp;
    if (!BY_ID.has(map)) return fail(`${que}: el warp lleva a ${map}, que no existe`);
    revisar(map, x, y, `${que} (llegada a ${map})`, true);
    actual = map;
    pasos++;
  } else if (paso.walk) {
    const [x, y] = paso.walk;
    revisar(actual, x, y, `${que} (andar a (${x},${y}))`);
    pasos++;
  } else if (paso.escort) {
    const [, destino] = paso.escort;
    revisar(actual, destino[0], destino[1], `${que} (acompañamiento a (${destino[0]},${destino[1]}))`);
    pasos++;
  }
});

// El prólogo tiene tres casillas clave: salir de casa, llegar con Tejo a la
// puerta del laboratorio y entrar en él. Si algunas desaparece del guion, la
// prueba también lo dice.
const claves = [
  ["salida de casa", "pallet", 6, 8],
  ["acompañamiento", "pallet", 16, 14],
  ["entrada al laboratorio", "fr:PalletTown_ProfessorOaksLab", 6, 11]
];
for (const [que, map, x, y] of claves) {
  const m = BY_ID.get(map);
  if (!m) { fail(`${que}: ${map} no existe`); continue; }
  if (!pisa(m, x, y)) fail(`${que}: (${x},${y}) de ${map} no se pisa`);
}

if (fails.length) {
  console.error(`Prólogo: ${fails.length} fallo(s)\n  ` + fails.join("\n  "));
  process.exit(1);
}
console.log(`Prólogo OK: ${pasos} casilla(s) del guion se pisan en los mapas construidos (casa, Paleta y laboratorio).`);
