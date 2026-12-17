// Modelo de Pokémon: creación, estadísticas, experiencia, movimientos y evolución.
import { D, species, move, movesForSpecies, megaForm, item as itemData } from "../data/index.js";
import { clamp, randInt } from "../core/rng.js";

export const NATURES = [
  ["Fuerte", null, null], ["Huraña", "atk", "def"], ["Audaz", "atk", "spe"], ["Firme", "atk", "spa"], ["Pícara", "atk", "spd"],
  ["Osada", "def", "atk"], ["Dócil", null, null], ["Plácida", "def", "spe"], ["Agitada", "def", "spa"], ["Curiosa", "def", "spd"],
  ["Miedosa", "spe", "atk"], ["Activa", "spe", "def"], ["Seria", null, null], ["Alegre", "spe", "spa"], ["Ingenua", "spe", "spd"],
  ["Modesta", "spa", "atk"], ["Afable", "spa", "def"], ["Educada", "spa", "spe"], ["Tímida", null, null], ["Alocada", "spa", "spd"],
  ["Serena", "spd", "atk"], ["Amable", "spd", "def"], ["Grosera", "spd", "spe"], ["Cauta", "spd", "spa"], ["Rara", null, null]
];

// Datos exclusivos del legendario Silvano (Skiddo inmortal, no evoluciona).
export const SILVANO = {
  types: ["grass", "fairy"],
  stats: { hp: 110, atk: 100, def: 100, spa: 120, spd: 105, spe: 105 },
  ability: { key: "aura-esmeralda", name: "Aura Esmeralda" }
};

const EXP_TABLE = {
  fast: n => Math.floor(4 * n ** 3 / 5),
  "medium-slow": n => Math.floor(6 / 5 * n ** 3 - 15 * n ** 2 + 100 * n - 140),
  medium: n => n ** 3,
  slow: n => Math.floor(5 * n ** 3 / 4),
  "slow-then-fast": n => Math.floor(1.25 * n ** 3 - 12.5 * n ** 2 + 60 * n - 80),
  erratic: n => n < 50 ? Math.floor(n ** 3 * (100 - n) / 50) : n < 68 ? Math.floor(n ** 3 * (150 - n) / 100) : n < 98 ? Math.floor(n ** 3 * (1911 - 10 * n) / 500) : Math.floor(n ** 3 * (160 - n) / 100),
  fluctuating: n => n < 15 ? Math.floor(n ** 3 * (24 + (n + 1) / 3) / 50) : n < 36 ? Math.floor(n ** 3 * (14 + n) / 50) : Math.floor(n ** 3 * (32 + n / 2) / 50)
};
export const expForLevel = (growth, level) => Math.max(0, (EXP_TABLE[growth] || EXP_TABLE.medium)(level));
export function levelFromExp(growth, exp) {
  let lv = 1;
  while (lv < 100 && exp >= expForLevel(growth, lv + 1)) lv++;
  return lv;
}

export function natureInfo(name) {
  const n = NATURES.find(x => x[0] === name) || NATURES[0];
  return { name: n[0], plus: n[1], minus: n[2] };
}

// Más PP: cada uso sube un quinto (redondeado hacia abajo) los PP máximos del
// movimiento, tres usos como mucho, y le devuelve los PP que gana.
export const PP_UP_MAX = 3;
export function maxPpWithUps(m) {
  const base = m.ppBase || move(m.key)?.pp || m.maxPp;
  return base + Math.floor(base * Math.min(PP_UP_MAX, m.ppUps || 0) / 5);
}
export function raiseMaxPp(m) {
  if ((m.ppUps || 0) >= PP_UP_MAX) return false;
  const before = m.maxPp;
  // Los PP base se guardan en el primer uso: así el quinto siempre se calcula
  // sobre los PP del movimiento y no sobre el máximo ya subido.
  if (!m.ppBase) m.ppBase = move(m.key)?.pp || m.maxPp;
  m.ppUps = (m.ppUps || 0) + 1;
  m.maxPp = maxPpWithUps(m);
  m.pp += m.maxPp - before;
  return true;
}

export function statsFor(poke, override = null) {
  let sp;
  if (override?.stats) sp = { baseStats: override.stats };
  else if (poke.isSilvano) sp = { baseStats: SILVANO.stats };
  else sp = species(poke.species);
  const base = sp.baseStats;
  const nat = natureInfo(poke.nature);
  const out = {};
  for (const k of ["hp", "atk", "def", "spa", "spd", "spe"]) {
    const iv = poke.ivs[k] ?? 15, ev = poke.evs[k] ?? 0;
    const core = Math.floor((2 * base[k] + iv + Math.floor(ev / 4)) * poke.level / 100);
    if (k === "hp") out.hp = core + poke.level + 10;
    else {
      let v = core + 5;
      if (nat.plus === k) v = Math.floor(v * 1.1);
      if (nat.minus === k) v = Math.floor(v * 0.9);
      out[k] = Math.max(1, v);
    }
  }
  return out;
}
export const maxHpOf = (poke, override = null) => statsFor(poke, override).hp;

export function typesOf(poke, override = null) {
  if (override?.types) return override.types;
  if (poke.isSilvano) return SILVANO.types;
  return species(poke.species).types;
}
export function abilityOf(poke, override = null) {
  if (override?.abilities?.length) return override.abilities[0];
  if (poke.isSilvano) return SILVANO.ability;
  const sp = species(poke.species);
  return sp.abilities[0] || { key: "run-away", name: "Fuga" };
}
// Forma mega que permite el objeto equipado, o la excepción sin piedra de
// Rayquaza. El movimiento requerido se comprueba en quien llama.
export function megaFormFor(poke) {
  const held = poke.heldItem ? itemData(poke.heldItem) : null;
  if (held?.effect?.mega) {
    const m = megaForm(held.effect.mega);
    return m && m.baseId === poke.species ? m : null;
  }
  for (const key of species(poke.species)?.mega || []) {
    const m = megaForm(key);
    if (m && m.baseId === poke.species && !m.stone && m.requiresMove) return m;
  }
  return null;
}

// Forma mega activa: dura lo que dura el combate (se limpia al debilitarse o
// al terminar), y mientras tanto manda su nombre, tipos, stats y habilidad.
export function megaOverrideOf(poke) {
  if (!poke?.battleMega) return null;
  const m = megaForm(poke.battleMega);
  if (!m) return null;
  return { name: m.name, stats: m.stats, types: m.types, abilities: m.abilities };
}

export function nameOf(poke) {
  if (poke.nickname) return poke.nickname;
  if (poke.isSilvano) return "Silvano";
  return species(poke.species).name;
}
export function isSilvano(poke) { return !!poke.isSilvano; }

let UID = 1;
// Probabilidad de shiny: 1 de cada 512, como en los juegos de Gen 6.
export const SHINY_ODDS = 1 / 512;
export function createPokemon(speciesId, level = 5, opts = {}) {
  const sp = species(speciesId);
  if (!sp) throw new Error("Especie desconocida " + speciesId);
  const nature = opts.nature || NATURES[randInt(0, NATURES.length - 1)][0];
  const ivs = opts.ivs || { hp: randInt(0, 31), atk: randInt(0, 31), def: randInt(0, 31), spa: randInt(0, 31), spd: randInt(0, 31), spe: randInt(0, 31) };
  const evs = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
  const moves = opts.moves ? opts.moves.map(m => ({ key: m, pp: move(m)?.pp || 10, maxPp: move(m)?.pp || 10 }))
    : movesForSpecies(speciesId, level).map(k => ({ key: k, pp: move(k)?.pp || 10, maxPp: move(k)?.pp || 10 }));
  const poke = {
    uid: UID++, species: speciesId, nickname: opts.nickname || null, level,
    exp: expForLevel(sp.growth, level), ivs, evs, nature, moves,
    status: null, statusTurns: 0, toxCounter: 0, friendship: opts.friendship ?? 70,
    heldItem: opts.heldItem || null, abilityKey: opts.abilityKey || sp.abilities[0]?.key || null,
    gender: opts.gender || (Math.random() < 0.5 ? "m" : "f"),
    shiny: opts.shiny ?? (Math.random() < SHINY_ODDS), metLevel: level,
    original: opts.original ?? true, isSilvano: false, battleMega: null, hp: 0,
    // Nivel en el que se rechazó la evolución: no se vuelve a preguntar hasta
    // que suba de nivel (ver checkEvolutions en main.js).
    noEvolveAt: null
  };
  poke.hp = maxHpOf(poke);
  if (opts.hp !== undefined) poke.hp = clamp(opts.hp, 0, maxHpOf(poke));
  return poke;
}

export function createSilvano(level = 40) {
  const p = createPokemon(672, level, {
    nickname: "Silvano", nature: "Serena", friendship: 90,
    ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
    moves: ["rama-primigenia", "leech-seed", "seed-bomb", "calm-mind"],
    abilityKey: "aura-esmeralda", gender: "m", shiny: true
  });
  p.isSilvano = true;
  p.original = false;
  p.hp = maxHpOf(p);
  p.metLevel = 40;
  return p;
}

export function healPoke(poke, amount = 99999) {
  const max = maxHpOf(poke);
  const before = poke.hp;
  poke.hp = clamp(poke.hp + amount, 0, max);
  return poke.hp - before;
}
export function fullHeal(poke) {
  poke.hp = maxHpOf(poke);
  poke.status = null; poke.statusTurns = 0; poke.toxCounter = 0;
  for (const m of poke.moves) m.pp = m.maxPp;
}
export function isFainted(poke) { return poke.hp <= 0; }

export function learnedAt(sp, level) {
  return sp.learnset.filter(([lv]) => lv === level).map(([, k]) => k);
}
export function expGain(enemySpeciesId, enemyLevel, isTrainer) {
  const sp = species(enemySpeciesId);
  const base = sp?.baseExp || 60;
  return Math.max(1, Math.floor(base * enemyLevel / 7 * (isTrainer ? 1.5 : 1)));
}
// Sube niveles y aprende movimientos. Devuelve eventos para la UI.
// `cap` es el nivel máximo permitido (ver game/levelcap.js): al llegar no se
// gana más experiencia, así no se acumula para saltar varios niveles de golpe
// cuando el tope suba.
export function gainExp(poke, amount, cap = 100) {
  const events = [];
  // Un Pokémon debilitado no gana experiencia por ninguna vía: ni al subir de
  // nivel, ni de un reparto, ni de una llamada futura. (El combate ya solo da
  // EXP al que está en el campo, ver `Battle.giveExp`.)
  if (isFainted(poke)) return events;
  const sp = species(poke.species);
  const limit = Math.min(100, Math.max(1, cap));
  // En el tope no se gana experiencia, pero se avisa para que no parezca un
  // fallo del combate.
  if (poke.level >= limit) return [{ t: "cap", level: poke.level, poke }];
  poke.exp += amount;
  events.push({ t: "exp", amount, poke });
  while (poke.level < limit && poke.exp >= expForLevel(sp.growth, poke.level + 1)) {
    const beforeMax = maxHpOf(poke);
    poke.level++;
    if (poke.friendship != null) poke.friendship = Math.min(255, poke.friendship + 5);
    const gained = maxHpOf(poke) - beforeMax;
    poke.hp += gained;
    events.push({ t: "levelup", level: poke.level, poke });
    for (const mk of learnedAt(sp, poke.level)) {
      if (poke.moves.some(m => m.key === mk)) continue;
      if (poke.moves.length < 4) {
        poke.moves.push({ key: mk, pp: move(mk)?.pp || 10, maxPp: move(mk)?.pp || 10 });
        events.push({ t: "learn", moveKey: mk, poke });
      } else {
        // Con cuatro movimientos no se cambia nada sin preguntar: el movimiento
        // queda pendiente y el jugador decide (cambiar uno o dejarlo). Ver
        // `UI.elegirCambio` y `resolvePendingMoves` en main.js.
        poke.pendingMoves = poke.pendingMoves || [];
        if (!poke.pendingMoves.includes(mk)) poke.pendingMoves.push(mk);
        events.push({ t: "pending", moveKey: mk, poke });
      }
    }
  }
  // Al tocar el tope no se guarda el exceso de EXP: si no, al subir el tope
  // el Pokémon saltaba varios niveles de golpe con el siguiente combate.
  if (poke.level >= limit) poke.exp = Math.min(poke.exp, expForLevel(sp.growth, limit));
  return events;
}

// ¿Puede este Pokémon aprender ese movimiento con una MT o una MO? La lista de
// máquinas viene de PokeAPI (pokemon_moves, método 4) y vive en
// `data/pokedex.json`.
export function canLearnMachine(poke, moveKey) {
  return !!species(poke.species)?.machines?.includes(moveKey);
}

// Enseña un movimiento de máquina: lo añade si hay hueco, o cambia por él el
// que se indique en `forgetKey`. Nunca deja más de cuatro movimientos, aunque
// la pantalla ya mira el hueco antes de llamar. La compatibilidad y que el
// Pokémon no lo sepa también las mira la pantalla, así que aquí no hay nada
// que devolver.
export function teachMove(poke, moveKey, forgetKey = null) {
  if (poke.moves.some(m => m.key === moveKey)) return;
  const nuevo = { key: moveKey, pp: move(moveKey)?.pp || 10, maxPp: move(moveKey)?.pp || 10 };
  if (!forgetKey) {
    if (poke.moves.length < 4) poke.moves.push(nuevo);
    return;
  }
  const i = poke.moves.findIndex(m => m.key === forgetKey);
  if (i >= 0) poke.moves[i] = nuevo;
}

export function evolutionTarget(poke) {
  const sp = species(poke.species);
  if (!sp || poke.isSilvano) return null;
  const list = sp.evolutions || (sp.evolution ? [sp.evolution] : []);
  for (const ev of list) {
    if (ev.method === "level" && poke.level >= (ev.level || 100)) return ev.to;
    if (ev.method === "friendship" && poke.friendship >= (ev.friendship || 220)) return ev.to;
    if (ev.method === "move" && ev.move && poke.moves.some(m => m.key === ev.move)) return ev.to;
  }
  return null;
}
export function evolvePoke(poke, forcedTarget = null) {
  const target = forcedTarget || evolutionTarget(poke);
  if (!target) return null;
  const beforeMax = maxHpOf(poke);
  poke.species = target;
  const sp = species(target);
  // La habilidad pasa a la de la nueva especie (Magikarp → Gyarados ya no
  // conserva «Rattled»), y una evolución con piedra deja de estar bloqueada
  // por un «Ahora no» anterior.
  if (sp?.abilities?.[0]) poke.abilityKey = sp.abilities[0].key;
  poke.noEvolveAt = null;
  poke.battleMega = null;
  const afterMax = maxHpOf(poke);
  poke.hp = Math.min(afterMax, poke.hp + (afterMax - beforeMax));
  for (const mk of learnedAt(sp, poke.level)) {
    if (poke.moves.some(m => m.key === mk)) continue;
    if (poke.moves.length < 4) poke.moves.push({ key: mk, pp: move(mk)?.pp || 10, maxPp: move(mk)?.pp || 10 });
    else {
      poke.pendingMoves = poke.pendingMoves || [];
      if (!poke.pendingMoves.includes(mk)) poke.pendingMoves.push(mk);
    }
  }
  return target;
}

export function serializePoke(p) {
  return JSON.parse(JSON.stringify(p));
}
export function deserializePoke(o) {
  const p = { ...o, uid: UID++ };
  p.hp = clamp(p.hp, 0, maxHpOf(p));
  p.statusTurns = p.statusTurns ?? 0;
  p.toxCounter = p.toxCounter ?? 0;
  p.noEvolveAt = p.noEvolveAt ?? null;
  p.pendingMoves = p.pendingMoves || [];
  return p;
}

export function makeWild(speciesId, level) {
  return createPokemon(speciesId, level, { original: false });
}
