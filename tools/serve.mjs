// Servidor estático mínimo para el juego y el panel de progreso.
// Sirve siempre la carpeta del proyecto, se lance desde donde se lance.
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { spawn } from "node:child_process";
import { networkInterfaces } from "node:os";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = dirname(here);
const port = Number(process.env.PORT) || 8080;
// Por defecto escucha en todas las interfaces (0.0.0.0) para que se pueda abrir
// desde otro PC o el móvil con la IP local. Con `--local` (o HOST=127.0.0.1)
// se limita a este ordenador. `--lan` se sigue aceptando por compatibilidad.
const localOnly = process.argv.includes("--local");
const host = process.env.HOST || (localOnly ? "127.0.0.1" : "0.0.0.0");
const url = `http://127.0.0.1:${port}/`;
const lanUrls = () => {
  const out = [];
  for (const list of Object.values(networkInterfaces())) {
    for (const i of list || []) {
      if (i.family !== "IPv4" || i.internal) continue;
      out.push(`http://${i.address}:${port}/`);
    }
  }
  return out;
};
const types = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".png": "image/png", ".jpg": "image/jpeg",
  ".webp": "image/webp", ".svg": "image/svg+xml", ".ico": "image/x-icon",
  ".mp3": "audio/mpeg", ".wav": "audio/wav", ".woff2": "font/woff2"
};

function openBrowser(target) {
  if (process.env.NO_OPEN) return;
  const cmd = process.platform === "win32" ? ["cmd", ["/c", "start", "", target]]
    : process.platform === "darwin" ? ["open", [target]]
    : ["xdg-open", [target]];
  try {
    spawn(cmd[0], cmd[1], { detached: true, stdio: "ignore", windowsHide: true }).unref();
  } catch {
    // si el sistema no puede abrir el navegador, la URL ya está impresa
  }
}

const server = createServer(async (req, res) => {
  try {
    let path = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
    if (path.endsWith("/")) path += "index.html";
    const file = normalize(join(root, path));
    if (!file.startsWith(root)) { res.writeHead(403).end("403"); return; }
    const info = await stat(file);
    if (info.isDirectory()) { res.writeHead(302, { Location: path + "/" }).end(); return; }
    const body = await readFile(file);
    res.writeHead(200, {
      "Content-Type": types[extname(file).toLowerCase()] || "application/octet-stream",
      "Cache-Control": "no-cache"
    });
    res.end(body);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("404 · no encontrado");
  }
});

server.on("error", (err) => {
  if (err.code === "EADDRINUSE") {
    console.error(`El puerto ${port} ya está ocupado. Cierra el otro servidor o usa otro puerto:`);
    console.error(`  PORT=8081 node tools/serve.mjs`);
  } else {
    console.error(err.message);
  }
  process.exit(1);
});

server.listen(port, host, () => {
  console.log(`Servidor en ${url}`);
  console.log(`Juego:  ${url}`);
  console.log(`Panel:  ${url}progreso.html`);
  if (host !== "127.0.0.1") {
    const nets = lanUrls();
    if (nets.length) {
      console.log("Desde otro PC o el móvil (misma red wifi/LAN, no uses localhost):");
      for (const u of nets) console.log(`  ${u}`);
    } else {
      console.log(`Escuchando en ${host}:${port}, sin dirección de red local a la vista.`);
    }
  }
  console.log("Ctrl+C para parar.");
  openBrowser(url);
});
