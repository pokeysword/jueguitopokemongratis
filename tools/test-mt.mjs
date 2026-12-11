// Comprueba el aprendizaje con MT y MO con las mismas funciones que usa el
// juego (`teachMove` y `canLearnMachine` de `src/game/pokemon.js`):
//   - con hueco, el movimiento entra al final con sus PP;
//   - con `forgetKey`, cambia el movimiento indicado y no toca los demás;
//   - nunca pasa de cuatro movimientos, ni sin `forgetKey` ni con uno que no
//     tenga el Pokémon;
//   - `canLearnMachine` da lo mismo que la lista `machines` de
//     `data/pokedex.json` para todas las especies y todos los movimientos de
//     MT/MO del catálogo, y esas listas no traen duplicados ni movimientos
//     que no existan.
// Uso: node tools/test-mt.mjs
import { readFileSync } from "node:fs";
import { D } from "../src/data/index.js";
import { createPokemon, teachMove, canLearnMachine, gainExp } from "../src/game/pokemon.js";

// Los datos se cargan sin navegador, como en `tools/test-battle.mjs`.
const ROOT = new URL("../", import.meta.url);
const load = f => JSON.parse(readFileSync(new URL("data/" + f, ROOT), "utf8"));
D.dex = load("pokedex.json");
D.dexById = Object.fromEntries(D.dex.map(p => [p.id, p]));
D.moves = load("moves.json");
D.items = load("items.json");
D.megas = load("megas.json").forms;
D.megasByKey = Object.fromEntries(D.megas.map(m => [m.key, m]));
D.zones = load("zones.json");
D.meta = load("meta.json");
D.loaded = true;

const dex = D.dex;
const moves = Object.values(D.moves);
const items = Object.values(D.items);
const moveByKey = new Map(moves.map(m => [m.key, m]));

const fails = [];
const fail = msg => fails.push(msg);
const ok = (cond, msg) => { if (!cond) fail(msg); };
const claves = p => p.moves.map(m => m.key).join("/");
const cuatro = ["scratch", "tail-whip", "water-gun", "confusion"];

// 1) Con hueco libre: entra al final, con los PP de su ficha.
{
  const p = createPokemon(54, 20, { moves: ["scratch", "tail-whip"] });
  teachMove(p, "surf");
  const ultimo = p.moves[p.moves.length - 1];
  ok(p.moves.length === 3, `hueco: quedan ${p.moves.length} movimientos, deberían ser 3`);
  ok(claves(p) === "scratch/tail-whip/surf", `hueco: movimientos ${claves(p)}`);
  ok(ultimo?.pp === 15 && ultimo?.maxPp === 15, `hueco: Surf con ${ultimo?.pp}/${ultimo?.maxPp} PP, debería ser 15/15`);
}

// 2) Con cuatro movimientos y sin `forgetKey`: no añade nada.
{
  const p = createPokemon(54, 20, { moves: cuatro });
  teachMove(p, "surf");
  ok(p.moves.length === 4, `lleno: quedan ${p.moves.length} movimientos, deberían ser 4`);
  ok(!p.moves.some(m => m.key === "surf"), "lleno: Surf entró sin olvidar nada");
}

// 3) Con `forgetKey`: cambia ese y solo ese, en su misma posición.
{
  const p = createPokemon(54, 20, { moves: cuatro });
  teachMove(p, "dive", "water-gun");
  ok(claves(p) === "scratch/tail-whip/dive/confusion", `olvidar: movimientos ${claves(p)}`);
  ok(p.moves[2].pp === 10 && p.moves[2].maxPp === 10, `olvidar: Buceo con ${p.moves[2].pp}/${p.moves[2].maxPp} PP, debería ser 10/10`);
}

// 4) Con un `forgetKey` que el Pokémon no tiene: no cambia nada.
{
  const p = createPokemon(54, 20, { moves: cuatro });
  teachMove(p, "surf", "ice-beam");
  ok(claves(p) === cuatro.join("/"), `olvidar desconocido: movimientos ${claves(p)}`);
}

// 5) Al subir de nivel con cuatro movimientos no se cambia nada solo: el
// movimiento nuevo queda pendiente de que el jugador elija.
{
  const p = createPokemon(54, 21, { moves: cuatro });
  const antes = claves(p);
  gainExp(p, 6000, 100);
  ok(claves(p) === antes, `subida de nivel: los movimientos cambiaron (${claves(p)})`);
  const pend = p.pendingMoves || [];
  ok(pend.length > 0, "subida de nivel: el movimiento nuevo no quedó pendiente");
  ok(pend.every(k => !antes.split("/").includes(k)), "subida de nivel: quedó pendiente uno que ya sabía");
}
// 6) Con hueco, la subida de nivel sí lo añade sin preguntar.
{
  const p = createPokemon(54, 21, { moves: ["scratch", "water-gun"] });
  gainExp(p, 6000, 100);
  ok(p.moves.length > 2, "subida con hueco: no aprendió ningún movimiento");
  ok(!(p.pendingMoves || []).length, "subida con hueco: dejó algo pendiente sin necesidad");
}

// 7) Compatibilidad: la lista del catálogo y `canLearnMachine` coinciden para
// todas las especies y todas las MT/MO, y las listas están limpias.
const maquinas = [...new Set(items.filter(i => i.effect?.tm || i.effect?.hm).map(i => i.effect.tm || i.effect.hm))];
ok(maquinas.length > 0, "catálogo: no hay ninguna MT ni MO con movimiento");
for (const k of maquinas) ok(moveByKey.has(k), `catálogo: ${k} no está en data/moves.json`);
const conAlguien = new Map(maquinas.map(k => [k, 0]));
let sinLista = 0;
for (const sp of dex) {
  const p = createPokemon(sp.id, 5);
  const lista = sp.machines || [];
  if (!lista.length) sinLista++;
  if (new Set(lista).size !== lista.length) fail(`${sp.id} ${sp.name}: ${lista.length - new Set(lista).size} movimiento(s) de máquina repetido(s)`);
  for (const k of lista) ok(moveByKey.has(k), `${sp.id} ${sp.name}: ${k} no está en data/moves.json`);
  // Las claves que la pantalla enseña son las del catálogo; el resto de la
  // lista de la especie no se usa, pero `canLearnMachine` debe contestar por
  // cualquiera de ellas igual que la lista.
  for (const k of new Set([...maquinas, ...lista])) {
    const responde = canLearnMachine(p, k);
    const enLista = lista.includes(k);
    if (responde !== enLista) fail(`${sp.id} ${sp.name}: canLearnMachine(${k}) dice ${responde} y la lista dice ${enLista}`);
  }
  for (const k of maquinas) if (lista.includes(k)) conAlguien.set(k, conAlguien.get(k) + 1);
}
for (const [k, n] of conAlguien) ok(n > 0, `${k}: ninguna especie compatible`);

console.log(`Casos: hueco, lleno, olvidar y olvidar desconocido. Especies: ${dex.length} (${sinLista} sin lista de máquinas). MT/MO del catálogo: ${maquinas.length}.`);
if (fails.length) {
  console.error(`MT/MO: ${fails.length} fallo(s)\n  ` + fails.slice(0, 20).join("\n  "));
  process.exit(1);
}
console.log(`MT/MO OK: teachMove aprende con hueco, cambia con forgetKey y no pasa de cuatro; las ${maquinas.length} MT/MO coinciden con \`machines\` en las ${dex.length} especies.`);
