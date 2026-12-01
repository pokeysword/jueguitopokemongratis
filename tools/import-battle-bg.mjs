// Importa los fondos de combate de pret/pokefirered: el decomp guarda cada
// terreno como tiles sueltos (terrain.png, 8x8) + un tilemap (terrain.bin) que
// el motor coloca sobre el campo de 240x112 px. La paleta va aparte
// (terrain.pal, tres paletas de 16 colores que el tilemap alterna) y algunos
// terrenos se repintan con otras paletas para gimnasios, líderes y la Liga.
//
// Aquí se descarga todo y el tilemap se recorta a la ventana visible (30x14
// casillas, la esquina superior izquierda) para no arrastrar los 4 KB enteros.
//
//   node tools/import-battle-bg.mjs
import { mkdirSync, writeFileSync } from "node:fs";

const TERRAINS = ["grass", "longgrass", "cave", "water", "sand", "building", "indoor"];
// Paletas alternativas que el juego usa sobre los tiles de ese terreno.
const VARIANTS = { building: ["gym"], indoor: ["1", "2", "lorelei", "bruno", "agatha", "lance", "champion"] };
const RAW = "https://raw.githubusercontent.com/pret/pokefirered/master/graphics/battle_terrain";
const W = 30, H = 14;

const get = async url => {
  const r = await fetch(url);
  if (!r.ok) return null;
  return new Uint8Array(await r.arrayBuffer());
};

// El BG del combate es de 64x32 casillas repartidas en dos bloques de pantalla
// de 32x32; la escena que se ve ocupa las 30 columnas y 14 filas de la esquina.
const entryAt = (map, row, col) => {
  const i = col < 32 ? row * 32 + col : 1024 + row * 32 + (col - 32);
  return map[i * 2] | (map[i * 2 + 1] << 8);
};

// Paleta incrustada en el PNG de tiles: es el banco 0 que el juego sustituye
// por el de cada terreno (o por el de cada miembro del Alto Mando).
const pngPalette = data => {
  const buf = Buffer.from(data);
  let o = 8;
  while (o < buf.length) {
    const len = buf.readUInt32BE(o), type = buf.toString("ascii", o + 4, o + 8);
    if (type === "PLTE") {
      return Array.from({ length: len / 3 }, (_, i) => [buf[o + 8 + i * 3], buf[o + 9 + i * 3], buf[o + 10 + i * 3]]);
    }
    o += 12 + len;
  }
  return null;
};

mkdirSync("assets/battle", { recursive: true });
const conAnim = [];
for (const terrain of TERRAINS) {
  const [png, bin, pal, animPng, animBin] = await Promise.all([
    get(`${RAW}/${terrain}/terrain.png`),
    get(`${RAW}/${terrain}/terrain.bin`),
    get(`${RAW}/${terrain}/terrain.pal`),
    get(`${RAW}/${terrain}/anim.png`),
    get(`${RAW}/${terrain}/anim.bin`)
  ]);
  if (!png || !bin) {
    console.log(`${terrain}: falta en el decomp, se omite`);
    continue;
  }
  const out = new Uint8Array(W * H * 2);
  let flips = 0, empty = 0;
  for (let row = 0; row < H; row++) {
    for (let col = 0; col < W; col++) {
      const e = entryAt(bin, row, col);
      const i = (row * W + col) * 2;
      out[i] = e & 0xff;
      out[i + 1] = e >> 8;
      if (e & 0xc00) flips++;
      if (!(e & 0x3ff)) empty++;
    }
  }
  writeFileSync(`assets/battle/${terrain}.png`, png);
  writeFileSync(`assets/battle/${terrain}.map`, out);
  const base = pngPalette(png);
  if (base) writeFileSync(`assets/battle/${terrain}-base.json`, JSON.stringify(base));
  // La capa animada es la banda de primer plano (olas, rocas, matojos): sprite
  // de 8x8 y tilemap de 32x14, que se pinta encima del campo.
  if (animPng && animBin) {
    writeFileSync(`assets/battle/${terrain}-anim.png`, animPng);
    writeFileSync(`assets/battle/${terrain}-anim.map`, animBin);
    conAnim.push(terrain);
  }
  if (pal) writeFileSync(`assets/battle/${terrain}.pal`, pal);
  const variants = [];
  for (const name of VARIANTS[terrain] || []) {
    // Las paletas alternativas (gimnasio, líder, Liga) viven todas en indoor/.
    const vpal = await get(`${RAW}/indoor/${name}.pal`);
    if (!vpal) continue;
    writeFileSync(`assets/battle/${terrain}-${name}.pal`, vpal);
    variants.push(name);
  }
  console.log(
    `${terrain}: ${png.length} B png, ${out.length} B mapa, ${flips} casillas giradas, ${empty} vacías` +
    `${animPng ? `, capa animada ${animPng.length} B` : ""}` +
    `${pal ? ", paleta propia" : ""}${variants.length ? ", paletas " + variants.join("/") : ""}`
  );
}

// Qué terrenos tienen capa animada, para no pedir anim.png a los que no.
writeFileSync("assets/battle/index.json", JSON.stringify(conAnim.sort()));
console.log(`Capa animada en: ${conAnim.join(", ")}`);
