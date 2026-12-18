// Genera la base de datos del juego a partir de los CSV de PokéAPI.
// Salida: data/pokedex.json, data/moves.json, data/items.json, data/megas.json,
//         data/zones.json, data/meta.json y assets/sprites/manifest.json
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { moveFlags } from "./move-flags.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CSV = join(ROOT, "tools", "pokeapi");
const DATA = join(ROOT, "data");
mkdirSync(DATA, { recursive: true });
mkdirSync(join(ROOT, "assets", "sprites"), { recursive: true });

function parseCSV(text) {
  const rows = [];
  let row = [], field = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n") { row.push(field); field = ""; if (row.length > 1 || row[0] !== "") rows.push(row); row = []; }
    else if (c !== "\r") field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  const header = rows.shift();
  return rows.map(r => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ""])));
}
const csv = name => parseCSV(readFileSync(join(CSV, name), "utf8"));

const speciesRows = csv("pokemon_species.csv");
const pokemonRows = csv("pokemon.csv");
const statRows = csv("pokemon_stats.csv");
const typeRows = csv("pokemon_types.csv");
const abilityRows = csv("pokemon_abilities.csv");
const moveRows = csv("moves.csv");
const moveNameRows = csv("move_names.csv");
const moveMetaRows = csv("move_meta.csv");
const moveStatRows = csv("move_meta_stat_changes.csv");
const evoRows = csv("pokemon_evolution.csv");
const speciesNames = csv("pokemon_species_names.csv");
const abilityNames = csv("ability_names.csv");
const itemRows = csv("items.csv");
const itemNames = csv("item_names.csv");
const formRows = csv("pokemon_forms.csv");
const pmoves = csv("pokemon_moves.csv");

const TYPE_KEYS = { 1: "normal", 2: "fighting", 3: "flying", 4: "poison", 5: "ground", 6: "rock",
  7: "bug", 8: "ghost", 9: "steel", 10: "fire", 11: "water", 12: "grass", 13: "electric",
  14: "psychic", 15: "ice", 16: "dragon", 17: "dark", 18: "fairy" };
const TYPE_NAMES = { normal: "Normal", fire: "Fuego", water: "Agua", electric: "Eléctrico",
  grass: "Planta", ice: "Hielo", fighting: "Lucha", poison: "Veneno", ground: "Tierra",
  flying: "Volador", psychic: "Psíquico", bug: "Bicho", rock: "Roca", ghost: "Fantasma",
  dragon: "Dragón", dark: "Siniestro", steel: "Acero", fairy: "Hada" };
const STAT_KEYS = { 1: "hp", 2: "atk", 3: "def", 4: "spa", 5: "spd", 6: "spe" };
const HABITATS = { 1: "cave", 2: "forest", 3: "grassland", 4: "mountain", 5: "rare",
  6: "rough-terrain", 7: "sea", 8: "urban", 9: "waters-edge" };
const GROWTH = { 1: "slow", 2: "medium", 3: "fast", 4: "medium-slow", 5: "slow-then-fast", 6: "erratic", 7: "fluctuating" };

const esName = new Map(), esGenus = new Map();
for (const r of speciesNames) if (r.local_language_id === "7") { esName.set(+r.pokemon_species_id, r.name); esGenus.set(+r.pokemon_species_id, r.genus); }
const abilityEs = new Map();
for (const r of abilityNames) if (r.local_language_id === "7") abilityEs.set(+r.ability_id, r.name);
const moveEs = new Map();
for (const r of moveNameRows) if (r.local_language_id === "7") moveEs.set(+r.move_id, r.name);
const itemById = new Map(itemRows.map(r => [+r.id, r.identifier]));
const itemEs = new Map();
for (const r of itemNames) if (r.local_language_id === "7") itemEs.set(+r.item_id, r.name);

const speciesById = new Map(speciesRows.map(r => [+r.id, r]));
const defaultPokemon = new Map();
for (const r of pokemonRows) {
  const sid = +r.species_id, pid = +r.id;
  if (r.is_default !== "1" || sid > 721) continue;
  if (!defaultPokemon.has(sid) || pid < defaultPokemon.get(sid)) defaultPokemon.set(sid, pid);
}
const pokemonById = new Map(pokemonRows.map(r => [+r.id, r]));

const statsByPid = new Map(), typesByPid = new Map(), abilitiesByPid = new Map();
for (const r of statRows) {
  const pid = +r.pokemon_id;
  if (!statsByPid.has(pid)) statsByPid.set(pid, {});
  statsByPid.get(pid)[STAT_KEYS[+r.stat_id]] = +r.base_stat;
}
for (const r of typeRows) {
  const pid = +r.pokemon_id;
  if (!typesByPid.has(pid)) typesByPid.set(pid, []);
  typesByPid.get(pid).push({ slot: +r.slot, type: TYPE_KEYS[+r.type_id] });
}
for (const [pid, t] of typesByPid) {
  t.sort((a, b) => a.slot - b.slot);
  typesByPid.set(pid, t.map(x => x.type));
}
for (const r of abilityRows) {
  const pid = +r.pokemon_id;
  if (!abilitiesByPid.has(pid)) abilitiesByPid.set(pid, []);
  abilitiesByPid.get(pid).push({ id: +r.ability_id, hidden: r.is_hidden === "1", slot: +r.slot });
}
// nombres de habilidades: necesitamos ability identifier
let abilityIdent = new Map();
try {
  const ar = parseCSV(readFileSync(join(CSV, "abilities.csv"), "utf8"));
  abilityIdent = new Map(ar.map(r => [+r.id, r.identifier]));
} catch { /* sin abilities.csv */ }

const moveById = new Map();
for (const r of moveRows) {
  const id = +r.id;
  if (+r.generation_id > 6) continue;
  moveById.set(id, {
    id, key: r.identifier, name: moveEs.get(id) || r.identifier,
    type: TYPE_KEYS[+r.type_id], category: +r.damage_class_id === 1 ? "status" : +r.damage_class_id === 2 ? "physical" : "special",
    power: +r.power || 0, accuracy: r.accuracy === "" ? null : +r.accuracy,
    pp: +r.pp || 5, priority: +r.priority || 0,
    meta: null, statChanges: []
  });
}
const metaById = new Map(moveMetaRows.map(r => [+r.move_id, {
  category: +r.meta_category_id, ailment: +r.meta_ailment_id || 0,
  ailmentChance: +r.ailment_chance || 0, drain: +r.drain || 0, healing: +r.healing || 0,
  critRate: +r.crit_rate || 0, flinchChance: +r.flinch_chance || 0, statChance: +r.stat_chance || 0,
  minHits: +r.min_hits || 0, maxHits: +r.max_hits || 0, minTurns: +r.min_turns || 0, maxTurns: +r.max_turns || 0
}]));
const statChangeMap = new Map();
for (const r of moveStatRows) {
  const id = +r.move_id; if (!statChangeMap.has(id)) statChangeMap.set(id, []);
  statChangeMap.get(id).push([STAT_KEYS[+r.stat_id], +r.change]);
}
for (const [id, m] of moveById) {
  m.meta = metaById.get(id) || { category: 0, ailment: 0, ailmentChance: 0, drain: 0, healing: 0, critRate: 0, flinchChance: 0, statChance: 0, minHits: 0, maxHits: 0, minTurns: 0, maxTurns: 0 };
  m.statChanges = statChangeMap.get(id) || [];
}

const moveKeySet = new Set([...moveById.values()].map(m => m.key));

// Índice de movimientos por Pokémon y grupo de versiones (solo nivel).
const lvlMovesByPokemon = new Map();
for (const r of pmoves) {
  if (r.pokemon_move_method_id !== "1") continue;
  const pid = +r.pokemon_id, vg = +r.version_group_id, mid = +r.move_id, lv = +r.level;
  if (!moveById.has(mid)) continue;
  const k = `${pid}|${vg}`;
  if (!lvlMovesByPokemon.has(k)) lvlMovesByPokemon.set(k, []);
  lvlMovesByPokemon.get(k).push([lv, mid]);
}
const VG_ORDER = [16, 15, 12, 11, 14, 13, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
// Movimientos de máquina (método 4 de PokeAPI): las MT que acepta cada especie.
const machineByPokemon = new Map();
for (const r of pmoves) {
  if (r.pokemon_move_method_id !== "4") continue;
  const pid = +r.pokemon_id, vg = +r.version_group_id, mid = +r.move_id;
  if (!moveById.has(mid)) continue;
  const k = `${pid}|${vg}`;
  if (!machineByPokemon.has(k)) machineByPokemon.set(k, new Set());
  machineByPokemon.get(k).add(mid);
}
// Las MT del juego son las de Rojo Fuego, así que se miran antes esos grupos
// (7 = firered-leafgreen, 6 = emerald); si no hay datos, el resto por orden.
function machinesOf(pid) {
  for (const vg of [7, 6, ...VG_ORDER]) {
    const cand = machineByPokemon.get(`${pid}|${vg}`);
    if (cand && cand.size) return [...cand];
  }
  return [];
}

function learnset(pid) {
  let rows = [];
  for (const vg of VG_ORDER) { const cand = lvlMovesByPokemon.get(`${pid}|${vg}`); if (cand && cand.length >= 3) { rows = cand; break; } }
  if (!rows.length) for (const vg of VG_ORDER) { const cand = lvlMovesByPokemon.get(`${pid}|${vg}`); if (cand && cand.length) { rows = cand; break; } }
  const best = new Map();
  for (const [lv, mid] of rows) if (!best.has(mid) || lv < best.get(mid)) best.set(mid, lv);
  return [...best.entries()].map(([mid, lv]) => [lv, moveById.get(mid).key]).sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1]));
}

// Evoluciones
// Cada fila es la evolución de una especie objetivo. Algunas filas solo existen
// en el grupo de versiones donde se introdujo (p. ej. Bulbasaur → Ivysaur está en vg 1).
// Nos quedamos con la fila más reciente de cada objetivo dentro de la 6.ª generación.
const evoByTarget = new Map();
for (const r of evoRows) {
  const vg = +r.version_group_id;
  if (vg > 16) continue;
  if (r.is_default && r.is_default !== "1") continue;
  const target = +r.evolved_species_id;
  if (!target || target > 721) continue;
  const cur = evoByTarget.get(target);
  if (cur && cur.vg > vg) continue;
  evoByTarget.set(target, {
    vg, trigger: +r.evolution_trigger_id, item: +r.trigger_item_id || null,
    level: +r.minimum_level || null, happiness: +r.minimum_happiness || null,
    held: +r.held_item_id || null, knownMove: +r.known_move_id || null,
    trade: +r.trade_species_id || null
  });
}
// Relación preevolución → hijos a partir de pokemon_species.csv.
const childrenOf = new Map();
for (const r of speciesRows) {
  const child = +r.id, pre = +r.evolves_from_species_id;
  if (!pre || !child || child > 721 || pre > 721) continue;
  if (!childrenOf.has(pre)) childrenOf.set(pre, []);
  childrenOf.get(pre).push(child);
}
function conditionFor(child) {
  const e = evoByTarget.get(child);
  const out = { to: child, method: "level" };
  if (!e) { out.level = 45; return out; }
  if (e.trigger === 3 && e.item) { out.method = "item"; out.item = itemById.get(e.item) || "piedra-fuego"; }
  else if (e.trigger === 2) { out.method = "trade"; }
  else if (e.happiness) { out.method = "friendship"; out.friendship = e.happiness; }
  else if (e.knownMove) { out.method = "move"; out.move = moveById.get(e.knownMove)?.key || null; out.level = 30; }
  else if (e.level) { out.method = "level"; out.level = e.level; }
  else { out.level = 45; }
  return out;
}
function evolutionsFor(sid) {
  return (childrenOf.get(sid) || []).filter(c => c <= 721).map(conditionFor);
}

// Mega formas
const MEGA_STONES = {
  "venusaur-mega": "venusaurite", "charizard-mega-x": "charizardite-x", "charizard-mega-y": "charizardite-y",
  "blastoise-mega": "blastoisinite", "alakazam-mega": "alakazite", "gengar-mega": "gengarite",
  "kangaskhan-mega": "kangaskhanite", "pinsir-mega": "pinsirite", "gyarados-mega": "gyaradosite",
  "aerodactyl-mega": "aerodactylite", "mewtwo-mega-x": "mewtwonite-x", "mewtwo-mega-y": "mewtwonite-y",
  "ampharos-mega": "ampharosite", "scizor-mega": "scizorite", "heracross-mega": "heracronite",
  "houndoom-mega": "houndoominite", "tyranitar-mega": "tyranitarite", "blaziken-mega": "blazikenite",
  "gardevoir-mega": "gardevoirite", "mawile-mega": "mawilite", "aggron-mega": "aggronite",
  "medicham-mega": "medichamite", "manectric-mega": "manectite", "banette-mega": "banettite",
  "absol-mega": "absolite", "garchomp-mega": "garchompite", "lucario-mega": "lucarionite",
  "abomasnow-mega": "abomasite", "beedrill-mega": "beedrillite", "pidgeot-mega": "pidgeotite",
  "slowbro-mega": "slowbronite", "steelix-mega": "steelixite", "sceptile-mega": "sceptilite",
  "swampert-mega": "swampertite", "sableye-mega": "sableynite", "sharpedo-mega": "sharpedonite",
  "camerupt-mega": "cameruptite", "altaria-mega": "altarianite", "glalie-mega": "glalitite",
  "salamence-mega": "salamencite", "metagross-mega": "metagrossite", "latias-mega": "latiasite",
  "latios-mega": "latiosite", "rayquaza-mega": null, "lopunny-mega": "lopunnite",
  "gallade-mega": "galladite", "audino-mega": "audinite", "diancie-mega": "diancite",
  "groudon-primal": "orbe-rojo", "kyogre-primal": "orbe-azul"
};
const megaForms = [];
for (const r of formRows) {
  const isMega = r.is_mega === "1";
  const isPrimal = /-primal$/.test(r.identifier);
  if (!isMega && !isPrimal) continue;
  // Solo Megaevoluciones introducidas en la 6.ª generación (X/Y y ORAS).
  if (+r.introduced_in_version_group_id > 16) continue;
  const pid = +r.pokemon_id;
  const prow = pokemonById.get(pid);
  if (!prow) continue;
  const baseId = +prow.species_id;
  if (baseId > 721) continue;
  const suffix = r.identifier.replace(speciesById.get(baseId).identifier + "-", "");
  megaForms.push({
    key: r.identifier.replace(/-/g, "-"), slug: r.identifier, baseId, suffix,
    name: (isPrimal ? `${esName.get(baseId)} Primigenio` : `Mega ${esName.get(baseId)}${suffix.endsWith("-x") ? " X" : suffix.endsWith("-y") ? " Y" : ""}`),
    types: (typesByPid.get(pid) || []).slice(),
    stats: statsByPid.get(pid),
    abilities: (abilitiesByPid.get(pid) || []).map(a => ({ key: abilityIdent.get(a.id) || String(a.id), name: abilityEs.get(a.id) || abilityIdent.get(a.id) || String(a.id), hidden: a.hidden }))
  });
}
// Piedra mega oficial mediante mapa explícito (nombres en español de item_names).
const itemEsByKey = new Map([...itemById.entries()].map(([id, key]) => [key, itemEs.get(id) || key]));
for (const m of megaForms) {
  const stoneKey = MEGA_STONES[m.slug] || null;
  m.stone = stoneKey;
  m.stoneName = stoneKey ? (itemEsByKey.get(stoneKey) || stoneKey) : null;
  m.requiresMove = m.slug === "rayquaza-mega" ? "dragon-ascent" : null;
}
const megaByBase = new Map();
for (const m of megaForms) {
  if (!megaByBase.has(m.baseId)) megaByBase.set(m.baseId, []);
  megaByBase.get(m.baseId).push(m.key);
}

// Movimientos de MO que no están en la lista de nivel: cada especie los aprende
// a estos niveles. Surf y Buceo van en Tentacool y Tentacruel para que sus MO
// sirvan en el juego, igual que en Rojo Fuego.
const HM_LEVELS = {
  72: [[20, "surf"], [28, "dive"]],
  73: [[20, "surf"], [28, "dive"]]
};

// ---------- Pokédex ----------
const dex = [];
for (let sid = 1; sid <= 721; sid++) {
  const s = speciesById.get(sid);
  if (!s) continue;
  const pid = defaultPokemon.get(sid) || sid;
  const stats = statsByPid.get(pid) || { hp: 50, atk: 50, def: 50, spa: 50, spd: 50, spe: 50 };
  const types = typesByPid.get(pid) || [];
  const abilities = (abilitiesByPid.get(pid) || []).map(a => ({
    key: abilityIdent.get(a.id) || String(a.id), name: abilityEs.get(a.id) || abilityIdent.get(a.id) || String(a.id), hidden: a.hidden
  }));
  const learn = learnset(pid).filter(([, k]) => moveKeySet.has(k));
  // Surf y Buceo a su nivel en las especies de `HM_LEVELS`.
  for (const [lv, key] of HM_LEVELS[sid] || []) {
    if (!learn.some(([, k]) => k === key)) learn.push([lv, key]);
  }
  learn.sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1]));
  // Rayquaza necesita Ascenso Draco para poder megaevolucionar (ORAS).
  if (sid === 384 && !learn.some(([, k]) => k === "dragon-ascent")) learn.push([65, "dragon-ascent"]);
  for (const f of [[1, "tackle"], [1, "growl"], [5, "quick-attack"], [9, "harden"]]) {
    if (learn.length >= 4) break;
    if (!learn.some(([, k]) => k === f[1])) learn.push(f);
  }
  const bst = Object.values(stats).reduce((a, b) => a + b, 0);
  const slug = pokemonById.get(pid)?.identifier || s.identifier;
  dex.push({
    id: sid, name: esName.get(sid) || s.identifier, genus: esGenus.get(sid) || "",
    slug, types, baseStats: stats, bst,
    // Peso en hectogramos (PokéAPI): lo usan Patada Baja, Hierba Lazo,
    // Cuerpo Pesado y Golpe Calor.
    weight: +(pokemonById.get(defaultPokemon.get(sid))?.weight || 1),
    abilities: abilities.length ? abilities : [{ key: "run-away", name: "Fuga", hidden: false }],
    captureRate: +s.capture_rate || 45, baseExp: +(pokemonById.get(pid)?.base_experience || 60),
    growth: GROWTH[+s.growth_rate_id] || "medium",
    genderRate: +s.gender_rate, isLegendary: s.is_legendary === "1", isMythical: s.is_mythical === "1",
    habitat: HABITATS[+s.habitat_id] || "grassland",
    learnset: learn, evolution: evolutionsFor(sid)[0] || null, evolutions: evolutionsFor(sid),
    // MT que puede aprender, para usarlas desde la mochila.
    machines: machinesOf(pid).map(mid => moveById.get(mid).key).filter(k => moveKeySet.has(k)).sort(),
    sprite: String(sid).padStart(3, "0") + ".png",
    mega: megaByBase.get(sid) || []
  });
}

// ---------- Movimientos usados ----------
const usedMoves = new Map();
const moveByKey = new Map([...moveById.values()].map(m => [m.key, m]));
for (const p of dex) {
  for (const [, key] of p.learnset) {
    const m = moveByKey.get(key);
    if (m) usedMoves.set(key, m);
  }
  // Las MT también necesitan la ficha del movimiento en data/moves.json.
  for (const key of p.machines || []) {
    const m = moveByKey.get(key);
    if (m) usedMoves.set(key, m);
  }
}
const moveOut = {};
for (const [key, m] of usedMoves) {
  const flags = moveFlags(key, m.category);
  moveOut[key] = {
    id: m.id, key, name: m.name, type: m.type, category: m.category,
    power: m.power, accuracy: m.accuracy, pp: m.pp, priority: m.priority,
    meta: m.meta, statChanges: m.statChanges,
    makesContact: flags.makesContact, powder: flags.powder
  };
}
// Movimiento exclusivo del legendario Silvano.
moveOut["rama-primigenia"] = {
  id: 90001, key: "rama-primigenia", name: "Rama Primigenia", type: "grass", category: "special",
  power: 100, accuracy: 95, pp: 10, priority: 0,
  meta: { category: 0, ailment: 0, ailmentChance: 0, drain: 50, healing: 0, critRate: 0,
    flinchChance: 0, statChance: 0, minHits: 0, maxHits: 0, minTurns: 0, maxTurns: 0 },
  statChanges: [], makesContact: false, powder: false, exclusive: "silvano"
};

// ---------- Objetos ----------
const itemDefs = [
  ["pokeball", "Poké Ball", "ball", 200, { ball: 1 }, "Dispositivo básico para capturar Pokémon salvajes."],
  ["superball", "Super Ball", "ball", 600, { ball: 1.5 }, "Mejor tasa de captura que la Poké Ball."],
  ["ultraball", "Ultra Ball", "ball", 1200, { ball: 2 }, "Ball de alto rendimiento para Pokémon difíciles."],
  ["masterball", "Master Ball", "ball", 0, { ball: 255 }, "Captura sin fallo. Solo existe una en la región."],
  ["pocion", "Poción", "heal", 300, { heal: 20 }, "Restaura 20 PS de un Pokémon."],
  ["superpocion", "Superpoción", "heal", 700, { heal: 60 }, "Restaura 60 PS de un Pokémon."],
  ["hiperpocion", "Hiperpoción", "heal", 1200, { heal: 120 }, "Restaura 120 PS de un Pokémon."],
  ["pocion-maxima", "Poción Máxima", "heal", 2500, { heal: 9999 }, "Restaura todos los PS de un Pokémon."],
  ["revivir", "Revivir", "heal", 1500, { revive: 0.5 }, "Reanima a un Pokémon debilitado con la mitad de sus PS."],
  ["revivir-maximo", "Revivir Máximo", "heal", 3000, { revive: 1 }, "Reanima a un Pokémon debilitado con todos sus PS."],
  ["antidoto", "Antídoto", "status", 100, { cure: "psn" }, "Cura el envenenamiento."],
  ["antiquemar", "Antiquemar", "status", 250, { cure: "brn" }, "Cura las quemaduras."],
  ["antihielo", "Antihielo", "status", 250, { cure: "frz" }, "Descongela a un Pokémon."],
  ["despertar", "Despertar", "status", 250, { cure: "slp" }, "Despierta a un Pokémon dormido."],
  ["antiparalisis", "Antiparálisis", "status", 200, { cure: "par" }, "Cura la parálisis."],
  ["cura-total", "Cura Total", "status", 500, { cure: "all" }, "Cura cualquier estado alterado."],
  ["restaurador-total", "Restaurador Total", "heal", 3000, { heal: 9999, cure: "all" }, "Restaura todos los PS y cura el estado."],
  ["eter", "Éter", "pp", 1200, { pp: 10 }, "Restaura 10 PP de un movimiento."],
  ["eter-maximo", "Éter Máximo", "pp", 2000, { pp: 9999 }, "Restaura todos los PP de un movimiento."],
  ["elixir", "Elixir", "pp", 1500, { ppAll: 10 }, "Restaura 10 PP de todos los movimientos."],
  ["elixir-maximo", "Elixir Máximo", "pp", 2500, { ppAll: 9999 }, "Restaura todos los PP de todos los movimientos."],
  // Más PP sube un quinto los PP máximos de un movimiento (redondeado hacia
  // abajo y tres veces como mucho), así que el efecto solo dice cuánto sube.
  ["mas-pp", "Más PP", "pp", 4900, { ppUp: 0.2 }, "Sube un quinto los PP máximos de un movimiento (hasta 3 veces)."],
  // Cañas de pescar: las entregan los tres Gurús Pesca con su guion del decomp.
  ["caña-vieja", "Caña Vieja", "key", 0, { rod: "vieja" }, "Caña básica de pesca: saca del agua a los Pokémon más comunes."],
  ["caña-buena", "Caña Buena", "key", 0, { rod: "buena" }, "Caña de pesca mejorada: saca del agua mejores Pokémon."],
  ["supercaña", "Supercaña", "key", 0, { rod: "super" }, "La mejor caña: saca del agua a los Pokémon más raros."],
  // MT de los líderes de gimnasio de Rojo Fuego, con el movimiento que llevan.
  ["mt39", "MT39", "key", 0, { tm: "rock-tomb" }, "Máquina Técnica: Tumba Rocas."],
  ["mt03", "MT03", "key", 0, { tm: "water-pulse" }, "Máquina Técnica: Hidropulso."],
  ["mt34", "MT34", "key", 0, { tm: "shock-wave" }, "Máquina Técnica: Onda Voltio."],
  ["mt19", "MT19", "key", 0, { tm: "giga-drain" }, "Máquina Técnica: Gigadrenado."],
  ["mt06", "MT06", "key", 0, { tm: "toxic" }, "Máquina Técnica: Tóxico."],
  ["mt04", "MT04", "key", 0, { tm: "calm-mind" }, "Máquina Técnica: Paz Mental."],
  ["mt38", "MT38", "key", 0, { tm: "fire-blast" }, "Máquina Técnica: Llamarada."],
  ["mt26", "MT26", "key", 0, { tm: "earthquake" }, "Máquina Técnica: Terremoto."],
  // MT que están tiradas por el suelo (Ruta 12, Ruta 24 y Ruta 25).
  ["mt43", "MT43", "key", 0, { tm: "secret-power" }, "Máquina Técnica: Daño Secreto."],
  ["mt45", "MT45", "key", 0, { tm: "attract" }, "Máquina Técnica: Atracción."],
  ["mt48", "MT48", "key", 0, { tm: "skill-swap" }, "Máquina Técnica: Intercambio."],
  // Otras MT que están tiradas por el suelo: Monte Luna (09 y 46), Ruta 4 (05),
  // Escondite Rocket (12, 21 y 49), Silf. S.A. (01, 08 y 41) y Ruta 9 (40).
  // Movimientos ocultos. Se usan desde la mochila y no se gastan.
  ["mo-corte", "MO Corte", "key", 0, { hm: "cut" }, "Corta árboles pequeños que cortan el paso."],
  ["mo-vuelo", "MO Vuelo", "key", 0, { hm: "fly" }, "Vuela a cualquier ciudad que ya hayas visitado."],
  ["mo-surf", "MO Surf", "key", 0, { hm: "surf" }, "Cruza el agua montado en un Pokémon que sepa Surf."],
  ["mo-buceo", "MO Buceo", "key", 0, { hm: "dive" }, "Baja al fondo del mar en las zonas de buceo."],
  ["mt01", "MT01", "key", 0, { tm: "focus-punch" }, "Máquina Técnica: Puño Certero."],
  ["mt05", "MT05", "key", 0, { tm: "roar" }, "Máquina Técnica: Rugido."],
  ["mt08", "MT08", "key", 0, { tm: "bulk-up" }, "Máquina Técnica: Corpulencia."],
  ["mt09", "MT09", "key", 0, { tm: "bullet-seed" }, "Máquina Técnica: Semilladora."],
  ["mt12", "MT12", "key", 0, { tm: "taunt" }, "Máquina Técnica: Mofa."],
  ["mt21", "MT21", "key", 0, { tm: "frustration" }, "Máquina Técnica: Frustración."],
  ["mt40", "MT40", "key", 0, { tm: "aerial-ace" }, "Máquina Técnica: Golpe Aéreo."],
  ["mt41", "MT41", "key", 0, { tm: "torment" }, "Máquina Técnica: Tormento."],
  ["mt46", "MT46", "key", 0, { tm: "thief" }, "Máquina Técnica: Ladrón."],
  ["mt49", "MT49", "key", 0, { tm: "snatch" }, "Máquina Técnica: Robo."],
  ["cuerda-huida", "Cuerda Huida", "key", 550, { escape: true }, "Escapa al instante de una cueva o guarida."],
  // Repelente: corta los encuentros salvajes durante un número de pasos. Dura
  // 100, 200 y 250 pasos, como en Rojo Fuego.
  ["repelente", "Repelente", "key", 350, { repel: 100 }, "Evita los Pokémon salvajes durante 100 pasos."],
  ["super-repelente", "Superrepelente", "key", 500, { repel: 200 }, "Evita los Pokémon salvajes durante 200 pasos."],
  ["repelente-maximo", "Repelente Máximo", "key", 700, { repel: 250 }, "Evita los Pokémon salvajes durante 250 pasos."],
  ["caramelo-raro", "Caramelo Raro", "key", 4800, { levelUp: 1 }, "Sube un nivel a un Pokémon."],
  // Caramelo Raro infinito del profesor: categoría propia (`candy`) para que la
  // mochila lo agrupe aparte, y `infinite` para que nunca se gaste.
  ["caramelo-infinito", "Caramelo Raro ∞", "candy", 0, { levelUp: 1, infinite: true }, "Sube a un Pokémon los niveles que le pidas. No se gasta nunca."],
  ["perla", "Perla", "key", 1400, {}, "Una perla pequeña que brilla con un tono plateado. Se puede vender por un buen precio."],
  ["pepita", "Pepita", "key", 10000, {}, "Una pepita de oro puro. Se puede vender muy cara."],
  ["trocito-estrella", "Trocito Estrella", "key", 9800, {}, "Un trozo de gema que brilla rojo. Se puede vender muy caro."],
  ["fosil-domo", "Fósil Domo", "key", 0, {}, "Fósil de un Pokémon antiguo que vivía en el mar. Parece parte de un caparazón."],
  ["fosil-helix", "Fósil Helix", "key", 0, {}, "Fósil de un Pokémon antiguo que vivía en el mar. Parece parte de una concha."],
  ["seta-pequena", "Seta Pequeña", "key", 500, {}, "Una seta pequeña y poco común. Se puede vender barata."],
  ["seta-grande", "Seta Grande", "key", 2500, {}, "Una seta grande y poco común. Se puede vender cara."],
  ["proteina", "Proteína", "stat", 9800, { ev: "atk", amount: 10 }, "Aumenta permanentemente el Ataque."],
  ["hierro", "Hierro", "stat", 9800, { ev: "def", amount: 10 }, "Aumenta permanentemente la Defensa."],
  ["calcio", "Calcio", "stat", 9800, { ev: "spa", amount: 10 }, "Aumenta permanentemente el Ataque Especial."],
  ["zinc", "Zinc", "stat", 9800, { ev: "spd", amount: 10 }, "Aumenta permanentemente la Defensa Especial."],
  ["carbos", "Carbos", "stat", 9800, { ev: "spe", amount: 10 }, "Aumenta permanentemente la Velocidad."],
  ["mas-ps", "Más PS", "stat", 9800, { ev: "hp", amount: 10 }, "Aumenta permanentemente los PS."],
  ["piedra-fuego", "Piedra Fuego", "stone", 2100, { evolve: "fire" }, "Piedra evolutiva ígnea."],
  ["piedra-agua", "Piedra Agua", "stone", 2100, { evolve: "water" }, "Piedra evolutiva acuática."],
  ["piedra-trueno", "Piedra Trueno", "stone", 2100, { evolve: "thunder" }, "Piedra evolutiva eléctrica."],
  ["piedra-hoja", "Piedra Hoja", "stone", 2100, { evolve: "leaf" }, "Piedra evolutiva vegetal."],
  ["piedra-lunar", "Piedra Lunar", "stone", 2100, { evolve: "moon" }, "Piedra evolutiva nocturna."],
  ["piedra-solar", "Piedra Solar", "stone", 2100, { evolve: "sun" }, "Piedra evolutiva radiante."],
  ["piedra-alba", "Piedra Alba", "stone", 2100, { evolve: "dawn" }, "Piedra evolutiva del amanecer."],
  ["piedra-noche", "Piedra Noche", "stone", 2100, { evolve: "dusk" }, "Piedra evolutiva crepuscular."],
  ["piedra-hielo", "Piedra Hielo", "stone", 2100, { evolve: "ice" }, "Piedra evolutiva gélida."],
  ["piedra-brillo", "Piedra Brillo", "stone", 2100, { evolve: "shiny" }, "Piedra evolutiva resplandeciente."],
  ["piedra-vinculo", "Piedra Vínculo", "stone", 2500, { evolve: "trade" }, "Piedra que sustituye al intercambio."],
  ["restos", "Restos", "held", 0, { held: "leftovers" }, "Recupera PS al final de cada turno."],
  ["baya-sitrus", "Baya Sitrus", "held", 0, { held: "sitrus" }, "Restaura PS cuando baja de la mitad."],
  ["baya-oran", "Baya Oran", "held", 0, { held: "oran" }, "Restaura 10 PS cuando baja de la mitad."],
  ["baya-lum", "Baya Lum", "held", 0, { held: "lum" }, "Cura cualquier estado alterado una vez."],
  ["baya-aspear", "Baya Frambu", "held", 0, { held: "aspear" }, "Cura la congelación una vez."],
  ["baya-leppa", "Baya Zidra", "held", 0, { held: "leppa" }, "Restaura 10 PP de un movimiento cuando se queda sin ellos."],
  ["carbon", "Carbón", "held", 0, { held: "boost", type: "fire" }, "Potencia los movimientos de Fuego."],
  ["agua-mistica", "Agua Mística", "held", 0, { held: "boost", type: "water" }, "Potencia los movimientos de Agua."],
  ["semilla-milagro", "Semilla Milagro", "held", 0, { held: "boost", type: "grass" }, "Potencia los movimientos de Planta."],
  ["iman", "Imán", "held", 0, { held: "boost", type: "electric" }, "Potencia los movimientos Eléctricos."],
  ["cuchara-torcida", "Cuchara Torcida", "held", 0, { held: "boost", type: "psychic" }, "Potencia los movimientos Psíquicos."],
  ["gafas-de-sol", "Gafas de Sol", "held", 0, { held: "boost", type: "dark" }, "Potencia los movimientos Siniestros."],
  ["pico-afilado", "Pico Afilado", "held", 0, { held: "boost", type: "flying" }, "Potencia los movimientos Voladores."],
  ["punta-veneno", "Punta Veneno", "held", 0, { held: "boost", type: "poison" }, "Potencia los movimientos de Veneno."],
  ["arena-fina", "Arena Fina", "held", 0, { held: "boost", type: "ground" }, "Potencia los movimientos de Tierra."],
  ["piedra-dura", "Piedra Dura", "held", 0, { held: "boost", type: "rock" }, "Potencia los movimientos de Roca."],
  ["hechizo", "Hechizo", "held", 0, { held: "boost", type: "ghost" }, "Potencia los movimientos Fantasma."],
  ["colmillo-dragon", "Colmillo Dragón", "held", 0, { held: "boost", type: "dragon" }, "Potencia los movimientos Dragón."],
  ["cinta-negra", "Cinta Negra", "held", 0, { held: "boost", type: "fighting" }, "Potencia los movimientos de Lucha."],
  ["abrigo-metalico", "Abrigo Metálico", "held", 0, { held: "boost", type: "steel" }, "Potencia los movimientos de Acero."],
  ["pañuelo-seda", "Pañuelo Seda", "held", 0, { held: "boost", type: "normal" }, "Potencia los movimientos Normales."],
  ["garra-rapida", "Garra Rápida", "held", 0, { held: "quickclaw" }, "A veces permite atacar primero."],
  ["cinta-focus", "Cinta Focus", "held", 0, { held: "focusband" }, "A veces resiste un golpe letal con 1 PS."],
  ["megapiedra-aro", "Mega-Aro", "key", 0, { keyItem: true }, "Aro que canaliza la energía de las Megapiedras."],
  ["pokedex", "Pokédex", "key", 0, { keyItem: true }, "Enciclopedia que registra a los Pokémon vistos y capturados."],
  ["mapa", "Mapa de Kanto", "key", 0, { keyItem: true }, "Mapa de la región con las zonas visitadas."]
];
const items = {};
for (const [key, name, category, price, effect, desc] of itemDefs) items[key] = { key, name, category, price, effect, desc };
items["orbe-rojo"] = { key: "orbe-rojo", name: "Orbe Rojo", category: "mega", price: 0,
  effect: { mega: "groudon-primal" }, desc: "Orbe que despierta la Regresión Primigenia de Groudon." };
items["orbe-azul"] = { key: "orbe-azul", name: "Orbe Azul", category: "mega", price: 0,
  effect: { mega: "kyogre-primal" }, desc: "Orbe que despierta la Regresión Primigenia de Kyogre." };
for (const m of megaForms) {
  if (!m.stone) continue;
  items[m.stone] = { key: m.stone, name: m.stoneName, category: "mega", price: 0,
    effect: { mega: m.key }, desc: `Megapiedra de ${m.name}. Se activa con el Mega-Aro.` };
}

// ---------- Zonas ----------
const ZONES = [
  { id: "ruta1", name: "Ruta 1", biomes: ["grassland", "forest"], levels: [2, 5], bstMax: 400, count: 12,
    pick: [16, 19, 10, 13, 21, 29, 32, 43, 63, 66, 165, 263] },
  { id: "bosque_verdoso", name: "Bosque Verdoso", biomes: ["forest"], levels: [4, 8], bstMax: 420, count: 14,
    pick: [10, 11, 13, 14, 46, 48, 123, 127, 214, 265, 266, 268, 285, 401] },
  { id: "cueva_gris", name: "Cueva Gris", biomes: ["cave", "mountain"], levels: [8, 14], bstMax: 460, count: 14,
    pick: [41, 42, 74, 75, 95, 246, 304, 337, 338, 343, 344, 524, 527, 557] },
  { id: "ruta_costa", name: "Ruta Costa", biomes: ["waters-edge", "sea", "grassland"], levels: [12, 18], bstMax: 480, count: 16,
    pick: [54, 60, 72, 98, 116, 118, 129, 131, 170, 183, 194, 211, 320, 341, 418, 456] },
  { id: "ruta_ceniza", name: "Ruta Ceniza", biomes: ["mountain", "rough-terrain"], levels: [17, 23], bstMax: 500, count: 16,
    pick: [27, 37, 58, 77, 111, 227, 322, 323, 325, 327, 328, 331, 335, 513, 554, 607] },
  { id: "ruta_mar", name: "Ruta Mar", biomes: ["sea", "waters-edge"], levels: [22, 29], bstMax: 520, count: 16,
    pick: [86, 87, 90, 91, 116, 117, 120, 121, 138, 140, 222, 226, 278, 279, 366, 370] },
  { id: "ruta_sombra", name: "Ruta Sombra", biomes: ["rough-terrain", "forest", "cave"], levels: [26, 33], bstMax: 540, count: 16,
    pick: [23, 24, 92, 93, 109, 110, 198, 200, 228, 229, 261, 262, 353, 354, 442, 570] },
  { id: "central_electrica", name: "Central Eléctrica", biomes: ["urban", "rough-terrain"], levels: [28, 35], bstMax: 540, count: 14,
    pick: [81, 82, 100, 101, 125, 137, 239, 240, 462, 479, 599, 600, 602, 624] },
  { id: "isla_canela", name: "Isla Canela", biomes: ["sea", "mountain"], levels: [30, 38], bstMax: 580, count: 14,
    pick: [37, 38, 58, 59, 126, 219, 240, 324, 425, 437, 458, 607, 608, 631] },
  { id: "ruta_anil", name: "Ruta Añil", biomes: ["mountain", "grassland"], levels: [32, 40], bstMax: 600, count: 18,
    pick: [22, 85, 105, 128, 142, 230, 306, 330, 334, 357, 359, 373, 375, 411, 621, 626, 663, 697] },
  { id: "santuario_esmeralda", name: "Santuario Esmeralda", biomes: ["forest", "rare"], levels: [50, 65], bstMax: 720, count: 18,
    pick: [114, 470, 471, 407, 468, 492, 640, 671, 700, 709, 711, 715] }
];
const allTypes = Object.keys(TYPE_NAMES);
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = (h ^ s.charCodeAt(i)) * 16777619 >>> 0; return h; };
const zonesOut = {}, assigned = new Set();
for (const z of ZONES) {
  const cand = dex.filter(p => !p.isLegendary && !p.isMythical && p.bst <= z.bstMax && p.bst >= 220 && (p.id !== 672));
  const wanted = new Set();
  for (const id of z.pick) wanted.add(id);
  const byBiome = cand.filter(p => z.biomes.includes(p.habitat));
  byBiome.sort((a, b) => (hash(z.id + a.id) % 1000) - (hash(z.id + b.id) % 1000));
  for (const p of byBiome) { if (wanted.size >= z.count) break; wanted.add(p.id); }
  // relleno con especies de cualquier hábitat si faltan
  for (const p of cand.slice().sort((a, b) => hash(z.id + a.id) - hash(z.id + b.id))) {
    if (wanted.size >= z.count) break; wanted.add(p.id);
  }
  const entries = [...wanted].map(id => {
    const p = dex[id - 1];
    assigned.add(id);
    const rarity = p.bst > z.bstMax * 0.8 ? 5 : p.bst > z.bstMax * 0.55 ? 10 : 20;
    return { species: id, weight: rarity, min: z.levels[0], max: z.levels[1] };
  });
  zonesOut[z.id] = { name: z.name, levels: z.levels, encounters: entries };
}
// Parque Nacional: bolsas rotativas que garantizan el resto de la Pokédex.
const missing = dex.filter(p => !assigned.has(p.id) && !p.isLegendary && !p.isMythical && p.id !== 672).map(p => p.id);
const POOLS = 6, park = {};
for (let i = 0; i < POOLS; i++) park[`pool${i + 1}`] = [];
for (const id of missing) park[`pool${(id % POOLS) + 1}`].push(id);
for (let i = 0; i < POOLS; i++) {
  const p = dex[i * 40 % 700];
  if (!park[`pool${i + 1}`].includes(p.id) && !p.isLegendary) park[`pool${i + 1}`].push(p.id);
}
zonesOut.parque_nacional = {
  name: "Parque Nacional", levels: [25, 55],
  encounters: Object.values(park).flat().map(id => {
    const p = dex[id - 1];
    return { species: id, weight: p.bst > 500 ? 4 : 12, min: p.bst > 500 ? 40 : 25, max: p.bst > 500 ? 55 : 40 };
  }),
  pools: park
};
// Pesca: tabla de agua por zona. Son especies de tipo Agua repartidas en las
// tres cañas por fuerza: la vieja saca las comunes, la buena las medias y la
// supercaña las raras. Así el agua deja de estar vacía y cada caña vale para
// algo distinto. Los niveles son los de la zona.
const fishHash = (z, id) => hash("fish" + z + id) % 1000;
for (const z of ZONES) {
  const cand = dex.filter(p => !p.isLegendary && !p.isMythical &&
    (p.types || []).includes("water") && p.bst >= 200 && p.bst <= z.bstMax + 60);
  cand.sort((a, b) => fishHash(z.id, a.id) - fishHash(z.id, b.id));
  zonesOut[z.id].fish = cand.slice(0, 12).map(p => ({
    species: p.id,
    rod: p.bst <= 360 ? "vieja" : p.bst <= 470 ? "buena" : "super",
    weight: p.bst <= 360 ? 20 : p.bst <= 470 ? 10 : 5,
    min: z.levels[0],
    max: z.levels[1]
  }));
}
// Legendarios: altares del Santuario (post-game) y encuentros fijos.
const legends = dex.filter(p => p.isLegendary || p.isMythical).map(p => p.id);
zonesOut.santuario_esmeralda.legendaries = legends.map((id, i) => ({ species: id, level: 50 + (i % 4) * 5 + (dex[id - 1].isMythical ? 2 : 0) }));

// ---------- meta ----------
writeFileSync(join(DATA, "pokedex.json"), JSON.stringify(dex));
writeFileSync(join(DATA, "moves.json"), JSON.stringify(moveOut));
writeFileSync(join(DATA, "items.json"), JSON.stringify(items));
writeFileSync(join(DATA, "megas.json"), JSON.stringify({ forms: megaForms }));
writeFileSync(join(DATA, "zones.json"), JSON.stringify(zonesOut));
writeFileSync(join(DATA, "meta.json"), JSON.stringify({ typeNames: TYPE_NAMES, statNames: { hp: "PS", atk: "Ataque", def: "Defensa", spa: "Ataque Especial", spd: "Defensa Especial", spe: "Velocidad" } }));

// ---------- manifest de sprites ----------
const manifest = { source: "pokemondb.net", set: "bank (Gen 6 Pokémon Bank, 128x128)", generatedAt: new Date().toISOString(), base: "assets/sprites/", pokemon: {}, forms: {} };
// PokéAPI llama a algunas especies con sufijo de sexo, pero pokemondb no.
const SPRITE_SLUG_FIX = { "frillish-male": "frillish", "jellicent-male": "jellicent", "pyroar-male": "pyroar" };
for (const p of dex) manifest.pokemon[p.id] = { file: p.sprite, slug: SPRITE_SLUG_FIX[p.slug] || p.slug, name: p.name };
for (const m of megaForms) {
  const suffix = m.suffix === "mega" ? "mega" : m.suffix;
  const file = String(m.baseId).padStart(3, "0") + "-" + suffix + ".png";
  manifest.forms[m.key] = { file, slug: m.slug, name: m.name, baseId: m.baseId };
  const base = dex[m.baseId - 1]; if (base) base.megaSprite = file;
}
writeFileSync(join(ROOT, "assets", "sprites", "manifest.json"), JSON.stringify(manifest, null, 1));

console.log("=== RESUMEN DE DATOS ===");
console.log("Especies:", dex.length, "| legendarios:", legends.length, "| megas/primales:", megaForms.length);
console.log("Movimientos:", Object.keys(moveOut).length, "| objetos:", Object.keys(items).length);
console.log("Zonas:", Object.keys(zonesOut).length, "| especies asignadas a zonas:", assigned.size + missing.length);
console.log("Sin zona (no legendarios):", dex.filter(p => !assigned.has(p.id) && !p.isLegendary && !p.isMythical && p.id !== 672).length);
console.log("Megas sin piedra:", megaForms.filter(m => !m.stone && !m.requiresMove).map(m => m.key).join(", ") || "ninguna");
console.log("Evoluciones registradas:", [...evoByTarget.keys()].length, "| con nivel:", [...evoByTarget.values()].filter(e => e.level).length);
console.log("Primeras especies:", dex.slice(0, 3).map(p => `${p.id} ${p.name} ${p.types} bst=${p.bst} moves=${p.learnset.length}`).join(" | "));
console.log("Skiddo:", JSON.stringify(dex[671]).slice(0, 300));
console.log("Mega muestra:", megaForms.slice(0, 3).map(m => `${m.key} ${m.stats.spa} ${m.stone}`).join(" | "));
