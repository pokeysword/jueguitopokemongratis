// Cargador y dibujo de los mapas Tiled de Kanto (repo + mapas propios).
import { KANTO_MAPS, FIRERED_DOORS } from "../../data/kanto/maps.js";
import { image } from "../core/images.js";
import { LINKS, DOOR_TYPES, SPECIAL_WARPS } from "./kanto-links.js";

export const TILE = 32;
const FLOOR = 0, TALL = 1, TREE = 2, WATER = 3;

export const KANTO_BY_ID = Object.fromEntries(KANTO_MAPS.map(m => [m.id, m]));
export const KANTO_TOWNS = KANTO_MAPS.filter(m => m.kind === "town").map(m => m.id);

export function preloadKanto() {
  for (const m of KANTO_MAPS) for (const ts of m.tilesets) image(ts.image);
}

function tilesOf(def) {
  const tiles = [];
  // Casillas del agua: se cruzan solo surfeando (ver `World.surfing`).
  const water = def.layers?.find(l => l.name === "Water")?.data || null;
  for (let y = 0; y < def.h; y++) {
    const row = [];
    for (let x = 0; x < def.w; x++) {
      const i = y * def.w + x;
      // El agua se marca antes que la colisión: en el decomp ya es sólida,
      // pero con Surf se puede cruzar (`blocked` en world.js).
      if (water && water[i] > 0) row.push(WATER);
      else if (def.solid[i] === "1") row.push(TREE);
      else row.push(def.grass[i] === "1" ? TALL : FLOOR);
    }
    tiles.push(row);
  }
  return tiles;
}

const MUSIC = { town: "town", route: "route", cave: "cave", interior: "town", sanctuary: "legendary" };
const WALK_TILE = new Set([0, 1, 4, 6, 9, 11]);

// Celda transitable de la calle principal más cercana a una puerta. Evita que
// una salida de interior caiga dentro de un jardín cerrado por vallas.
function townSpawnNear(city, x, y) {
  const def = KANTO_BY_ID[city];
  if (!def) return { x, y };
  const w = def.w, h = def.h, tiles = tilesOf(def);
  const comp = new Int32Array(w * h).fill(-1);
  const sizes = [];
  let n = 0;
  for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
    const i = yy * w + xx;
    if (comp[i] >= 0 || !WALK_TILE.has(tiles[yy][xx])) continue;
    const stack = [i]; comp[i] = n;
    let size = 0;
    while (stack.length) {
      const c = stack.pop(); size++;
      const cx = c % w, cy = Math.floor(c / w);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (comp[j] >= 0 || !WALK_TILE.has(tiles[ny][nx])) continue;
        comp[j] = n; stack.push(j);
      }
    }
    sizes.push(size); n++;
  }
  const votes = new Map();
  for (const l of LINKS) {
    for (const [id, px, py] of [[l.from, l.x, l.y], [l.to, l.tx, l.ty]]) {
      if (id !== city) continue;
      const c = comp[py * w + px];
      if (c >= 0) votes.set(c, (votes.get(c) || 0) + 1);
    }
  }
  let main = 0;
  if (votes.size) main = [...votes.entries()].sort((a, b) => b[1] - a[1])[0][0];
  else main = sizes.indexOf(Math.max(...sizes));
  let best = null, bestD = Infinity;
  for (let yy = 1; yy < h - 1; yy++) for (let xx = 1; xx < w - 1; xx++) {
    if (comp[yy * w + xx] !== main) continue;
    const d = Math.abs(xx - x) + Math.abs(yy - y);
    if (d < bestD) { bestD = d; best = { x: xx, y: yy }; }
  }
  return best || { x, y };
}

function baseMap(def, id) {
  return {
    id, name: def.name, kind: def.kind, w: def.w, h: def.h,
    tiles: tilesOf(def),
    // Entrenadores de las cuevas (Lass, Hiker, Picnicker y reclutas del Team
    // Rocket de Monte Luna y Túnel Roca): vienen del decomp con su celda, su
    // equipo y sus frases en español. La bandera de vencido viaja en la partida.
    npcs: (def.frNpcs || []).map((n, i) => ({
      id: `frcave_${id}_${i}`, kind: n.kind, name: n.name, cls: n.cls,
      x: n.x, y: n.y, dir: n.dir || "down", sprite: n.sprite || null,
      team: n.team, reward: n.reward, flag: `cavetr_${id}_${i}`,
      intro: n.intro, post: n.post
    })),
    warps: [],
    // Objetos del suelo del repo (bolas y fósiles de las cuevas): se dibujan
    // como una bola y se recogen al pisar su casilla. La bandera viaja en la
    // partida, así que un objeto recogido no vuelve.
    items: (def.frItems || []).map((it, i) => ({
      key: it.key, x: it.x, y: it.y, flag: `item_${id}_${i}`,
      // Sprite de campo del repositorio (bola o fósil).
      sprite: it.sprite || "bola-suelo"
    })),
    // Árboles cortables (los `CUT_TREE` del decomp): bloquean su casilla hasta
    // que se cortan con la MO Corte; la bandera viaja en la partida.
    trees: (def.frTrees || []).map((t, i) => ({ x: t.x, y: t.y, flag: `tree_${id}_${i}` })),
    // Desniveles del mapa: casillas de borde de ladrillo que se saltan hacia
    // abajo y no se suben (`ledgeAt` en world.js).
    ledge: def.ledge || null,
    // Casillas de guion (los `coord_events` del decomp): al pisarlas se lanza
    // una escena una sola vez por partida. En la Ruta 24 son los disparadores
    // del Puente Pepita, que es donde el recluta del Team Rocket te corta.
    triggers: (def.triggers || []).map((t, i) => ({ ...t, flag: `trig_${id}_${i}` })),
    zone: def.zone || null, music: def.kind === "cave" ? "cave" : MUSIC[def.kind] || "town",
    tiled: def, def
  };
}

// Warps de un interior del repositorio: cada puerta y cada escalera guarda su
// destino. Las que salen a la calle devuelven al frente de la puerta del pueblo
// por la que se entró; las interiores encadenan con su planta (2F, 3F, azotea,
// ascensor...) en la celda del warp enlazado.
// Nombre del repo -> puerta del pueblo que lo abre. Permite volver a la planta
// baja por su identificador `int:` (la misma instancia que al entrar de la
// calle, con sus NPC) y no por una copia suelta del mapa.
const FIRERED_ENTRY = (() => {
  const out = new Map();
  for (const [key, val] of Object.entries(FIRERED_DOORS)) {
    if (out.has(val.name)) continue;
    const [city, xy] = key.split(":");
    const [x, y] = xy.split(",").map(Number);
    out.set(val.name, { city, x, y });
  }
  return out;
})();

// Interiores que no cuelgan de una puerta de pueblo: la Liga de la Meseta Añil
// se enlaza desde una casilla fija (kanto-links) y entra por la sala de Nívea
// del repositorio; el resto del Alto Mando se llega por sus propias puertas.
const FIXED_INTERIORS = {
  "int:indigo:liga": { name: "PokemonLeague_LoreleisRoom", city: "indigo", x: 13, y: 8 }
};
const FIXED_BY_NAME = new Map(Object.entries(FIXED_INTERIORS).map(([id, v]) => [v.name, id]));

// Salidas a la calle de interiores sin puerta propia en el pueblo.
const STREET_EXITS = {
  "fr:IndigoPlateau_PokemonCenter_1F": { city: "indigo", x: 13, y: 8 }
};

// Puertas del Alto Mando: la del siguiente líder se abre al vencer al anterior.
const LEAGUE_GATES = {
  PokemonLeague_BrunosRoom: { require: "e4_Nívea", text: "La puerta sigue sellada.\nVence a Nívea para que se abra." },
  PokemonLeague_AgathasRoom: { require: "e4_Marcial", text: "La puerta sigue sellada.\nVence a Marcial para que se abra." },
  PokemonLeague_LancesRoom: { require: "e4_Espectra", text: "La puerta sigue sellada.\nVence a Espectra para que se abra." },
  PokemonLeague_ChampionsRoom: { require: "e4_Drakon", text: "La puerta sigue sellada.\nVence a Drakon para que se abra." },
  PokemonLeague_HallOfFame: { require: "champion_win", text: "La placa del Salón de la Fama solo se abre\npara quien vence al Campeón." }
};

function frTargetId(name) {
  if (FIXED_BY_NAME.has(name)) return FIXED_BY_NAME.get(name);
  const door = FIRERED_ENTRY.get(name);
  const def = KANTO_BY_ID["fr:" + name];
  if (!door || !def?.frType) return "fr:" + name;
  return `int:${door.city}:${def.frType}:${door.x}:${door.y}`;
}

function addFireredWarps(map, def, city, dx, dy) {
  const list = def?.frWarps;
  if (!list?.length) return;
  const street = city == null ? STREET_EXITS[def.id] : null;
  const out = street
    ? townSpawnNear(street.city, street.x, street.y + 1)
    : city != null && dx != null ? townSpawnNear(city, +dx, +dy + 1) : null;
  // Algunos warps del decomp están sobre una casilla sólida (el botón del
  // ascensor es parte del muro): se activan al chocar contra ella.
  const bump = (x, y) => map.tiles?.[y]?.[x] !== FLOOR;
  for (const w of list) {
    if (w.to === "town") {
      if (!out) continue;
      const town = street ? street.city : city;
      map.warps.push({ x: w.x, y: w.y, to: town, tx: out.x, ty: out.y, dir: "down", door: true, bump: bump(w.x, w.y) });
    } else if (w.to === "self") {
      // Teletransporte dentro del mismo mapa (placas del gimnasio de Azafrán).
      map.warps.push({ x: w.x, y: w.y, to: map.id, tx: w.tx, ty: w.ty, dir: "down", door: true });
    } else if (w.to === "elevator") {
      // Ascensor sin mapa propio: la casilla abre un selector de planta y lleva
      // a la misma casilla del ascensor en la planta elegida.
      const floors = (w.floors || []).map(f => ({ ...f, to: frTargetId(f.to.slice(3)) }));
      if (floors.length) map.warps.push({ x: w.x, y: w.y, dir: "up", door: true, elevator: floors, bump: bump(w.x, w.y) });
    } else {
      // Puerta del siguiente miembro del Alto Mando: cerrada hasta su derrota.
      const gate = LEAGUE_GATES[w.to.slice(3)];
      map.warps.push({
        x: w.x, y: w.y, to: frTargetId(w.to.slice(3)), tx: w.tx, ty: w.ty, dir: "up", door: true,
        bump: bump(w.x, w.y),
        ...(gate ? { require: gate.require, requireText: gate.text } : {})
      });
    }
  }
  openDoorThresholds(map);
}

// Las puertas del borde del mapa (la salida inferior de una sala del Alto Mando,
// por ejemplo) traen el warp sobre la casilla de la pared y el umbral de delante
// sólido, así que no se puede ni entrar por ellas ni pisarlas. Si detrás del
// umbral ya hay suelo, se abre esa casilla: se aparece en la puerta y se puede
// volver a salir chocando con ella.
function openDoorThresholds(map) {
  const steps = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  const inside = (x, y) => y >= 0 && y < map.h && x >= 0 && x < map.w;
  for (const w of map.warps) {
    if (!w.door || !w.bump) continue;
    const dir = w.y === map.h - 1 ? "up" : w.y === 0 ? "down" : w.x === map.w - 1 ? "left" : w.x === 0 ? "right" : null;
    if (!dir) continue;
    const [dx, dy] = steps[dir];
    const x1 = w.x + dx, y1 = w.y + dy, x2 = w.x + dx * 2, y2 = w.y + dy * 2;
    if (inside(x1, y1) && inside(x2, y2) && map.tiles[y1][x1] !== FLOOR && map.tiles[y2][x2] === FLOOR) {
      map.tiles[y1][x1] = FLOOR;
    }
  }
}

// Entrada al interior: una celda por encima de la puerta, nunca sobre la puerta
// ni dos filas dentro de la sala.
function interiorEntry(type) {
  const template = KANTO_BY_ID[type === "torre" ? "int_gimnasio" : `int_${type}`];
  if (!template) return { x: 6, y: 6 };
  return { x: Math.floor(template.w / 2), y: template.h - 2 };
}

// ------------------- Transiciones de ruta / ciudad -------------------
// Cada enlace se ancla a la boca real del mapa en el sentido de la marcha (el
// borde) y cubre todo el hueco transitable con warps, no una sola casilla. Así
// no hay que acertar con un cuadrado concreto para cambiar de mapa.
const MAX_BAND = 8;
const flipDir = d => d === "up" ? "down" : d === "down" ? "up" : d === "left" ? "right" : "left";
const bandCache = new Map();

function linkBand(id, x, y, dir) {
  const key = id + "|" + x + "," + y + "|" + dir;
  if (bandCache.has(key)) return bandCache.get(key);
  const def = KANTO_BY_ID[id];
  let out;
  if (!def) out = { cells: [{ x, y }], entry: { x, y }, anchor: { x, y }, edge: false };
  else {
    const w = def.w, h = def.h, tiles = tilesOf(def);
    const walk = (ax, ay) => ax >= 0 && ay >= 0 && ax < w && ay < h && WALK_TILE.has(tiles[ay][ax]);
    const horiz = dir === "up" || dir === "down";
    // Solo cuentan las celdas alcanzables andando desde el enlace.
    const dist = new Int32Array(w * h).fill(-1);
    if (walk(x, y)) {
      const q = [y * w + x]; dist[y * w + x] = 0;
      for (let qi = 0; qi < q.length; qi++) {
        const c = q[qi], cx = c % w, cy = (c - cx) / w;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cx + dx, ny = cy + dy;
          if (!walk(nx, ny)) continue;
          const j = ny * w + nx;
          if (dist[j] >= 0) continue;
          dist[j] = dist[c] + 1; q.push(j);
        }
      }
    }
    const onSide = (ax, ay) => dir === "up" ? ay === 0 : dir === "down" ? ay === h - 1 :
      dir === "left" ? ax === 0 : ax === w - 1;
    // Ancla: celda transitable del borde de salida, alcanzable y lo más cerca
    // posible de la coordenada del enlace.
    let anchor = null, bestD = Infinity, bestP = Infinity;
    for (let ay = 0; ay < h; ay++) for (let ax = 0; ax < w; ax++) {
      if (!onSide(ax, ay) || !walk(ax, ay)) continue;
      const d = dist[ay * w + ax];
      if (d < 0) continue;
      const p = horiz ? Math.abs(ax - x) : Math.abs(ay - y);
      if (d < bestD || (d === bestD && p < bestP)) { anchor = { x: ax, y: ay }; bestD = d; bestP = p; }
    }
    const line = horiz ? (anchor ? anchor.y : y) : (anchor ? anchor.x : x);
    const lim = horiz ? w : h;
    const at = i => horiz ? walk(i, line) : walk(line, i);
    if (anchor) {
      // Hueco contiguo del borde que contiene el ancla. Se limita el ancho
      // para que un borde abierto entero (playas) no se vuelva un teleport
      // gigante, pero se cubre completo cualquier pasillo normal.
      let a = horiz ? anchor.x : anchor.y, b = a;
      while (a - 1 >= 0 && at(a - 1)) a--;
      while (b + 1 < lim && at(b + 1)) b++;
      const p = horiz ? x : y;
      if (b - a + 1 > MAX_BAND) {
        const half = Math.floor(MAX_BAND / 2);
        a = Math.max(a, Math.min(p - half, b - MAX_BAND + 1));
        b = Math.min(b, a + MAX_BAND - 1);
      }
      const cells = [];
      for (let i = a; i <= b; i++) cells.push(horiz ? { x: i, y: line } : { x: line, y: i });
      const idx = Math.max(0, Math.min(cells.length - 1, p - a));
      // La banda está en el borde: sus casillas se pisan y el enlace salta al
      // chocar contra el límite del mapa (warp `edge`).
      out = { cells, entry: cells[idx], anchor, edge: true };
    } else {
      // Sin borde alcanzable en ese sentido (la meseta de la Liga): se usa el
      // corredor local de la coordenada, sin invadir media pantalla.
      const p = horiz ? x : y;
      let a = p, b = p;
      while (a - 1 >= 0 && at(a - 1)) a--;
      while (b + 1 < lim && at(b + 1)) b++;
      a = Math.max(a, p - 1); b = Math.min(b, p + 1);
      const cells = [];
      for (let i = a; i <= b; i++) cells.push(horiz ? { x: i, y: line } : { x: line, y: i });
      out = { cells, entry: { x, y }, anchor: { x, y }, edge: false };
    }
  }
  bandCache.set(key, out);
  return out;
}

// Warps de todos los enlaces que tocan este mapa. Si dos enlaces comparten
// boca (p. ej. las dos carreteras del norte de Carmín), el hueco se reparte en
// tramos contiguos para que ningún destino quede inalcanzable.
function linkWarps(id) {
  const raw = new Map(); // "x,y" -> Map(destino -> warp)
  let seq = 0;
  for (const l of LINKS) {
    const ends = [];
    if (l.from === id) ends.push([l.from, l.x, l.y, l.dir, l.to, l.tx, l.ty]);
    if (l.to === id) ends.push([l.to, l.tx, l.ty, flipDir(l.dir), l.from, l.x, l.y]);
    for (const [fromId, x, y, dir, toId, tx, ty] of ends) {
      const band = linkBand(fromId, x, y, dir);
      const dest = linkBand(toId, tx, ty, flipDir(dir));
      for (const c of band.cells) {
        const k = c.x + "," + c.y;
        if (!raw.has(k)) raw.set(k, new Map());
        const claims = raw.get(k);
        if (!claims.has(toId)) {
          claims.set(toId, { x: c.x, y: c.y, to: toId, tx: dest.entry.x, ty: dest.entry.y, dir, order: seq++, edge: band.edge });
        }
      }
    }
  }
  const warps = [];
  const shared = new Map(); // línea del borde -> celdas con varios destinos
  for (const [k, claims] of raw) {
    if (claims.size === 1) { warps.push([...claims.values()][0]); continue; }
    const list = [...claims.values()];
    const [cx, cy] = k.split(",").map(Number);
    const horiz = list[0].dir === "up" || list[0].dir === "down";
    const lineKey = horiz ? "y" + cy : "x" + cx;
    if (!shared.has(lineKey)) shared.set(lineKey, { horiz, cells: [] });
    shared.get(lineKey).cells.push({ x: cx, y: cy, claims: list });
  }
  // Boca compartida por dos enlaces (dos carreteras que llegan al mismo
  // borde): se reparte en tramos contiguos para que ambos destinos sigan
  // accesibles desde el pasillo.
  for (const { horiz, cells } of shared.values()) {
    cells.sort((a, b) => horiz ? a.x - b.x : a.y - b.y);
    const dests = new Map();
    for (const c of cells) for (const claim of c.claims) {
      dests.set(claim.to, Math.min(dests.get(claim.to) ?? Infinity, claim.order));
    }
    const destOrder = [...dests.entries()].sort((a, b) => a[1] - b[1]).map(e => e[0]);
    const per = Math.floor(cells.length / destOrder.length), extra = cells.length % destOrder.length;
    let idx = 0;
    destOrder.forEach((dest, di) => {
      const size = per + (di < extra ? 1 : 0);
      for (let i = 0; i < size; i++, idx++) {
        const c = cells[idx];
        warps.push(c.claims.find(claim => claim.to === dest) || c.claims[0]);
      }
    });
  }
  return warps;
}

export function buildKantoMap(id) {
  const def = KANTO_BY_ID[id];
  if (!def) return null;
  const map = baseMap(def, id);
  const addWarp = w => {
    if (!map.warps.some(o => o.x === w.x && o.y === w.y)) map.warps.push(w);
  };
  for (const w of linkWarps(id)) addWarp(w);
  for (const w of SPECIAL_WARPS) if (w.from === id) addWarp({ ...w });
  // Cuevas del repositorio: cada escalera y cada boca trae su destino del
  // decomp (ver `generateCaves` en tools/build-firered.mjs).
  if (def.caveWarps) {
    for (const w of def.caveWarps) {
      const bump = map.tiles?.[w.y]?.[w.x] !== FLOOR;
      addWarp({ ...w, door: true, ...(bump ? { bump: true } : {}) });
    }
  }
  // Las rutas también tienen casas y casetas con puerta (Ruta 2, 6, 10...): se
  // abren igual que las de pueblo.
  if (def.kind === "town" || def.kind === "interior" || def.kind === "route") {
    for (const d of def.doors || []) {
      if (map.warps.some(w => w.x === d.x && w.y === d.y)) continue;
      const type = d.type || DOOR_TYPES[id]?.[`${d.x},${d.y}`] || "casa";
      // Si la puerta tiene interior propio en el repositorio, se entra en su
      // celda de llegada; si no, se usa la plantilla genérica.
      const own = FIRERED_DOORS[`${id}:${d.x},${d.y}`];
      const entry = own ? own.entry : interiorEntry(type);
      const to = `int:${id}:${type}:${d.x}:${d.y}`;
      addWarp({
        x: d.x, y: d.y, to,
        tx: entry.x, ty: entry.y, dir: "up", door: true
      });
      // Puerta doble: la hoja izquierda lleva al mismo interior que la derecha.
      if (d.twinX != null) {
        addWarp({ x: d.twinX, y: d.y, to, tx: entry.x, ty: entry.y, dir: "up", door: true });
      }
    }
  }
  // Plantas enlazadas de un mismo edificio (se llega por una escalera o
  // ascensor, no por la calle): llevan sus propios warps y conservan el pueblo
  // de la puerta para poder salir.
  if (def.kind === "interior" && def.frWarps) {
    map.interiorOf = def.frTown || null;
    map.interiorType = def.frType || null;
    addFireredWarps(map, def, def.frTown, def.frDoor?.x, def.frDoor?.y);
  }
  if (def.altar) map.altar = def.altar;
  clearLinkLedges(map);
  return map;
}

// La boca de un enlace tiene que poder cruzarse en los dos sentidos. En los
// mapas del repositorio el borde de ladrillo de la calle cae a veces justo
// sobre ella (la salida norte de Ciudad Celeste), y como desnivel dejaría el
// enlace de ida pero no de vuelta: se quita el desnivel de la boca y de la
// casilla de dentro para que el pasillo quede llano.
function clearLinkLedges(map) {
  const def = map.tiled;
  if (!def?.ledge) return;
  const w = map.w, h = map.h;
  const src = String(def.ledge);
  let grid = null;
  const clear = (x, y) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const i = y * w + x;
    if (src[i] !== "1") return;
    if (!grid) grid = src.split("");
    grid[i] = "0";
  };
  const inward = { up: [0, 1], down: [0, -1], left: [1, 0], right: [-1, 0] };
  for (const wp of map.warps) {
    if (!wp.edge) continue;
    const [dx, dy] = inward[wp.dir] || [0, 0];
    clear(wp.x, wp.y);
    clear(wp.x + dx, wp.y + dy);
    clear(wp.x + dx * 2, wp.y + dy * 2);
  }
  if (grid) map.ledge = grid.join("");
}

export function buildKantoInterior(id) {
  const parts = id.split(":");
  const city = parts[1], type = parts[2];
  // Las puertas de la calle escriben la casilla junta (`int:celadon:casino:34,27`)
  // y las escaleras la separan en dos partes (`int:celadon:casino:34:27`): se
  // aceptan las dos formas. Si no, con la coma la coordenada entera caía en `dx`
  // y la puerta perdía su interior del repositorio (o no encontraba ninguno).
  let dx = parts[3], dy = parts[4];
  if (dy == null && String(dx).includes(",")) [dx, dy] = String(dx).split(",");
  dx = dx ?? 13; dy = dy ?? 8;
  // Interior real del repositorio para esta puerta, si existe.
  const own = FIRERED_DOORS[`${city}:${dx},${dy}`] || FIXED_INTERIORS[id] || null;
  const ownDef = own ? KANTO_BY_ID["fr:" + own.name] : null;
  if (ownDef) {
    const map = baseMap(ownDef, id);
    map.kind = "interior";
    map.name = ownDef.name;
    map.interiorOf = city;
    map.interiorType = type;
    map.doorX = +dx; map.doorY = +dy;
    addFireredWarps(map, ownDef, city, +dx, +dy);
    return map;
  }
  const templateId = type === "torre" ? "int_gimnasio" : `int_${type}`;
  const def = KANTO_BY_ID[templateId];
  if (!def) return null;
  const map = baseMap(def, id);
  map.kind = "interior";
  map.name = type === "gimnasio" ? "Gimnasio Pokémon" : type === "torre" ? "Torre Pokémon" : def.name;
  map.interiorOf = city;
  map.interiorType = type;
  map.doorX = +dx; map.doorY = +dy;
  const exitX = Math.floor(def.w / 2), exitY = def.h - 1;
  // La salida cae justo en la celda delantera de la puerta. townSpawnNear
  // devuelve esa misma celda si es transitable y pertenece a la calle
  // principal; solo se mueve si el frente está bloqueado.
  const out = townSpawnNear(city, +dx, +dy + 1);
  // Igual que en el exterior, la boca de salida ocupa todo el hueco del borde
  // (aquí las 3 casillas de la puerta): se pisa la última fila y se sale al
  // chocar contra ella desde cualquiera de ellas.
  for (const w of [exitX - 1, exitX, exitX + 1]) {
    map.warps.push({ x: w, y: exitY, to: city, tx: out.x, ty: out.y, dir: "down", edge: true });
  }
  return map;
}

// ------------------------------- Dibujo -------------------------------
const cache = new Map();
const MAX_CACHE = 3;

function baked(def) {
  if (cache.has(def.id)) {
    const c = cache.get(def.id); cache.delete(def.id); cache.set(def.id, c); return c;
  }
  const cv = document.createElement("canvas");
  cv.width = def.w * TILE; cv.height = def.h * TILE;
  const ctx = cv.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  // Los tejados se dibujan después del jugador para que tapen su sprite
  // cuando camina por detrás de un edificio.
  const rv = document.createElement("canvas");
  rv.width = cv.width; rv.height = cv.height;
  const rctx = rv.getContext("2d");
  rctx.imageSmoothingEnabled = false;
  const roof = def.roof || "";
  const sets = [...def.tilesets].sort((a, b) => a.firstgid - b.firstgid);
  for (const layer of def.layers) {
    const isBuilding = layer.name === "Buildings" || layer.name === "Building";
    for (let i = 0; i < def.w * def.h; i++) {
      const gid = layer.data[i]; if (!gid) continue;
      let ts = sets[0];
      for (const s of sets) if (gid >= s.firstgid) ts = s;
      const rec = image(ts.image); if (!rec.ok) continue;
      const tid = gid - ts.firstgid;
      const sx = (tid % ts.columns) * ts.tilewidth, sy = Math.floor(tid / ts.columns) * ts.tileheight;
      const target = isBuilding && roof[i] === "1" ? rctx : ctx;
      target.drawImage(rec.img, sx, sy, ts.tilewidth, ts.tileheight, (i % def.w) * TILE, Math.floor(i / def.w) * TILE, TILE, TILE);
    }
  }
  const bakedLayers = { base: cv, roof: rv };
  cache.set(def.id, bakedLayers);
  while (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value);
  return bakedLayers;
}

function blitLayer(ctx, cv, cam, W, H) {
  ctx.save();
  ctx.translate(-Math.round(cam.x), -Math.round(cam.y));
  ctx.imageSmoothingEnabled = false;
  const sx = Math.max(0, Math.floor(cam.x));
  const sy = Math.max(0, Math.floor(cam.y));
  ctx.drawImage(cv, sx, sy, Math.min(W + 2, cv.width - sx), Math.min(H + 2, cv.height - sy), sx, sy, Math.min(W + 2, cv.width - sx), Math.min(H + 2, cv.height - sy));
  ctx.restore();
}

export function drawKantoMap(ctx, map, cam, W, H) {
  const def = map.tiled;
  blitLayer(ctx, baked(def).base, cam, W, H);
}

export function drawKantoRoof(ctx, map, cam, W, H) {
  blitLayer(ctx, baked(map.tiled).roof, cam, W, H);
}

// Punto transitable más cercano (para colocar NPCs y spawneos).
export function nearWalkable(map, x, y) {
  const ok = (ax, ay) => ax >= 0 && ay >= 0 && ax < map.w && ay < map.h && map.tiles[ay][ax] === FLOOR;
  if (ok(x, y)) return { x, y };
  for (let r = 1; r < 30; r++) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
      if (ok(x + dx, y + dy)) return { x: x + dx, y: y + dy };
    }
  }
  return { x: Math.floor(map.w / 2), y: Math.floor(map.h / 2) };
}

export function spawnFor(id) {
  const def = KANTO_BY_ID[id];
  if (!def) return { x: 10, y: 10 };
  if (def.spawn) return def.spawn;
  if (def.kind === "interior") return { x: Math.floor(def.w / 2), y: def.h - 2 };
  return { x: Math.floor(def.w / 2), y: def.h - 3 };
}
