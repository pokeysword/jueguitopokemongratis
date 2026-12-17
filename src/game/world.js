// Mundo: generación de mapas, movimiento por casillas, encuentros y dibujo.
import { D, species } from "../data/index.js";
import { seeded, randInt, chance, pick, clamp } from "../core/rng.js";
import { MAPS, MAP_BY_ID, GYMS, E4, LEAGUE_ROOMS, LEAGUE_CHAMPION_ROOM, TRAINERS, SCRIPTED_NPCS, SIGNS } from "./story.js";
import { createPokemon } from "./pokemon.js";
import { KANTO_BY_ID, buildKantoMap, buildKantoInterior, drawKantoMap, kantoOverlayCells, drawKantoOverlayCell, nearWalkable, spawnFor } from "./kanto.js";
import { characterFor, drawCharacterSprite, spriteForGfx } from "./characters.js";
import { GYM_PUZZLES } from "./gym-puzzles.js";
import { isDiveId, buildDiveMap, diveSpots } from "./dive.js";

export const TILE = 32;
export const T = {
  FLOOR: 0, TALL: 1, TREE: 2, WATER: 3, ROAD: 4, BUILD: 5, DOOR: 6,
  SIGN: 7, ROCK: 8, SAND: 9, WALL: 10, CARPET: 11, COUNTER: 12, STATUE: 13, ALTAR: 14
};
const WALKABLE = new Set([T.FLOOR, T.TALL, T.ROAD, T.DOOR, T.SAND, T.CARPET]);
const SOLID = new Set([T.TREE, T.WATER, T.BUILD, T.ROCK, T.WALL, T.COUNTER, T.STATUE, T.ALTAR, T.SIGN]);

// Dirección en la que hay una casilla pisable delante, para que un entrenador
// pueda avistar a alguien. Prefiere abajo (como estaban antes), luego los lados
// y arriba; si no hay ninguna libre, se queda mirando abajo.
const OPEN_DIRS = [["down", 0, 1], ["left", -1, 0], ["right", 1, 0], ["up", 0, -1]];
// Frentes de las puertas de un mapa: la casilla de la calle delante de cada
// puerta. Un NPC en esa casilla tapa la entrada y, al salir del edificio, el
// jugador aparece encima de él.
function frentesDePuerta(map) {
  const out = new Set();
  for (const d of map.def?.doors || []) {
    if (d.front) out.add(d.front.x + "," + d.front.y);
  }
  return out;
}

function faceOpenTile(x, y, w, h, isFree) {
  for (const [dir, dx, dy] of OPEN_DIRS) {
    const nx = x + dx, ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
    if (isFree(nx, ny)) return dir;
  }
  return "down";
}

// Aspecto y frase de los NPC secundarios que vienen del repo (por su gráfico
// del decomp): nombre, paleta y una línea genérica.
// Gráficos de los miembros del Alto Mando en los object_events del repo.
const LEAGUE_GFX = ["LORELEI", "BRUNO", "AGATHA", "LANCE"];
const FR_LOOK = [
  [/SCIENTIST|WORKER/, ["Científico", "special", "El Profesor lleva toda la noche con sus notas."]],
  [/CHANNELER|MEDIUM|PSYCHIC|HEX/, ["Médium", "villager2", "Los nombres de los que se fueron siguen aquí."]],
  [/GENTLEMAN|BALDING|OLD_MAN|GRAMPS|EXPERT/, ["Señor", "villager", "En mis tiempos Kanto era más tranquilo."]],
  [/CLERK|SHOPKEEPER/, ["Dependiente", "villager", "¡Tenemos de todo! Pásate cuando quieras."]],
  [/WOMAN|GIRL|LADY|BEAUTY|LASS|NURSE/, ["Chica", "villager2", "Dicen que el Team Umbral compra terrenos en secreto."]],
  [/^MAN$/, ["Hombre", "villager", "Se está bien aquí, lejos del bullicio."]],
  [/BOY|YOUNGSTER|SCHOOL|TWIN|GBA_KID|CAMPER|PICNICKER/, ["Chico", "kid", "¡Mi Pokémon es el más rápido del barrio!"]],
  [/COOLTRAINER|HIKER|FISHER|SWIMMER|SAILOR|BLACKBELT|TAMER|GAMER|ROCKER|JUGGLER|BUG/, ["Entrenador", "trainer", "Entreno aquí todos los días antes de abrir."]],
  [/GYM_GUY/, ["Experto", "special", "Este gimnasio tiene su truco: fíjate bien en el suelo."]],
  [/^BLUE$|RIVAL/, ["Rival", "trainer", "Siempre llegas tarde, ¿eh?"]]
];
export const isWalkableTile = t => WALKABLE.has(t);

// Especies que puede llevar la tropa de un gimnasio: Pokémon de Kanto del tipo
// del gimnasio, sin legendarios, sin crías ni capullos inútiles y sin nada
// demasiado fuerte para su nivel. Las especies del líder van delante, para que
// su gimnasio siga teniendo su seña.
const GYM_POOL = new Map();
function gymSpeciesPool(type, cap, base = []) {
  const key = type + "|" + cap;
  let ids = GYM_POOL.get(key);
  if (!ids) {
    ids = D.dex
      .filter(s => s.id <= 151 && !s.isLegendary && !s.isMythical && s.bst >= 300 && s.bst <= cap && s.types[0] === type)
      .map(s => s.id)
      .sort((a, b) => a - b);
    GYM_POOL.set(key, ids);
  }
  return [...new Set([...base, ...ids])];
}

const GENERIC_LINES = [
  "El Ánima fluye bajo las ciudades. Dicen que si escuchas de noche, se oye respirar al bosque.",
  "Mi abuela plantaba bayas aquí antes de que el Team Umbral levantara sus torres.",
  "Los Pokémon de otras regiones llegaron con los barcos. Ahora Kanto es su casa también.",
  "Una megaevolución por combate, ¿eh? El Mega-Aro elige a su portador.",
  "Si tu Pokémon no te obedece, entrena más o gana medallas. El respeto no se compra.",
  "El Parque Nacional cambia de inquilinos cada día. ¡Nunca sabes qué verás!",
  "Petra dice que la roca enseña paciencia. Yo sigo esperando a que me enseñe a cocinar.",
  "Vi un Skiddo con cuernos de oro en la Ruta Ceniza. Luego parpadeé y ya no estaba."
];

// Tira una entrada de una tabla de encuentros por peso.
function rollWeighted(pool) {
  const total = pool.reduce((a, e) => a + (e.weight || 1), 0);
  let roll = Math.random() * total;
  for (const e of pool) { roll -= (e.weight || 1); if (roll <= 0) return e; }
  return pool[pool.length - 1];
}

export class World {
  constructor() {
    this.cache = new Map();
    this.interiors = new Map();
    this.map = null;
    this.player = { x: 9, y: 12, dir: "down", px: 9 * TILE, py: 12 * TILE, moving: false, tx: 9, ty: 12, sx: 0, sy: 0, step: 0, walking: 0, style: "hero" };
    this.steps = 0;
    this.slide = null; // empujón activo de una flecha del gimnasio de Verde
    // Al cruzar una puerta se corta el paso: la dirección que ya venía pulsada
    // no arrastra al jugador a la casilla de al lado, así que se aparece justo
    // en la casilla de la fachada y ahí se queda hasta soltar y volver a pulsar.
    this.warpLock = false;
    this.time = 0;
    this.encounterCooldown = 0;
    this.flowers = [];
  }

  // Regla única: un entrenador va en una casilla despejada (tres o cuatro lados
  // libres) de la zona grande del mapa, que es por donde se anda. Así no queda
  // encerrado entre árboles ni apretado en un corredor que tape el paso. Si su
  // casilla no vale, se muda a la despejada más cercana y conserva su dirección
  // si en la nueva sigue mirando a una casilla pisable. Los que tienen su
  // casilla escrita a mano en story.js y los del repositorio no se mueven; a
  // todos se les gira la cara solo si miran a una casilla que no se pisa.
  fixTrainerSpots(map) {
    const dentro = (x, y) => x >= 0 && y >= 0 && x < map.w && y < map.h;
    const pisable = (x, y) => dentro(x, y) && WALKABLE.has(map.tiles[y]?.[x]);
    const vecinos = [[0, 1], [-1, 0], [1, 0], [0, -1]];
    const grados = (x, y) => vecinos.filter(([dx, dy]) => pisable(x + dx, y + dy)).length;
    // Zona grande: la componente conexa con más casillas pisables del mapa.
    const zona = new Map();
    let mejor = 0, mejorTam = 0, marca = 0;
    for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) {
      if (!pisable(x, y) || zona.has(x + "," + y)) continue;
      const id = ++marca, cola = [[x, y]];
      zona.set(x + "," + y, id);
      let tam = 0;
      while (cola.length) {
        const [cx, cy] = cola.pop();
        tam++;
        for (const [dx, dy] of vecinos) {
          const nx = cx + dx, ny = cy + dy, k = nx + "," + ny;
          if (!pisable(nx, ny) || zona.has(k)) continue;
          zona.set(k, id);
          cola.push([nx, ny]);
        }
      }
      if (tam > mejorTam) { mejorTam = tam; mejor = id; }
    }
    if (!mejor) return map;
    // También son zonas de paso las salas que se comunican por un warp aunque
    // no estén unidas a pie dentro del mapa (la sala baja del Escondite Rocket
    // se entra por B2F). Así un entrenador del repo en esa sala no se muda.
    const zonasConSalida = new Set();
    for (const w of map.warps || []) {
      for (const [dx, dy] of [[0, 0], ...vecinos]) {
        const id = zona.get((w.x + dx) + "," + (w.y + dy));
        if (id != null) zonasConSalida.add(id);
      }
    }
    const zonaDePaso = (x, y) => {
      const id = zona.get(x + "," + y);
      return id === mejor || zonasConSalida.has(id);
    };
    // La regla, en una línea: despejada, en la zona grande, sin otro NPC y sin
    // tapar una salida ni una bola de objeto del suelo.
    const frentes = frentesDePuerta(map);
    const buenSitio = (n, x, y) => zonaDePaso(x, y) && grados(x, y) >= 3 &&
      !map.npcs.some(o => o !== n && o.x === x && o.y === y) &&
      !(map.warps || []).some(w => w.x === x && w.y === y) &&
      !frentes.has(x + "," + y) &&
      !(map.items || []).some(it => it.x === x && it.y === y);
    const mira = (dir, x, y) => {
      const d = OPEN_DIRS.find(o => o[0] === dir);
      return d ? pisable(x + d[1], y + d[2]) : false;
    };
    for (const n of map.npcs || []) {
      if (n.kind !== "trainer") continue;
      const quieto = n.fixed || String(n.flag || "").startsWith("frtr_");
      // Si su casilla era de paso (zona grande), la cara que tenía valía algo y
      // se conserva al mudarlo. Si era un rincón, la cara no significaba nada y
      // se elige en la casilla nueva. Los del repositorio ya traen su cara
      // escrita, así que también se conserva.
      const dePaso = zona.get(n.x + "," + n.y) === mejor;
      const caraEscrita = quieto || String(n.flag || "").startsWith("cavetr_");
      const seMueve = !quieto && !buenSitio(n, n.x, n.y);
      if (seMueve) {
        buscar: for (let r = 1; r <= 8; r++) {
          for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
            if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
            const nx = n.x + dx, ny = n.y + dy;
            if (!buenSitio(n, nx, ny)) continue;
            n.x = nx; n.y = ny;
            break buscar;
          }
        }
      }
      // Mira siempre a una casilla a la que se pueda entrar, o nunca te ve.
      const conserva = !seMueve || dePaso || caraEscrita;
      if (!conserva || !mira(n.dir, n.x, n.y)) n.dir = faceOpenTile(n.x, n.y, map.w, map.h, pisable);
    }
    return map;
  }

  get(id) {
    if (this.cache.has(id)) return this.cache.get(id);
    // Fondo marino de una zona de buceo: se genera al bajar.
    if (isDiveId(id)) {
      const dive = buildDiveMap(id);
      this.cache.set(id, dive);
      return dive;
    }
    if (KANTO_BY_ID[id] && !id.startsWith("int:")) {
      const map = buildKantoMap(id);
      this.attachNpcs(map);
      // Plantas de un edificio a las que se llega por dentro (2F, 3F...):
      // mantienen los NPC del tipo de edificio (enfermera, dependiente, líder).
      if (map.kind === "interior" && map.interiorType && !map.filled) {
        this.fillKantoInterior(map);
        map.filled = true;
      }
      // Carteles del repo también en las plantas que no pasan por
      // `fillKantoInterior` por no tener puerta a la calle (las de Silph S.A.).
      // Si ya pasó por `fillKantoInterior`, ese paso ya los añadió: repetirlo
      // volvía a poner el cartel que el filtro acababa de quitar de un warp.
      else if (map.kind === "interior") this.addFrSigns(map);
      // Personas de las rutas que solo hablan: ni combate ni equipo. Dan pistas
      // y conversación entre los entrenadores.
      for (const ex of map.tiled?.frPeople || []) this.addExtraNpc(map, ex);
      this.fixTrainerSpots(map);
      this.cache.set(id, map);
      return map;
    }
    const def = MAP_BY_ID[id];
    if (!def) throw new Error("Mapa desconocido: " + id);
    const map = def.kind === "town" ? this.buildTown(def) : def.kind === "route" || def.kind === "cave" ? this.buildRoute(def) : this.buildSanctuary(def);
    this.fixTrainerSpots(map);
    this.cache.set(id, map);
    return map;
  }

  // NPCs de guion, entrenadores y carteles sobre un mapa Tiled.
  attachNpcs(map) {
    // Reservado: nunca poner un NPC sobre un warp, sobre el acceso a una puerta
    // ni sobre un sendero de conexión abierto por el importador.
    const reserved = new Set();
    const key = (x, y) => x + "," + y;
    for (const [x, y] of map.tiled?.open || []) {
      reserved.add(key(x, y));
      // Tampoco en las bocas del sendero: un NPC ahí volvería a cortarlo.
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) reserved.add(key(x + dx, y + dy));
    }
    for (const w of map.warps) {
      reserved.add(key(w.x, w.y));
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) reserved.add(key(w.x + dx, w.y + dy));
    }
    const occupied = (x, y) => map.npcs.some(n => n.x === x && n.y === y);
    // `walkable` permite colocar a alguien sobre el camino o la hierba alta
    // (rutas largas), no solo sobre suelo liso.
    const freeCell = (x, y, skipReserved = true, walkable = false) => {
      const t = map.tiles[y]?.[x];
      // Nunca sobre un desnivel: ahí el personaje tapaba el salto y parecía
      // estar de pie en el borde. Se consulta la rejilla del mapa que se está
      // poblando, no `ledgeAt`: aquí `this.map` todavía puede ser el anterior.
      if (map.ledge && map.ledge[y * map.w + x] !== "0") return false;
      return (walkable ? isWalkableTile(t) : t === T.FLOOR) && !occupied(x, y) && (!skipReserved || !reserved.has(key(x, y)));
    };
    const claim = (x, y, walkable = false) => {
      if (freeCell(x, y, true, walkable)) return { x, y };
      for (let r = 1; r <= 30; r++) {
        for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          if (freeCell(x + dx, y + dy, true, walkable)) return { x: x + dx, y: y + dy };
        }
      }
      // Último recurso: cualquier celda transitable libre, aunque esté reservada.
      for (let yy = 1; yy < map.h - 1; yy++) for (let xx = 1; xx < map.w - 1; xx++) {
        if (freeCell(xx, yy, false, walkable)) return { x: xx, y: yy };
      }
      return nearWalkable(map, x, y);
    };
    if (map.kind === "town" && map.id !== "indigo") {
      const cx = Math.floor(map.w / 2), cy = Math.floor(map.h / 2);
      for (const [dx, dy, pal] of [[-4, 3, "villager"], [5, 1, "villager2"], [1, 6, "kid"]]) {
        const p = claim(cx + dx, cy + dy);
        map.npcs.push({ id: "vecino" + dx + dy, x: p.x, y: p.y, dir: "down", kind: "npc", name: "Vecino",
          lines: [pick(GENERIC_LINES)], palette: pal });
      }
    }
    for (const s of SIGNS[map.id] || []) {
      const p = claim(s.x, s.y);
      map.tiles[p.y][p.x] = T.SIGN;
      map.npcs.push({ id: "sign" + p.x + p.y, x: p.x, y: p.y, kind: "sign", name: "Cartel", text: s.text });
    }
    for (const s of SCRIPTED_NPCS[map.id] || []) {
      const p = claim(s.x, s.y);
      map.npcs.push({ ...s, x: p.x, y: p.y, kind: "script", dir: "down",
        palette: s.id.includes("malvo") ? "villain" : s.id.includes("silvano") ? "legend" : "special" });
    }
    // Durante el prólogo el profesor espera en la calle, junto a la puerta de
    // casa, para acompañarte hasta el laboratorio (se borra al terminar).
    if (map.id === "pallet" && !this.flagsRef?.intro_done) {
      // Junto a la puerta de la casa del jugador, no a media calle.
      const p = claim(7, 8, true);
      map.npcs.push({ id: "tejo_calle", kind: "script", script: "tejo_calle", name: "Prof. Tejo",
        sprite: "prof_oak", x: p.x, y: p.y, dir: "left", palette: "special" });
    }
    (TRAINERS[map.id] || []).forEach((tr, i) => {
      // Coordenadas propias cuando la ruta es larga (para repartirlos por el
      // camino); si no, junto al centro del mapa. La casilla de salida la pone
      // `fixTrainerSpots`; la cara se elige aquí, en la casilla de origen, para
      // que al mudarlo conserve la dirección que tenía si sigue mirando a una
      // casilla pisable.
      const fija = tr.x != null && tr.y != null;
      const p = fija ? claim(tr.x, tr.y, true)
        : claim(Math.floor(map.w / 2) + (i % 2 ? 4 : -4), Math.floor(map.h / 2) + i * 2);
      const dir = faceOpenTile(p.x, p.y, map.w, map.h, (x, y) => WALKABLE.has(map.tiles[y]?.[x]));
      map.npcs.push({ id: "tr" + i, x: p.x, y: p.y, dir, ...(fija ? { fixed: true } : {}), kind: "trainer", name: tr.name,
        cls: tr.cls, team: tr.team, reward: tr.reward, rival: !!tr.rival, palette: "trainer",
        flag: "trainer_" + map.id + "_" + i });
    });
    // Ningún NPC debe tapar una puerta, el frente de una puerta o una transición.
    const frentes = frentesDePuerta(map);
    const tapa = n => map.warps.some(w => w.x === n.x && w.y === n.y) || frentes.has(n.x + "," + n.y);
    for (const n of map.npcs) {
      if (!tapa(n)) continue;
      let best = null;
      for (let r = 1; r < 8 && !best; r++) {
        for (let dy = -r; dy <= r && !best; dy++) for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const nx = n.x + dx, ny = n.y + dy;
          if (nx < 0 || ny < 0 || nx >= map.w || ny >= map.h) continue;
          if (map.tiles[ny][nx] !== T.FLOOR) continue;
          if (map.warps.some(w => w.x === nx && w.y === ny)) continue;
          if (frentes.has(nx + "," + ny)) continue;
          if (map.npcs.some(o => o !== n && o.x === nx && o.y === ny)) continue;
          best = { x: nx, y: ny }; break;
        }
      }
      if (best) { n.x = best.x; n.y = best.y; }
    }
    map.music = map.kind === "cave" ? "cave" : map.kind === "route" ? "route" : "town";
    if (map.kind === "sanctuary") map.music = "legendary";
  }

  // ---------------- Generación ----------------
  blank(w, h, fill = T.FLOOR) {
    const tiles = [];
    for (let y = 0; y < h; y++) { const row = []; for (let x = 0; x < w; x++) row.push(x === 0 || y === 0 || x === w - 1 || y === h - 1 ? T.TREE : fill); tiles.push(row); }
    return tiles;
  }

  buildTown(def) {
    const w = 20, h = 16;
    const tiles = this.blank(w, h, T.FLOOR);
    const rng = seeded(def.id + "-town");
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      if (y === 8 || x === 9 || (y >= 9 && y <= 10)) tiles[y][x] = T.ROAD;
    }
    // Plaza y macizos de flores.
    for (let y = 9; y <= 12; y++) for (let x = 6; x <= 12; x++) tiles[y][x] = T.ROAD;
    const buildings = [];
    const addBuilding = (type, x, y, bw, bh, extra = {}) => {
      for (let yy = y; yy < y + bh; yy++) for (let xx = x; xx < x + bw; xx++) tiles[yy][xx] = T.BUILD;
      const doorX = x + Math.floor(bw / 2);
      tiles[y + bh - 1][doorX] = T.DOOR;
      buildings.push({ type, x, y, w: bw, h: bh, doorX, doorY: y + bh - 1, ...extra });
    };
    addBuilding("center", 2, 2, 4, 3);
    addBuilding("shop", 14, 2, 4, 3);
    if (def.gym) addBuilding("gym", 13, 9, 4, 3, { gym: def.gym });
    else addBuilding("house", 13, 9, 4, 3, { lock: true });
    // Vallas decorativas.
    for (let x = 2; x <= 17; x++) if (tiles[13][x] === T.FLOOR && rng() < 0.5) tiles[13][x] = T.TREE;
    tiles[13][9] = T.ROAD;
    tiles[h - 1][9] = T.ROAD;
    tiles[0][9] = T.ROAD;
    const warps = [];
    if (def.prev) warps.push({ x: 9, y: h - 1, to: def.prev, tx: 9, ty: MAP_BY_ID[def.prev].kind === "town" ? 14 : 15, dir: "down", edge: true });
    if (def.next) warps.push({ x: 9, y: 0, to: def.next, tx: 9, ty: 14, dir: "up", gate: def.gym || null, edge: true });
    if (def.branch) {
      tiles[8][18] = T.ROAD; tiles[8][19] = T.ROAD;
      tiles[9][18] = T.ROAD;
      warps.push({ x: 19, y: 8, to: def.branch, tx: 3, ty: 8, dir: "right" });
    }
    buildings.forEach((b, i) => {
      warps.push({ x: b.doorX, y: b.doorY, to: "int:" + def.id + ":" + i, tx: 6, ty: 7, dir: "up", interior: b });
    });
    const npcs = [];
    const generic = GENERIC_LINES.slice(0, 4);
    npcs.push({ id: "vecino1", x: 7, y: 10, dir: "down", name: "Vecino", lines: [pick(generic)], palette: "villager" });
    npcs.push({ id: "vecino2", x: 11, y: 10, dir: "left", name: "Vecina", lines: [pick(generic)], palette: "villager2" });
    npcs.push({ id: "nino", x: 10, y: 12, dir: "down", name: "Niño", lines: ["¡Mi Pokémon favorito es Skiddo! ¿El tuyo?"], palette: "kid" });
    for (const s of SIGNS[def.id] || []) {
      if (tiles[s.y] && (tiles[s.y][s.x] === T.FLOOR || tiles[s.y][s.x] === T.ROAD)) { tiles[s.y][s.x] = T.SIGN; npcs.push({ id: "sign" + s.x + s.y, x: s.x, y: s.y, kind: "sign", name: "Cartel", text: s.text }); }
    }
    for (const s of SCRIPTED_NPCS[def.id] || []) {
      const ny = s.y, nx = s.x;
      if (tiles[ny] && tiles[ny][nx] !== T.BUILD && tiles[ny][nx] !== T.DOOR) { tiles[ny][nx] = T.FLOOR; }
      npcs.push({ ...s, kind: "script", dir: "down", palette: s.id.includes("malvo") ? "villain" : s.id.includes("silvano") ? "legend" : "special" });
    }
    return { id: def.id, name: def.name, kind: "town", w, h, tiles, npcs, warps, buildings, music: def.music, zone: null, def };
  }

  buildRoute(def) {
    const cave = def.kind === "cave" || def.id === "central_electrica";
    const forest = def.id === "bosque_verdoso";
    const w = 22, h = 18;
    const tiles = this.blank(w, h, cave ? T.ROCK : T.FLOOR);
    const rng = seeded(def.id + "-route");
    // Camino serpenteante de sur a norte.
    let x = 10;
    const path = [];
    for (let y = h - 2; y >= 1; y--) {
      if (rng() < 0.34) x = clamp(x + (rng() < 0.5 ? -1 : 1), 4, w - 5);
      for (let dx = -1; dx <= 1; dx++) tiles[y][x + dx] = T.ROAD;
      path.push([x, y]);
    }
    // Laguna / zonas de agua en los laterales.
    if (!cave) {
      const lakeY = 5 + Math.floor(rng() * 5), lakeX = rng() < 0.5 ? 3 : w - 4;
      for (let y = lakeY; y < lakeY + 4; y++) for (let xx = lakeX - 2; xx <= lakeX + 2; xx++) {
        if (xx > 1 && xx < w - 2 && y < h - 2) tiles[y][xx] = T.WATER;
      }
      for (let y = lakeY - 1; y < lakeY + 5; y++) for (let xx = lakeX - 3; xx <= lakeX + 3; xx++) {
        if (tiles[y]?.[xx] === T.FLOOR) tiles[y][xx] = T.SAND;
      }
    }
    // Rocas y árboles decorativos.
    for (let y = 2; y < h - 2; y++) for (let xx = 2; xx < w - 2; xx++) {
      if (tiles[y][xx] !== T.FLOOR) continue;
      const r = rng();
      if (cave && r < 0.1) tiles[y][xx] = T.ROCK;
      else if (!cave && r < (forest ? 0.24 : 0.16)) tiles[y][xx] = T.TREE;
    }
    // Hierba alta.
    for (let y = 2; y < h - 2; y++) for (let xx = 2; xx < w - 2; xx++) {
      if (tiles[y][xx] !== T.FLOOR) continue;
      if (rng() < (cave ? 0.1 : 0.34)) tiles[y][xx] = T.TALL;
    }
    // Aseguramos que el camino y las entradas sean transitables.
    for (const [px, py] of path) for (let dx = -1; dx <= 1; dx++) tiles[py][px + dx] = T.ROAD;
    // Corredor central transitable de norte a sur (además del camino serpenteante).
    for (let yy = 1; yy < h - 1; yy++) { tiles[yy][9] = T.ROAD; tiles[yy][10] = T.ROAD; }
    // Despeje de las bocas de entrada para que nunca haya un árbol bloqueando.
    for (const yy of [1, 2, 3, h - 2, h - 3]) for (let xx = 8; xx <= 11; xx++) tiles[yy][xx] = T.ROAD;
    tiles[h - 1][10] = T.ROAD; tiles[h - 1][9] = T.ROAD;
    tiles[0][10] = T.ROAD; tiles[0][9] = T.ROAD;
    tiles[8][10] = T.ROAD;

    const warps = [];
    if (def.prev) for (const wx of [9, 10]) warps.push({ x: wx, y: h - 1, to: def.prev, tx: 9, ty: 1, dir: "down", edge: true });
    if (def.next) for (const wx of [9, 10]) warps.push({ x: wx, y: 0, to: def.next, tx: 9, ty: 14, dir: "up", edge: true });

    const npcs = [];
    // Entrenadores de la ruta, colocados junto al camino.
    (TRAINERS[def.id] || []).forEach((tr, i) => {
      const idx = Math.floor(path.length * (0.25 + i * 0.3));
      const [cx, cy] = path[Math.min(path.length - 1, idx)] || [10, 6];
      const spots = [[cx + 2, cy], [cx - 2, cy], [cx + 2, cy + 1], [cx - 2, cy - 1], [cx + 3, cy + 1], [cx - 3, cy - 1]];
      // Junto al camino. La casilla con salida y la dirección a la que mira las
      // pone `fixTrainerSpots` para todos.
      let placed = spots.find(([sx, sy]) => sx !== 9 && sx !== 10 && sy > 1 && sy < h - 2 &&
        sx > 1 && sx < w - 2 && !npcs.some(n => n.x === sx && n.y === sy)) || [cx + 1, cy];
      tiles[placed[1]][placed[0]] = T.ROAD;
      npcs.push({ id: "tr" + i, x: placed[0], y: placed[1], dir: "down", kind: "trainer", name: tr.name, cls: tr.cls, team: tr.team, reward: tr.reward, rival: !!tr.rival, palette: "trainer", flag: "trainer_" + def.id + "_" + i });
    });
    for (const s of SCRIPTED_NPCS[def.id] || []) {
      if (tiles[s.y]?.[s.x] === T.WATER || tiles[s.y]?.[s.x] === T.TREE) tiles[s.y][s.x] = T.ROAD;
      npcs.push({ ...s, kind: "script", dir: "down", palette: s.id.includes("silvano") ? "legend" : "special" });
    }
    // Carteles y objetos en el suelo.
    if (tiles[8][12] !== T.WATER && tiles[8][12] !== T.TREE) {
      tiles[8][12] = T.SIGN;
      npcs.push({ id: "sign_route", x: 12, y: 8, kind: "sign", name: "Cartel", text: `${def.name.toUpperCase()}\nZona de Pokémon salvajes.` });
    }
    const items = [];
    const loot = [["pocion", 0.32], ["superball", 0.62]];
    loot.forEach(([key, frac], i) => {
      const idx = Math.floor(path.length * frac);
      const [cx, cy] = path[Math.min(path.length - 1, idx)] || [10, 8];
      const spot = [[cx + 2, cy], [cx - 2, cy], [cx, cy]].find(([sx, sy]) =>
        sy > 0 && sy < h - 1 && sx > 0 && sx < w - 1 && !npcs.some(n => n.x === sx && n.y === sy) && [T.FLOOR, T.ROAD, T.TALL].includes(tiles[sy][sx]));
      if (spot) items.push({ key, x: spot[0], y: spot[1], flag: `item_${def.id}_${i}` });
    });
    return { id: def.id, name: def.name, kind: "route", w, h, tiles, npcs, warps, music: def.music, zone: def.zone, def, items };
  }

  buildSanctuary(def) {
    const w = 20, h = 16;
    const tiles = this.blank(w, h, T.FLOOR);
    const rng = seeded(def.id);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      if (x < 3 || x > w - 4 || y < 2) tiles[y][x] = T.TREE;
      else if (rng() < 0.18) tiles[y][x] = T.TALL;
    }
    for (let y = 4; y <= 12; y++) for (let x = 7; x <= 12; x++) tiles[y][x] = T.ROAD;
    for (let x = 7; x <= 12; x++) tiles[3][x] = T.STATUE;
    tiles[3][9] = T.ALTAR;
    tiles[h - 1][9] = T.ROAD;
    const warps = def.prev ? [{ x: 9, y: h - 1, to: def.prev, tx: 9, ty: 12, dir: "down", edge: true }] : [];
    const npcs = [];
    for (const s of SCRIPTED_NPCS[def.id] || []) {
      if (tiles[s.y][s.x] !== T.ALTAR) tiles[s.y][s.x] = T.ROAD;
      npcs.push({ ...s, kind: "script", dir: "down", palette: "legend" });
    }
    return { id: def.id, name: def.name, kind: "sanctuary", w, h, tiles, npcs, warps, music: def.music, zone: def.zone, def };
  }

  interior(id) {
    if (this.interiors.has(id)) return this.interiors.get(id);
    const itype = id.split(":")[2];
    // Interiores de Kanto con mapa propio: los tipos de siempre más los
    // edificios con nombre propio (Museo, Casino, Dojo Karate y Silph S.A.).
    if (["centro", "tienda", "gimnasio", "casa", "laboratorio", "liga", "torre", "bici",
      "museo", "casino", "dojo", "silph", "planta"].includes(itype)) {
      const map = buildKantoInterior(id);
      if (map) {
        this.fillKantoInterior(map);
        // La misma regla de entrenadores que en el mapa por nombre (`fr:X`):
        // el jugador entra por aquí, así que tienen que quedar igual.
        this.fixTrainerSpots(map);
        this.interiors.set(id, map);
        return map;
      }
    }
    const [, townId, idx] = id.split(":");
    const town = this.get(townId);
    const b = town.buildings[+idx] || { type: "house" };
    const w = 13, h = 9;
    const tiles = this.blank(w, h, T.CARPET);
    for (let x = 1; x < w - 1; x++) tiles[1][x] = T.WALL;
    for (let y = 1; y < h - 1; y++) { tiles[y][0] = T.WALL; tiles[y][w - 1] = T.WALL; }
    for (let x = 3; x <= 9; x++) tiles[2][x] = T.COUNTER;
    tiles[h - 1][6] = T.DOOR;
    const npcs = [];
    let name = "Casa";
    if (b.type === "center") {
      name = "Centro Pokémon";
      npcs.push({ id: "nurse", x: 6, y: 4, dir: "down", kind: "nurse", name: "Enfermera", lines: ["¡Bienvenido al Centro Pokémon! ¿Quieres que cuidemos de tu equipo?"], palette: "nurse" });
    } else if (b.type === "shop") {
      name = "Tienda Pokémon";
      npcs.push({ id: "clerk", x: 6, y: 4, dir: "down", kind: "clerk", name: "Dependiente", lines: ["¡Hola! ¿Qué te llevas hoy?"], palette: "clerk" });
    } else if (b.type === "gym") {
      const gym = GYMS[b.gym];
      name = "Gimnasio Pokémon";
      npcs.push({ id: "leader", x: 6, y: 4, dir: "down", kind: "leader", name: gym.leader, gym: b.gym, palette: "leader" });
      // La dirección la elige `fixTrainerSpots`, como a todos los entrenadores.
      npcs.push({ id: "gt1", x: 3, y: 6, dir: "down", kind: "trainer", name: "Ayudante", cls: "Entrenador del gimnasio", team: gym.team.slice(0, 1), reward: 300, palette: "trainer", flag: "gymtr_" + b.gym + "_1" });
      npcs.push({ id: "gt2", x: 9, y: 6, dir: "down", kind: "trainer", name: "Ayudante", cls: "Entrenador del gimnasio", team: gym.team.slice(-1), reward: 300, palette: "trainer", flag: "gymtr_" + b.gym + "_2" });
    } else {
      npcs.push({ id: "house_npc", x: 6, y: 4, dir: "down", kind: "npc", name: "Vecino", lines: ["El Team Umbral compra tierras a precio de saldo.\nNadie sabe para qué necesita tanto subsuelo."], palette: "villager" });
    }
    const map = { id, name, kind: "interior", w, h, tiles, npcs, warps: [{ x: 6, y: h - 1, to: townId, tx: b.doorX ?? 6, ty: (b.doorY ?? 6) + 1, dir: "down" }], music: b.type === "gym" ? "gym" : "town", zone: null, interiorOf: townId, b };
    this.fixTrainerSpots(map);
    this.interiors.set(id, map);
    return map;
  }

  // Casillas alcanzables andando desde la entrada con los NPC actuales. Los
  // teletransportes dentro del mismo mapa (placas del gimnasio de Azafrán)
  // cuentan como conexión.
  reachableCells(map) {
    const W = map.w, H = map.h;
    // En los mapas Tiled una casilla es de paso si su tipo está en `WALKABLE`
    // (suelo, arena, camino, hierba); en los del repo el suelo es 0 y todo lo
    // demás es muro, así que se quedan con la prueba de siempre.
    const tiled = Array.isArray(map.tiled?.layers) && map.tiled.layers.length > 0;
    const solid = (x, y) => x < 0 || y < 0 || x >= W || y >= H ||
      (tiled ? !isWalkableTile(map.tiles[y][x]) : map.tiles[y][x] !== 0);
    const taken = (x, y) => map.npcs.some(n => n.x === x && n.y === y && n.kind !== "sign");
    const entry = map.tiled?.entry || { x: Math.floor(W / 2), y: H - 2 };
    let start = null;
    for (let r = 0; r <= 6 && !start; r++) for (let dy = -r; dy <= r && !start; dy++) for (let dx = -r; dx <= r; dx++) {
      const x = entry.x + dx, y = entry.y + dy;
      if (!solid(x, y) && !taken(x, y)) { start = { x, y }; break; }
    }
    const seen = new Set();
    if (!start) return seen;
    const pads = new Map();
    for (const w of map.warps) if (w.to === map.id && w.tx != null) pads.set(w.x + "," + w.y, { x: w.tx, y: w.ty });
    seen.add(start.x + "," + start.y);
    const q = [start];
    while (q.length) {
      const c = q.pop();
      const pad = pads.get(c.x + "," + c.y);
      if (pad && !solid(pad.x, pad.y) && !taken(pad.x, pad.y) && !seen.has(pad.x + "," + pad.y)) {
        seen.add(pad.x + "," + pad.y); q.push(pad);
      }
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const x = c.x + dx, y = c.y + dy, k = x + "," + y;
        if (seen.has(k) || solid(x, y) || taken(x, y)) continue;
        seen.add(k); q.push({ x, y });
      }
    }
    return seen;
  }

  // ¿Siguen siendo alcanzables todas las salidas con los NPC que hay ahora?
  // (los warps sobre casilla sólida se activan desde una vecina).
  warpsReachable(map) {
    const seen = this.reachableCells(map);
    return map.warps.every(w => seen.has(w.x + "," + w.y) ||
      [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => seen.has((w.x + dx) + "," + (w.y + dy))));
  }

  // ¿Se llega a alguna casilla desde la que hablar con el líder? (su propia
  // casilla la ocupa él).
  leaderReachable(map) {
    const seen = this.reachableCells(map);
    const near = (x, y) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => seen.has((x + dx) + "," + (y + dy)));
    return map.npcs.filter(n => n.kind === "leader").every(l => near(l.x, l.y));
  }

  // Recorrido completo: las salidas y —salvo que el líder esté detrás del
  // enigma del gimnasio— también el líder.
  pathsReachable(map) {
    return this.warpsReachable(map) && (map.leaderLocked || this.leaderReachable(map));
  }

  // Equipo de un entrenador de gimnasio. El líder pelea con `gym.team`
  // ([[especie, nivel], ...]); sus entrenadores llevan dos Pokémon distintos del
  // tipo del gimnasio, con el nivel escalonado según su posición (el más flojo
  // junto a la puerta, el más duro junto al líder) y siempre por debajo del
  // Pokémon más flojo del líder, para no desequilibrar el gimnasio.
  gymTrainerTeam(map, gym, ex) {
    const low = Math.min(...gym.team.map(t => t[1]));
    const entry = map.tiled?.entry || { x: Math.floor(map.w / 2), y: map.h - 2 };
    const trainers = (map.tiled?.frNpcs || []).filter(e => e.kind === "trainer");
    const depth = e => Math.abs(e.x - entry.x) + Math.abs(e.y - entry.y);
    const order = trainers.slice().sort((a, b) => depth(a) - depth(b));
    const rank = Math.max(0, order.indexOf(ex));
    const step = order.length > 1 ? rank / (order.length - 1) : 1;
    const level = low - 4 + Math.round(step * 3);
    const pool = gymSpeciesPool(gym.type, 300 + 10 * low, gym.team.map(t => t[0]));
    const bstOf = id => species(id)?.bst || 0;
    const a = pool[(rank * 2) % pool.length];
    // El segundo Pokémon se busca cerca del primero en fuerza, para no juntar
    // un Bulbasaur con un Venusaur (ni al revés) en el mismo equipo.
    let b = a;
    for (let i = 1; i < pool.length; i++) {
      const cand = pool[(pool.indexOf(a) + i) % pool.length];
      if (cand === a || Math.abs(bstOf(cand) - bstOf(a)) > 120) continue;
      b = cand; break;
    }
    const second = Math.min(level + 1, low - 1);
    return b === a ? [[a, level]] : [[a, level], [b, second]];
  }

  // Coloca un NPC secundario del repo en su celda; si esa celda corta un paso o
  // deja una salida inalcanzable, se prueba la más cercana libre.
  addExtraNpc(map, ex) {
    const look = FR_LOOK.find(([re]) => re.test(ex.gfx));
    const [fallbackName, palette, line] = look ? look[1] : ["Vecino", "villager", "Bonito sitio, ¿verdad?"];
    // Nombre y frases del propio object_event del repo cuando los trae.
    const name = ex.name || fallbackName;
    const key = (map.tiled?.pretName || map.id) + "_" + ex.x + "_" + ex.y;
    // El gráfico del decomp manda sobre la clase para elegir el sprite.
    const sprite = spriteForGfx(ex.gfx);
    // Solo un gimnasio usa el equipo generado por tipo como respaldo. Otras salas
    // de la misma ciudad (la Mansión Pokémon, por ejemplo) no son gimnasios.
    const gym = map.interiorType === "gimnasio" ? GYMS[map.interiorOf] : null;
    const aprieta = !!gym || map.interiorType === "dojo";
    // El equipo real del decomp manda (gimnasios, Dojo, Silph, Calle Victoria);
    // el generado por tipo de gimnasio solo queda como respaldo.
    const team = ex.kind === "trainer"
      ? (ex.team?.length ? ex.team : (gym?.team?.length ? this.gymTrainerTeam(map, gym, ex) : null))
      : null;
    const isTrainer = !!team?.length;
    const npc = {
      id: "fr_" + key, name, dir: ex.dir || "down", palette,
      ...(sprite ? { sprite } : {}),
      kind: isTrainer ? "trainer" : "npc",
      // Guiones con menú propio (la mesa de fichas del Casino) y regalos del
      // decomp (las cañas de los Gurús Pesca).
      ...(ex.role ? { role: ex.role } : {}),
      ...(ex.gift ? { gift: ex.gift } : {}),
      lines: ex.text?.length ? ex.text : (ex.post?.length ? ex.post : [line])
    };
    if (isTrainer) {
      npc.cls = ex.cls || "Entrenador"; npc.team = team; npc.reward = ex.reward || 320; npc.flag = "frtr_" + key;
      // Su presentación y su frase tras el combate, tal cual vienen del decomp.
      if (ex.intro?.length) npc.intro = ex.intro;
      if (ex.post?.length) npc.post = ex.post;
    }
    const entry = map.tiled?.entry;
    const okCell = (x, y) => x > 0 && y > 0 && x < map.w - 1 && y < map.h - 1 &&
      isWalkableTile(map.tiles[y][x]) &&
      !map.npcs.some(n => n.x === x && n.y === y) &&
      !map.warps.some(w => w.x === x && w.y === y) &&
      // Las bolas del suelo del repo se cogen al pisarlas: nadie encima.
      !(map.items || []).some(it => it.x === x && it.y === y) &&
      !(entry && entry.x === x && entry.y === y);
    const cands = [[ex.x, ex.y]];
    for (let r = 1; r <= 6; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) === r) cands.push([ex.x + dx, ex.y + dy]);
    }
    for (const [x, y] of cands) {
      if (!okCell(x, y)) continue;
      map.npcs.push({ ...npc, x, y });
      // En un gimnasio se queda en la primera celda desde la que el recorrido
      // sigue siendo completo: el criterio de "paso estrecho" anterior
      // descartaba entrenadores del repo en los laberintos de Azulona y Fucsia.
      // Fuera de un gimnasio no se exige: la Calle Victoria tiene salidas de un
      // solo sentido y ninguna es alcanzable desde la entrada, así que el
      // chequeo dejaba el mapa sin ninguno de sus seis entrenadores.
      if (!aprieta || this.pathsReachable(map)) return;
      map.npcs.pop();
    }
  }

  // Carteles del repositorio (`bg_events` de tipo `sign`): como los de los mapas
  // propios, no tienen cuerpo ni bloquean el paso; se leen de frente. Muchos van
  // sobre el muro, que es donde el arte del repo ya los dibuja.
  addFrSigns(map) {
    // Un cartel no bloquea el paso, pero no debe quedarse encima de un warp:
    // en la casa de Celeste el cartel del agujero del TEAM ROCKET tapaba la
    // salida. Si cae en un warp, se mueve a la casilla libre de al lado.
    const libre = (ax, ay) => ax >= 0 && ay >= 0 && ax < map.w && ay < map.h &&
      isWalkableTile(map.tiles[ay][ax]) &&
      !map.warps.some(w => w.x === ax && w.y === ay) &&
      !map.npcs.some(n => n.x === ax && n.y === ay) &&
      !(map.items || []).some(it => it.x === ax && it.y === ay);
    for (const s of map.tiled?.frSigns || []) {
      let { x, y } = s;
      if (!s.text?.length) continue;
      if (!(x >= 0 && y >= 0 && x < map.w && y < map.h)) continue;
      // El id sale de la casilla original: si el cartel ya se movió, al volver
      // a cargar el mapa se reconoce y no se añade otra vez en otra casilla.
      const id = `sign_${map.id}_${s.x}_${s.y}`;
      if (map.npcs.some(n => n.id === id)) continue;
      if (map.warps.some(w => w.x === x && w.y === y)) {
        const alt = [[0, 1], [-1, 0], [1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]
          .map(([dx, dy]) => ({ x: x + dx, y: y + dy }))
          .find(p => libre(p.x, p.y));
        if (!alt) continue;
        x = alt.x; y = alt.y;
      }
      if (map.npcs.some(n => n.x === x && n.y === y)) continue;
      if ((map.items || []).some(it => it.x === x && it.y === y)) continue;
      map.npcs.push({
        id, kind: "sign", name: "Cartel",
        x, y, dir: "down", pages: s.text, text: s.text[0],
        ...(s.slot ? { slot: s.slot } : {})
      });
    }
  }

  fillKantoInterior(map) {
    // Los personajes del repo llegan sin nombre desde `baseMap`; aquí se vuelven
    // a colocar con su nombre, su paleta y sus frases, así que se quitan los
    // genéricos para no tener a cada uno dos veces en el mismo sitio.
    map.npcs = [];
    this.addFrSigns(map);
    // Flechas que empujan y casillas que frenan (gimnasio de Verde en el repo).
    map.slides = new Map((map.tiled?.frSpins || []).map(([x, y, dir]) => [x + "," + y, dir]));
    map.stops = new Set((map.tiled?.frStops || []).map(([x, y]) => x + "," + y));
    const city = map.interiorOf, type = map.interiorType, w = map.w, h = map.h;
    // Casa del jugador: se reconoce por el mapa del repositorio, no por la
    // puerta de la calle (que puede cambiar de coordenada).
    const casaJugador = (map.tiled?.pretName || map.id) === "PalletTown_PlayersHouse_1F" || map.id === "fr:PalletTown_PlayersHouse_1F";
    const extras = map.tiled?.frNpcs || [];
    const put = (x, y) => nearWalkable(map, x, y);
    const add = (npc, x, y) => { const p = put(x, y); map.npcs.push({ ...npc, x: p.x, y: p.y }); };
    // Sitio del personaje principal en el mapa del repo (object_events): la
    // enfermera tras el mostrador, el dependiente en su mostrador, el líder al
    // fondo del gimnasio y el profesor en su mesa. Se respeta la casilla tal
    // cual venga del decomp aunque no sea suelo liso (alfombra, hierba, camino);
    // solo si está tapada se busca al lado, y nunca se cae al centro de la sala.
    const spot = map.tiled?.frNpc;
    const fixed = spot && !map.warps.some(w => w.x === spot.x && w.y === spot.y) ? spot : null;
    const exact = (x, y) => {
      if (isWalkableTile(map.tiles[y]?.[x])) return { x, y };
      for (let r = 1; r <= 4; r++) {
        for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          if (isWalkableTile(map.tiles[y + dy]?.[x + dx])) return { x: x + dx, y: y + dy };
        }
      }
      return nearWalkable(map, x, y);
    };
    const main = (npc, x, y) => {
      const p = fixed ? exact(fixed.x, fixed.y) : nearWalkable(map, x, y);
      map.npcs.push({ ...npc, x: p.x, y: p.y, dir: fixed?.dir || npc.dir });
    };
    if (type === "centro") main({ id: "nurse", kind: "nurse", name: "Enfermera", dir: "down", lines: ["¡Bienvenido al Centro Pokémon! ¿Quieres que cuidemos de tu equipo?"], palette: "nurse" }, Math.floor(w / 2), 3);
    else if (type === "tienda") main({ id: "clerk", kind: "clerk", name: "Dependiente", dir: "down", lines: ["¡Hola! ¿Qué te llevas hoy?"], palette: "clerk" }, Math.floor(w / 2), 3);
    else if (type === "gimnasio" || type === "torre") {
      const gym = GYMS[city];
      if (gym) {
        main({ id: "leader", kind: "leader", name: gym.leader, gym: city, dir: "down", palette: "leader" }, Math.floor(w / 2), 3);
        // Los entrenadores actuales solo se mantienen si el repo no trae los
        // suyos para este gimnasio.
        if (!extras.some(e => e.kind === "trainer")) {
          add({ id: "gt1", kind: "trainer", name: "Ayudante", cls: "Entrenador del gimnasio", team: gym.team.slice(0, 1), reward: 300, palette: "trainer", flag: "gymtr_" + city + "_1", dir: "right" }, 3, 5);
          add({ id: "gt2", kind: "trainer", name: "Ayudante", cls: "Entrenador del gimnasio", team: gym.team.slice(-1), reward: 300, palette: "trainer", flag: "gymtr_" + city + "_2", dir: "left" }, w - 4, 5);
        }
      } else {
        main({ id: "ghost", kind: "npc", name: "Médium", dir: "down", lines: ["La torre guarda nombres que el viento ya no recuerda."], palette: "villager2" }, Math.floor(w / 2), 4);
      }
    } else if (type === "liga") {
      // Liga del repositorio: cada sala tiene a su miembro del Alto Mando en la
      // casilla de su object_event (sala de Nívea, Marcial, Espectra y Drakon),
      // y Malvo ocupa la del Campeón. Nada de cinco líderes en una plantilla.
      const room = map.tiled?.pretName || "";
      const idx = LEAGUE_ROOMS.indexOf(room);
      if (idx >= 0) {
        const e = E4[idx];
        const spot = extras.find(o => o.gfx === LEAGUE_GFX[idx]) || { x: Math.floor(w / 2), y: 5 };
        const p = exact(spot.x, spot.y);
        map.npcs.push({ id: "e4_" + idx, kind: "league", e4: idx, name: e.name, x: p.x, y: p.y, dir: spot.dir || "down", palette: e.palette });
        map.name = `Alto Mando · ${e.name}`;
      } else if (room === LEAGUE_CHAMPION_ROOM) {
        const spot = extras.find(o => /BLUE/.test(o.gfx)) || { x: Math.floor(w / 2), y: 8 };
        const p = exact(spot.x, spot.y);
        map.npcs.push({ id: "malvo_final", kind: "script", script: "meseta_malvo", name: "Malvo", x: p.x, y: p.y, dir: "down", palette: "villain" });
        map.name = "Sala del Campeón";
      } else if (room === "PokemonLeague_HallOfFame") {
        map.name = "Salón de la Fama";
      } else if (!room) {
        // Plantilla de reserva (sin mapa del repo): se mantiene el acceso clásico.
        add({ id: "liga_guardia", kind: "script", script: "liga_guardia", name: "Guardia de la Liga", dir: "down", palette: "special" }, Math.floor(w / 2), 7);
      }
      // El guardia de la entrada informa de las medallas que faltan; se coloca
      // fuera del pasillo para no cerrar el paso a la primera sala.
      if (idx === 0) {
        add({ id: "liga_guardia", kind: "script", script: "liga_guardia", name: "Guardia de la Liga", dir: "down", palette: "special" }, Math.floor(w / 2) - 2, h - 3);
      }
    } else if (type === "laboratorio" && city === "pallet") {
      // En Rojo Fuego el personaje de esta sala es el profesor (object_event de
      // PROF_OAK, en su mesa del laboratorio): aquí es el Prof. Tejo, que usa su
      // mismo sprite. En Pueblo Paleta tiene guion propio. Los demás
      // laboratorios (Canela) no llevan profesor: su gente es del propio mapa.
      main({ id: "prof_tejo", kind: city === "pallet" ? "script" : "npc", script: city === "pallet" ? "tejo_lab" : undefined, name: "Prof. Tejo", sprite: "prof_oak", dir: "down", lines: ["El Ánima de Kanto late bajo nuestras ciudades. Mi trabajo es escucharla, no romperla."] }, Math.floor(w / 2), 4);
    } else if (city === "pallet" && type === "casa" && casaJugador) {
      // Casa del jugador: la mamá del repo recibe (más abajo pasa a guion) y,
      // mientras no hayas empezado, el profesor espera sentado para presentarse.
      if (!this.flagsRef?.intro_done) add({ id: "tejo_casa", kind: "script", script: "intro", name: "Prof. Tejo", sprite: "prof_oak", dir: "down" }, Math.floor(w / 2) + 3, 4);
    } else if (!extras.length && type !== "planta") {
      // Casa sin personajes en el repo: se mantiene el vecino de siempre. La
      // Central Eléctrica se queda sin vecino: dentro están Zapdos y las bolas
      // de objeto del repositorio.
      add({ id: "house_npc", kind: "npc", name: "Vecino", dir: "down", lines: ["El Team Umbral compra tierras a precio de saldo.\nNadie sabe para qué necesita tanto subsuelo."], palette: "villager" }, Math.floor(w / 2), 4);
    }
    // Gimnasios con enigma (cuestionario de Canela, valla de Carmín): hasta
    // resolverlo no se llega al líder, así que no se exige para colocar al
    // resto de personajes del repo.
    map.leaderLocked = !this.leaderReachable(map);
    // Personajes secundarios del repo (ayudantes, viandantes, entrenadores).
    // En la Liga ya están colocados arriba como rivales del Alto Mando.
    if (type !== "liga") for (const ex of extras) this.addExtraNpc(map, ex);
    // La mamá que trae el repo en la casa del jugador pasa a tener guion propio
    // (y nombre en español) en vez de su frase genérica.
    if (city === "pallet" && type === "casa" && casaJugador) {
      for (const n of map.npcs) if (/^(mom|mamá|mama)$/i.test(n.name || "")) {
        n.name = "Mamá"; n.kind = "script"; n.script = "mama"; n.sprite = "mom";
        n.dir = "down"; // mira al jugador, que empieza delante de ella
        n.lines = []; // el repo la trae con una frase en inglés; manda el guion
      }
    }
    if (type === "bici") map.name = "Tienda de Bicis";
    if (type === "planta") map.name = "Central Eléctrica";
    map.music = type === "gimnasio" ? "gym" : type === "liga" ? "league" : "town";
    // Nunca un NPC encima de una puerta, escalera o ascensor: bloquearía el paso.
    map.npcs = map.npcs.filter(n => !map.warps.some(w => w.x === n.x && w.y === n.y));
    this.installGymPuzzle(map);
  }

  // Enigmas que cierran el paso al líder: el cuestionario de Canela y la valla
  // eléctrica de Carmín. Sus casillas (placas y cubos) son parte del muro, así
  // que no son NPC: se consultan aparte al pulsar el botón de interactuar.
  installGymPuzzle(map) {
    const key = String(map.tiled?.id || map.def?.id || "").replace(/^fr:/, "");
    const puzzle = GYM_PUZZLES[key];
    if (!puzzle) return;
    map.puzzle = puzzle.kind === "quiz"
      ? { ...puzzle, opened: new Set() }
      : { ...puzzle, open: false };
  }

  // Placa del cuestionario o cubo de basura que hay en una casilla.
  puzzleNode(x, y) {
    const p = this.map?.puzzle;
    if (!p) return null;
    return (p.kind === "quiz" ? p.plaques : p.cans).find(n => n.x === x && n.y === y) || null;
  }

  // Abre una puerta o apaga la valla: las casillas del repo pasan a suelo.
  unlockCells(cells) {
    for (const [x, y] of cells) if (this.map.tiles[y]?.[x] !== undefined) this.map.tiles[y][x] = 0;
  }

  // ---------------- Entrada / posición ----------------
  enter(id, fromDir = "south", spawn = null, arriveDir = null) {
    const map = id.startsWith("int:") ? this.interior(id) : this.get(id);
    this.map = map;
    let sx = spawn?.x, sy = spawn?.y;
    if (sx == null) {
      if (map.kind === "interior") { sx = Math.floor(map.w / 2); sy = map.h - 2; }
      else if (KANTO_BY_ID[map.id]) { const sp = spawnFor(map.id); sx = sp.x; sy = sp.y; }
      else if (fromDir === "north") { sx = map.id === "parque_nacional" ? 3 : 9; sy = 2; }
      else { sx = 9; sy = map.kind === "town" ? 14 : map.h - 3; }
    }
    const arrival = spawn?.exact ? this.exactSpawn(map, sx, sy) : this.arrivalSpawn(map, sx, sy, arriveDir);
    const safe = arrival || this.safeSpawn(map, sx, sy);
    this.placePlayer(safe.x, safe.y);
    // Al cruzar una ruta o la puerta de una ciudad, mira hacia el interior del
    // mapa al que acaba de llegar (y al salir de un edificio, hacia la calle).
    if (arriveDir) this.player.dir = arriveDir;
    this.map.visited = true;
    return map;
  }

  // Punto de llegada al mapa. Los enlaces de ruta/ciudad suelen tener el warp
  // en la misma celda de llegada (o a una casilla del borde); para que el
  // cambio de mapa no deje al jugador "encima" del teleport, se busca una celda
  // interior libre, preferentemente en el sentido de la marcha y hacia el
  // centro del mapa. Los interiores de edificio ya traen una celda interior y
  // conservan su posición exacta.
  arrivalSpawn(map, x, y, dir = null) {
    const inBounds = (ax, ay) => ax >= 0 && ay >= 0 && ax < map.w && ay < map.h;
    const canSwim = !!this.canSurf?.();
    const walkable = (ax, ay) => inBounds(ax, ay) &&
      (isWalkableTile(map.tiles[ay][ax]) || (canSwim && map.tiles[ay][ax] === T.WATER));
    const free = (ax, ay) => walkable(ax, ay) && !map.npcs.some(n => n.x === ax && n.y === ay);
    const warpAt = (ax, ay) => map.warps.some(w => w.x === ax && w.y === ay);
    if (!warpAt(x, y) && free(x, y)) return { x, y };

    const cx = (map.w - 1) / 2, cy = (map.h - 1) / 2;
    const centerFrom = (ax, ay) => Math.abs(ax - cx) + Math.abs(ay - cy);
    const anchorCenter = centerFrom(x, y);
    const dv = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[dir] || null;
    let best = null, bestScore = null;
    for (let r = 1; r <= 8; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const ax = x + dx, ay = y + dy;
        if (!free(ax, ay) || warpAt(ax, ay)) continue;
        const inward = centerFrom(ax, ay) < anchorCenter ? 0 : 1;
        const along = dv && dx === dv[0] && dy === dv[1] ? 0 : 1;
        const score = [inward, r, along, centerFrom(ax, ay), Math.abs(dx) + Math.abs(dy)];
        const better = !bestScore || score.some((v, i) => {
          for (let j = 0; j < i; j++) if (score[j] !== bestScore[j]) return false;
          return v < bestScore[i];
        });
        if (better) {
          best = { x: ax, y: ay }; bestScore = score;
        }
      }
      if (best) return best;
    }
    return null;
  }

  // Llegada exacta a una casilla concreta del mismo mapa (placas del gimnasio
  // de Azafrán): se aparece en la propia placa de destino, aunque sea un warp,
  // y si algo la ocupa, en la casilla libre más cercana (nunca a ocho celdas).
  exactSpawn(map, x, y) {
    const inside = (ax, ay) => ax >= 0 && ay >= 0 && ax < map.w && ay < map.h;
    const free = (ax, ay) => inside(ax, ay) && isWalkableTile(map.tiles[ay][ax]) &&
      !map.npcs.some(n => n.x === ax && n.y === ay);
    if (free(x, y)) return { x, y };
    for (let r = 1; r <= 2; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        if (free(x + dx, y + dy)) return { x: x + dx, y: y + dy };
      }
    }
    return null;
  }

  safeSpawn(map, x, y) {
    const ok = (ax, ay) => ax > 0 && ay > 0 && ax < map.w - 1 && ay < map.h - 1 &&
      isWalkableTile(map.tiles[ay][ax]) && !map.npcs.some(n => n.x === ax && n.y === ay);
    if (ok(x, y)) return { x, y };
    for (let r = 1; r <= 10; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
        if (ok(x + dx, y + dy)) return { x: x + dx, y: y + dy };
      }
    }
    for (let yy = 1; yy < map.h - 1; yy++) for (let xx = 1; xx < map.w - 1; xx++) {
      if (ok(xx, yy)) return { x: xx, y: yy };
    }
    return { x: Math.max(1, Math.floor(map.w / 2)), y: Math.max(1, Math.floor(map.h / 2)) };
  }

  placePlayer(x, y) {
    const p = this.player;
    p.x = x; p.y = y; p.tx = x; p.ty = y; p.px = x * TILE; p.py = y * TILE;
    p.moving = false; p.dir = "down"; p.walking = 0;
    // Un warp, un guion o una carga de partida pueden pillar al jugador a mitad
    // del salto de un desnivel: la marca se limpia aquí, o el siguiente paso
    // saldría flotando (el arco se dibuja mientras `hop` siga puesta) y al
    // ritmo del salto en vez del de andar.
    p.hop = 0;
    this.slide = null;
  }

  tileAt(x, y) {
    if (!this.map) return T.TREE;
    if (y < 0 || y >= this.map.h || x < 0 || x >= this.map.w) return T.TREE;
    return this.map.tiles[y][x];
  }
  npcAt(x, y) { return this.map?.npcs.find(n => n.x === x && n.y === y) || null; }
  // Objeto del suelo sin recoger en una casilla. Bloquea el paso (como la bola
  // de Rojo Fuego) hasta que se coge, y entonces la casilla queda libre.
  itemAt(x, y) {
    const it = this.map?.items?.find(i => i.x === x && i.y === y);
    return it && !this.flagsRef?.[it.flag] ? it : null;
  }
  // Árbol cortable que sigue en pie en esa casilla: bloquea como un árbol.
  treeAt(x, y) {
    const t = this.map?.trees?.find(t => t.x === x && t.y === y);
    if (!t) return null;
    const flags = this.getFlags?.() || this.flagsRef || {};
    return flags[t.flag] ? null : t;
  }
  // Zona de buceo en una casilla: mar abierto donde se puede bajar con la MO
  // Buceo (ver `dive.js`).
  diveSpotAt(x, y) {
    return diveSpots(this.map).find(s => s.x === x && s.y === y) || null;
  }
  // Casilla de guion pendiente (los `coord_events` del decomp): al terminar el
  // paso sobre ella se lanza su escena, una sola vez por partida.
  triggerAt(x, y) {
    return this.map?.triggers?.find(t => t.x === x && t.y === y && !this.flagsRef?.[t.flag]) || null;
  }
  // Los warps `edge` ocupan la última casilla del mapa y se activan al chocar
  // contra el borde (su dirección de salida apunta fuera del mapa), no al
  // pisarlos: así las últimas casillas se pueden usar con normalidad.
  warpAt(x, y) {
    return this.map?.warps.find(w => w.x === x && w.y === y && !w.edge &&
      (!w.surf || this.canSurf?.())) || null;
  }
  edgeWarpAt(x, y, dir) {
    return this.map?.warps.find(w => w.edge && w.x === x && w.y === y && w.dir === dir &&
      (!w.surf || this.canSurf?.())) || null;
  }
  blocked(x, y) {
    const t = this.tileAt(x, y);
    // El agua solo se cruza con Surf: `canSurf` lo decide la partida (MO Surf en
    // la mochila y un Pokémon del equipo que sepa el movimiento).
    if (t === T.WATER) return !this.canSurf?.();
    if (!isWalkableTile(t)) return true;
    if (this.itemAt(x, y)) return true;
    if (this.treeAt(x, y)) return true;
    const n = this.npcAt(x, y);
    return !!n && n.kind !== "sign";
  }

  // Desnivel de una casilla (borde de ladrillo, `ledge` en el mapa): es el
  // escalón de Rojo Fuego. No se sube ni se cruza de lado: solo se salta por
  // encima en la dirección que marca la casilla (`d` abajo, `u` arriba, `l`
  // izquierda, `r` derecha) y se aterriza en la casilla de después.
  ledgeAt(x, y) {
    return !!this.ledgeDirAt(x, y);
  }
  // Dirección en la que se salta este desnivel ("up"/"down"/"left"/"right"),
  // o null si la casilla no es un desnivel. Se acepta el "1" antiguo como
  // salto hacia abajo.
  ledgeDirAt(x, y) {
    const l = this.map?.ledge;
    if (!l || y < 0 || y >= this.map.h || x < 0 || x >= this.map.w) return null;
    const c = l[y * this.map.w + x];
    if (!c || c === "0") return null;
    if (c === "1" || c === "d") return "down";
    if (c === "u") return "up";
    if (c === "l") return "left";
    if (c === "r") return "right";
    return null;
  }

  // Dirección que impone la flecha de esa casilla, si la hay.
  slideAt(x, y) { return this.map?.slides?.get(x + "," + y) || null; }
  // Casilla amarilla con cuadraditos: corta el empujón de las flechas.
  stopTileAt(x, y) { return !!this.map?.stops?.has(x + "," + y); }

  // NPC al que se habla: el de la casilla de enfrente o, si esa casilla es un
  // mostrador (sólida) y hay alguien detrás, el de detrás. Así se habla a
  // través del mostrador, como en Rojo Fuego, sin mover a la enfermera ni al
  // dependiente de su sitio.
  npcInFront() {
    const p = this.player;
    const d = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[p.dir];
    const fx = p.x + d[0], fy = p.y + d[1];
    const front = this.npcAt(fx, fy);
    if (front) return front;
    if (!this.blocked(fx, fy)) return null;
    return this.npcAt(fx + d[0], fy + d[1]);
  }

  facingTile() {
    const p = this.player;
    const d = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[p.dir];
    return { x: p.x + d[0], y: p.y + d[1] };
  }

  // Entrenador que ve al jugador: mira en su dirección hasta `range` casillas y
  // se detiene en la primera pared, objeto o persona que haya en medio (nada de
  // ver a través de los muros). Devuelve el entrenador o null.
  spotter(range = 4) {
    const map = this.map, p = this.player;
    if (!map || p.moving) return null;
    const dirs = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
    for (const n of map.npcs) {
      if (n.kind !== "trainer" || n.defeated || n.moving || !n.team?.length) continue;
      // Ya vencido en esta partida: no vuelve a avistar aunque el mapa se
      // reconstruya y el NPC pierda la marca `defeated`. Se consulta por función
      // (`getFlags`) y no solo por `flagsRef`, porque cargar una partida cambia
      // el objeto de banderas y una referencia guardada se quedaba vieja.
      const flags = this.getFlags?.() || this.flagsRef || {};
      if (n.flag && flags[n.flag]) continue;
      const d = dirs[n.dir || "down"];
      if (!d) continue;
      for (let i = 1; i <= range; i++) {
        const x = n.x + d[0] * i, y = n.y + d[1] * i;
        if (x < 0 || y < 0 || x >= map.w || y >= map.h) break;
        if (x === p.x && y === p.y) return n;
        if (this.blocked(x, y)) break;
      }
    }
    return null;
  }

  // ---------------- Actualización ----------------
  update(dt, input) {
    const p = this.player;
    this.time += dt;
    this.updateNpcs(dt);
    if (this.encounterCooldown > 0) this.encounterCooldown -= dt;
    // Tras cruzar una puerta (ver `doWarp`): no se arranca ningún paso hasta
    // que el jugador suelte la dirección. Sin esto, salir del Museo con la
    // flecha pulsada aterrizaba en (21,14) y seguía andando hasta (21,17).
    if (this.warpLock) {
      // Durante el fundido la entrada va muda (`mute`): no se puede saber si el
      // jugador sigue pulsando, así que el bloqueo espera a que vuelva el mando
      // real. Si se soltara aquí, la flecha que venía pulsada seguiría andando
      // al abrirse el mapa y cruzaría la caseta de lado a lado.
      if (!input?.mute) {
        const held = input?.isDown?.("up") || input?.isDown?.("down") ||
          input?.isDown?.("left") || input?.isDown?.("right");
        if (!held) this.warpLock = false;
      }
    }
    // Arrancar el paso antes de interpolar: si se empieza al final del
    // fotograma, cada casilla costaba un fotograma de más y se notaba tirón.
    if (!p.moving && !this.warpLock) {
      const r = this.beginStep(input);
      if (r) return r;
    }
    if (p.moving) {
      // 6 px por fotograma de 16 ms al andar y 9 px con Shift (el trote): el
      // avance es entero para que no tiemble y la pose cambia al llegar a cada
      // casilla, así que correr solo acorta el paso, no la animación.
      const corriendo = !!input?.isDown?.("shift");
      // El salto de un desnivel cruza dos casillas y tiene su propio ritmo: 16
      // fotogramas (unos 0,27 s), lo que duraba el salto en Rojo Fuego. Con el
      // ritmo del trote pasaba volando (0,13 s) y no se veía el arco.
      const speed = p.hop ? 0.125 : corriendo ? 0.28125 : 0.1875; // casillas por fotograma de 16 ms aprox.
      const step = speed * (dt / 16);
      p.walking += dt;
      const dx = p.tx * TILE - p.px, dy = p.ty * TILE - p.py;
      const avance = TILE * step;
      // Si este fotograma basta para llegar, se llega ya: sin fotograma extra
      // de «ajuste» la casilla cuesta justo lo que mide el paso.
      if (Math.max(Math.abs(dx), Math.abs(dy)) <= avance) {
        p.px = p.tx * TILE; p.py = p.ty * TILE; p.x = p.tx; p.y = p.ty;
        p.moving = false;
        p.hop = 0;
        // Casillas amarillas: fin del empujón. Cada flecha que se pisa manda,
        // también a mitad del empujón: si el jugador pasa por otra flecha que
        // apunta a otro lado, la dirección pasa a ser la de esa última flecha,
        // como en Rojo Fuego. La única que se ignora es la que lo devolvería de
        // golpe por donde vino, para que dos flechas enfrentadas no reboten sin
        // fin. Sin flecha nueva, el empujón sigue recto hasta chocar.
        if (this.stopTileAt(p.x, p.y)) this.slide = null;
        else {
          const next = this.slideAt(p.x, p.y);
          const back = { up: "down", down: "up", left: "right", right: "left" };
          if (next && !(this.slide && next === back[this.slide])) {
            this.slide = next;
            p.dir = next;
          }
        }
        return { stepped: true, tile: this.tileAt(p.x, p.y) };
      }
      p.px += Math.sign(dx) * avance;
      p.py += Math.sign(dy) * avance;
      return null;
    }
    return null;
  }

  // Arranca un paso (teclas o empujón de flecha). Devuelve { warp } o { bump }
  // cuando no se puede avanzar.
  beginStep(input) {
    const p = this.player;
    // Empujón de una flecha: se sigue avanzando en su dirección sin tocar las
    // teclas, hasta chocar con una pared (o un NPC) o pisar una casilla
    // amarilla.
    if (this.slide) {
      const sd = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[this.slide];
      const sx = p.x + sd[0], sy = p.y + sd[1];
      if (!this.map || sx < 0 || sy < 0 || sx >= this.map.w || sy >= this.map.h ||
        this.blocked(sx, sy) || this.ledgeAt(sx, sy)) {
        this.slide = null;
        return null;
      }
      p.dir = this.slide;
      p.tx = sx; p.ty = sy; p.moving = true; p.walking = 1;
      return null;
    }
    const dirs = [];
    if (input.isDown("up")) dirs.push("up");
    if (input.isDown("down")) dirs.push("down");
    if (input.isDown("left")) dirs.push("left");
    if (input.isDown("right")) dirs.push("right");
    if (!dirs.length) { p.walking = 0; return null; }
    const dir = dirs[0];
    p.dir = dir;
    const d = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[dir];
    const nx = p.x + d[0], ny = p.y + d[1];
    if (!this.map || nx < 0 || ny < 0 || nx >= this.map.w || ny >= this.map.h) {
      // Chocar contra el borde del mapa: si la casilla del límite es la boca de
      // un enlace, se pasa al mapa siguiente.
      const w = this.edgeWarpAt(p.x, p.y, dir);
      return w ? { warp: w } : { bump: true };
    }
    // Desnivel: de frente (en contra de su dirección) no se pasa; en la
    // dirección del salto se cruza por encima de la casilla y se cae en la de
    // detrás, así que el paso recorre dos casillas de una vez y el sprite
    // dibuja el arco del salto.
    if (this.ledgeAt(nx, ny)) {
      if (this.ledgeDirAt(nx, ny) !== dir) return { bump: true };
      const ax = nx + d[0], ay = ny + d[1];
      if (ax < 0 || ay < 0 || ax >= this.map.w || ay >= this.map.h ||
        this.blocked(ax, ay) || this.ledgeAt(ax, ay)) return { bump: true };
      p.tx = ax; p.ty = ay; p.moving = true; p.walking = 1; p.hop = 1;
      return null;
    }
    if (this.blocked(nx, ny)) {
      const w = this.warpAt(nx, ny);
      return w?.bump ? { bump: true, warp: w } : { bump: true };
    }
    p.tx = nx; p.ty = ny; p.moving = true;
    p.walking = 1;
    return null;
  }

  // Camino más corto entre dos casillas para los guiones (BFS). Devuelve las
  // casillas a pisar sin contar la de salida, o null si no hay paso.
  pathTo(fx, fy, tx, ty, ignoreNpc = null) {
    const m = this.map;
    if (!m) return null;
    const key = (x, y) => x + "," + y;
    const libre = (x, y) => x >= 0 && y >= 0 && x < m.w && y < m.h && !this.blocked(x, y)
      && !m.npcs.some(n => n !== ignoreNpc && n.x === x && n.y === y);
    const prev = new Map([[key(fx, fy), null]]), q = [[fx, fy]];
    let found = fx === tx && fy === ty;
    while (q.length && !found) {
      const [x, y] = q.shift();
      for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
        const nx = x + dx, ny = y + dy, k = key(nx, ny);
        if (prev.has(k)) continue;
        const meta = nx === tx && ny === ty;
        if (meta ? this.blocked(nx, ny) : !libre(nx, ny)) continue;
        prev.set(k, key(x, y));
        if (meta) { found = true; break; }
        q.push([nx, ny]);
      }
    }
    if (!found) return null;
    const out = [];
    for (let cur = key(tx, ty); cur; cur = prev.get(cur)) out.unshift(cur.split(",").map(Number));
    out.shift();
    return out;
  }

  // Interpola a los NPC que un guion ha puesto en marcha (px/py hacia la
  // casilla destino). Mismo paso que la marcha del jugador; el jugador se
  // mueve con la interpolación de update(), así que solo hay un animador.
  updateNpcs(dt) {
    for (const n of this.map?.npcs || []) {
      if (!n.moving) continue;
      if (n.px == null) { n.px = n.x * TILE; n.py = n.y * TILE; }
      const dx = n.tx * TILE - n.px, dy = n.ty * TILE - n.py;
      const avance = TILE * 0.1875 * (dt / 16);
      if (Math.max(Math.abs(dx), Math.abs(dy)) <= avance) {
        n.px = n.tx * TILE; n.py = n.ty * TILE; n.x = n.tx; n.y = n.ty; n.moving = false;
      } else {
        n.px += Math.sign(dx) * avance;
        n.py += Math.sign(dy) * avance;
      }
    }
  }

  finishStep() {
    const p = this.player;
    const w = this.warpAt(p.x, p.y);
    if (w) return { warp: w };
    return null;
  }

  encounter(map = this.map) {
    if (!map?.zone) return null;
    const zone = D.zones[map.zone];
    if (!zone?.encounters?.length) return null;
    let pool = zone.encounters;
    if (zone.pools) {
      const day = Math.floor(Date.now() / 86400000) % 6;
      pool = (zone.pools["pool" + (day + 1)] || []).map(id => zone.encounters.find(e => e.species === id)).filter(Boolean);
      if (!pool.length) pool = zone.encounters;
    }
    const total = pool.reduce((a, e) => a + (e.weight || 1), 0);
    let roll = Math.random() * total;
    let entry = pool[0];
    for (const e of pool) { roll -= (e.weight || 1); if (roll <= 0) { entry = e; break; } }
    const level = randInt(entry.min, entry.max);
    const poke = createPokemon(entry.species, level, { original: false });
    return { poke, zone: zone.name };
  }

  // Encuentro salvaje al nadar: toda la tabla de agua de la zona, sin caña,
  // porque nadando no se elige qué pica. Es el mismo mar que el de la pesca.
  waterEncounter(map = this.map) {
    const zone = D.zones[map?.zone];
    const pool = zone?.fish || [];
    if (!pool.length) return null;
    const entry = rollWeighted(pool);
    const poke = createPokemon(entry.species, randInt(entry.min, entry.max), { original: false });
    return { poke, zone: zone.name };
  }

  // Pesca: tira de la tabla de agua de la zona según la caña. La vieja solo
  // saca las especies comunes, la buena las medias y la supercaña las raras.
  fishEncounter(rod = "vieja", map = this.map) {
    const zone = D.zones[map?.zone];
    const all = zone?.fish || [];
    // Una caña mejor sigue sacando lo de las peores: si su tabla está vacía,
    // baja a la siguiente (super -> buena -> vieja).
    const order = { vieja: ["vieja"], buena: ["buena", "vieja"], super: ["super", "buena", "vieja"] };
    let pool = [];
    for (const r of order[rod] || [rod]) {
      pool = all.filter(e => e.rod === r);
      if (pool.length) break;
    }
    if (!pool.length) return null;
    const entry = rollWeighted(pool);
    const poke = createPokemon(entry.species, randInt(entry.min, entry.max), { original: false });
    return { poke, zone: zone.name };
  }

  // ---------------- Dibujo ----------------
  draw(ctx, W, H, time) {
    const map = this.map;
    if (!map) return;
    const cam = this.camera(W, H);
    if (map.tiled) {
      drawKantoMap(ctx, map, cam, W, H);
      const actors = [...map.npcs.filter(n => n.kind !== "sign").map(n => ({ ...n, isNpc: true })), { ...this.player, isNpc: false }];
      const x0 = Math.max(0, Math.floor(cam.x / TILE) - 1), x1 = Math.min(map.w - 1, Math.ceil((cam.x + W) / TILE) + 1);
      const y0 = Math.max(0, Math.floor(cam.y / TILE) - 1), y1 = Math.min(map.h - 1, Math.ceil((cam.y + H) / TILE) + 1);
      // Los objetos del suelo se dibujan en coordenadas del mundo, dentro del
      // mismo desplazamiento de cámara que los personajes: si no, la bola y el
      // fósil se quedaban clavados en la pantalla y parecían flotar sobre él.
      ctx.save(); ctx.translate(-Math.round(cam.x), -Math.round(cam.y));
      ctx.imageSmoothingEnabled = false;
      for (const s of diveSpots(map)) this.drawDiveMark(ctx, s.x, s.y, false, time);
      const flags = this.getFlags?.() || this.flagsRef || {};
      for (const it of map.items || []) {
        // Cogido: el objeto desaparece del mapa, no solo su colisión.
        if (flags[it.flag]) continue;
        const bob = Math.sin(time / 380 + it.x) * 2;
        drawItemSprite(ctx, it.sprite, it.x * TILE + 16, it.y * TILE + 30 + bob);
      }
      // Capa de suelo y capa alta ordenadas por la altura de los pies: si el
      // personaje camina por detrás de un tejado, árbol o muro, el objeto se
      // dibuja después y lo tapa; si está delante, el personaje queda encima.
      const layer = [];
      for (const a of actors) {
        layer.push({
          depth: (a.py ?? a.y * TILE) + TILE, tie: 0,
          draw: () => a.isNpc ? this.drawNpc(ctx, a, time) : this.drawPlayer(ctx, time)
        });
      }
      for (const tr of map.trees || []) {
        if (flags[tr.flag]) continue;
        layer.push({
          depth: (tr.y + 1) * TILE, tie: 1,
          draw: () => drawCutTree(ctx, tr.x * TILE + 16, tr.y * TILE + 30)
        });
      }
      for (const c of kantoOverlayCells(map, x0, x1, y0, y1)) {
        layer.push({
          depth: (c.y + 1) * TILE, tie: 1,
          draw: () => drawKantoOverlayCell(ctx, map, c.x, c.y)
        });
      }
      layer.sort((a, b) => a.depth - b.depth || a.tie - b.tie);
      for (const l of layer) l.draw();
      ctx.restore();
      this.drawMapName(ctx, W, map);
      return;
    }
    ctx.save();
    ctx.translate(-Math.round(cam.x), -Math.round(cam.y));
    const x0 = Math.max(0, Math.floor(cam.x / TILE) - 1), x1 = Math.min(map.w - 1, Math.ceil((cam.x + W) / TILE) + 1);
    const y0 = Math.max(0, Math.floor(cam.y / TILE) - 1), y1 = Math.min(map.h - 1, Math.ceil((cam.y + H) / TILE) + 1);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.drawTile(ctx, map, x, y, time);
    if (map.kind === "dive" && map.ascent) this.drawDiveMark(ctx, map.ascent.x, map.ascent.y, true, time);
    const flags = this.getFlags?.() || this.flagsRef || {};
    for (const it of map.items || []) {
      if (flags[it.flag]) continue;
      const bob = Math.sin(time / 380 + it.x) * 2;
      drawItemSprite(ctx, it.sprite, it.x * TILE + 16, it.y * TILE + 30 + bob);
    }
    for (const tr of map.trees || []) {
      if (flags[tr.flag]) continue;
      drawCutTree(ctx, tr.x * TILE + 16, tr.y * TILE + 30);
    }
    const actors = [...map.npcs.filter(n => n.kind !== "sign").map(n => ({ ...n, isNpc: true })), { ...this.player, isNpc: false }];
    actors.sort((a, b) => (a.py ?? a.y * TILE) - (b.py ?? b.y * TILE));
    for (const a of actors) {
      if (a.isNpc) this.drawNpc(ctx, a, time);
      else this.drawPlayer(ctx, time);
    }
    // Hierba delante del jugador para dar profundidad.
    this.drawGrassOverlay(ctx, map, x0, x1, y0, y1);
    ctx.restore();
    this.drawMapName(ctx, W, map);
  }

  camera(W, H) {
    const map = this.map, p = this.player;
    const cw = map.w * TILE, ch = map.h * TILE;
    const cx = cw <= W ? (cw - W) / 2 : clamp(p.px + TILE / 2 - W / 2, 0, cw - W);
    const cy = ch <= H ? (ch - H) / 2 : clamp(p.py + TILE / 2 - H / 2, 0, ch - H);
    return { x: cx, y: cy };
  }

  drawTile(ctx, map, x, y, time) {
    const t = map.tiles[y][x];
    const sx = x * TILE, sy = y * TILE;
    const seedN = (x * 73856093) ^ (y * 19349663);
    const rnd = ((seedN >>> 0) % 1000) / 1000;
    const cave = map.kind === "route" && (map.def?.kind === "cave" || map.id === "central_electrica");
    // Base.
    if (map.kind === "interior") {
      ctx.fillStyle = t === T.WALL ? "#1c2b24" : (x + y) % 2 ? "#243b2e" : "#22382c";
      ctx.fillRect(sx, sy, TILE, TILE);
      if (t === T.CARPET) { ctx.fillStyle = "#2f5240"; ctx.fillRect(sx + 2, sy + 2, TILE - 4, TILE - 4); }
      if (t === T.COUNTER) { ctx.fillStyle = "#3d6b52"; ctx.fillRect(sx, sy + 4, TILE, TILE - 10); ctx.fillStyle = "#8ff0b4"; ctx.fillRect(sx, sy + 3, TILE, 3); }
      if (t === T.WALL) { ctx.fillStyle = "#101c16"; ctx.fillRect(sx, sy, TILE, 8); }
      if (t === T.DOOR) { ctx.fillStyle = "#3a2a1c"; ctx.fillRect(sx + 4, sy, TILE - 8, TILE); }
      return;
    }
    if (cave) {
      ctx.fillStyle = rnd < 0.5 ? "#2a2622" : "#332d28";
      ctx.fillRect(sx, sy, TILE, TILE);
      ctx.fillStyle = "#1c1917";
      if (rnd < 0.3) { ctx.beginPath(); ctx.arc(sx + 10 + rnd * 10, sy + 12 + rnd * 8, 3, 0, 7); ctx.fill(); }
    } else {
      ctx.fillStyle = (x + y) % 2 === 0 ? "#2f6b41" : "#2d6740";
      ctx.fillRect(sx, sy, TILE, TILE);
    }
    if (t === T.TALL) {
      ctx.fillStyle = cave ? "#3d4a2f" : "#3f8a4a";
      ctx.fillRect(sx, sy, TILE, TILE);
      ctx.fillStyle = cave ? "#6d7a44" : "#63b567";
      for (let i = 0; i < 5; i++) {
        const bx = sx + 4 + ((rnd * 20 + i * 5) % 22);
        const by = sy + 20 + ((i * 7) % 8);
        ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + 3, by - 12); ctx.lineTo(bx + 6, by); ctx.closePath(); ctx.fill();
      }
    } else if (t === T.TREE) {
      ctx.fillStyle = "#1f4d32";
      ctx.fillRect(sx, sy, TILE, TILE);
      ctx.fillStyle = "#4a2f1c";
      ctx.fillRect(sx + 13, sy + 20, 6, 10);
      ctx.fillStyle = "#2e7d4f";
      ctx.beginPath(); ctx.arc(sx + 16, sy + 14, 13, 0, 7); ctx.fill();
      ctx.fillStyle = "#3f9c62";
      ctx.beginPath(); ctx.arc(sx + 11, sy + 10, 8, 0, 7); ctx.fill();
    } else if (t === T.WATER) {
      const wave = Math.sin(time / 320 + x + y) * 3;
      ctx.fillStyle = "#1f5f8a"; ctx.fillRect(sx, sy, TILE, TILE);
      ctx.fillStyle = "#2d7fae"; ctx.fillRect(sx, sy + 6 + wave, TILE, 5);
      ctx.fillStyle = "#59b6d9"; ctx.fillRect(sx + 6, sy + 18 - wave, 12, 3);
    } else if (t === T.SAND) {
      ctx.fillStyle = "#c9b47a"; ctx.fillRect(sx, sy, TILE, TILE);
      ctx.fillStyle = "#b9a268"; ctx.fillRect(sx + 6, sy + 8, 4, 3);
    } else if (t === T.ROAD) {
      ctx.fillStyle = cave ? "#4a433c" : "#8f7d55";
      ctx.fillRect(sx, sy, TILE, TILE);
      ctx.fillStyle = cave ? "#57504a" : "#9c8a61";
      if (rnd < 0.5) ctx.fillRect(sx + 6, sy + 10, 12, 6);
    } else if (t === T.BUILD) {
      ctx.fillStyle = "#6b3f33"; ctx.fillRect(sx, sy, TILE, TILE);
      ctx.fillStyle = "#8c5140"; ctx.fillRect(sx, sy, TILE, 10);
      ctx.fillStyle = "#3b241e"; ctx.fillRect(sx + 4, sy + 14, 8, 10);
    } else if (t === T.DOOR) {
      ctx.fillStyle = "#8f7d55"; ctx.fillRect(sx, sy, TILE, TILE);
      ctx.fillStyle = "#3a2a1c"; ctx.fillRect(sx + 3, sy, TILE - 6, TILE);
      ctx.fillStyle = "#f7d060"; ctx.fillRect(sx + 22, sy + 16, 3, 3);
    } else if (t === T.SIGN) {
      ctx.fillStyle = (x + y) % 2 ? "#2f6b41" : "#2d6740"; ctx.fillRect(sx, sy, TILE, TILE);
      ctx.fillStyle = "#5a3f24"; ctx.fillRect(sx + 14, sy + 14, 4, 16);
      ctx.fillStyle = "#d8c08a"; ctx.fillRect(sx + 4, sy + 4, 24, 14);
      ctx.fillStyle = "#3a2a1c"; ctx.fillRect(sx + 7, sy + 8, 18, 2); ctx.fillRect(sx + 7, sy + 12, 12, 2);
    } else if (t === T.ROCK) {
      ctx.fillStyle = "#4a413a"; ctx.fillRect(sx, sy, TILE, TILE);
      ctx.fillStyle = "#5f554b"; ctx.beginPath(); ctx.arc(sx + 16, sy + 18, 12, 0, 7); ctx.fill();
      ctx.fillStyle = "#766a5d"; ctx.beginPath(); ctx.arc(sx + 12, sy + 14, 5, 0, 7); ctx.fill();
    } else if (t === T.WALL) {
      ctx.fillStyle = "#1b2b22"; ctx.fillRect(sx, sy, TILE, TILE);
    } else if (t === T.STATUE) {
      ctx.fillStyle = "#2f6b41"; ctx.fillRect(sx, sy, TILE, TILE);
      ctx.fillStyle = "#8b8f7a"; ctx.fillRect(sx + 8, sy + 4, 16, 26);
      ctx.fillStyle = "#c9cfae"; ctx.beginPath(); ctx.arc(sx + 16, sy + 10, 6, 0, 7); ctx.fill();
    } else if (t === T.ALTAR) {
      ctx.fillStyle = "#2f6b41"; ctx.fillRect(sx, sy, TILE, TILE);
      ctx.fillStyle = "#3f7a55"; ctx.fillRect(sx + 2, sy + 6, 28, 24);
      ctx.fillStyle = "#8ff0b4"; ctx.beginPath(); ctx.arc(sx + 16, sy + 16, 7, 0, 7); ctx.fill();
      ctx.globalAlpha = 0.4 + Math.sin(time / 300) * 0.2;
      ctx.fillStyle = "#fff6c8"; ctx.beginPath(); ctx.arc(sx + 16, sy + 16, 11, 0, 7); ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  // Señal de una zona de buceo (un aro con una flecha en el agua) y del punto
  // de subida del fondo marino (la misma flecha, al revés).
  drawDiveMark(ctx, x, y, up, time) {
    const sx = x * TILE + TILE / 2, sy = y * TILE + TILE / 2;
    const alpha = 0.55 + Math.sin(time / 300) * 0.25;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = "#bff0ff"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(sx, sy, 11, 0, 7); ctx.stroke();
    ctx.globalAlpha = Math.min(1, alpha + 0.3);
    ctx.fillStyle = "#eafcff";
    const s = up ? -1 : 1;
    ctx.beginPath();
    ctx.moveTo(sx, sy + 8 * s); ctx.lineTo(sx + 7, sy - 2 * s); ctx.lineTo(sx + 3, sy - 2 * s);
    ctx.lineTo(sx + 3, sy - 8 * s); ctx.lineTo(sx - 3, sy - 8 * s); ctx.lineTo(sx - 3, sy - 2 * s);
    ctx.lineTo(sx - 7, sy - 2 * s); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  drawGrassOverlay(ctx, map, x0, x1, y0, y1) {
    const p = this.player;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (map.tiles[y][x] !== T.TALL) continue;
      if (y * TILE < p.py) continue;
      const sx = x * TILE, sy = y * TILE;
      ctx.fillStyle = "#3f8a4a";
      ctx.fillRect(sx, sy + 20, TILE, 6);
      ctx.fillStyle = "#63b567";
      for (let i = 0; i < 3; i++) { const bx = sx + 6 + i * 9; ctx.beginPath(); ctx.moveTo(bx, sy + 26); ctx.lineTo(bx + 3, sy + 12); ctx.lineTo(bx + 6, sy + 26); ctx.fill(); }
    }
  }

  // ¿El jugador va sobre el agua? Se mira la casilla de destino mientras anda,
  // así la tabla desaparece en cuanto empieza el paso a tierra.
  surfingAt() {
    const p = this.player;
    const t = this.tileAt(p.moving ? p.tx : p.x, p.moving ? p.ty : p.y);
    return t === T.WATER;
  }

  // Tabla de surf y espuma: la señal de que se va sobre el agua. La tabla va a
  // los pies y se mece un poco; a los lados salen dos ondas mientras se anda.
  drawSurf(ctx, cx, bottom, time, moving) {
    const bob = Math.sin(time / 220) * 1.5;
    ctx.save();
    // Espuma y estela bajo la tabla.
    ctx.fillStyle = "#dff6ff";
    ctx.beginPath(); ctx.ellipse(cx, bottom + 2, 16, 5, 0, 0, 7); ctx.fill();
    ctx.fillStyle = "#7fd3ef";
    ctx.beginPath(); ctx.ellipse(cx, bottom, 13, 4, 0, 0, 7); ctx.fill();
    // Tabla: bordes oscuros y la tabla clara encima.
    ctx.fillStyle = "#8a5a1e";
    ctx.beginPath(); ctx.ellipse(cx, bottom - 3 + bob, 14, 4.5, 0, 0, 7); ctx.fill();
    ctx.fillStyle = "#f2c14e";
    ctx.beginPath(); ctx.ellipse(cx, bottom - 4 + bob, 13, 3.5, 0, 0, 7); ctx.fill();
    ctx.fillStyle = "#fff3c4";
    ctx.fillRect(cx - 6, bottom - 6 + bob, 12, 2);
    // Ondas de los lados: se abren al avanzar.
    const t = moving ? Math.sin(time / 120) * 3 : 0;
    ctx.strokeStyle = "#eafcff"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx - 15 - t, bottom - 2, 5, 0.25, Math.PI - 0.25); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx + 15 + t, bottom - 2, 5, 0.25, Math.PI - 0.25); ctx.stroke();
    ctx.restore();
  }

  drawPlayer(ctx, time) {
    const p = this.player;
    // Sin rebote vertical: la hoja ya trae sus dos poses de paso y el balanceo
    // (sin(p.walking / 60) * 2) hacía que el personaje pareciera ir saltando.
    // La pose cambia al llegar a cada casilla, una por paso, y se dibuja en
    // píxeles enteros para que el sprite no tiemble al avanzar.
    const frame = p.moving ? (p.x + p.y) % 2 : 0;
    // Salto de desnivel: el sprite sube y baja en arco mientras cruza las dos
    // casillas (la de la línea y la de aterrizaje).
    let hop = 0;
    if (p.hop && p.moving) {
      const falta = Math.abs(p.tx * TILE - p.px) + Math.abs(p.ty * TILE - p.py);
      hop = -Math.sin(Math.PI * (1 - Math.min(1, falta / (2 * TILE)))) * 16;
    }
    const cx = Math.round(p.px) + 16, bottom = Math.round(p.py + hop) + 32;
    // Sobre el agua, la tabla se dibuja bajo el sprite y el sprite sube un poco:
    // se ve que va surfeando y no caminando por el agua.
    const surf = this.surfingAt();
    const lift = surf ? 8 : 0;
    if (surf) this.drawSurf(ctx, cx, bottom, time, p.moving);
    if (drawCharacterSprite(ctx, "red", cx, bottom - lift, p.dir, p.moving, frame)) return;
    drawTrainer(ctx, cx, bottom - 8 - lift, p.dir, p.style, frame);
  }

  drawNpc(ctx, n, time) {
    const bob = n.kind === "script" && (n.id.includes("silvano") || n.id === "altar") ? Math.sin(time / 400) * 2 : 0;
    const alert = n.alert ? time - n.alert : -1;
    // Los NPC pueden llevar píxeles propios (px/py) mientras caminan en un
    // guion; si no, se dibujan en su casilla.
    const px = n.px ?? n.x * TILE, py = n.py ?? n.y * TILE;
    if (n.id.includes("silvano")) drawSilvano(ctx, px + 16, py + 26 + bob, time);
    else {
      const key = characterFor(n);
      const moving = !!n.moving;
      const frame = moving ? (n.x + n.y) % 2 : 0;
      const drawn = key && drawCharacterSprite(ctx, key, px + 16, py + 32 + bob, n.dir || "down", moving, frame);
      if (!drawn) drawTrainer(ctx, px + 16, py + 26 + bob, n.dir || "down", n.palette || "villager", frame);
    }
    // Entrenador que acaba de verte: el «!» que sale sobre su cabeza.
    if (alert >= 0 && alert < 700) {
      const k = Math.min(1, alert / 120);
      const bx = px + 16, by = py + 12 - 8 * k;
      ctx.save();
      ctx.fillStyle = "#08120dee";
      ctx.strokeStyle = "#f7d060";
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(bx - 7, by - 18, 14, 18, 5); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#f7d060";
      ctx.font = "bold 13px ui-monospace, monospace";
      ctx.textAlign = "center";
      ctx.fillText("!", bx, by - 4);
      ctx.textAlign = "left";
      ctx.restore();
    }
  }

  drawMapName(ctx, W, map) {
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = "#08120dcc";
    ctx.fillRect(8, 8, Math.min(220, ctx.measureText(map.name).width + 60), 24);
    ctx.fillStyle = "#bfe8ce";
    ctx.font = "bold 12px ui-sans-serif, system-ui";
    ctx.fillText(map.name, 18, 24);
    ctx.restore();
  }
}

// ---------------- Sprites procedurales ----------------
const PALETTES = {
  hero: { skin: "#f0c8a0", shirt: "#3fbf72", pants: "#24425c", cap: "#e04b4b" },
  heroine: { skin: "#f5cfae", shirt: "#f07aa0", pants: "#2b3a55", cap: "#f7d060" },
  villager: { skin: "#e8bd94", shirt: "#7a8fa8", pants: "#3a3a44", cap: "#6b4a2f" },
  villager2: { skin: "#d9a97c", shirt: "#c98fb0", pants: "#4a3a2a", cap: "#3b6b4a" },
  kid: { skin: "#f2cba6", shirt: "#f7d060", pants: "#3f5a7a", cap: "#4b8fe0" },
  trainer: { skin: "#eec39a", shirt: "#d8d8d8", pants: "#37406b", cap: "#c0392b" },
  special: { skin: "#e8c7a0", shirt: "#2e6f5e", pants: "#1f3329", cap: "#8ff0b4" },
  villain: { skin: "#d8b294", shirt: "#3b2b4a", pants: "#241a2e", cap: "#7a2f8a" },
  legend: { skin: "#e8f3d8", shirt: "#2f6b41", pants: "#1d3b2a", cap: "#f7d060" },
  nurse: { skin: "#f4d3b4", shirt: "#f7f7f7", pants: "#e88ba8", cap: "#f7f7f7" },
  clerk: { skin: "#ecc7a2", shirt: "#3f7fc0", pants: "#2a3a55", cap: "#28527a" },
  leader: { skin: "#e8bc94", shirt: "#c9a227", pants: "#3b2a1c", cap: "#f7d060" }
};

export function drawTrainer(ctx, cx, cy, dir, palName = "hero", frame = 0) {
  const pal = PALETTES[palName] || PALETTES.hero;
  const s = 1;
  const legOffset = frame === 1 ? 2 : 0;
  ctx.save();
  ctx.translate(cx, cy);
  // Sombra.
  ctx.fillStyle = "#00000033";
  ctx.beginPath(); ctx.ellipse(0, 2, 10, 4, 0, 0, 7); ctx.fill();
  // Piernas.
  ctx.fillStyle = pal.pants;
  ctx.fillRect(-7, -10 + legOffset, 6, 11 - legOffset);
  ctx.fillRect(1, -10 - legOffset, 6, 11 + legOffset);
  // Cuerpo.
  ctx.fillStyle = pal.shirt;
  ctx.fillRect(-9, -24, 18, 15);
  ctx.fillStyle = "#00000022";
  ctx.fillRect(-9, -12, 18, 3);
  // Brazos.
  ctx.fillStyle = pal.skin;
  if (dir !== "up") { ctx.fillRect(-11, -21, 3, 9); ctx.fillRect(8, -21, 3, 9); }
  // Cabeza.
  ctx.fillStyle = pal.skin;
  ctx.beginPath(); ctx.arc(0, -29, 8, 0, 7); ctx.fill();
  // Pelo / gorra.
  ctx.fillStyle = pal.cap;
  ctx.beginPath(); ctx.arc(0, -31, 8, Math.PI, 0); ctx.fill();
  ctx.fillRect(-8, -32, 16, 3);
  if (dir === "down") { ctx.fillRect(-8, -33, 16, 2); }
  // Ojos.
  if (dir === "down") {
    ctx.fillStyle = "#1a1a1a";
    ctx.fillRect(-4, -29, 2, 3); ctx.fillRect(2, -29, 2, 3);
  } else if (dir === "left") {
    ctx.fillStyle = "#1a1a1a"; ctx.fillRect(-5, -29, 2, 3);
  } else if (dir === "right") {
    ctx.fillStyle = "#1a1a1a"; ctx.fillRect(3, -29, 2, 3);
  }
  ctx.restore();
}

export function drawSilvano(ctx, cx, cy, time) {
  ctx.save();
  ctx.translate(cx, cy);
  // Aura dorada-verde procedural.
  const r = 20 + Math.sin(time / 300) * 3;
  const g = ctx.createRadialGradient(0, -12, 4, 0, -12, r);
  g.addColorStop(0, "rgba(255,246,200,.85)");
  g.addColorStop(0.45, "rgba(143,240,180,.35)");
  g.addColorStop(1, "rgba(143,240,180,0)");
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(0, -12, r, 0, 7); ctx.fill();
  // Cuerpo de Skiddo.
  ctx.fillStyle = "#8fd6a6";
  ctx.beginPath(); ctx.ellipse(0, -12, 15, 11, 0, 0, 7); ctx.fill();
  // Patas.
  ctx.fillStyle = "#5c8f6b";
  ctx.fillRect(-9, -4, 3, 8); ctx.fillRect(-3, -4, 3, 8); ctx.fillRect(4, -4, 3, 8); ctx.fillRect(9, -4, 3, 8);
  // Cabeza y cuernos dorados.
  ctx.fillStyle = "#d7f0c4";
  ctx.beginPath(); ctx.arc(0, -22, 8, 0, 7); ctx.fill();
  ctx.strokeStyle = "#f7d060"; ctx.lineWidth = 3; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(-5, -28); ctx.quadraticCurveTo(-13, -36, -9, -42); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(5, -28); ctx.quadraticCurveTo(13, -36, 9, -42); ctx.stroke();
  // Hoja en la frente.
  ctx.fillStyle = "#2f9a5c";
  ctx.beginPath(); ctx.ellipse(0, -27, 3, 5, 0.3, 0, 7); ctx.fill();
  // Ojos.
  ctx.fillStyle = "#1f4d32";
  ctx.beginPath(); ctx.arc(-4, -22, 1.8, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(4, -22, 1.8, 0, 7); ctx.fill();
  ctx.restore();
}

// Sprites de campo de los objetos del suelo (bola de objeto y fósil), sacados
// del repositorio con tools/import-field-sprites.mjs. Se cachean como los
// personajes y, mientras no han cargado, se dibuja la bola procedural.
const ITEM_IMGS = new Map();
function itemImage(key) {
  if (!ITEM_IMGS.has(key)) {
    const img = new Image();
    img.src = `assets/items/${key}.png`;
    ITEM_IMGS.set(key, img);
  }
  return ITEM_IMGS.get(key);
}

// Dibuja el objeto del suelo con el pie en (cx, bottomY).
// Árbol cortable: el mismo dibujo que los árboles del mapa, algo más pequeño.
function drawCutTree(ctx, cx, bottomY) {
  const sx = cx - 16, sy = bottomY - 32;
  ctx.fillStyle = "#4a2f1c";
  ctx.fillRect(sx + 13, sy + 20, 6, 12);
  ctx.fillStyle = "#1f4d32";
  ctx.beginPath(); ctx.arc(sx + 16, sy + 14, 13, 0, 7); ctx.fill();
  ctx.fillStyle = "#2e7d4f";
  ctx.beginPath(); ctx.arc(sx + 13, sy + 10, 9, 0, 7); ctx.fill();
  ctx.fillStyle = "#3f9c62";
  ctx.beginPath(); ctx.arc(sx + 20, sy + 12, 6, 0, 7); ctx.fill();
}

export function drawItemSprite(ctx, key, cx, bottomY) {
  const img = key ? itemImage(key) : null;
  if (img && img.complete && img.naturalWidth) {
    const w = img.naturalWidth, h = img.naturalHeight;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, Math.round(cx - w / 2), Math.round(bottomY - h), w, h);
    ctx.restore();
    return;
  }
  drawBall(ctx, cx, bottomY - 14);
}

export function drawBall(ctx, cx, cy) {
  ctx.save();
  ctx.fillStyle = "#e04b4b";
  ctx.beginPath(); ctx.arc(cx, cy, 7, Math.PI, 0); ctx.fill();
  ctx.fillStyle = "#f7f7f7";
  ctx.beginPath(); ctx.arc(cx, cy, 7, 0, Math.PI); ctx.fill();
  ctx.strokeStyle = "#1a1a1a"; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(cx - 7, cy); ctx.lineTo(cx + 7, cy); ctx.stroke();
  ctx.fillStyle = "#1a1a1a"; ctx.beginPath(); ctx.arc(cx, cy, 2.4, 0, 7); ctx.fill();
  ctx.restore();
}
