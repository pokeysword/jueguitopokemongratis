// Auditoría de los pueblos y rutas importados: que las salidas, las puertas y
// los enlaces sigan siendo alcanzables desde la calle principal del mapa.
// Uso: node tools/audit-kanto-mapas.mjs
//
// La calle de un mapa no es solo su tramo grande: también se pisa lo que hay al
// otro lado de una puerta, de una caseta o de una boca de cueva. Por eso el
// alcance se calcula con un grafo de zonas: cada zona es un trozo de suelo
// pisable de un mapa, y las aristas son las puertas, los warps y los enlaces.
// El recorrido empieza en la calle principal de cada pueblo y ruta.
import { readFileSync } from "node:fs";
import { LINKS } from "../src/game/kanto-links.js";

const data = JSON.parse(readFileSync("data/kanto/maps.json", "utf8"));
const TODOS = new Map(data.maps.map(m => [m.id, m]));
const maps = data.maps.filter(m => m.kind === "town" || m.kind === "route");

// Componentes de casillas transitables (4 direcciones). Un desnivel se salta
// hacia el sur: la casilla de dos filas más abajo cuenta como vecina.
function components(m) {
  const { w, h } = m;
  // Se anda por donde se anda sin Surf: el agua no es calle. Contarla como
  // calle escondía puertas y enlaces que solo se alcanzan nadando o que dan a
  // un estanque cerrado.
  const water = m.layers?.find(l => l.name === "Water")?.data || null;
  const solid = i => m.solid[i] === "1" || (!!water && water[i] > 0);
  const comp = new Int32Array(w * h).fill(-1);
  const sizes = [];
  for (let i = 0; i < w * h; i++) {
    if (comp[i] >= 0 || solid(i)) continue;
    const id = sizes.length;
    let n = 0;
    const st = [i]; comp[i] = id;
    while (st.length) {
      const c = st.pop(); n++;
      const cx = c % w, cy = Math.floor(c / w);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (comp[j] < 0 && !solid(j)) { comp[j] = id; st.push(j); }
      }
      // Desniveles: la zona sigue al otro lado en la dirección de la casilla
      // (`d` abajo, `u` arriba, `l` izquierda, `r` derecha; "1" es abajo).
      if (m.ledge) {
        for (const [dx, dy, ch] of [[0, 1, "d"], [0, -1, "u"], [-1, 0, "l"], [1, 0, "r"]]) {
          const nx = cx + dx, ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const mark = m.ledge[ny * w + nx];
          if (mark === "0" || !mark) continue;
          if ((mark === "1" ? "d" : mark) !== ch) continue;
          const lx = nx + dx, ly = ny + dy;
          if (lx < 0 || ly < 0 || lx >= w || ly >= h) continue;
          const j = ly * w + lx;
          if (comp[j] < 0 && !solid(j)) { comp[j] = id; st.push(j); }
        }
      }
    }
    sizes.push(n);
  }
  return { comp, sizes };
}

const COMP = new Map();
function compsDe(m) {
  if (!COMP.has(m.id)) COMP.set(m.id, components(m));
  return COMP.get(m.id);
}

// Identificador de una zona: mapa y número de componente.
const zona = (mapId, c) => `${mapId}#${c}`;

// Zona de una casilla de un mapa, o null si la casilla no es pisable.
function zonaEn(mapId, x, y) {
  const m = TODOS.get(mapId);
  if (!m || x == null || y == null) return null;
  if (x < 0 || y < 0 || x >= m.w || y >= m.h) return null;
  const c = compsDe(m).comp[y * m.w + x];
  if (c >= 0) return zona(mapId, c);
  // Los enlaces caen a veces en la misma casilla del borde, que en el decomp es
  // sólida: el jugador anda hasta el borde y cruza desde la casilla de dentro.
  const dentro = [[x === 0 ? 1 : x === m.w - 1 ? -1 : 0, 0], [0, y === 0 ? 1 : y === m.h - 1 ? -1 : 0]];
  for (const [dx, dy] of dentro) {
    const nx = x + dx, ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= m.w || ny >= m.h) continue;
    const k = compsDe(m).comp[ny * m.w + nx];
    if (k >= 0) return zona(mapId, k);
  }
  return null;
}

// Calle principal de cada pueblo y ruta: la que recibe más enlaces y, a igualdad,
// la más grande. Es el punto de partida del recorrido.
const MAIN = new Map();
for (const m of maps) {
  const { comp, sizes } = compsDe(m);
  const votes = new Map();
  for (const l of LINKS) {
    if (l.from === m.id) { const c = comp[l.y * m.w + l.x]; if (c >= 0) votes.set(c, (votes.get(c) || 0) + 1); }
    if (l.to === m.id) { const c = comp[l.ty * m.w + l.tx]; if (c >= 0) votes.set(c, (votes.get(c) || 0) + 1); }
  }
  const main = votes.size
    ? [...votes.entries()].sort((a, b) => (b[1] - a[1]) || (sizes[b[0]] - sizes[a[0]]))[0][0]
    : sizes.indexOf(Math.max(...sizes));
  MAIN.set(m.id, main);
}

// Grafo de zonas. Cada puerta une el frente de la puerta con la casilla de
// entrada del interior, y cada warp une su casilla con la de destino.
const grafo = new Map();
const une = (a, b) => {
  if (!a || !b) return;
  if (!grafo.has(a)) grafo.set(a, new Set());
  if (!grafo.has(b)) grafo.set(b, new Set());
  grafo.get(a).add(b);
  grafo.get(b).add(a);
};
// Puertas que abren un interior: sirven para que su salida vuelva a la calle.
// Una casa devuelve a su mismo frente (no abre nada nuevo) y una caseta, con una
// puerta en cada lado, es un pasillo entre sus dos calles.
const puertasAlInterior = new Map();
for (const m of TODOS.values()) {
  for (const d of m.doors || []) {
    if (!d.to) continue;
    const frente = d.front || (d.y + 1 < m.h ? { x: d.x, y: d.y + 1 } : null);
    if (!frente) continue;
    if (!puertasAlInterior.has(d.to)) puertasAlInterior.set(d.to, []);
    puertasAlInterior.get(d.to).push({ town: m.id, front: frente, entry: d.entry || null });
  }
}
for (const m of TODOS.values()) {
  for (const d of m.doors || []) {
    if (!d.to) continue;
    const frente = d.front || (d.y + 1 < m.h ? { x: d.x, y: d.y + 1 } : null);
    if (!frente) continue;
    une(zonaEn(m.id, frente.x, frente.y), zonaEn(d.to, d.entry?.x, d.entry?.y));
  }
  for (const list of [m.outdoorWarps || [], m.caveWarps || [], m.frWarps || []]) {
    for (const w of list) {
      if (w.to === "town") {
        const propias = puertasAlInterior.get(m.id) || [];
        // Una caseta devuelve por la puerta cuyo warp de dentro es esta misma
        // casilla: una salida por lado. Solo si esa puerta no la declara se
        // empareja con todas (una casa con una puerta y tres felpudos).
        const suya = propias.filter(p => p.entry && p.entry.x === w.x && p.entry.y === w.y);
        for (const p of suya.length ? suya : propias) {
          une(zonaEn(m.id, w.x, w.y), zonaEn(p.town, p.front.x, p.front.y));
        }
        continue;
      }
      une(zonaEn(m.id, w.x, w.y), zonaEn(w.to, w.tx, w.ty));
    }
  }
}
// Un enlace por agua se cruza nadando desde la orilla: la casilla del enlace
// puede ser mar y la referencia es la primera casilla de tierra hacia dentro
// del mapa. Así el mar (Rutas 19, 20 y 21, Canela, Paleta) no cuenta como calle
// pero el cruce tampoco se da por roto.
// Masa de agua de cada mapa: sirve para saber si un enlace cae en el mar (se
// cruza nadando) o en una charca cerrada (no se cruza).
const AGUA = new Map();
function aguasDe(m) {
  if (AGUA.has(m.id)) return AGUA.get(m.id);
  const { w, h } = m;
  const water = m.layers?.find(l => l.name === "Water")?.data || null;
  const esAgua = i => !!water && water[i] > 0;
  const comp = new Int32Array(w * h).fill(-1);
  const sizes = [], enBorde = [];
  for (let i = 0; i < w * h; i++) {
    if (comp[i] >= 0 || !esAgua(i)) continue;
    const id = sizes.length, q = [i];
    let n = 0, borde = false;
    comp[i] = id;
    while (q.length) {
      const c = q.pop(); n++;
      const cx = c % w, cy = Math.floor(c / w);
      if (cx === 0 || cy === 0 || cx === w - 1 || cy === h - 1) borde = true;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (comp[j] < 0 && esAgua(j)) { comp[j] = id; q.push(j); }
      }
    }
    sizes.push(n); enBorde.push(borde);
  }
  const mayor = sizes.length ? sizes.indexOf(Math.max(...sizes)) : -1;
  const out = { comp, sizes, mayor, enBorde };
  AGUA.set(m.id, out);
  return out;
}

function zonaDeEnlace(mapId, x, y) {
  const m = TODOS.get(mapId);
  if (!m) return null;
  const water = m.layers?.find(l => l.name === "Water")?.data || null;
  const esAgua = x >= 0 && y >= 0 && x < m.w && y < m.h && !!water && water[y * m.w + x] > 0;
  if (!esAgua) return zonaEn(mapId, x, y);
  const ix = x === 0 ? 1 : x === m.w - 1 ? -1 : 0;
  const iy = y === 0 ? 1 : y === m.h - 1 ? -1 : 0;
  for (let r = 1; r <= 8; r++) {
    const z = zonaEn(mapId, x + ix * r, y + iy * r);
    if (z) return z;
  }
  return zonaEn(mapId, x, y);
}
for (const l of LINKS) {
  une(zonaDeEnlace(l.from, l.x, l.y), zonaDeEnlace(l.to, l.tx, l.ty));
}

// Recorrido: desde la calle principal de cada pueblo y ruta hasta donde llegue
// el jugador andando o cruzando una puerta.
const alcanzable = new Set();
const cola = [];
for (const m of maps) {
  const z = zona(m.id, MAIN.get(m.id));
  if (!alcanzable.has(z)) { alcanzable.add(z); cola.push(z); }
}
while (cola.length) {
  const z = cola.pop();
  for (const v of grafo.get(z) || []) if (!alcanzable.has(v)) { alcanzable.add(v); cola.push(v); }
}

const problems = [];
const report = [];
for (const m of maps) {
  const { comp, sizes } = compsDe(m);
  const main = MAIN.get(m.id);
  // Salidas del borde: una casilla transitable en el borde y su vecina hacia fuera.
  const edges = [];
  for (let x = 0; x < m.w; x++) {
    if (comp[x] === main) edges.push({ x, y: 0, side: "n" });
    const b = (m.h - 1) * m.w + x;
    if (comp[b] === main) edges.push({ x, y: m.h - 1, side: "s" });
  }
  for (let y = 0; y < m.h; y++) {
    const l = y * m.w;
    if (comp[l] === main) edges.push({ x: 0, y, side: "w" });
    const r = y * m.w + m.w - 1;
    if (comp[r] === main) edges.push({ x: m.w - 1, y, side: "e" });
  }
  // Calle válida: la principal y toda zona a la que se llega por puerta, warp o
  // enlace (por ejemplo, el patio detrás de la caseta de la Ruta 16).
  const vale = new Set([main]);
  for (let c = 0; c < sizes.length; c++) if (alcanzable.has(zona(m.id, c))) vale.add(c);
  // Puertas: la casilla de la puerta o su frente tienen que ser de una calle.
  const badDoors = m.doors.filter(d => {
    const f = d.front || (d.y + 1 < m.h ? { x: d.x, y: d.y + 1 } : null);
    const front = f ? comp[f.y * m.w + f.x] : -1;
    const frenteOk = f ? m.solid[f.y * m.w + f.x] === "0" && vale.has(front) : false;
    return !vale.has(comp[d.y * m.w + d.x]) && !frenteOk;
  });
  // Enlaces de este mapa: el extremo (o su orilla) tiene que estar en una calle
  // o, si cae en el mar, en la masa de agua mayor del mapa: ahí se cruza nadando.
  const aguas = aguasDe(m);
  const calleEn = (x, y) => {
    const z = zonaDeEnlace(m.id, x, y);
    if (z && vale.has(Number(z.slice(m.id.length + 1)))) return true;
    if (x < 0 || y < 0 || x >= m.w || y >= m.h) return false;
    const c = aguas.comp[y * m.w + x];
    return c >= 0 && c === aguas.mayor && aguas.enBorde[c];
  };
  const badLinks = LINKS.filter(l => {
    if (l.from === m.id) return !calleEn(l.x, l.y);
    if (l.to === m.id) return !calleEn(l.tx, l.ty);
    return false;
  });
  const other = sizes.map((s, i) => ({ i, s })).filter(c => c.i !== main && c.s > 3);
  report.push({ id: m.id, main: sizes[main] || 0, comps: sizes.length, other, edges: edges.length, doors: m.doors.length, badDoors: badDoors.map(d => d.x + "," + d.y), badLinks: badLinks.length });
  for (const l of badLinks) problems.push(`${m.id}: enlace ${l.from}/${l.to} fuera de la calle principal (${l.from === m.id ? l.x + "," + l.y : l.tx + "," + l.ty})`);
  for (const d of badDoors) problems.push(`${m.id}: puerta inalcanzable en ${d.x},${d.y}`);
  if (!sizes[main]) problems.push(`${m.id}: sin casillas transitables`);
}

for (const r of report) {
  const flags = [];
  if (r.badLinks) flags.push(`ENLACES=${r.badLinks}`);
  if (r.badDoors.length) flags.push(`PUERTAS=${r.badDoors.join(" ")}`);
  if (r.other.length) flags.push(`islas=${r.other.map(o => o.s).join("/")}`);
  console.log(`${r.id.padEnd(10)} calle=${String(r.main).padStart(5)} comps=${r.comps} salidas=${r.edges} puertas=${r.doors} ${flags.join(" ")}`);
}
if (problems.length) {
  console.log("\n" + problems.map(p => " · " + p).join("\n"));
  process.exitCode = 1;
} else {
  console.log("\nTodas las salidas, puertas y enlaces están en la calle principal.");
}
