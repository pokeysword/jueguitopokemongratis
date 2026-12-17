// Comprueba que el conversor no dejó ningún rincón cortado en los mapas.
//
// `node tools/build-kanto.mjs` intenta abrir un paso de hasta cuatro casillas
// desde cada puerta y cada enlace que caen en un trozo de suelo sin salida a
// pie, y apunta en `meta.cutCorners` los que no pudo abrir. Los rincones que
// tocan el mar no se apuntan: se llega nadando con Surf. Esta prueba falla si
// la lista no está vacía, o si los datos son tan viejos que no la traen.
//
// Uso: node tools/test-corners.mjs
import { readFileSync } from "node:fs";

const data = JSON.parse(readFileSync(new URL("../data/kanto/maps.json", import.meta.url), "utf8"));
const lista = data.meta?.cutCorners;

if (!Array.isArray(lista)) {
  console.error("Rincones MAL: los datos no traen la lista de rincones (meta.cutCorners). Regenera con `node tools/build-kanto.mjs`.");
  process.exit(1);
}
if (lista.length) {
  console.error(`Rincones MAL: ${lista.length} rincón(es) sin salida a pie:`);
  for (const r of lista) console.error(`  · ${r}`);
  process.exit(1);
}
console.log("Rincones OK: ninguna puerta ni enlace se queda en un rincón cortado a pie; los que tocan el mar se llegan nadando.");
