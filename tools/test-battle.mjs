// Prueba automática del motor de combate sin navegador.
import { readFileSync } from "node:fs";
import { D } from "../src/data/index.js";
import { Battle } from "../src/game/battle.js";
import { createPokemon } from "../src/game/pokemon.js";

const load = f => JSON.parse(readFileSync(new URL("../data/" + f, import.meta.url), "utf8"));
D.dex = load("pokedex.json");
D.dexById = Object.fromEntries(D.dex.map(p => [p.id, p]));
D.moves = load("moves.json");
D.items = load("items.json");
D.megas = load("megas.json").forms;
D.megasByKey = Object.fromEntries(D.megas.map(m => [m.key, m]));
D.zones = load("zones.json");
D.meta = load("meta.json");
D.loaded = true;

let log = [];
const ui = {
  async msg(t) { log.push(t); if (log.length > 2500) throw new Error("MSGCAP: " + t); },
  sync() {}, fx() {}, toast() {}, expEvents() {},
  async command(b) {
    if (b.turn === 1 && b.megaAllowed && b.p.heldItem && !b.p.battleMega && !b.megaFailed) return { type: "mega" };
    return { type: "fight" };
  },
  async moves(b) {
    const idx = b.p.moves.map((m, i) => ({ m, i })).filter(x => x.m.pp > 0);
    if (!idx.length) return 0;
    return idx[Math.floor(Math.random() * idx.length)].i;
  },
  async party(b) { return b.playerTeam.findIndex(p => p.hp > 0); },
  async bag() { return null; },
  async choosePartyTarget() { return 0; }
};

function makeBattle(n, opts = {}) {
  const ids = [1, 4, 7, 25, 65, 94, 143, 149, 248, 282, 445, 448, 460, 700, 715, 6, 9, 3, 384, 383, 382];
  const a = createPokemon(ids[n % ids.length], 40 + (n % 20), { moves: ["tackle", "flamethrower", "surf", "thunderbolt"] });
  const b = createPokemon(ids[(n + 5) % ids.length], 38 + (n % 18), { moves: ["tackle", "ice-beam", "earthquake", "psychic"] });
  if (opts.mega) a.heldItem = "charizardite-x";
  return new Battle({
    playerTeam: [a], foeTeam: [b], trainer: null, bag: { pokeball: 5 },
    badgeCount: 8, megaAllowed: !!opts.mega, ui
  });
}

let ok = 0, fail = 0, maxTurns = 0;
for (let i = 0; i < 40; i++) {
  log = [];
  process.stdout.write("combate " + i + "… ");
  const b = makeBattle(i, { mega: i === 0 });
  try {
    const res = await b.run();
    maxTurns = Math.max(maxTurns, b.turn);
    if (!res) throw new Error("sin resultado");
    if (b.turn > 300) throw new Error("combate demasiado largo");
    ok++;
  } catch (e) {
    fail++;
    console.log("FALLO", i, e.stack.split("\n").slice(0, 3).join(" | "));
    console.log(log.slice(-6).join("\n"));
  }
}
console.log(`Combates: ${ok} OK / ${fail} fallos · turnos máx: ${maxTurns}`);
if (fail) process.exit(1);
