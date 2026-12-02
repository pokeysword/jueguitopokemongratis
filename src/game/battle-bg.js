// Fondos de combate del decomp de pret/pokefirered. Cada terreno se guarda como
// sus tiles (assets/battle/<terreno>.png), el trozo de tilemap que se ve en el
// combate (assets/battle/<terreno>.map, 30x14 casillas de 8x8 = 240x112 px, el
// campo que queda por encima de la caja de texto) y su paleta (assets/battle/<terreno>.pal o
// <terreno>-<variante>.pal cuando el juego repinta el mismo terreno para
// gimnasios, líderes o la Liga).
import { T } from "./world.js";
import { COLS, ROWS, TILE, WIDTH, HEIGHT, composeField, readMap, colorIndexMap } from "./battle-terrain.js";

export const BATTLE_W = WIDTH, BATTLE_H = HEIGHT;
const TERRAINS = ["grass", "longgrass", "cave", "water", "sand", "building", "indoor"];
// Gimnasios con paleta propia (assets/battle/building-gym-<ciudad>.pal, ver
// tools/build-gym-palettes.mjs): el decomp solo trae una paleta de gimnasio, así
// que cada una es esa misma paleta teñida hacia el tipo del líder.
const GYM_SKINS = new Set(["pewter", "cerulean", "vermilion", "celadon", "fuchsia", "saffron", "cinnabar", "viridian"]);

// Fondo de combate según el mapa y la casilla donde empieza el combate: los
// gimnasios y la Liga tienen sus paletas (como en el original, sobre el terreno
// de edificio/interior) y en las rutas manda la zona y el suelo que se pisa.
// `foe` es el rival del Alto Mando (`palette` en story.js): en la Liga cada
// miembro pelea con su repintado del terreno de interior.
export function terrainFor(map, x, y, foe = null) {
  const id = map?.id || "";
  if (map?.kind === "interior" || id.startsWith("int:")) {
    const type = id.split(":")[2];
    if (type === "gimnasio") {
      const town = id.split(":")[1];
      return GYM_SKINS.has(town) ? `building:gym-${town}` : "building:gym";
    }
    if (type === "liga") return foe?.palette ? `indoor:${foe.palette}` : "indoor:champion";
    if (type === "torre") return "indoor:2";
    return "indoor:1";
  }
  const zone = map?.zone || map?.def?.zone || "";
  if (zone === "cueva_gris") return "cave";
  if (zone === "ruta_mar") return "water";
  if (zone === "ruta_costa") return "sand";
  const tile = map?.tiles?.[y]?.[x];
  if (tile === T.SAND) return "sand";
  if (tile === T.TALL) return "longgrass";
  return "grass";
}

const cache = new Map();
const loadImage = src => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = reject;
  img.src = src;
});

// terrain.pal es una JASC-PAL: cabecera de tres líneas y luego triples RGB.
const parsePal = text => text.trim().split(/\r?\n/).slice(3)
  .map(line => line.split(/\s+/).map(Number).slice(0, 3));

// Copia de los tiles con los colores de otro banco de la paleta: el tilemap del
// combate alterna paletas (el suelo y la plataforma del jugador van con una más
// oscura que el resto del campo).
function reColor(src, from, to) {
  const cv = document.createElement("canvas");
  cv.width = src.width; cv.height = src.height;
  const c = cv.getContext("2d");
  c.drawImage(src, 0, 0);
  const data = c.getImageData(0, 0, cv.width, cv.height);
  const px = data.data;
  const index = colorIndexMap(from);
  for (let i = 0; i < px.length; i += 4) {
    if (!px[i + 3]) continue;
    const at = index.get(`${px[i]},${px[i + 1]},${px[i + 2]}`);
    const dst = at === undefined ? null : to[at];
    if (!dst) continue;
    px[i] = dst[0]; px[i + 1] = dst[1]; px[i + 2] = dst[2];
  }
  c.putImageData(data, 0, 0);
  return cv;
}

// Pinta el tilemap del campo (30x14 casillas) en un lienzo. El recorrido del
// mapa, los bancos y los volteos viven en composeField (battle-terrain.js), que
// es la misma función que usa la prueba de Node; aquí solo se leen los píxeles
// de los tiles.
function compose(banks, map, cols, rows) {
  const sources = banks.map(src => {
    const cv = document.createElement("canvas");
    cv.width = src.width; cv.height = src.height;
    const c = cv.getContext("2d");
    c.imageSmoothingEnabled = false;
    c.drawImage(src, 0, 0);
    return { data: c.getImageData(0, 0, cv.width, cv.height).data, width: cv.width, perRow: cv.width / TILE };
  });
  const field = composeField({
    map, cols, rows,
    sampleTile: (tile, bank, x, y) => {
      const src = sources[bank] || sources[0];
      if (!src) return null;
      const tx = (tile % src.perRow) * TILE + x;
      const ty = Math.floor(tile / src.perRow) * TILE + y;
      if (tx >= src.width || ty * src.width >= src.data.length / 4) return null;
      const at = (ty * src.width + tx) * 4;
      return [src.data[at], src.data[at + 1], src.data[at + 2], src.data[at + 3]];
    }
  });
  const cv = document.createElement("canvas");
  cv.width = field.width; cv.height = field.height;
  cv.getContext("2d").putImageData(new ImageData(field.rgba, field.width, field.height), 0, 0);
  return cv;
}

// Plataforma del rival en el campo de 240x112: es la losa que trae el fondo del
// decomp, con el centro en (176,94). El sprite se dibuja un poco por encima de
// ella (ver drawBattle), así que la plataforma no se mueve con él: el charco y
// la sombra de vuelo se pintan sobre la losa del fondo, no bajo los pies.
// Se exporta porque `tools/test-battle-bg.mjs` ata a estas cifras la caja que
// comprueba y avisa si el sprite del rival (drawMonSprite en main.js) se separa.
export const FOE_PLATFORM = { cx: 176, cy: 94, rx: 31, ry: 9 };

// Retoca solo la plataforma del rival según cómo se apoye: los acuáticos nadan
// en un charco y los voladores flotan (se pinta encima el suelo y queda una
// sombra pequeña). No se tocan los assets, solo el lienzo ya compuesto.
function paintPlatform(cv, deco) {
  if (!deco) return;
  const c = cv.getContext("2d");
  const { cx, cy, rx, ry } = FOE_PLATFORM;
  const ellipse = (x, y, a, b) => { c.beginPath(); c.ellipse(x, y, a, b, 0, 0, Math.PI * 2); c.fill(); };
  if (deco === "water") {
    c.save();
    c.fillStyle = "rgba(58,128,214,.55)";
    ellipse(cx, cy, rx, ry);
    c.fillStyle = "rgba(120,186,246,.45)";
    ellipse(cx, cy - 1, rx - 7, ry - 3);
    c.strokeStyle = "rgba(232,246,255,.75)";
    c.lineWidth = 1;
    for (const [a, b, y] of [[rx - 5, ry - 3, cy - 1], [rx - 15, ry - 5, cy - 2]]) {
      c.beginPath(); c.ellipse(cx, y, a, b, 0, Math.PI * 0.08, Math.PI * 0.92); c.stroke();
    }
    c.restore();
    return;
  }
  if (deco === "flying") {
    // Color del suelo alrededor de la plataforma, para taparla sin costuras. Se
    // muestrea un anillo más ancho y el relleno se funde con el suelo en el
    // borde: el óvalo plano de antes se veía como un manchón sobre el campo.
    const data = c.getImageData(0, 0, cv.width, cv.height).data;
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * Math.PI * 2;
      const x = Math.round(cx + Math.cos(a) * (rx + 7));
      const y = Math.round(cy + Math.sin(a) * (ry + 6));
      if (x < 0 || y < 0 || x >= cv.width || y >= cv.height) continue;
      const at = (y * cv.width + x) * 4;
      r += data[at]; g += data[at + 1]; b += data[at + 2]; n++;
    }
    if (n) {
      // Se tapa la losa con la franja de terreno que hay justo encima, con el
      // borde difuminado: un relleno de color plano dejaba un óvalo liso
      // (sobre hierba se comía los mechones) con pinta de manchón. Encima va
      // una veladura suave del color medio del anillo para unir las costuras.
      const ar = r / n, ag = g / n, ab = b / n;
      const R = rx + 9, Ry = ry + 9, dy = Math.round(ry * 2);
      const wet = 0.22;
      const px = data;
      for (let y = Math.max(0, Math.floor(cy - Ry)); y <= Math.min(cv.height - 1, Math.ceil(cy + Ry)); y++) {
        for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(cv.width - 1, Math.ceil(cx + R)); x++) {
          const nx = (x - cx) / R, ny = (y - cy) / Ry;
          const d = Math.sqrt(nx * nx + ny * ny);
          if (d > 1) continue;
          const dst = (y * cv.width + x) * 4;
          const src = (y - dy) * cv.width + x;
          const a = d <= 0.8 ? 1 : Math.max(0, (1 - d) / 0.2);
          const s = src >= 0 ? src * 4 : dst;
          px[dst] = px[s] * a + px[dst] * (1 - a);
          px[dst + 1] = px[s + 1] * a + px[dst + 1] * (1 - a);
          px[dst + 2] = px[s + 2] * a + px[dst + 2] * (1 - a);
          px[dst] = px[dst] * (1 - wet) + ar * wet;
          px[dst + 1] = px[dst + 1] * (1 - wet) + ag * wet;
          px[dst + 2] = px[dst + 2] * (1 - wet) + ab * wet;
        }
      }
      c.putImageData(new ImageData(px, cv.width, cv.height), 0, 0);
    }
    // Sombra de vuelo: baja y marcada. El panel del jugador (drawHpBox) cubre
    // el campo hasta y≈100 del lienzo de 240x112, así que una sombra pegada al
    // cuerpo queda debajo del panel y no se ve: el centro va en `cy + 9`, ya
    // por debajo, con degradado radial aplanado (núcleo oscuro y borde suave)
    // en vez de óvalos planos, que daban un manchón negro de bordes duros.
    const sy = cy + 9;
    c.save();
    c.translate(cx, sy);
    c.scale(1, 0.26);
    const sg = c.createRadialGradient(0, 0, 1, 0, 0, 20);
    sg.addColorStop(0, "rgba(0,0,0,.62)");
    sg.addColorStop(0.55, "rgba(0,0,0,.4)");
    sg.addColorStop(0.85, "rgba(0,0,0,.12)");
    sg.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = sg;
    c.beginPath(); c.arc(0, 0, 20, 0, Math.PI * 2); c.fill();
    c.restore();
  }
}

// Compone el campo de combate una sola vez por terreno+paleta y lo cachea.
// `deco` ("water", "flying") retoca la plataforma del rival.
export function battleBg(key, deco = null) {
  const [terrain, variant] = String(key || "grass").split(":");
  const tiles = TERRAINS.includes(terrain) ? terrain : "grass";
  const skin = variant ? `${tiles}-${variant}` : tiles;
  const slot = deco ? `${skin}|${deco}` : skin;
  if (cache.has(slot)) return cache.get(slot);
  const rec = { ready: false, canvas: null };
  cache.set(slot, rec);
  (async () => {
    const [img, buf, palText] = await Promise.all([
      loadImage(`assets/battle/${tiles}.png`),
      fetch(`assets/battle/${tiles}.map`).then(r => {
        if (!r.ok) throw new Error(`sin mapa de combate: ${tiles}`);
        return r.arrayBuffer();
      }),
      fetch(`assets/battle/${skin}.pal`).then(r => {
        if (!r.ok) throw new Error(`sin paleta de combate: ${skin}`);
        return r.text();
      })
    ]);
    const { entries: map, error: mapError } = readMap(buf);
    if (mapError) throw new Error(mapError);
    const pal = parsePal(palText);
    // La paleta que trae el PNG (banco 0) puede ser la de otro terreno: se
    // recolorea con la de este, y también los bancos 1 y 2 si cambian.
    const pngPal = await fetch(`assets/battle/${tiles}-base.json`)
      .then(r => (r.ok ? r.json() : null)).catch(() => null);
    const from = pngPal || pal.slice(0, 16);
    const same = to => to.length >= 16 && to.slice(0, 16).every((c, i) => from[i] && c[0] === from[i][0] && c[1] === from[i][1] && c[2] === from[i][2]);
    const banks = [0, 1, 2].map(k => {
      const to = pal.slice(k * 16, k * 16 + 16);
      return !to.length || same(to) ? img : reColor(img, from, to);
    });

    rec.canvas = compose(banks, map, COLS, ROWS);
    paintPlatform(rec.canvas, deco);
    rec.ready = true;
  })().catch(() => { /* si falla se queda el fondo pintado a mano */ });
  return rec;
}
