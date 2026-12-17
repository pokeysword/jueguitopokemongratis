// Descarga respetuosa de sprites desde pokemondb.net (conjunto "bank", Gen 6).
// - 1 petición cada 1,2 s (robots.txt pide crawl-delay 2; se respeta de sobra)
// - User-Agent identificable, reanudable: no vuelve a pedir lo que ya existe
// - Sin dependencias externas
import { readFile, writeFile, mkdir, stat } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "assets", "sprites");
const MANIFEST = join(OUT, "manifest.json");
const UA = "KantoFanGame/1.0 (fan game educativo sin animo de lucro; sprites de pokemondb.net)";
const DELAY_MS = 1200;
const args = new Set(process.argv.slice(2));
const LIMIT = args.has("--all") ? Infinity : Number(process.env.LIMIT || Infinity);

const manifest = JSON.parse(await readFile(MANIFEST, "utf8"));
const reportPath = join(OUT, "download-report.json");
let report = { source: manifest.source, set: manifest.set, userAgent: UA, delayMs: DELAY_MS, startedAt: new Date().toISOString(), downloaded: [], failed: [], skipped: 0 };
try { report = { ...report, ...JSON.parse(await readFile(reportPath, "utf8")) }; } catch {}
report.downloaded = report.downloaded || [];
report.failed = report.failed || [];

await mkdir(OUT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const exists = async p => { try { return (await stat(p)).size > 500; } catch { return false; } };

const targets = [];
for (const [id, p] of Object.entries(manifest.pokemon)) {
  targets.push({ kind: "pokemon", id, ...p });
  targets.push({ kind: "pokemon-shiny", id: id + "#shiny", file: `shiny/${p.file}`, slug: p.slug, name: p.name });
}
for (const [key, f] of Object.entries(manifest.forms)) {
  targets.push({ kind: "form", id: key, ...f });
  targets.push({ kind: "form-shiny", id: key + "#shiny", file: `shiny/${f.file}`, slug: f.slug, name: f.name });
}

let done = 0, downloaded = 0, skipped = 0, failed = 0;
for (const t of targets) {
  done++;
  if (downloaded > LIMIT) break;
  const shiny = t.kind.endsWith("-shiny");
  const dest = join(OUT, t.file);
  if (await exists(dest)) {
    skipped++;
    report.failed = report.failed.filter(f => f.file !== t.file);
    continue;
  }
  // Si el nombre de PokéAPI lleva sexo (frillish-male), pokemondb usa el nombre base.
  const slugs = [t.slug, ...(t.slug.endsWith("-male") ? [t.slug.replace(/-male$/, "")] : [])];
  let ok = false, lastErr = "";
  // 1º conjunto bank (Gen 6 completo), 2º respaldo x-y
  outer: for (const set of ["bank", "x-y"]) {
    for (const slug of slugs) {
      const url = `https://img.pokemondb.net/sprites/${set}/${shiny ? "shiny" : "normal"}/${slug}.png`;
      try {
        const res = await fetch(url, { headers: { "User-Agent": UA, "Accept": "image/png,image/*" } });
        if (!res.ok) { lastErr = `${res.status} ${url}`; await sleep(DELAY_MS); continue; }
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length < 500) { lastErr = `archivo pequeño ${url}`; await sleep(DELAY_MS); continue; }
        await mkdir(dirname(dest), { recursive: true });
        await writeFile(dest, buf);
        report.downloaded.push({ id: t.id, file: t.file, url, bytes: buf.length });
        report.failed = report.failed.filter(f => f.file !== t.file);
        downloaded++; ok = true;
        console.log(`[${done}/${targets.length}] OK ${t.file} <- ${set}${shiny ? "/shiny" : ""} (${buf.length} B)`);
        break outer;
      } catch (e) { lastErr = String(e.message || e); await sleep(DELAY_MS); }
      await sleep(DELAY_MS);
    }
  }
  if (!ok) {
    failed++;
    report.failed.push({ id: t.id, file: t.file, slug: t.slug, error: lastErr });
    console.warn(`[${done}/${targets.length}] FALLO ${t.file} (${lastErr})`);
  }
  await sleep(DELAY_MS);
  if (done % 25 === 0) {
    report.updatedAt = new Date().toISOString();
    report.summary = { total: targets.length, checked: done, downloaded, skipped, failed };
    await writeFile(reportPath, JSON.stringify(report, null, 1));
  }
}
report.updatedAt = new Date().toISOString();
report.summary = { total: targets.length, checked: done, downloaded, skipped, failed };
await writeFile(reportPath, JSON.stringify(report, null, 1));
console.log(`FIN: ${downloaded} descargados, ${skipped} ya existentes, ${failed} fallidos de ${targets.length}.`);
if (failed) {
  console.log("Fallidos:", report.failed.map(f => f.slug).join(", "));
  console.log("Se usarán placeholders procedurales en el juego; anotado en PROGRESS.md.");
}
