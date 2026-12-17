// Caché de sprites con silueta procedural si falta el archivo.
import { spritePath, megaForm, species, typeName, D } from "../data/index.js";
import { TYPE_COLORS } from "../game/types.js";

const cache = new Map();
const missing = new Set();

export function image(path) {
  if (cache.has(path)) return cache.get(path);
  const img = new Image();
  img.src = path;
  const rec = { img, ok: false, failed: false };
  img.onload = () => { rec.ok = true; };
  img.onerror = () => { rec.failed = true; missing.add(path); };
  cache.set(path, rec);
  return rec;
}

export function spriteFor(poke) {
  const shiny = !!poke.shiny;
  if (poke.battleMega) {
    const m = megaForm(poke.battleMega);
    if (m?.spriteFile) return "assets/sprites/" + (shiny ? "shiny/" : "") + m.spriteFile;
  }
  return spritePath(poke.species, shiny);
}
export function missingSprites() { return [...missing]; }

// Dibuja un Pokémon o su placeholder (silueta por tipo con nombre).
export function drawMon(ctx, poke, cx, cy, size, opts = {}) {
  const path = spriteFor(poke);
  const rec = image(path);
  ctx.save();
  if (opts.flip) { ctx.translate(cx, cy); ctx.scale(-1, 1); ctx.translate(-cx, -cy); }
  if (opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;
  if (rec.ok) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(rec.img, cx - size / 2, cy - size / 2, size, size);
  } else {
    drawPlaceholder(ctx, poke, cx, cy, size);
  }
  ctx.restore();
}

export function drawPlaceholder(ctx, poke, cx, cy, size) {
  const sp = species(poke.species);
  const color = TYPE_COLORS[sp?.types?.[0]] || "#7a8a80";
  const r = size * 0.34;
  ctx.save();
  ctx.globalAlpha = 0.9;
  const g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.4, r * 0.2, cx, cy, r * 1.2);
  g.addColorStop(0, "#ffffff55"); g.addColorStop(0.25, color); g.addColorStop(1, "#0a120e");
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#08110d";
  ctx.beginPath(); ctx.ellipse(cx - r * 0.35, cy - r * 0.18, r * 0.14, r * 0.2, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(cx + r * 0.35, cy - r * 0.18, r * 0.14, r * 0.2, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#eafff2";
  ctx.font = `bold ${Math.max(8, Math.round(size / 9))}px ui-monospace, monospace`;
  ctx.textAlign = "center";
  const nm = (poke.nickname || sp?.name || "?").toUpperCase();
  ctx.fillText(nm.slice(0, 12), cx, cy + r * 0.35);
  ctx.font = `${Math.max(6, Math.round(size / 14))}px ui-monospace, monospace`;
  ctx.fillStyle = "#cfe8d8";
  ctx.fillText(typeName(sp?.types?.[0] || "normal"), cx, cy + r * 0.62);
  ctx.restore();
}

// HTML para listas de equipo.
export function monImgTag(poke, cls = "") {
  const path = spriteFor(poke);
  const sp = species(poke.species);
  const color = TYPE_COLORS[sp?.types?.[0]] || "#7a8a80";
  const name = (poke.nickname || sp?.name || "?").replace(/"/g, "&quot;");
  return `<img class="${cls}" src="${path}" alt="${name}" loading="lazy" style="background:radial-gradient(circle,${color}22,transparent 70%)" onerror="this.style.visibility='hidden'">`;
}

export function preloadSprites(ids) {
  for (const id of ids) image(spritePath(id));
}
