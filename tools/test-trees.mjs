// Comprueba que ningún árbol cortable (los `CUT_TREE` del decomp) deja una
// salida, una puerta o un edificio sin camino cuando todavía no se ha cortado.
// En cada mapa con `frTrees` se recorre el suelo con los árboles cerrando su
// casilla (que es lo que hace `World.blocked` con `World.treeAt`) y se mira, en
// relación a las bocas del mapa (enlaces, escaleras, puertas y entradas):
//   - que ningún árbol caiga sobre una de ellas,
//   - que dos bocas que se comunicaban antes sigan comunicándose con los
//     árboles en pie,
//   - que ningún NPC ni objeto del suelo quede encerrado.
// Las bocas sobre casilla sólida (una puerta de edificio se abre chocando
// contra ella) cuentan por las casillas pisables de al lado.
// Uso:
//   node tools/test-trees.mjs             (data/kanto/maps.json)
//   node tools/test-trees.mjs otro.json   (otra copia, para probar el propio test)
import { readFileSync } from "node:fs";
import { LINKS, SPECIAL_WARPS } from "../src/game/kanto-links.js";

const ROOT = new URL("../", import.meta.url);
const mapsFile = process.argv[2] ? new URL(process.argv[2], `file://${process.cwd()}/`) : new URL("data/kanto/maps.json", ROOT);
const { maps } = JSON.parse(readFileSync(mapsFile, "utf8"));

const fails = [];
const fail = msg => fails.push(msg);

const at = (m, x, y) => (x >= 0 && y >= 0 && x < m.w && y < m.h ? y * m.w + x : -1);
const walkable = (m, x, y) => {
  const i = at(m, x, y);
  return i >= 0 && m.solid[i] === "0";
};
const key = (x, y) => `${x},${y}`;
const kindOf = m => (m.kind === "cave" ? "cueva" : m.kind === "route" ? "ruta" : m.kind);

// Bocas del mapa: todo lo que lo saca o por donde se entra.
function mouthsOf(m) {
  const out = new Map();
  const add = (x, y, why) => {
    if (typeof x !== "number" || typeof y !== "number") return;
    const k = key(x, y);
    if (!out.has(k)) out.set(k, why);
  };
  for (const w of m.caveWarps || []) add(w.x, w.y, "escalera");
  for (const d of m.doors || []) add(d.x, d.y, `puerta de ${d.type || "edificio"}`);
  for (const e of m.exits || []) add(e.x, e.y, "salida");
  if (m.entry) add(m.entry.x, m.entry.y, "entrada");
  for (const l of LINKS) {
    if (l.from === m.id) add(l.x, l.y, `enlace a ${l.to}`);
    if (l.to === m.id) add(l.tx, l.ty, `enlace a ${l.from}`);
  }
  for (const w of SPECIAL_WARPS) {
    if (w.from === m.id) add(w.x, w.y, `warp a ${w.to}`);
    if (w.to === m.id) add(w.tx, w.ty, `warp desde ${w.from}`);
  }
  return [...out.entries()].map(([k, why]) => {
    const [x, y] = k.split(",").map(Number);
    // Casillas pisables de la boca: ella misma y, si es sólida, las de al lado.
    const cells = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]
      .map(([dx, dy]) => at(m, x + dx, y + dy))
      .filter(i => i >= 0 && m.solid[i] === "0");
    return { x, y, k, why, cells };
  });
}

// Componentes pisables con las casillas de los árboles cerradas.
function components(m, blocked) {
  const comp = new Int32Array(m.w * m.h).fill(-1);
  let n = 0;
  for (let i = 0; i < m.w * m.h; i++) {
    if (comp[i] >= 0 || m.solid[i] === "1" || blocked.has(i)) continue;
    const q = [i];
    comp[i] = n;
    while (q.length) {
      const j = q.pop();
      const x = j % m.w, y = (j - x) / m.w;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const k = at(m, x + dx, y + dy);
        if (k < 0 || comp[k] >= 0 || m.solid[k] === "1" || blocked.has(k)) continue;
        comp[k] = n;
        q.push(k);
      }
    }
    n++;
  }
  return comp;
}

const compsOf = (comp, m) => new Set(m.cells.map(i => comp[i]).filter(c => c >= 0));
const shareComp = (a, b) => [...a].some(c => b.has(c));

let total = 0, mapsWithTrees = 0;
for (const m of maps) {
  const list = m.frTrees || [];
  if (!list.length) continue;
  mapsWithTrees++;
  total += list.length;
  const mouths = mouthsOf(m);
  const blocked = new Set();
  for (const t of list) {
    const k = key(t.x, t.y);
    if (!walkable(m, t.x, t.y)) fail(`${m.id}: árbol sobre una casilla sólida (${k})`);
    if (blocked.has(at(m, t.x, t.y))) fail(`${m.id}: dos árboles en (${k})`);
    blocked.add(at(m, t.x, t.y));
    if (mouths.some(e => e.k === k)) fail(`${m.id}: árbol sobre ${mouths.find(e => e.k === k).why} (${k})`);
  }

  const freeComp = components(m, new Set());
  const comp = components(m, blocked);

  // Con árboles en pie, dos bocas que se comunicaban antes tienen que seguir
  // comunicándose: así ninguna salida, puerta ni edificio se queda sin camino.
  const freeCells = mouths.map(e => compsOf(freeComp, e));
  const cells = mouths.map(e => compsOf(comp, e));
  for (let i = 0; i < mouths.length; i++) for (let j = i + 1; j < mouths.length; j++) {
    if (!freeCells[i].size || !freeCells[j].size) continue;
    if (!shareComp(freeCells[i], freeCells[j])) continue; // ya estaban sueltas
    if (shareComp(cells[i], cells[j])) continue;
    fail(`${m.id}: los árboles cortan el paso entre ${mouths[i].why} (${mouths[i].k}) y ${mouths[j].why} (${mouths[j].k})`);
  }

  // Zona a la que se llega desde las bocas: nada que antes estuviera en ella
  // puede quedar encerrado por un árbol.
  const reach = new Set(), freeReach = new Set();
  for (const set of cells) for (const c of set) reach.add(c);
  for (const set of freeCells) for (const c of set) freeReach.add(c);
  const occupied = new Map();
  for (const n of [...(m.frNpcs || []), ...(m.npcs || [])]) {
    if (typeof n.x === "number" && typeof n.y === "number") occupied.set(at(m, n.x, n.y), `a ${n.name || "un NPC"}`);
  }
  for (const it of m.frItems || []) occupied.set(at(m, it.x, it.y), `al objeto ${it.key}`);
  for (const [i, who] of occupied) {
    if (i < 0 || blocked.has(i)) continue;
    if (!freeReach.has(freeComp[i]) || reach.has(comp[i])) continue;
    const x = i % m.w, y = (i - x) / m.w;
    fail(`${m.id}: los árboles dejan ${who} en (${key(x, y)}) sin camino desde las bocas`);
  }

  console.log(`${m.id} (${kindOf(m)}): ${list.length} árbol(es), ${mouths.length} boca(s) comprobada(s)`);
}

if (fails.length) {
  console.error(`Árboles cortables: ${fails.length} fallo(s)\n  ` + fails.join("\n  "));
  process.exit(1);
}
console.log(`Árboles OK: ${total} árbol(es) en ${mapsWithTrees} mapa(s); con ellos en pie, todas las bocas, puertas y salidas siguen comunicadas.`);
