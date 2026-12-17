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
    // Los interiores del repo (`fr:...`) no llevan el tipo en el id: lo trae
    // `interiorType`, que rellena buildKantoMap/fillKantoInterior.
    const type = map?.interiorType || id.split(":")[2];
    if (type === "gimnasio") {
      const town = map?.interiorOf || id.split(":")[1];
      return GYM_SKINS.has(town) ? `building:gym-${town}` : "building:gym";
    }
    if (type === "liga") return foe?.palette ? `indoor:${foe.palette}` : "indoor:champion";
    if (type === "torre") return "indoor:2";
    return "indoor:1";
  }
  const zone = map?.zone || map?.def?.zone || "";
  if (zone === "cueva_gris") return "cave";
  // Cuevas del juego: el Túnel Roca no lleva la zona `cueva_gris`, pero es una
  // cueva por su tipo de mapa.
  if (map?.kind === "cave") return "cave";
  if (zone === "ruta_mar") return "water";
  if (zone === "ruta_costa") return "sand";
  // Zonas con fondo propio (paletas de `tools/build-zone-palettes.mjs`): la
  // ceniza apaga la hierba, la roca de la Central Eléctrica y la Calle Victoria
  // deja el suelo gris, el bosque de la Ruta 2 lleva hierba alta y el Santuario
  // Esmeralda su verde profundo. La calle de Azulona pisa suelo de ciudad.
  if (zone === "ruta_ceniza") return "grass:ceniza";
  if (zone === "central_electrica" || zone === "ruta_anil") return "cave:gris";
  if (zone === "bosque_verdoso") return "longgrass";
  if (zone === "santuario_esmeralda") return "longgrass:santuario";
  if (zone === "ciudad_azulona") return "building";
  const tile = map?.tiles?.[y]?.[x];
  if (tile === T.SAND) return "sand";
  // Nadar en cualquier ruta da mar, no solo en las de la zona `ruta_mar`.
  if (tile === T.WATER) return "water";
  // Pueblo o ciudad: el suelo de calle del decomp.
  if (map?.kind === "town") return "building";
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
// --- Retoque de la plataforma del rival ------------------------------------
// Todo el cálculo va sobre el búfer RGBA del campo (240x112), sin canvas, para
// poder ejecutarlo tal cual en Node desde tools/test-battle-bg.mjs.

// Mezcla un color con su alfa sobre un píxel del búfer.
const mix = (buf, at, r, g, b, a) => {
  if (a <= 0) return;
  const ia = 1 - a;
  buf[at] = buf[at] * ia + r * a;
  buf[at + 1] = buf[at + 1] * ia + g * a;
  buf[at + 2] = buf[at + 2] * ia + b * a;
};

// Relleno de elipse con 4x4 submuestras por píxel: el borde queda suave, como
// el de ctx.ellipse.
function fillEllipse(buf, w, h, cx, cy, rx, ry, rgb, a) {
  const SUB = 4;
  const [r, g, b] = rgb;
  const x0 = Math.max(0, Math.floor(cx - rx)), x1 = Math.min(w - 1, Math.ceil(cx + rx));
  const y0 = Math.max(0, Math.floor(cy - ry)), y1 = Math.min(h - 1, Math.ceil(cy + ry));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      let hit = 0;
      for (let sy = 0; sy < SUB; sy++) {
        const py = (y + (sy + 0.5) / SUB - cy) / ry;
        for (let sx = 0; sx < SUB; sx++) {
          const px = (x + (sx + 0.5) / SUB - cx) / rx;
          if (px * px + py * py <= 1) hit++;
        }
      }
      if (hit) mix(buf, (y * w + x) * 4, r, g, b, a * hit / (SUB * SUB));
    }
  }
}

// Arco de elipse de 1 px (las ondas del charco), repartido bilinealmente para
// que no salga escalonado.
function strokeArc(buf, w, h, cx, cy, rx, ry, rgb, a) {
  const [r, g, b] = rgb;
  const t0 = Math.PI * 0.08, t1 = Math.PI * 0.92;
  const steps = Math.max(8, Math.ceil((t1 - t0) * Math.max(rx, ry) * 3));
  const acc = new Float32Array(w * h);
  const put = (xi, yi, wgt) => {
    if (xi >= 0 && yi >= 0 && xi < w && yi < h) acc[yi * w + xi] += wgt;
  };
  for (let i = 0; i <= steps; i++) {
    const t = t0 + (t1 - t0) * (i / steps);
    const x = cx + rx * Math.cos(t) - 0.5, y = cy + ry * Math.sin(t) - 0.5;
    const xf = Math.floor(x), yf = Math.floor(y), fx = x - xf, fy = y - yf;
    put(xf, yf, (1 - fx) * (1 - fy));
    put(xf + 1, yf, fx * (1 - fy));
    put(xf, yf + 1, (1 - fx) * fy);
    put(xf + 1, yf + 1, fx * fy);
  }
  for (let i = 0; i < acc.length; i++) if (acc[i] > 0) mix(buf, i * 4, r, g, b, a * Math.min(1, acc[i]));
}

// Alfa del degradado radial de la sombra de vuelo: las paradas que antes ponía
// ctx.createRadialGradient.
const SHADOW_STOPS = [[0, 0.62], [0.55, 0.4], [0.85, 0.12], [1, 0]];
function shadowAlpha(d) {
  if (d >= 1) return 0;
  for (let i = 1; i < SHADOW_STOPS.length; i++) {
    const t1 = SHADOW_STOPS[i][0];
    if (d <= t1) {
      const t0 = SHADOW_STOPS[i - 1][0], a0 = SHADOW_STOPS[i - 1][1], a1 = SHADOW_STOPS[i][1];
      return a0 + (a1 - a0) * (d - t0) / (t1 - t0);
    }
  }
  return 0;
}

// Retoca la plataforma del rival según cómo se apoye: los acuáticos nadan en un
// charco y los voladores flotan (se pinta encima el suelo y queda una sombra
// pequeña). No se tocan los assets, solo el búfer ya compuesto. Se exporta para
// poder probarlo en Node.
export function decoratePlatform(buf, deco, w = WIDTH, h = HEIGHT) {
  if (!deco) return buf;
  const { cx, cy, rx, ry } = FOE_PLATFORM;
  if (deco === "water") {
    fillEllipse(buf, w, h, cx, cy, rx, ry, [58, 128, 214], 0.55);
    fillEllipse(buf, w, h, cx, cy - 1, rx - 7, ry - 3, [120, 186, 246], 0.45);
    strokeArc(buf, w, h, cx, cy - 1, rx - 5, ry - 3, [232, 246, 255], 0.75);
    strokeArc(buf, w, h, cx, cy - 2, rx - 15, ry - 5, [232, 246, 255], 0.75);
    return buf;
  }
  if (deco === "flying") {
    // Color del suelo alrededor de la plataforma, para taparla sin costuras. Se
    // muestrea un anillo más ancho y el relleno se funde con el suelo en el
    // borde: el óvalo plano de antes se veía como un manchón sobre el campo.
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * Math.PI * 2;
      const x = Math.round(cx + Math.cos(a) * (rx + 7));
      const y = Math.round(cy + Math.sin(a) * (ry + 6));
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const at = (y * w + x) * 4;
      r += buf[at]; g += buf[at + 1]; b += buf[at + 2]; n++;
    }
    if (n) {
      // Se tapa la losa con la franja de terreno que hay justo encima, con el
      // borde difuminado: un relleno de color plano dejaba un óvalo liso
      // (sobre hierba se comía los mechones) con pinta de manchón. Encima va
      // una veladura suave del color medio del anillo para unir las costuras.
      const ar = r / n, ag = g / n, ab = b / n;
      const R = rx + 9, Ry = ry + 9, dy = Math.round(ry * 2);
      const wet = 0.22;
      for (let y = Math.max(0, Math.floor(cy - Ry)); y <= Math.min(h - 1, Math.ceil(cy + Ry)); y++) {
        for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(w - 1, Math.ceil(cx + R)); x++) {
          const nx = (x - cx) / R, ny = (y - cy) / Ry;
          const d = Math.sqrt(nx * nx + ny * ny);
          if (d > 1) continue;
          const dst = (y * w + x) * 4;
          const sy = y - dy;
          const src = sy >= 0 ? (sy * w + x) * 4 : dst;
          const a = d <= 0.8 ? 1 : Math.max(0, (1 - d) / 0.2);
          buf[dst] = buf[src] * a + buf[dst] * (1 - a);
          buf[dst + 1] = buf[src + 1] * a + buf[dst + 1] * (1 - a);
          buf[dst + 2] = buf[src + 2] * a + buf[dst + 2] * (1 - a);
          buf[dst] = buf[dst] * (1 - wet) + ar * wet;
          buf[dst + 1] = buf[dst + 1] * (1 - wet) + ag * wet;
          buf[dst + 2] = buf[dst + 2] * (1 - wet) + ab * wet;
        }
      }
      // Sombra de vuelo: baja y marcada. El panel del jugador (drawHpBox) cubre
      // el campo hasta y≈100 del lienzo de 240x112, así que una sombra pegada al
      // cuerpo queda debajo del panel y no se ve: el centro va en `cy + 9`, ya
      // por debajo, con degradado radial aplanado (núcleo oscuro y borde suave)
      // en vez de óvalos planos, que daban un manchón negro de bordes duros.
      const sy0 = cy + 9, RAD = 20, FLAT = 0.26;
      for (let y = Math.max(0, Math.floor(sy0 - RAD * FLAT)); y <= Math.min(h - 1, Math.ceil(sy0 + RAD * FLAT)); y++) {
        for (let x = Math.max(0, Math.floor(cx - RAD)); x <= Math.min(w - 1, Math.ceil(cx + RAD)); x++) {
          const dx = (x - cx) / RAD, dyy = (y - sy0) / (RAD * FLAT);
          const a = shadowAlpha(Math.sqrt(dx * dx + dyy * dyy));
          if (a > 0) mix(buf, (y * w + x) * 4, 0, 0, 0, a);
        }
      }
    }
    return buf;
  }
  return buf;
}

// Vuelca el retoque puro sobre el lienzo ya compuesto.
function paintPlatform(cv, deco) {
  if (!deco) return;
  const c = cv.getContext("2d");
  const data = c.getImageData(0, 0, cv.width, cv.height);
  decoratePlatform(data.data, deco, cv.width, cv.height);
  c.putImageData(data, 0, 0);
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
