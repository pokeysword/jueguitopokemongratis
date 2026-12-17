// Antes de auditar: los datos de Kanto tienen que ser los del conversor que hay
// en el árbol. Un clon viejo o un build a medias deja data/kanto/maps.json de
// otra versión, y la auditoría de mapas marca entonces decenas de puertas y
// enlaces como cortados aunque el conversor ya no los produzca así.
// Uso: node tools/check-kanto-data.mjs
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { BUILD_ID } from "./kanto-build-id.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DATA = join(ROOT, "data", "kanto", "maps.json");

let actual = null;
try {
  actual = JSON.parse(readFileSync(DATA, "utf8")).meta?.build ?? null;
} catch {
  actual = null;
}

if (actual === BUILD_ID) {
  console.log(`Datos de Kanto OK: versión ${BUILD_ID}.`);
  process.exit(0);
}

console.log(`Datos de Kanto de otra versión (${actual ?? "sin versión"} → ${BUILD_ID}): se regeneran.`);
try {
  execFileSync(process.execPath, [join(ROOT, "tools", "build-kanto.mjs")], { stdio: "inherit" });
} catch (err) {
  console.error("No se pudieron regenerar los datos de Kanto:", err.message);
  process.exit(1);
}
if (!existsSync(DATA)) {
  console.error("El conversor no escribió data/kanto/maps.json.");
  process.exit(1);
}
console.log(`Datos de Kanto regenerados: versión ${BUILD_ID}.`);
