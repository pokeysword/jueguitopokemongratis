// Comprueba los objetos del suelo (bolas de objeto y fósiles) de rutas y
// cuevas: que existan en `data/items.json`, que estén sobre suelo pisable, que
// no se pisen dos en la misma casilla, que ninguno caiga sobre una salida
// (escalera, puerta, enlace o entrada) y que, con todos ellos cerrando su
// casilla, las entradas del mapa sigan comunicadas entre sí y cada objeto se
// pueda coger desde una casilla alcanzable.
//
// Cubre cualquier mapa con `frItems` en `data/kanto/maps.json`, así que sirve
// también para las rutas en cuanto tengan objetos. Uso:
//   node tools/test-items.mjs            (data/kanto/maps.json)
//   node tools/test-items.mjs otro.json  (otra copia, para probar el propio test)
import { readFileSync } from "node:fs";
import { LINKS, SPECIAL_WARPS } from "../src/game/kanto-links.js";

const ROOT = new URL("../", import.meta.url);
const mapsFile = process.argv[2] ? new URL(process.argv[2], `file://${process.cwd()}/`) : new URL("data/kanto/maps.json", ROOT);
const { maps } = JSON.parse(readFileSync(mapsFile, "utf8"));
const itemsData = JSON.parse(readFileSync(new URL("data/items.json", ROOT), "utf8"));
const ITEM_KEYS = new Set(Object.values(itemsData).map(i => i.key || i.id));

const fails = [];
const fail = msg => fails.push(msg);

const at = (m, x, y) => (x >= 0 && y >= 0 && x < m.w && y < m.h ? y * m.w + x : -1);
const walkable = (m, x, y) => {
  const i = at(m, x, y);
  return i >= 0 && m.solid[i] === "0";
};
const key = (x, y) => `${x},${y}`;

// Salidas del mapa: todo lo que saca al jugador de él o le sirve de llegada.
// Se cuenta también la casilla de entrada para que una bola no la tape.
function exitsOf(m) {
  const out = new Map();
  const add = (x, y, why) => {
    if (typeof x !== "number" || typeof y !== "number") return;
    const k = key(x, y);
    if (!out.has(k)) out.set(k, why);
  };
  for (const w of m.caveWarps || []) add(w.x, w.y, "escalera");
  for (const d of m.doors || []) add(d.x, d.y, "puerta");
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
  return out;
}

// Componentes pisables con las casillas de los objetos cerradas (la bola
// bloquea el paso hasta que se recoge, ver `World.blocked`).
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

let total = 0, mapsWithItems = 0;
for (const m of maps) {
  const list = m.frItems || [];
  if (!list.length) continue;
  mapsWithItems++;
  total += list.length;
  const exits = exitsOf(m);
  const cells = new Set();
  const blocked = new Set();
  for (const it of list) {
    const k = key(it.x, it.y);
    if (!ITEM_KEYS.has(it.key)) fail(`${m.id}: ${it.key} no está en data/items.json`);
    if (!walkable(m, it.x, it.y)) fail(`${m.id}: ${it.key} sobre una casilla sólida (${k})`);
    if (cells.has(k)) fail(`${m.id}: dos objetos en (${k})`);
    cells.add(k);
    blocked.add(at(m, it.x, it.y));
    if (exits.has(k)) fail(`${m.id}: ${it.key} sobre una salida (${k}, ${exits.get(k)})`);
  }

  // Comprobación de paso: con los objetos cerrados tiene que seguir llegándose
  // a las mismas casillas que antes desde las salidas. Así un objeto no puede
  // cortar un pasillo ni dejar una zona sin salida, y da igual que el mapa
  // tenga varias zonas sueltas (las cuevas las tienen).
  const openExits = [...exits.entries()]
    .map(([k, why]) => ({ x: +k.split(",")[0], y: +k.split(",")[1], why }))
    .filter(e => walkable(m, e.x, e.y));
  // Firma de conectividad entre salidas: dos que se comunicaban antes tienen
  // que seguir comunicándose con los objetos cerrados. (En un mapa puede haber
  // varias zonas sueltas, como en las cuevas, y eso no es un fallo.)
  const sig = compMap => {
    let out = "";
    for (let i = 0; i < openExits.length; i++) for (let j = i + 1; j < openExits.length; j++) {
      const a = compMap[at(m, openExits[i].x, openExits[i].y)];
      const b = compMap[at(m, openExits[j].x, openExits[j].y)];
      out += a >= 0 && a === b ? "1" : "0";
    }
    return out;
  };
  const freeComp = components(m, new Set());
  const comp = components(m, blocked);
  if (sig(comp) !== sig(freeComp)) fail(`${m.id}: los objetos cortan el paso entre sus salidas`);
  // Alcanzado desde la primera salida (sirve para ver qué queda encerrado).
  const reachFrom = (compMap, cell) => {
    const root = compMap[cell];
    const out = new Set();
    if (root < 0) return out;
    for (let i = 0; i < compMap.length; i++) if (compMap[i] === root) out.add(i);
    return out;
  };
  const firstExit = openExits.length ? at(m, openExits[0].x, openExits[0].y) : -1;
  const freeReach = firstExit >= 0 ? reachFrom(freeComp, firstExit) : new Set();
  const blockedReach = firstExit >= 0 ? reachFrom(comp, firstExit) : new Set();
  if (!openExits.length) console.log(`${m.id}: sin salidas pisables; solo se comprueba el suelo`);
  // Un rincón vacío que queda cerrado por una bola no rompe nada (el jugador
  // solo no puede entrar), así que solo se avisa si lo que queda sin salida es
  // una salida, otro objeto o un NPC.
  const occupied = new Map();
  // Las salidas van primero: si una deja de alcanzarse, los objetos cortan el
  // paso entre entradas.
  for (const [k, why] of exits) {
    const [x, y] = k.split(",").map(Number);
    occupied.set(at(m, x, y), `la salida (${k}, ${why})`);
  }
  for (const n of [...(m.frNpcs || []), ...(m.npcs || [])]) {
    if (typeof n.x === "number" && typeof n.y === "number") occupied.set(at(m, n.x, n.y), `a ${n.name || "un NPC"}`);
  }
  for (const it of list) occupied.set(at(m, it.x, it.y), `al objeto ${it.key}`);
  // Un objeto tampoco puede caer encima de otro objeto ni de un NPC.
  const folksByCell = new Map();
  for (const n of [...(m.frNpcs || []), ...(m.npcs || [])]) {
    if (typeof n.x === "number" && typeof n.y === "number") folksByCell.set(at(m, n.x, n.y), n.name || "un NPC");
  }
  for (const it of list) {
    const who = folksByCell.get(at(m, it.x, it.y));
    if (who) fail(`${m.id}: ${it.key} encima de ${who} (${key(it.x, it.y)})`);
  }
  for (const i of freeReach) {
    if (blocked.has(i) || blockedReach.has(i) || !occupied.has(i)) continue;
    const x = i % m.w, y = (i - x) / m.w;
    fail(`${m.id}: los objetos dejan ${occupied.get(i)} en (${key(x, y)}) sin salida`);
  }

  // Y cada objeto tiene que poder cogerse: alguna casilla de al lado debe
  // seguir alcanzando una salida.
  for (const it of openExits.length ? list : []) {
    const exitComps = new Set(openExits.map(e => comp[at(m, e.x, e.y)]).filter(c => c >= 0));
    const reachable = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
      const i = at(m, it.x + dx, it.y + dy);
      return i >= 0 && comp[i] >= 0 && exitComps.has(comp[i]);
    });
    if (!reachable) fail(`${m.id}: ${it.key} en (${key(it.x, it.y)}) no se puede coger desde ninguna salida`);
  }

  const kind = m.kind === "cave" ? "cueva" : m.kind === "route" ? "ruta" : m.kind;
  console.log(`${m.id} (${kind}): ${list.length} objeto(s) — ${list.map(i => i.key).join(", ")}`);
}

if (fails.length) {
  console.error(`Objetos del suelo: ${fails.length} fallo(s)\n  ` + fails.join("\n  "));
  process.exit(1);
}
console.log(`Objetos OK: ${total} objeto(s) en ${mapsWithItems} mapa(s), ninguno sobre una salida y el paso entre entradas intacto en rutas y cuevas.`);
