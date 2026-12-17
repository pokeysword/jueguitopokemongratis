// Sprites de personajes del mundo, importados de pret/pokefirered.
// Las hojas y el manifiesto viven en assets/characters (generados por tools/build-characters.mjs).
import { CHARACTERS } from "../../assets/characters/characters-data.js";

const IMG = new Map();

const BY_CLASS = {
  "Joven": "youngster", "Colegiala": "lass", "Bicho": "bug_catcher", "Cazabichos": "bug_catcher",
  "Montañés": "hiker", "Excavadora": "worker_f", "Científico": "scientist", "Pescador": "fisher",
  "Bañista": "beauty", "Marinero": "sailor", "Domador": "cooltrainer_m", "Bombera": "worker_f",
  "Médium": "channeler", "Ladrón": "rocket_m", "Sirena": "swimmer_f_land", "Técnico": "worker_m",
  "Ingeniera": "worker_f", "Aprendiz": "camper", "Vulcanóloga": "cooltrainer_f",
  "Nadadora": "swimmer_f_land", "Veterana": "cooltrainer_f", "Rival": "blue",
  "Entrenador del gimnasio": "cooltrainer_m", "Team Umbral": "rocket_m",
  "Campeón de Kanto": "malvo", "Alto Mando": "cooltrainer_m"
};

const BY_LEADER = {
  "Brock": "brock", "Misty": "misty", "Teniente Surge": "lt_surge", "Erika": "erika",
  "Koga": "koga", "Sabrina": "sabrina", "Blaine": "blaine", "Giovanni": "giovanni"
};

const BY_SCRIPT = {
  prof_tejo: "prof_oak", mama: "mom", hiedra: "erika", malvo1: "malvo", malvo_final: "malvo",
  umbral_jefe: "rocket_m", liga_guardia: "policeman", pepita_recluta: "rocket_m"
};

const BY_PALETTE = {
  villager: "man", villager2: "woman1", kid: "little_boy", special: "gentleman",
  trainer: "cooltrainer_m", leader: "cooltrainer_m", villain: "malvo", legend: "erika",
  nurse: "nurse", clerk: "clerk"
};

// Gráfico del decomp (`gfx` del object_event) -> hoja de personaje. Casi todos
// son el nombre en minúsculas; estos dos no tienen hoja con ese nombre.
const GFX_ALIAS = { POKE_MANIAC: "rocker", SWIMMER_M_WATER: "swimmer_m_land" };
export function spriteForGfx(gfx) {
  if (!gfx) return null;
  const key = GFX_ALIAS[gfx] || String(gfx).toLowerCase();
  return CHARACTERS[key] ? key : null;
}

export function characterFor(n, isPlayer = false) {
  if (isPlayer) return "red";
  if (!n) return "man";
  if (n.sprite) return n.sprite;
  if (n.kind === "nurse") return "nurse";
  if (n.kind === "clerk") return "clerk";
  if (n.kind === "leader") return BY_LEADER[n.name] || "cooltrainer_m";
  if (n.kind === "trainer") return n.rival ? "blue" : (BY_CLASS[n.cls] || "cooltrainer_m");
  if (n.kind === "script") return BY_SCRIPT[n.id] || BY_PALETTE[n.palette] || "gentleman";
  return BY_PALETTE[n.palette] || "man";
}

function imageFor(key) {
  const def = CHARACTERS[key];
  if (!def) return null;
  if (!IMG.has(key)) {
    const img = new Image();
    img.src = "assets/characters/" + def.sheet;
    IMG.set(key, img);
  }
  return IMG.get(key);
}

export function preloadCharacters() {
  for (const key of Object.keys(CHARACTERS)) imageFor(key);
}

export function characterHeight(key) {
  const def = CHARACTERS[key];
  return def ? def.frameHeight * 2 : 0;
}

// Dibuja un personaje con el pie en (cx, bottomY). Devuelve false si la hoja
// aún no está cargada para que el mundo use el sprite procedural de respaldo.
export function drawCharacterSprite(ctx, key, cx, bottomY, dir = "down", walking = false, frame = 0) {
  const def = CHARACTERS[key];
  if (!def) return false;
  const img = imageFor(key);
  if (!img || !img.complete || !img.naturalWidth) return false;
  const anim = def.anim[dir] || def.anim.down;
  const idx = walking ? anim.walk[frame % anim.walk.length] : anim.idle;
  const w = def.frameWidth * 2, h = def.frameHeight * 2;

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = "#00000033";
  ctx.beginPath(); ctx.ellipse(cx, bottomY - 1, w * 0.28, 5, 0, 0, 7); ctx.fill();
  ctx.translate(cx, bottomY);
  if (anim.flip) ctx.scale(-1, 1);
  ctx.drawImage(img, idx * def.frameWidth, 0, def.frameWidth, def.frameHeight, -w / 2, -h, w, h);
  ctx.restore();
  return true;
}
