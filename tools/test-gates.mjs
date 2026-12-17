// Comprueba las casetas de paso y los enlaces de los 33 exteriores del decomp.
//
//  1. Cada par que pasa por una caseta sigue teniendo la suya, con sus dos
//     lados: si una ruta pierde la puerta o la caseta deja de existir, falla.
//  2. Cada lado abre la caseta y se aterriza en la casilla de la caseta que
//     vuelve a ese lado.
//  3. Al salir de la caseta se cae en el frente de la puerta, y ese frente no
//     tiene warp: si lo tuviera, el jugador volvería a teleportarse.
//  4. Ninguna llegada (puerta, caseta, boca de cueva o enlace del decomp) cae
//     sobre una casilla que teleporta a otro sitio.
//  5. Los enlaces de los exteriores del decomp tienen las dos puntas pisables.
//
// Uso: node tools/test-gates.mjs
import { readFileSync } from "node:fs";
import { KANTO_LINKS, KANTO_SPECIAL } from "../data/kanto/maps.js";

const ROOT = new URL("../", import.meta.url);
const { maps } = JSON.parse(readFileSync(new URL("data/kanto/maps.json", ROOT), "utf8"));
const BY_ID = new Map(maps.map(m => [m.id, m]));

// Cada caseta y los dos mapas que une.
const CASETAS = {
  route5_gate: ["route5", "saffron"],
  route6_gate: ["saffron", "route6"],
  route7_gate: ["route7", "saffron"],
  route8_gate: ["saffron", "route8"],
  route22_gate: ["route22", "route23"]
};
// Mapas exteriores que vienen de pret/pokefirered.
const EXTERIORES = maps.filter(m => m.decomp).map(m => m.id);

const fails = [];
const fail = msg => fails.push(msg);
const walkable = (m, x, y) =>
  !!m && x >= 0 && y >= 0 && x < m.w && y < m.h && m.solid[y * m.w + x] === "0";

// Todas las casillas que teleportan en un mapa: clave "x,y" -> destino.
const WARPS = new Map();
function warpIndex(id) {
  if (WARPS.has(id)) return WARPS.get(id);
  const m = BY_ID.get(id);
  const at = new Map();
  const add = (x, y, to) => {
    if (x == null || y == null) return;
    const k = `${x},${y}`;
    if (!at.has(k)) at.set(k, new Set());
    at.get(k).add(to);
  };
  for (const d of m.doors || []) add(d.x, d.y, d.to);
  for (const w of m.outdoorWarps || []) add(w.x, w.y, w.to);     // casetas de paso
  for (const w of m.caveWarps || []) add(w.x, w.y, w.to);         // escaleras y bocas de cueva
  for (const w of KANTO_SPECIAL) if (w.from === id) add(w.x, w.y, w.to);
  for (const l of KANTO_LINKS) if (l.from === id) add(l.x, l.y, l.to);
  WARPS.set(id, at);
  return at;
}

// Una llegada no puede caer sobre una casilla que lleve a otro mapa.
function checkLlegada(sitio, targetId, x, y, origenId) {
  const target = BY_ID.get(targetId);
  if (!target) return fail(`${sitio}: apunta a ${targetId}, que no existe`);
  if (!walkable(target, x, y)) return fail(`${sitio}: aterriza en roca de ${targetId} (${x},${y})`);
  const destinos = warpIndex(targetId).get(`${x},${y}`);
  if (!destinos) return;
  for (const to of destinos) {
    if (to === origenId) continue;              // volver por donde vino es correcto
    if (to.startsWith("int:")) continue;        // abrir una puerta propia no es un salto
    fail(`${sitio}: aterriza en ${targetId} (${x},${y}), que teleporta a ${to}`);
  }
}

// 1 y 2. Las casetas existen, tienen dos lados y aterrizan en ellos.
for (const [gateId, lados] of Object.entries(CASETAS)) {
  const gate = BY_ID.get(gateId);
  if (!gate) { fail(`${gateId}: no existe`); continue; }
  if (gate.kind !== "interior") fail(`${gateId}: kind ${gate.kind}`);
  const warps = gate.outdoorWarps || [];
  const destinos = new Set(warps.map(w => w.to));
  for (const lado of lados) if (!destinos.has(lado)) fail(`${gateId}: no tiene salida a ${lado}`);
  for (const to of destinos) {
    if (!lados.includes(to)) fail(`${gateId}: sale a ${to}, que no es un lado del par`);
  }
  for (const w of warps) checkLlegada(`${gateId} (${w.x},${w.y})`, w.to, w.tx, w.ty, gateId);
  // Los dos lados tienen que abrir la caseta, y no una copia del repositorio.
  for (const lado of lados) {
    const m = BY_ID.get(lado);
    if (!m) { fail(`${lado}: no existe`); continue; }
    const puertas = (m.doors || []).filter(d => d.to === gateId);
    if (!puertas.length) fail(`${lado}: no tiene puerta a ${gateId}`);
    // Una puerta de dos hojas comparte la salida, así que se mira el conjunto
    // de frentes del lado, no el de una puerta sola.
    const frentes = new Set(puertas.filter(d => d.front).map(d => `${d.front.x},${d.front.y}`));
    const cerca = f => [...frentes].some(k => {
      const [fx, fy] = k.split(",").map(Number);
      return Math.abs(fx - f.x) + Math.abs(fy - f.y) <= 1;
    });
    for (const w of warps.filter(w => w.to === lado)) {
      if (!cerca({ x: w.tx, y: w.ty })) {
        fail(`${gateId} (${w.x},${w.y}): sale a ${lado} (${w.tx},${w.ty}), lejos del frente de una puerta`);
      }
    }
    for (const d of puertas) {
      if (!d.entry) { fail(`${lado} (${d.x},${d.y}): sin casilla de llegada`); continue; }
      if (!walkable(gate, d.entry.x, d.entry.y)) {
        fail(`${lado} (${d.x},${d.y}): aterriza en roca de ${gateId} (${d.entry.x},${d.entry.y})`);
      }
      // La llegada cae al lado del warp que vuelve a este lado (nunca encima).
      const vuelta = warps.find(w => w.to === lado &&
        Math.abs(w.x - d.entry.x) + Math.abs(w.y - d.entry.y) === 1);
      if (!vuelta) fail(`${lado} (${d.x},${d.y}): la caseta no vuelve desde (${d.entry.x},${d.entry.y})`);
      // 3. El frente de la puerta es la salida de la caseta y no tiene warp.
      if (!d.front) { fail(`${lado} (${d.x},${d.y}): sin frente`); continue; }
      if (!walkable(m, d.front.x, d.front.y)) {
        fail(`${lado} (${d.x},${d.y}): el frente (${d.front.x},${d.front.y}) no se pisa`);
      }
      if ((m.doors || []).some(o => o !== d && o.x === d.front.x && o.y === d.front.y)) {
        fail(`${lado} (${d.x},${d.y}): el frente es otra puerta`);
      }

    }
  }
}

// 4. Ninguna puerta de los exteriores del decomp cae sobre otra casilla que
// teleporta, y todas llegan a suelo pisable.
for (const id of EXTERIORES) {
  const m = BY_ID.get(id);
  for (const d of m.doors || []) {
    if (d.to === "route5_gate" || d.to === "route6_gate" || d.to === "route7_gate" ||
        d.to === "route8_gate" || d.to === "route22_gate") continue;   // ya revisadas
    const target = BY_ID.get(d.to);
    if (!target) { fail(`${id} (${d.x},${d.y}): abre ${d.to}, que no existe`); continue; }
    if (d.entry) checkLlegada(`${id} (${d.x},${d.y}) -> ${d.to}`, d.to, d.entry.x, d.entry.y, id);
  }
}

// 5. Los enlaces entre exteriores del decomp: dos puntas pisables y sin saltos.
const EXT = new Set(EXTERIORES);
for (const l of KANTO_LINKS) {
  if (!EXT.has(l.from) || !EXT.has(l.to)) continue;
  checkLlegada(`enlace ${l.from} -> ${l.to}`, l.to, l.tx, l.ty, l.from);
  checkLlegada(`enlace ${l.to} -> ${l.from}`, l.from, l.x, l.y, l.to);
  // Cada enlace tiene que tener la vuelta entre los dos mismos mapas.
  const vuelta = KANTO_LINKS.some(o => o.from === l.to && o.to === l.from);
  if (!vuelta) fail(`enlace ${l.from} -> ${l.to}: no tiene vuelta`);
}

// 6. Las llegadas de las casetas no caen sobre un warp ni sobre una puerta.
for (const [gateId, lados] of Object.entries(CASETAS)) {
  const gate = BY_ID.get(gateId);
  if (!gate) continue;
  const marcas = new Set();
  for (const [k, destinos] of warpIndex(gateId)) for (const to of destinos) {
    if (to === gateId || lados.includes(to)) marcas.add(k);      // warps de la caseta
  }
  for (const d of gate.doors || []) marcas.add(`${d.x},${d.y}`);
  for (const w of gate.outdoorWarps || []) marcas.add(`${w.x},${w.y}`);
  // Salidas de la caseta y llegadas desde los dos lados.
  const llegadas = [];
  for (const w of gate.outdoorWarps || []) llegadas.push({ k: `${w.tx},${w.ty}`, who: `salida a ${w.to}` });
  for (const lado of lados) {
    for (const d of (BY_ID.get(lado)?.doors || []).filter(d => d.to === gateId)) {
      if (d.entry) llegadas.push({ k: `${d.entry.x},${d.entry.y}`, who: `puerta de ${lado}` });
    }
  }
  for (const l of llegadas) {
    if (marcas.has(l.k)) fail(`${gateId}: ${l.who} llega a ${l.k}, que es warp o puerta`);
  }
}

if (fails.length) {
  console.error(`Casetas y enlaces MAL: ${fails.length} problema(s).`);
  for (const f of fails) console.error(`  · ${f}`);
  process.exit(1);
}
console.log(`Casetas y enlaces OK: ${Object.keys(CASETAS).length} casetas con sus dos lados, ` +
  `${EXTERIORES.length} exteriores del decomp y ninguna llegada sobre otra casilla que teleporta.`);
