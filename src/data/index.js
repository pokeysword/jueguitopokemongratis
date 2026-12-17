// Carga de datos del juego y utilidades de acceso.
export const D = {
  dex: [], dexById: {}, moves: {}, items: {}, megas: [], megasByKey: {},
  zones: {}, meta: { typeNames: {}, statNames: {} }, loaded: false
};

const FILES = ["pokedex.json", "moves.json", "items.json", "megas.json", "zones.json", "meta.json"];

export async function loadData() {
  if (D.loaded) return D;
  const results = await Promise.all(FILES.map(f => fetch("data/" + f, { cache: "no-store" }).then(r => {
    if (!r.ok) throw new Error("No se pudo cargar data/" + f + " (" + r.status + ")");
    return r.json();
  })));
  D.dex = results[0];
  D.dexById = Object.fromEntries(D.dex.map(p => [p.id, p]));
  D.moves = results[1];
  D.items = results[2];
  D.megas = results[3].forms;
  D.megasByKey = Object.fromEntries(D.megas.map(m => [m.key, m]));
  D.zones = results[4];
  D.meta = results[5];
  D.loaded = true;
  return D;
}

export const species = id => D.dexById[id];
export const move = key => D.moves[key];
export const item = key => D.items[key];
export const megaForm = key => D.megasByKey[key];
export const typeName = t => D.meta.typeNames[t] || t;

export function spriteFile(id) {
  const sp = species(id);
  return sp ? sp.sprite : String(id).padStart(3, "0") + ".png";
}
export function spritePath(id, shiny = false) {
  return "assets/sprites/" + (shiny ? "shiny/" : "") + spriteFile(id);
}
export function shinySpritePath(id) { return spritePath(id, true); }
export function megaSpritePath(metaKey, shiny = false) {
  const m = megaForm(metaKey);
  return m ? "assets/sprites/" + (shiny ? "shiny/" : "") + (m.spriteFile || "") : spritePath(1, shiny);
}
export function movesForSpecies(id, level) {
  const sp = species(id); if (!sp) return [];
  const known = sp.learnset.filter(([lv]) => lv <= level).map(([, k]) => k);
  const unique = [...new Set(known)];
  return unique.slice(-4);
}
export function megaOptionsFor(id) {
  const sp = species(id);
  return sp ? (sp.mega || []) : [];
}
