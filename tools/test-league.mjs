// Prueba la Liga completa en los datos construidos: salas, jefes, puertas y
// recorrido a pie desde la entrada hasta cada salida y cada personaje.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { World } from "../src/game/world.js";
import { KANTO_BY_ID } from "../src/game/kanto.js";
import { E4, CHAMPION, LEAGUE_ROOMS, LEAGUE_CHAMPION_ROOM } from "../src/game/story.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let ok = 0, fail = 0;
const check = (name, cond, extra = "") => {
  if (cond) ok++;
  else { fail++; console.log("FALLO", name, extra); }
};

const flags = {};
const w = new World();
w.flagsRef = flags;
w.getFlags = () => flags;

// La puerta de la Meseta Añil exige las ocho medallas y entra por la sala de Nívea.
const indigo = w.enter("indigo", "south");
const puerta = indigo.warps.find(x => x.to === "int:indigo:liga");
check("puerta de la Liga en la Meseta Añil", !!puerta && puerta.minBadges === 8 &&
  puerta.x === 13 && puerta.y === 8, JSON.stringify(puerta));

const rooms = [
  { id: "int:indigo:liga", pret: LEAGUE_ROOMS[0], e4: 0, next: "fr:PokemonLeague_BrunosRoom", entry: { x: 6, y: 11 } },
  { id: "fr:PokemonLeague_BrunosRoom", pret: LEAGUE_ROOMS[1], e4: 1, next: "fr:PokemonLeague_AgathasRoom", entry: { x: 6, y: 12 } },
  { id: "fr:PokemonLeague_AgathasRoom", pret: LEAGUE_ROOMS[2], e4: 2, next: "fr:PokemonLeague_LancesRoom", entry: { x: 6, y: 12 } },
  { id: "fr:PokemonLeague_LancesRoom", pret: LEAGUE_ROOMS[3], e4: 3, next: "fr:PokemonLeague_ChampionsRoom", entry: { x: 23, y: 13 } },
  { id: "fr:PokemonLeague_ChampionsRoom", pret: LEAGUE_CHAMPION_ROOM, e4: null, next: "fr:PokemonLeague_HallOfFame", entry: { x: 6, y: 19 } },
  { id: "fr:PokemonLeague_HallOfFame", pret: "PokemonLeague_HallOfFame", e4: null, next: null, entry: { x: 5, y: 12 } }
];

// Los assets de cada sala existen.
for (const id of ["fr:PokemonLeague_LoreleisRoom", "fr:PokemonLeague_BrunosRoom", ...rooms.slice(2).map(r => r.id)]) {
  const def = KANTO_BY_ID[id];
  check(`sala del repositorio ${id}`, !!def && def.kind === "interior" && def.frType === "liga");
  for (const ts of def?.tilesets || []) {
    check(`tileset de ${id}`, existsSync(join(root, "assets", "tiles", ts.image)) ||
      existsSync(join(root, "assets", ts.image)) || existsSync(join(root, ts.image)), ts.image);
  }
}

for (let i = 0; i < rooms.length; i++) {
  const r = rooms[i];
  let map = null, err = null;
  try { map = w.enter(r.id, "south", r.entry, "up"); } catch (e) { err = e; }
  check(`entra en ${r.id}`, !!map && !err, err?.message || "");
  if (!map) continue;
  check(`sala interior de la Liga ${r.id}`, map.kind === "interior" && map.interiorType === "liga",
    `${map.kind}/${map.interiorType}`);
  check(`nombre de ${r.id}`, r.id === "fr:PokemonLeague_HallOfFame" ? map.name === "Salón de la Fama"
    : r.pret === LEAGUE_CHAMPION_ROOM ? map.name === "Sala del Campeón"
    : map.name.includes(E4[r.e4].name), map.name);
  // El destino puede ser la puerta (a veces sobre el muro): el juego coloca al
  // jugador en la casilla libre más cercana. Lo importante es que caiga en suelo
  // pisable.
  const start = { x: w.player.x, y: w.player.y };
  check(`entrada pisable de ${r.id}`, !w.blocked(start.x, start.y), `${start.x},${start.y}`);

  if (r.e4 != null) {
    const npc = map.npcs.find(n => n.kind === "league" && n.e4 === r.e4);
    check(`jefe del Alto Mando en ${r.id}`, !!npc && npc.name === E4[r.e4].name, npc?.name || "sin jefe");
    if (npc) {
      const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]];
      const spot = dirs.map(([dx, dy]) => [npc.x + dx, npc.y + dy])
        .find(([x, y]) => !w.blocked(x, y) && w.pathTo(start.x, start.y, x, y));
      check(`se llega al jefe de ${r.id}`, !!spot, `npc=${npc.x},${npc.y}`);
    }
  } else if (r.pret === LEAGUE_CHAMPION_ROOM) {
    const npc = map.npcs.find(n => n.id === "malvo_final");
    check("Malvo en la sala del Campeón", !!npc && npc.name === "Malvo", npc?.name || "sin Malvo");
    if (npc) {
      const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]];
      const spot = dirs.map(([dx, dy]) => [npc.x + dx, npc.y + dy])
        .find(([x, y]) => !w.blocked(x, y) && w.pathTo(start.x, start.y, x, y));
      check("se llega a Malvo", !!spot, `npc=${npc.x},${npc.y}`);
    }
  } else {
    check("Salón de la Fama sin jefes pendientes", map.npcs.every(n => n.kind !== "league" && n.id !== "malvo_final"));
  }

  // Puerta de salida: existe, es alcanzable andando y vuelve a un mapa válido.
  if (r.next) {
    const door = map.warps.find(x => x.to === r.next);
    check(`puerta al siguiente de ${r.id}`, !!door, map.warps.map(x => x.to).join(","));
    if (door) {
      const nextRequire = r.next === "fr:PokemonLeague_HallOfFame" ? "champion_win" : "e4_" + E4[i].name;
      check(`sello de la puerta de ${r.id}`, door.require === nextRequire,
        `require=${door.require} esperado=${nextRequire}`);
      const around = [[0, 1], [0, -1], [1, 0], [-1, 0]];
      const reachDoor = around.some(([dx, dy]) => {
        const x = door.x + dx, y = door.y + dy;
        return !w.blocked(x, y) && w.pathTo(start.x, start.y, x, y);
      });
      check(`se llega a la puerta de ${r.id}`, reachDoor, `${door.x},${door.y}`);
      check(`destino conocido ${r.next}`, !!KANTO_BY_ID[door.to] || door.to.startsWith("int:") || door.to.startsWith("fr:"));
      const nextMap = (() => { try { return w.enter(door.to, "south", { x: door.tx, y: door.ty }, door.dir); } catch { return null; } })();
      check(`se entra en ${nextMap?.id || door.to}`, !!nextMap && !w.blocked(w.player.x, w.player.y),
        `jugador=${w.player.x},${w.player.y}`);
    }
  } else {
    const back = map.warps.find(x => x.to === "fr:PokemonLeague_ChampionsRoom" || x.to === "int:indigo:liga");
    check("salida del Salón de la Fama", !!back, map.warps.map(x => x.to).join(","));
  }
  // Todas las puertas de la sala llevan a un mapa que se puede construir.
  for (const wp of map.warps) {
    let dest = null;
    try { dest = w.enter(wp.to, "south", { x: wp.tx, y: wp.ty }, wp.dir); } catch { /* fallo abajo */ }
    check(`destino de warp de ${r.id} -> ${wp.to}`, !!dest, "");
  }
}

// La puerta del Salón de la Fama exige haber vencido al Campeón.
flags.champion_win = true;
const champ = w.enter("fr:PokemonLeague_ChampionsRoom", "south", { x: 6, y: 19 }, "up");
const hallDoor = champ.warps.find(x => x.to === "fr:PokemonLeague_HallOfFame");
check("sello del Salón de la Fama", hallDoor?.require === "champion_win" && CHAMPION.name === "Malvo",
  `require=${hallDoor?.require}`);

console.log(`Liga OK: ${ok} comprobaciones, ${fail} fallos.`);
process.exit(fail ? 1 : 0);
