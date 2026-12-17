// Cargador y dibujo de los mapas Tiled de Kanto (repo + mapas propios).
import { KANTO_MAPS, FIRERED_DOORS } from "../../data/kanto/maps.js";
import { image } from "../core/images.js";
import { LINKS, DOOR_TYPES, SPECIAL_WARPS } from "./kanto-links.js";
import { spriteForGfx } from "./characters.js";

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
      x: n.x, y: n.y, dir: n.dir || "down", sprite: n.sprite || spriteForGfx(n.gfx),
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
    // Desniveles del mapa: casillas de borde de ladrillo que se saltan en una
    // sola dirección (`d`/`u`/`l`/`r`) y no se suben (`ledgeAt` en world.js).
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

// Casillas de puerta de cada interior (una por puerta, contando las de doble
// hoja): son las únicas que deben sacar a la calle en un interior de tipo casa.
// Se juntan la entrada que guarda el build y la de las puertas del mapa, que
// además trae la vuelta de las casetas de dos carriles del Bosque Verde.
const FIRERED_DOOR_CELLS = (() => {
  const out = new Map();
  const add = (name, cell) => {
    if (!name || !cell) return;
    if (!out.has(name)) out.set(name, new Set());
    out.get(name).add(cell.x + "," + cell.y);
  };
  for (const val of Object.values(FIRERED_DOORS)) add(val.name, val.entry);
  for (const m of KANTO_MAPS) for (const d of m.doors || []) {
    if (!d.to) continue;
    const name = d.to.startsWith("fr:") ? d.to.slice(3) : (KANTO_BY_ID[d.to]?.pretName || null);
    add(name, d.return || d.entry);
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
  // La salida cae en el frente de la puerta que guardó el build (la casilla de
  // la calle delante del edificio), no en la casilla de la puerta.
  const own = city != null && dx != null ? FIRERED_DOORS[`${city}:${dx},${dy}`] : null;
  // El frente guardado se usa tal cual si se pisa: buscar «la calle más
  // cercana» movia la salida a la puerta de otro edificio.
  const townDef = city != null ? KANTO_BY_ID[city] : null;
  const frente = own?.front && townDef && own.front.x >= 0 && own.front.y >= 0 &&
    own.front.x < townDef.w && own.front.y < townDef.h &&
    townDef.solid[own.front.y * townDef.w + own.front.x] === "0"
    ? { x: own.front.x, y: own.front.y } : null;
  const out = street
    ? townSpawnNear(street.city, street.x, street.y + 1)
    : frente || (city != null && dx != null ? townSpawnNear(city, +dx, +dy + 1) : null);
  // Un edificio puede tener varias puertas en la calle: la caseta de la Ruta 16
  // tiene cuatro. Cada boca vuelve al frente de su propia puerta y mira hacia
  // fuera. Antes todas volvían a la primera y se salía siempre al mismo sitio.
  const pret = def.id.startsWith("fr:") ? def.id.slice(3) : "";
  const porBoca = new Map();
  for (const [key, val] of Object.entries(FIRERED_DOORS)) {
    const [c, xy] = key.split(":");
    // Sin filtrar por ciudad: una caseta de ruta tiene puertas en dos calles
    // distintas y cada boca debe volver a su propio frente.
    if (val.name !== pret || !val.entry || !val.front) continue;
    const [x, y] = xy.split(",").map(Number);
    const td = KANTO_BY_ID[c];
    const f = val.front;
    if (!td || f.x < 0 || f.y < 0 || f.x >= td.w || f.y >= td.h) continue;
    if (td.solid[f.y * td.w + f.x] !== "0") continue;
    const dir = f.y > y ? "down" : f.y < y ? "up" : f.x > x ? "right" : "left";
    porBoca.set(`${val.entry.x},${val.entry.y}`, { x: f.x, y: f.y, dir, town: c });
  }
  // Algunos warps del decomp están sobre una casilla sólida (el botón del
  // ascensor es parte del muro): se activan al chocar contra ella.
  const bump = (x, y) => map.tiles?.[y]?.[x] !== FLOOR;
  // En una casa solo sale por la puerta: los warps del decomp que cubren las
  // casillas de al lado de la estera no son puertas y se quitan.
  const puertas = def.frType === "casa" ? FIRERED_DOOR_CELLS.get(pret) : null;
  for (const w of list) {
    const destino = KANTO_BY_ID[w.to];
    const aCalle = w.to === "town" || destino?.kind === "town" || destino?.kind === "route";
    if (puertas?.size && aCalle && !puertas.has(`${w.x},${w.y}`)) continue;
    if (w.to === "town") {
      const propia = porBoca.get(`${w.x},${w.y}`);
      const salida = propia || (out ? { ...out, dir: "down", town: street ? street.city : city } : null);
      if (!salida) continue;
      map.warps.push({ x: w.x, y: w.y, to: salida.town, tx: salida.x, ty: salida.y, dir: salida.dir, door: true, bump: bump(w.x, w.y) });
    } else if (w.to === "self") {
      // Teletransporte dentro del mismo mapa (placas del gimnasio de Azafrán).
      map.warps.push({ x: w.x, y: w.y, to: map.id, tx: w.tx, ty: w.ty, dir: "down", door: true });
    } else if (w.to === "elevator") {
      // Ascensor sin mapa propio: la casilla abre un selector de planta y lleva
      // a la misma casilla del ascensor en la planta elegida.
      const floors = (w.floors || []).map(f => ({ ...f, to: frTargetId(f.to.slice(3)) }));
      if (floors.length) map.warps.push({ x: w.x, y: w.y, dir: "up", door: true, elevator: floors, bump: bump(w.x, w.y) });
    } else {
      // Destino ya escrito en los datos (la salida de una caseta a su propio
      // frente) o puerta del siguiente miembro del Alto Mando, cerrada hasta su
      // derrota.
      const pret = w.to.startsWith("fr:") ? w.to.slice(3) : null;
      const gate = pret ? LEAGUE_GATES[pret] : null;
      map.warps.push({
        x: w.x, y: w.y, to: pret ? frTargetId(pret) : w.to, tx: w.tx, ty: w.ty, dir: w.dir || "up", door: true,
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
const flipDir = d => d === "up" ? "down" : d === "down" ? "up" : d === "left" ? "right" : "left";
const bandCache = new Map();

function linkBand(id, x, y, dir) {
  const key = id + "|" + x + "," + y + "|" + dir;
  if (bandCache.has(key)) return bandCache.get(key);
  const def = KANTO_BY_ID[id];
  let out;
  if (!def) out = { cells: [{ x, y }], entry: { x, y }, anchor: { x, y }, edge: false, water: false };
  else {
    const w = def.w, h = def.h, tiles = tilesOf(def);
    // Si el enlace cae en agua (rutas marinas), la banda también recorre agua:
    // así el paso entre mapas se alinea por el canal y no por la orilla de tierra.
    const water = tiles[y]?.[x] === WATER;
    const walk = (ax, ay) => ax >= 0 && ay >= 0 && ax < w && ay < h &&
      (WALK_TILE.has(tiles[ay][ax]) || (water && tiles[ay][ax] === WATER));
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
      const cells = [];
      for (let i = a; i <= b; i++) cells.push(horiz ? { x: i, y: line } : { x: line, y: i });
      const idx = Math.max(0, Math.min(cells.length - 1, p - a));
      // La banda está en el borde: sus casillas se pisan y el enlace salta al
      // chocar contra el límite del mapa (warp `edge`). `linkIndex` es la
      // casilla del enlace dentro de la banda, para emparejar las dos orillas.
      out = { cells, entry: cells[idx], anchor, edge: true, linkIndex: idx, water };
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
      const idx = Math.max(0, Math.min(cells.length - 1, p - a));
      out = { cells, entry: { x, y }, anchor: { x, y }, edge: false, linkIndex: idx, water };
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
      // Enlaces que no son de ruta ni ciudad (el portal del Santuario en la
      // Meseta Añil): una sola casilla en su sitio, sin robar borde al pasillo.
      const normal = id2 => {
        const d = KANTO_BY_ID[id2];
        return !d || d.kind === "town" || d.kind === "route";
      };
      if (!normal(fromId) || !normal(toId)) {
        const k = x + "," + y;
        if (!raw.has(k)) raw.set(k, new Map());
        const claims = raw.get(k);
        if (!claims.has(toId)) {
          claims.set(toId, { x, y, to: toId, tx, ty, dir, order: seq++, edge: false });
        }
        continue;
      }
      const band = linkBand(fromId, x, y, dir);
      const dest = linkBand(toId, tx, ty, flipDir(dir));
      // En enlaces de agua solo se emparejan casillas de agua con casillas de
      // agua en su sitio exacto: la tierra de la orilla no salta al canal.
      const onlyWater = band.water && dest.water;
      // Con `trim`, las casillas de la boca que no caben enfrente no se pegan
      // al extremo de la otra orilla: se quedan fuera del enlace.
      const trim = !!l.trim;
      // `surf`: las casillas que cruzan entre tierra y agua solo se cruzan con
      // Surf; las de tierra con tierra del mismo enlace siguen siendo normales.
      const surf = !!l.surf;
      const srcTiles = (onlyWater || surf) && KANTO_BY_ID[fromId] ? tilesOf(KANTO_BY_ID[fromId]) : null;
      const dstTiles = (onlyWater || surf) && KANTO_BY_ID[toId] ? tilesOf(KANTO_BY_ID[toId]) : null;
      // Cada casilla de la boca sale enfrente de la casilla que le toca en la
      // otra orilla: mismo desplazamiento desde el enlace, no siempre la misma.
      for (let i = 0; i < band.cells.length; i++) {
        const c = band.cells[i];
        const k = c.x + "," + c.y;
        if (raw.get(k)?.has(toId)) continue;
        const rawJ = dest.linkIndex + (i - band.linkIndex);
        let target;
        if (onlyWater) {
          if (rawJ < 0 || rawJ >= dest.cells.length) continue;
          target = dest.cells[rawJ];
          if (!srcTiles || !dstTiles || srcTiles[c.y]?.[c.x] !== WATER ||
            dstTiles[target.y]?.[target.x] !== WATER) continue;
        } else {
          if (trim && (rawJ < 0 || rawJ >= dest.cells.length)) continue;
          target = dest.cells[Math.max(0, Math.min(dest.cells.length - 1, rawJ))];
        }
        const crossWater = surf && srcTiles && dstTiles &&
          (srcTiles[c.y]?.[c.x] === WATER) !== (dstTiles[target.y]?.[target.x] === WATER);
        if (!raw.has(k)) raw.set(k, new Map());
        raw.get(k).set(toId, { x: c.x, y: c.y, to: toId, tx: target.x, ty: target.y, dir, order: seq++, edge: band.edge, ...(crossWater ? { surf: true } : {}) });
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
  // Todos los enlaces exteriores (también los del decomp) cubren con warps
  // todo el hueco transitable del pasillo en el borde del mapa.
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
      // Caseta convertida: la puerta abre su mapa (con las dos salidas).
      const caseta = d.to && KANTO_BY_ID[d.to] ? d.to : null;
      const cdef = caseta ? KANTO_BY_ID[caseta] : null;
      // En una caseta con varias puertas, cada puerta entra por su propia boca
      // (`entry` del decomp), no por la llegada común del edificio.
      const entry = caseta
        ? (d.entry || own?.entry || cdef.entry || interiorEntry(type))
        : own ? own.entry : interiorEntry(type);
      const to = caseta || `int:${id}:${type}:${d.x}:${d.y}`;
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
  // Caseta de paso: sus dos puertas llevan a los mapas de cada lado.
  if (def.outdoorWarps?.length) {
    for (const w of def.outdoorWarps) {
      // Una puerta dibujada en el muro (las casetas de las Rutas 5 y 22) se abre
      // al chocar contra ella, igual que las de dentro de los edificios del
      // repositorio. Sin esto la casilla es sólida y la salida no se usa nunca.
      const muro = map.tiles?.[w.y]?.[w.x] !== FLOOR;
      addWarp({ ...w, door: true, ...(muro ? { bump: true } : {}) });
    }
  }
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
    if (src[i] === "0") return;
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
  // La casa sale solo por su puerta (la casilla central de la boca): se pisa
  // la última fila y se sale al chocar contra ella desde la puerta.
  map.warps.push({ x: exitX, y: exitY, to: city, tx: out.x, ty: out.y, dir: "down", edge: true });
  return map;
}

// ------------------------------- Dibujo -------------------------------
const cache = new Map();
const MAX_CACHE = 3;

function lienzoNavegador(w, h) {
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  return cv;
}

// Compone las capas del mapa en dos lienzos (suelo y objetos altos) y rellena
// las casillas de agua que quedaron sin pintar o en negro. `canvas(w, h)` y
// `tile(src)` se pueden cambiar para probar el dibujo sin navegador (ver
// tools/test-water.mjs); el juego usa el lienzo del navegador y la caché de
// sprites. Devuelve { base, over, mask }.
export function bakeMap(def, { canvas: nuevoLienzo = lienzoNavegador, tile: cargarTile = image } = {}) {
  const cv = nuevoLienzo(def.w * TILE, def.h * TILE);
  const ctx = cv.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  // Tejados, árboles, muros y muebles van en la capa alta: el juego la dibuja
  // celda a celda, por encima o por debajo de los personajes según su altura.
  const ov = nuevoLienzo(cv.width, cv.height);
  const octx = ov.getContext("2d");
  octx.imageSmoothingEnabled = false;
  const overMask = new Uint8Array(def.w * def.h);
  const roof = def.roof || "";
  const tiles = tilesOf(def);
  const aguaMask = def.layers.find(l => l.name === "Water")?.data || null;
  const sets = [...def.tilesets].sort((a, b) => a.firstgid - b.firstgid);
  for (const layer of def.layers) {
    // Los mapas del decomp traen una capa "Water" que es solo una máscara de
    // colisión (1 = agua), sin gids de dibujo: el agua ya está en "Ground". Si
    // se pinta, tapa el mar, los ríos y las charcas con el tile 1.
    if (layer.name === "Water" && layer.data.every(v => v <= 1)) continue;
    const isBuilding = layer.name === "Buildings" || layer.name === "Building";
    const isUpper = layer.name === "Upper";
    for (let i = 0; i < def.w * def.h; i++) {
      const gid = layer.data[i]; if (!gid) continue;
      let ts = sets[0];
      for (const s of sets) if (gid >= s.firstgid) ts = s;
      const rec = cargarTile(ts.image); if (!rec.ok) continue;
      const tid = gid - ts.firstgid;
      const sx = (tid % ts.columns) * ts.tilewidth, sy = Math.floor(tid / ts.columns) * ts.tileheight;
      const x = i % def.w, y = Math.floor(i / def.w);
      let over = isBuilding && roof[i] === "1";
      if (isUpper) {
        // En interiores el suelo pisable queda en la capa baja; muros y muebles
        // pasan a la capa alta. El agua y la hierba alta del exterior son
        // planas y también se quedan en el suelo.
        const tt = tiles[y][x];
        over = tt !== WATER && !(def.kind === "interior" &&
          (WALK_TILE.has(tt) || (aguaMask && aguaMask[i])));
      }
      const target = over ? octx : ctx;
      if (over) overMask[i] = 1;
      target.drawImage(rec.img, sx, sy, ts.tilewidth, ts.tileheight, x * TILE, y * TILE, TILE, TILE);
    }
  }
  // Agujeros del agua: en Rojo Fuego el agua de debajo se dibuja aparte y el
  // tile del mapa deja transparente su parte de agua (16 píxeles en Carmín).
  // Al convertir el mapa en una sola imagen, esos píxeles quedaban sin pintar
  // (negros sobre la pantalla). Se rellenan solo esos huecos transparentes,
  // con el color más común de las casillas de agua del propio mapa. Los
  // píxeles negros no se tocan: pueden ser sombras o bordes del dibujo (rocas,
  // olas). El agua negra de la Ruta 21 norte y la Ruta 18 se corrigió en el
  // conversor (ver GENERAL_ANIMS en tools/build-firered.mjs).
  const AGUA_SIN_COLOR = [74, 123, 222];
  if (aguaMask) {
    const img = ctx.getImageData(0, 0, cv.width, cv.height);
    const d = img.data;
    const celdas = [];
    for (let i = 0; i < aguaMask.length; i++) if (aguaMask[i]) celdas.push(i);
    const cuenta = new Map();
    for (const i of celdas) {
      const x0 = (i % def.w) * TILE, y0 = Math.floor(i / def.w) * TILE;
      for (let y = y0; y < y0 + TILE; y += 2) for (let x = x0; x < x0 + TILE; x += 2) {
        const o = (y * cv.width + x) * 4;
        if (!d[o + 3] || (!d[o] && !d[o + 1] && !d[o + 2])) continue;
        const k = d[o] + "," + d[o + 1] + "," + d[o + 2];
        cuenta.set(k, (cuenta.get(k) || 0) + 1);
      }
    }
    let base = null, visto = 0;
    for (const [k, n] of cuenta) if (n > visto) { visto = n; base = k.split(",").map(Number); }
    if (!base) base = AGUA_SIN_COLOR;
    let tocado = false;
    for (const i of celdas) {
      const x0 = (i % def.w) * TILE, y0 = Math.floor(i / def.w) * TILE;
      for (let y = y0; y < y0 + TILE; y++) for (let x = x0; x < x0 + TILE; x++) {
        const o = (y * cv.width + x) * 4;
        if (d[o + 3]) continue;
        d[o] = base[0]; d[o + 1] = base[1]; d[o + 2] = base[2]; d[o + 3] = 255;
        tocado = true;
      }
    }
    if (tocado) ctx.putImageData(img, 0, 0);
  }
  return { base: cv, over: ov, roof: ov, mask: overMask };
}

function baked(def) {
  if (cache.has(def.id)) {
    const c = cache.get(def.id); cache.delete(def.id); cache.set(def.id, c); return c;
  }
  const bakedLayers = bakeMap(def);
  // Si los tiles aún no han cargado, el lienzo sale vacío: no se guarda en
  // caché para volver a componerlo cuando las imágenes estén listas. Si un
  // archivo falla de verdad (rec.failed), se cachea para no reintentarlo.
  const ready = (def.tilesets || []).every(ts => {
    const rec = image(ts.image);
    return rec.ok || rec.failed;
  });
  if (!ready) return bakedLayers;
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

// Casillas visibles de la capa alta (tejados, árboles, muros) para ordenarlas
// junto a los personajes.
export function kantoOverlayCells(map, x0, x1, y0, y1) {
  const { mask } = baked(map.tiled);
  const w = map.w;
  const out = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (mask[y * w + x]) out.push({ x, y });
  }
  return out;
}

export function drawKantoOverlayCell(ctx, map, x, y) {
  const over = baked(map.tiled).over;
  ctx.drawImage(over, x * TILE, y * TILE, TILE, TILE, x * TILE, y * TILE, TILE, TILE);
}

export function drawKantoRoof(ctx, map, cam, W, H) {
  blitLayer(ctx, baked(map.tiled).over, cam, W, H);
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
