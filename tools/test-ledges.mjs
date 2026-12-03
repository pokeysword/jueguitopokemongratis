// Comprobación de los desniveles (borde de ladrillo) de los mapas de Kanto.
//
// Un desnivel es una casilla del layer Objects con arte de borde de ladrillo
// (LEDGE_GIDS en tools/build-kanto.mjs) que se guarda en la máscara `ledge`.
// En partida no se sube ni se cruza de lado: hacia abajo se salta por encima y
// se aterriza en la casilla de detrás (ver `ledgeAt` y `beginStep` en
// src/game/world.js). Este test vigila las dos cosas que romperían el mapa:
//
//  1. Que la casilla del desnivel siga siendo transitable en `solid`: si una
//     auditoría la cerrara, el desnivel se convertiría en pared y no habría
//     salto posible.
//  2. Que el salto no aísle ninguna zona: se comparan las casillas pisables que
//     no pueden volver de la zona principal con y sin la regla del desnivel.
//     Si el desnivel corta una calle, aparecen casillas nuevas colgadas y el
//     test falla.
import { readFileSync } from "node:fs";

const maps = JSON.parse(readFileSync("data/kanto/maps.json", "utf8")).maps;

// Movimientos permitidos desde una casilla. Con `useLedge` se aplica la regla
// del juego; sin ella se comprueba el mapa como si el borde fuese suelo normal
// (el comportamiento anterior, que sirve de referencia).
function exits(map, i, useLedge) {
  const { w, h, solid, ledge } = map;
  const isLedge = c => useLedge && ledge && ledge[c] === "1";
  const walk = c => solid[c] !== "1";
  const x = i % w, y = (i / w) | 0;
  const out = [];
  for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
    const nx = x + dx, ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
    const c = ny * w + nx;
    if (isLedge(c)) {
      // Solo se cruza saltando hacia abajo y aterrizando en suelo libre.
      if (dy !== 1) continue;
      const land = (y + 2) * w + nx;
      if (y + 2 >= h || !walk(land) || isLedge(land)) continue;
      out.push(land);
      continue;
    }
    if (!walk(c)) continue;
    out.push(c);
  }
  return out;
}

// Componentes fuertemente conexas (Kosaraju iterativo): una zona en la que se
// puede entrar y de la que se puede salir. Devuelve el tamaño de cada una.
function components(map, useLedge) {
  const { w, h, solid, ledge } = map;
  const n = w * h;
  const skip = i => solid[i] === "1" || (useLedge && ledge && ledge[i] === "1");
  const order = [], seen = new Uint8Array(n);
  for (let s = 0; s < n; s++) {
    if (skip(s) || seen[s]) continue;
    const stack = [[s, 0]];
    const outs = exits(map, s, useLedge);
    seen[s] = 1;
    while (stack.length) {
      const top = stack[stack.length - 1];
      const nx = exits(map, top[0], useLedge);
      if (top[1] < nx.length) {
        const c = nx[top[1]++];
        if (!seen[c]) { seen[c] = 1; stack.push([c, 0]); }
      } else { order.push(top[0]); stack.pop(); }
    }
    void outs;
  }
  const comp = new Int32Array(n).fill(-1);
  const sizes = [];
  for (let k = order.length - 1; k >= 0; k--) {
    const s = order[k];
    if (comp[s] >= 0) continue;
    const id = sizes.length;
    let size = 0;
    const st = [s];
    comp[s] = id;
    while (st.length) {
      const i = st.pop();
      size++;
      for (const c of exits(map, i, useLedge)) if (comp[c] < 0) { comp[c] = id; st.push(c); }
    }
    sizes.push(size);
  }
  return sizes;
}

let fail = 0, mapsOk = 0, cells = 0;
for (const map of maps) {
  if (!map.ledge) continue;
  const ledgeCells = [];
  for (let i = 0; i < map.ledge.length; i++) if (map.ledge[i] === "1") ledgeCells.push(i);
  if (!ledgeCells.length) continue;
  mapsOk++;
  cells += ledgeCells.length;
  const cerradas = ledgeCells.filter(i => map.solid[i] === "1");
  if (cerradas.length) {
    fail++;
    const [x, y] = [cerradas[0] % map.w, (cerradas[0] / map.w) | 0];
    console.error(`✗ ${map.id}: ${cerradas.length} desnivel(es) con colisión (p. ej. ${x},${y})`);
  }
  let walkCells = 0;
  for (let i = 0; i < map.w * map.h; i++) if (map.solid[i] !== "1") walkCells++;
  const con = components(map, true).sort((a, b) => b - a)[0] || 0;
  const sin = components(map, false).sort((a, b) => b - a)[0] || 0;
  // Con la regla del desnivel esas casillas no forman parte de ninguna zona
  // (no se pisa encima); en la referencia sí cuentan como suelo normal.
  const colgadasCon = walkCells - ledgeCells.length - con;
  const colgadasSin = walkCells - sin;
  if (colgadasCon > colgadasSin) {
    fail++;
    console.error(`✗ ${map.id}: el desnivel deja ${colgadasCon - colgadasSin} casilla(s) sin vuelta (${colgadasSin} → ${colgadasCon})`);
  }
}

if (fail) {
  console.error(`\nDesniveles: ${fail} problema(s).`);
  process.exit(1);
}
console.log(`Desniveles OK: ${cells} casilla(s) de borde de ladrillo en ${mapsOk} mapa(s), todas saltables hacia abajo y sin dejar zonas aisladas.`);
