// Iconos de los objetos (assets/items/<objeto>.png), sacados de
// graphics/items/icons de pret/pokefirered con su paleta ya cocida.
// El símbolo de la categoría se queda como respaldo mientras carga o si el
// objeto no tiene icono en el decomp (Megapiedras, objetos clave inventados).
const SYMBOL = {
  ball: "◓", heal: "✚", status: "✚", pp: "✚", stat: "◆",
  held: "◆", stone: "◆", mega: "◆", key: "★"
};

// assets/items/index.json lo escribe tools/import-item-sprites.mjs.
let have = null;
const pending = new Set();
fetch("assets/items/index.json")
  .then(r => (r.ok ? r.json() : []))
  .then(list => {
    have = new Set(list);
    for (const el of pending) paint(el);
    pending.clear();
  })
  .catch(() => { have = new Set(); });

function paint(el) {
  if (el.dataset.painted) return;
  if (!have) { pending.add(el); return; }
  if (!have.has(el.dataset.item)) return;
  el.dataset.painted = "1";
  const img = new Image();
  img.className = "itemIco";
  img.width = img.height = 24;
  img.alt = "";
  img.decoding = "async";
  img.onload = () => { el.textContent = ""; el.append(img); };
  img.src = `assets/items/${el.dataset.item}.png`;
}

export function iconTag(key, category = "held", cls = "ico") {
  const symbol = SYMBOL[category] || "◆";
  return `<span class="${cls}" data-item="${key}">${symbol}</span>`;
}

// Cambia los símbolos por el sprite en cuanto el PNG está listo.
export function paintIcons(root) {
  for (const el of root.querySelectorAll("[data-item]")) paint(el);
}
