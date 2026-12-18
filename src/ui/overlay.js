// Interfaz DOM: diálogos, menús, equipo, mochila, Pokédex y avisos.
import { species, move as moveData, item as itemData, megaForm, typeName, spritePath } from "../data/index.js";
import { monImgTag } from "../core/images.js";
import { statsFor, maxHpOf, nameOf, natureInfo, abilityOf, isFainted, typesOf, megaOverrideOf, expForLevel, raiseMaxPp, PP_UP_MAX, canLearnMachine, teachMove } from "../game/pokemon.js";
import { TYPE_COLORS } from "../game/types.js";
import { Audio } from "../core/audio.js";
import { iconTag, paintIcons } from "./item-icon.js";
import { GYMS } from "../game/story.js";
import { levelCapInfo, GYM_ORDER } from "../game/levelcap.js";

const $ = sel => document.querySelector(sel);
// Escapa el texto que va a entrar en el HTML de la pantalla: nombres de
// jugador con `<`, `&` o comillas se enseñan tal cual y no rompen la caja.
const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escaparHtml = s => String(s).replace(/[&<>"']/g, c => ESCAPES[c]);
const fmtTime = s => { const hh = Math.floor(s / 3600), mm = Math.floor(s % 3600 / 60); return `${hh}h ${String(mm).padStart(2, "0")}m`; };
const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

// Foco con las cuatro flechas: lleva el foco al botón más cercano en esa
// dirección mirando dónde está cada uno en pantalla, así vale igual para la
// rejilla del menú de pausa que para una lista de una columna.
function moveFocus(wrap, dir) {
  const list = [...wrap.querySelectorAll("button:not(:disabled),input,select")].filter(n => n.offsetParent !== null);
  if (!list.length) return;
  if (!list.includes(document.activeElement)) {
    (wrap.querySelector(".menuBody button:not(:disabled)") || list[0]).focus();
    return;
  }
  const cur = document.activeElement;
  const cr = cur.getBoundingClientRect();
  const cx = cr.left + cr.width / 2, cy = cr.top + cr.height / 2;
  let best = null, bestScore = Infinity;
  for (const el of list) {
    if (el === cur) continue;
    const r = el.getBoundingClientRect();
    const dx = r.left + r.width / 2 - cx, dy = r.top + r.height / 2 - cy;
    const along = dir === "left" ? -dx : dir === "right" ? dx : dir === "up" ? -dy : dy;
    if (along <= 2) continue;
    const across = dir === "left" || dir === "right" ? Math.abs(dy) : Math.abs(dx);
    const score = along + across * 2.5;
    if (score < bestScore) { bestScore = score; best = el; }
  }
  if (best) best.focus();
}

class UIEngine {
  constructor() {
    this.root = null;
    this.busy = false;
    this.stack = [];
    this.modal = null;
    this.typer = null;
    this.speaker = null;
    this.advance = null;
    this.textEl = null;
    this.fullText = "";
    this.toastLog = [];
    // Velocidad del texto: caracteres por tick de 16 ms (0 = de golpe). Se
    // cambia desde Pausa y se guarda con la partida.
    this.textSpeeds = { normal: 2, fast: 6, instant: 0 };
    this.textSpeed = "normal";
    // Marcas de los textos ({PLAYER}, {RIVAL}). El juego registra aquí cómo se
    // llaman el jugador y su rival al arrancar (ver `setTextVars`).
    this.textVars = () => ({});
    this.onKeyBound = this.onKey.bind(this);
  }
  setTextSpeed(speed) {
    if (speed in this.textSpeeds) this.textSpeed = speed;
    return this.textSpeed;
  }
  get textSpeedLabel() {
    return { normal: "Normal", fast: "Rápido", instant: "Instantáneo" }[this.textSpeed];
  }
  init() {
    this.root = $("#ui");
    window.addEventListener("keydown", this.onKeyBound);
  }
  get currentModal() { return this.stack[this.stack.length - 1] || null; }

  onKey(e) {
    if (!this.busy) return;
    const modal = this.currentModal;
    if (!modal) return;
    // La pulsación que abre un diálogo o una pregunta no debe cerrarlo ni
    // elegir su primera opción en el acto: Input escucha antes que la interfaz
    // y el mismo evento de teclado todavía sigue vivo.
    if (modal.openedAt && e.timeStamp <= modal.openedAt) return;
    const k = e.code;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Enter", "KeyC", "KeyZ", "KeyX", "Escape", "Backspace"].includes(k)) e.preventDefault();
    if (modal.type === "dialog") {
      if (["Enter", "KeyC", "NumpadEnter"].includes(k)) { e.stopPropagation(); this.dialogAdvance(); }
      else if (["KeyX", "Escape"].includes(k)) { e.stopPropagation(); this.dialogAdvance(true); }
      return;
    }
    if (modal.type === "choice") {
      const opts = modal.options;
      const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[k];
      if (step) {
        modal.index = (modal.index + step + opts.length) % opts.length;
        this.paintChoice(modal);
        Audio.sfx("click");
      } else if (["Enter", "KeyC", "NumpadEnter"].includes(k)) {
        e.stopPropagation(); this.pickChoice(modal.index);
      } else if (["KeyX", "Escape", "Backspace"].includes(k)) {
        e.stopPropagation(); this.pickChoice(-1);
      }
      return;
    }
    if (modal.type === "menu") {
      if ((k === "Escape" || k === "KeyX" || k === "Backspace") && performance.now() - (modal.openedAt || 0) > 350) {
        e.stopPropagation(); this.closeMenu(); return;
      }
      if (["Enter", "NumpadEnter", "KeyC"].includes(k)) {
        const el = document.activeElement;
        if (el && modal.el.contains(el) && el.tagName === "BUTTON" && !el.disabled) { e.stopPropagation(); el.click(); }
        return;
      }
      const dir = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" }[k];
      if (dir) { e.preventDefault(); moveFocus(modal.el, dir); }
    }
  }

  // Cambia las marcas de los textos por su valor. Se llama en cada caja de
  // diálogo, en cada pregunta y en cada aviso, así que ningún texto puede
  // enseñar «{PLAYER}» aunque llegue por un camino que no pase por `frLine`.
  // Con `html` el valor se escapa: la pregunta y las opciones de `ask` van al
  // HTML de la pantalla, y un nombre con `<` o `&` rompería el texto (o metería
  // etiquetas). Las cajas de diálogo usan `textContent` y no se escapan.
  setTextVars(fn) { this.textVars = typeof fn === "function" ? fn : () => ({}); }
  marcas(t, html = false) {
    const v = this.textVars() || {};
    return String(t ?? "").replace(/\{(PLAYER|RIVAL)\}/g, (m, k) => {
      const valor = v[k];
      if (valor == null) return m;
      return html ? escaparHtml(valor) : String(valor);
    });
  }

  // ---------------- Diálogo ----------------
  async say(lines, opts = {}) {
    for (const item of lines) {
      const [speaker, text] = Array.isArray(item) ? item : [null, item];
      await this.message(text, { speaker, ...opts });
    }
  }
  message(text, opts = {}) {
    return new Promise(resolve => {
      this.busy = true;
      text = this.marcas(text);
      const wrap = h("div", "dialogue");
      const box = h("div", "box");
      const sp = h("div", "speaker", opts.speaker || "");
      const cls = opts.speakerClass || (opts.speaker === "Malvo" || /Umbral|Capataz/.test(opts.speaker || "") ? "villain" : opts.speaker === "Silvano" ? "legend" : "");
      if (cls) sp.classList.add(cls);
      if (!opts.speaker) sp.style.display = "none";
      const tx = h("div", "text");
      const nx = h("div", "next", "▼");
      box.append(sp, tx, nx);
      wrap.append(box);
      this.root.append(wrap);
      this.fullText = text;
      this.textEl = tx;
      this.advance = resolve;
      const perTick = this.textSpeeds[this.textSpeed] ?? 2;
      this.typing = perTick > 0;
      this.typed = perTick > 0 ? 0 : text.length;
      if (!this.typing) {
        tx.textContent = text;
        this.typer = null;
      } else {
        this.typer = setInterval(() => {
          this.typed += perTick;
          tx.textContent = text.slice(0, this.typed);
          if (this.typed >= text.length) { clearInterval(this.typer); this.typer = null; this.typing = false; }
        }, 16);
      }
      const clickHandler = () => this.dialogAdvance();
      box.addEventListener("click", clickHandler);
      this.stack.push({ type: "dialog", el: wrap, cleanup: () => { box.removeEventListener("click", clickHandler); wrap.remove(); }, openedAt: performance.now() });
    });
  }
  dialogAdvance(cancel = false) {
    const modal = this.currentModal;
    if (!modal || modal.type !== "dialog") return;
    if (this.typing) {
      clearInterval(this.typer); this.typer = null; this.typing = false;
      this.textEl.textContent = this.fullText;
      return;
    }
    Audio.sfx("click");
    const resolve = this.advance;
    this.advance = null;
    this.finishModal(modal);
    resolve();
  }
  finishModal(modal) {
    const i = this.stack.lastIndexOf(modal);
    if (i >= 0) this.stack.splice(i, 1);
    modal.cleanup?.();
    this.busy = this.stack.length > 0;
    // Los toasts viven en el mismo contenedor: al cerrar el último menú se
    // limpia la interfaz, pero no los avisos que aún tienen que verse (por
    // ejemplo «Poción usado en X»), que se quitan solos a los pocos segundos.
    if (!this.busy) {
      for (const el of [...this.root.children]) {
        if (!el.classList.contains("toast") && !el.classList.contains("toasts")) el.remove();
      }
    }
  }

  // ---------------- Elección ----------------
  async ask(question, options) {
    return new Promise(resolve => {
      this.busy = true;
      const wrap = h("div", "dialogue");
      const box = h("div", "box", `<div class="text">${this.marcas(question, true)}</div>`);
      wrap.append(box);
      const panel = h("div", "choices");
      const modal = { type: "choice", el: panel, options, index: 0, resolve, openedAt: performance.now() };
      options.forEach((opt, i) => {
        const b = h("button", "choice");
        b.innerHTML = `${this.marcas(opt.label, true)}${opt.sub ? `<span class="sub">${this.marcas(opt.sub, true)}</span>` : ""}`;
        b.addEventListener("click", () => this.pickChoice(i));
        b.addEventListener("pointerenter", () => { modal.index = i; this.paintChoice(modal); });
        panel.append(b);
      });
      this.root.append(wrap, panel);
      this.stack.push(modal);
      modal.wrap = wrap;
      modal.cleanup = () => { wrap.remove(); panel.remove(); };
      this.paintChoice(modal);
    });
  }
  paintChoice(modal) {
    [...modal.el.querySelectorAll(".choice")].forEach((b, i) => b.classList.toggle("sel", i === modal.index));
  }
  pickChoice(i) {
    const modal = this.currentModal;
    if (!modal || modal.type !== "choice") return;
    Audio.sfx(i < 0 ? "cancel" : "select");
    const resolve = modal.resolve;
    this.finishModal(modal);
    resolve(i);
  }

  // ---------------- Menú genérico ----------------
  openMenu({ title, body, footer, onClose }) {
    this.busy = true;
    const wrap = h("div", "menuWrap");
    const menu = h("div", "menu");
    const head = h("div", "menuHead", `<span>${title}</span>`);
    const close = h("button", "close", "Cerrar (X)");
    head.append(close);
    const bodyEl = h("div", "menuBody");
    if (typeof body === "string") bodyEl.innerHTML = body;
    else if (body) bodyEl.append(body);
    menu.append(head, bodyEl);
    if (footer) { const f = h("div", "menuFoot", footer); menu.append(f); }
    wrap.append(menu);
    this.root.append(wrap);
    // Marca de apertura: con X se abre el menú, y el mismo X llega a este
    // manejador en el acto y lo cerraría sin que se llegue a ver. Solo se
    // cierra si la tecla llega un poco después de abrirlo.
    const modal = { type: "menu", el: wrap, cleanup: () => wrap.remove(), onClose, openedAt: performance.now() };
    this.stack.push(modal);
    close.addEventListener("click", () => this.closeMenu());
    wrap.addEventListener("pointerdown", e => { if (e.target === wrap) this.closeMenu(); });
    setTimeout(() => { const b = bodyEl.querySelector("button,input"); b?.focus(); }, 30);
    return { close: () => this.closeMenu(), bodyEl, modal };
  }
  closeMenu() {
    const modal = this.currentModal;
    if (!modal || modal.type !== "menu") return;
    Audio.sfx("cancel");
    const cb = modal.onClose;
    this.finishModal(modal);
    cb?.();
  }
  replaceBody(bodyEl, node) { bodyEl.innerHTML = ""; bodyEl.append(node); }

  // Pila de avisos: se apilan hacia abajo en una sola capa, el mismo texto no se
  // duplica (se refresca el que ya está), nunca hay más de cuatro a la vez y
  // quedan los últimos 20 (sin repetidos) en `toastLog` para el menú.
  toastLayer() {
    let layer = this.root.querySelector(".toasts");
    if (!layer) {
      layer = h("div", "toasts");
      this.root.append(layer);
    } else if (layer.parentElement !== this.root) {
      // Si la capa acabó anidada dentro de un menú, se vuelve a colgar de #ui:
      // dos capas absolutas se dibujaban una encima de otra.
      this.root.append(layer);
    }
    return layer;
  }
  toast(text, ms = 2200) {
    if (!this.root) return;
    const key = this.marcas(text, true).replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
    if (!key) return;
    const layer = this.toastLayer();
    const dup = [...layer.children].find(el => el._key === key);
    if (dup) {
      clearTimeout(dup._timer);
      dup._timer = setTimeout(() => dup.remove(), ms);
      return;
    }
    while (layer.children.length >= 4) layer.firstElementChild.remove();
    const t = h("div", "toast", key);
    t._key = key;
    layer.append(t);
    t._timer = setTimeout(() => t.remove(), ms);
    // El registro no guarda copias: el aviso repetido vuelve arriba.
    this.toastLog = [key, ...this.toastLog.filter(t2 => t2 !== key)].slice(0, 20);
  }
  toastHistory() {
    const body = h("div");
    if (!this.toastLog.length) body.innerHTML = '<p class="emptyPad">Todavía no hay avisos en esta partida.</p>';
    for (const text of this.toastLog) {
      const row = h("div", "cardRow");
      const span = h("span", "cardValue");
      span.textContent = text;
      row.append(span);
      body.append(row);
    }
    this.openMenu({ title: "Avisos recientes", body, footer: "Del más nuevo al más antiguo · se guardan los últimos 20." });
  }

  // ---------------- Equipo ----------------
  partyScreen(game, opts = {}) {
    return new Promise(resolve => {
      let settled = false;
      const finish = v => { if (settled) return; settled = true; resolve(v); };
      const body = h("div");
      const render = () => {
        body.innerHTML = "";
        // `opts.mark(p)` devuelve la etiqueta de la fila (por ejemplo el Pokémon
        // al que sirve una piedra) o null; esas filas van primero para acertar
        // a la primera.
        const rows = game.party.map((p, i) => ({ p, i }));
        if (opts.mark) rows.sort((a, b) => (opts.mark(b.p) ? 1 : 0) - (opts.mark(a.p) ? 1 : 0));
        rows.forEach(({ p, i }) => {
          const sp = species(p.species);
          const mark = opts.mark ? opts.mark(p) : null;
          const ov = megaOverrideOf(p);
          const max = maxHpOf(p, ov);
          const pct = Math.max(0, Math.round(p.hp / max * 100));
          const held = p.heldItem ? itemData(p.heldItem) : null;
          const row = h("button", "partyRow");
          row.type = "button";
          if (mark) row.classList.add("canUse");
          row.innerHTML = `${monImgTag(p)}<div style="flex:1">
            <div class="pname">${ov?.name || nameOf(p)} ${mark ? `<span class="pill" style="color:#8fe0b4;border-color:#8fe0b488;background:#8fe0b418">${mark}</span>` : ""} ${p.isSilvano ? '<span class="pill" style="color:#f7d060;border-color:#f7d06088;background:#f7d06018">LEGENDARIO</span>' : ""} ${p.battleMega ? '<span class="pill" style="color:#bc8cff;border-color:#bc8cff88;background:#bc8cff18">MEGA</span>' : ""} ${p.shiny ? '<span class="pill shiny">✦ SHINY</span>' : ""}</div>
            <div class="meta"><span>Nv. ${p.level}</span><span>${typesOf(p, ov).map(typeName).join("/")}</span>${p.status ? `<span class="pill ${p.status}">${p.status}</span>` : ""}<span>${p.hp}/${max} PS</span>${held ? `<span class="heldIco">${iconTag(p.heldItem, held.category)}${held.name}</span>` : ""}</div>
            <div class="bar ${pct < 25 ? "hpLow" : pct < 55 ? "hpMid" : ""}"><i style="width:${pct}%"></i></div></div>`;
          row.addEventListener("click", () => {
            if (opts.onSelect) { Audio.sfx("select"); finish(i); this.closeMenu(); }
            else { this.closeMenu(); setTimeout(() => this.summary(game, i), 40); }
          });
          body.append(row);
        });
        if (!game.party.length) body.innerHTML = '<p class="emptyPad">No tienes Pokémon.</p>';
        paintIcons(body);
      };
      render();
      this.openMenu({ title: opts.title || "Equipo", body, onClose: () => finish(null) });
    });
  }
  summary(game, index, onBack) {
    const p = game.party[index];
    const sp = species(p.species);
    // Mientras dure la megaevolución la ficha enseña la forma mega.
    const ov = megaOverrideOf(p);
    const nombre = ov?.name || nameOf(p);
    const tipos = typesOf(p, ov);
    const st = statsFor(p, ov);
    const ab = abilityOf(p, ov);
    const maxPs = maxHpOf(p, ov);
    const nat = natureInfo(p.nature);
    const capInfo = levelCapInfo(game.badges || [], !!game.flags?.champion_win);
    const atCap = !capInfo.postgame && p.level >= capInfo.cap;
    // EXP: cuánto falta para el siguiente nivel y qué parte del tramo está hecha.
    const maxLvl = p.level >= 100;
    const prevAt = expForLevel(sp.growth, p.level);
    const nextAt = maxLvl ? prevAt : expForLevel(sp.growth, p.level + 1);
    const expPct = maxLvl ? 100 : Math.max(0, Math.min(100, Math.round((p.exp - prevAt) / Math.max(1, nextAt - prevAt) * 100)));
    const faltan = Math.max(0, nextAt - p.exp);
    const expText = maxLvl
      ? "Nivel máximo del juego (Nv. 100) · EXP al tope"
      : atCap
        ? `Faltan ${faltan} EXP para Nv. ${p.level + 1} · en el tope: ${capInfo.isLeague ? "no sube hasta vencer al Campeón" : "no sube hasta la próxima medalla"}`
        : `Faltan ${faltan} EXP para Nv. ${p.level + 1}`;
    const body = h("div");
    const mega = (sp.mega || []).map(k => megaForm(k)).filter(Boolean);
    body.innerHTML = `<div class="detail">
      <div><div class="sprite">${monImgTag(p)}</div>
        <div style="text-align:center;margin-top:6px;font-weight:800">${nombre}</div>
        <div style="text-align:center;font-size:11px;color:var(--dim)">${ov ? "Forma mega · " : ""}${sp.name} · Nv. ${p.level}</div></div>
      <div>
        <div class="meta" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:6px">
          ${tipos.map(t => `<span class="pill" style="color:${TYPE_COLORS[t]};border-color:${TYPE_COLORS[t]}88;background:${TYPE_COLORS[t]}18">${typeName(t)}</span>`).join("")}
          ${ov ? '<span class="pill" style="color:#bc8cff;border-color:#bc8cff88;background:#bc8cff18">MEGA</span>' : ""}
          ${p.shiny ? '<span class="pill shiny">✦ SHINY</span>' : ""}
          <span class="pill" style="color:#9ab3a4;border-color:#9ab3a466">${p.nature}</span>
        </div>
        <div class="small muted">Habilidad: <b style="color:var(--txt)">${ab?.name || "-"}</b> · Amistad: ${p.friendship}</div>
        <div class="small muted">PS ${p.hp}/${maxPs} · EXP ${p.exp}</div>
        <div class="bar" style="margin:6px 0 4px;height:6px"><i style="width:${expPct}%"></i></div>
        <div class="small muted">${expText}</div>
        <div class="small muted">Objeto: ${p.heldItem && itemData(p.heldItem) ? `<span class="heldIco">${iconTag(p.heldItem, itemData(p.heldItem).category)}${itemData(p.heldItem).name}</span>` : "ninguno"}</div>
        <div class="small muted">${capInfo.postgame ? `Sin tope: has vencido al Campeón, tu equipo puede llegar a <b style="color:var(--txt)">Nv. 100</b>` : `Nivel máximo: <b style="color:var(--txt)">Nv. ${capInfo.cap}</b> (${capInfo.leader})${atCap ? ' · <span class="pill" style="color:#f7d060;border-color:#f7d06088;background:#f7d06018">EN EL TOPE</span>' : ""}`}</div>
        <div style="margin-top:8px">
          ${["hp", "atk", "def", "spa", "spd", "spe"].map(k => `<div class="statLine"><span>${({ hp: "PS", atk: "Ataque", def: "Defensa", spa: "At. Esp.", spd: "Def. Esp.", spe: "Velocidad" })[k]}</span><span class="ln"><i style="width:${Math.min(100, st[k] / 2)}%"></i></span><b>${st[k]}</b></div>`).join("")}
        </div>
      </div></div>
      <div style="margin-top:10px">
        ${p.moves.map(m => { const md = moveData(m.key); const col = TYPE_COLORS[md?.type] || "#999"; return `<div class="partyRow" style="cursor:default;margin-bottom:6px"><span class="pill" style="color:${col};border-color:${col}88;background:${col}18;min-width:66px;text-align:center">${typeName(md?.type)}</span><div style="flex:1"><b>${md?.name || m.key}</b><div class="meta"><span>${md?.category === "physical" ? "Físico" : md?.category === "special" ? "Especial" : "Estado"}</span><span>Poder ${md?.power || "-"}</span><span>Prec. ${md?.accuracy ?? "-"}</span><span>PP ${m.pp}/${m.maxPp}</span></div></div></div>`; }).join("")}
      </div>
      ${mega.length ? `<p class="small muted" style="margin-top:8px">Megaevolución: ${mega.map(m => m.name + " (" + (m.stoneName || "Ascenso Draco") + ")").join(", ")}</p>` : ""}`;
    const footer = h("div", "rowBtns");
    footer.style.marginTop = "10px";
    const back = h("button", "bigBtn ghost", "Volver");
    back.addEventListener("click", () => { this.closeMenu(); });
    footer.append(back);
    body.append(footer);
    paintIcons(body);
    this.openMenu({ title: "Ficha de " + nombre, body, onClose: () => onBack?.() });
  }

  // ---------------- Mochila ----------------
  bagScreen(game, opts = {}) {
    return new Promise(resolve => {
      let settled = false;
      const finish = v => { if (settled) return; settled = true; resolve(v); };
      const body = h("div");
      const cats = { ball: "Poké Balls", heal: "Curación", status: "Estados", pp: "PP", candy: "Caramelos", held: "Objetos equipados", key: "Objetos clave", mega: "Megapiedras", stat: "Vitaminas", stone: "Piedras evolutivas" };
      const entries = Object.entries(game.bag).filter(([k, n]) => n > 0 && itemData(k));
      if (!entries.length) body.innerHTML = '<p class="emptyPad">La mochila está vacía.</p>';
      const ordered = entries.sort((a, b) => (cats[itemData(a[0]).category] || "Z").localeCompare(cats[itemData(b[0]).category] || "Z"));
      let lastCat = null;
      for (const [key, count] of ordered) {
        const it = itemData(key);
        if (it.category !== lastCat) { lastCat = it.category; body.append(h("div", "menuHead", cats[it.category] || "Objetos")); }
        const b = h("button", "menuItem");
        // Los objetos infinitos (el Caramelo Raro del profesor) no llevan
        // cantidad: se usan todas las veces que quieras.
        const cantidad = it.effect?.infinite ? "∞" : `×${count}`;
        b.innerHTML = `${iconTag(key, it.category)}<span style="flex:1">${it.name}<small>${it.desc || ""}</small></span><b>${cantidad}</b>`;
        b.addEventListener("click", () => {
          if (opts.onUse) { Audio.sfx("select"); finish(key); this.closeMenu(); }
          else if (it.category === "heal" || it.category === "status" || it.category === "pp") { this.menuUseItem(game, key); }
          else this.toast(it.desc || it.name);
        });
        body.append(b);
      }
      paintIcons(body);
      const footer = opts.onUse ? "" : "Los objetos de curación se usan desde aquí. En combate, úsalos desde el menú Mochila.";
      this.openMenu({ title: "Mochila", body, footer, onClose: () => finish(null) });
    });
  }
  menuUseItem(game, key, onDone) {
    const back = () => { if (onDone) onDone(); };
    const it = itemData(key);
    const body = h("div");
    game.party.forEach((p, i) => {
      const max = maxHpOf(p);
      const pct = Math.round(p.hp / max * 100);
      const row = h("button", "partyRow");
      row.innerHTML = `${monImgTag(p)}<div style="flex:1"><div class="pname">${nameOf(p)}${p.shiny ? ' <span class="pill shiny">✦ SHINY</span>' : ""}</div><div class="meta"><span>Nv. ${p.level}</span><span>${p.hp}/${max} PS</span>${p.status ? `<span class="pill ${p.status}">${p.status}</span>` : ""}</div><div class="bar ${pct < 25 ? "hpLow" : pct < 55 ? "hpMid" : ""}"><i style="width:${pct}%"></i></div></div>`;
      row.addEventListener("click", () => {
        // La lista de la mochila puede estar desactualizada si se acaba de
        // gastar el último objeto: sin esta comprobación se podía seguir
        // usando y la cantidad acababa en NaN.
        if (!((game.bag[key] || 0) > 0)) { this.toast("No te queda de ese objeto."); return; }
        const e = it.effect || {};
        // Éter y Más PP van a un movimiento concreto: se elige cuál antes de
        // gastar el objeto. Elixir y Elixir Máximo dan PP a todos de golpe.
        if (e.pp || e.ppUp) {
          // El selector de movimiento sustituye a la lista del Equipo, no se
          // abre encima: si se apilaba, al gastar el objeto el Equipo se
          // quedaba abierto y, sin unidades en la mochila, dejaba gastarlo
          // otra vez (la cuenta acababa en NaN y los PP se rellenaban gratis).
          this.closeMenu();
          this.menuItemMove(game, it, p, onDone);
          return;
        }
        // Igual que en el combate: la Cura Total no cuenta como usada si no
        // había estado que quitar (antes se gastaba sin curar nada) y solo el
        // Revivir puede apuntar a un Pokémon debilitado; a un debilitado no se
        // le curan el estado ni le rellenan los PP.
        let used = false;
        const fainted = isFainted(p);
        if (e.revive) {
          if (fainted) {
            p.hp = Math.max(1, Math.floor(max * e.revive));
            p.status = null; p.statusTurns = 0; p.toxCounter = 0;
            used = true;
          }
        } else if (!fainted) {
          if (e.heal && p.hp < max) { p.hp = Math.min(max, p.hp + e.heal); used = true; }
          if (e.cure) {
            const quita = e.cure === "all" ? !!p.status : p.status === e.cure;
            if (quita) { p.status = null; p.statusTurns = 0; p.toxCounter = 0; used = true; }
          }
          if (e.ppAll) for (const m of p.moves) if (m.pp < m.maxPp) { m.pp = e.ppAll === 9999 ? m.maxPp : Math.min(m.maxPp, m.pp + e.ppAll); used = true; }
        }
        if (!used) { this.toast("No tendría efecto ahora mismo."); return; }
        game.bag[key]--; if (game.bag[key] <= 0) delete game.bag[key];
        Audio.sfx("heal");
        this.toast(`${it.name} usado en ${nameOf(p)}.`);
        this.closeMenu();
      });
      body.append(row);
    });
    this.openMenu({ title: it.name, body, onClose: back });
  }

  // Movimiento al que se le da un objeto de PP de un solo movimiento (Éter y
  // Más PP). La lista enseña los PP que quedan y los Más PP que lleva ya.
  menuItemMove(game, it, p, onDone) {
    const e = it.effect || {};
    const body = h("div");
    p.moves.forEach(m => {
      const name = moveData(m.key)?.name || m.key;
      const ups = m.ppUps || 0;
      const ok = e.ppUp ? ups < PP_UP_MAX : m.pp < m.maxPp;
      const b = h("button", "menuItem");
      b.disabled = !ok;
      b.innerHTML = `<span style="flex:1">${name}<small>${m.pp}/${m.maxPp} PP${ups ? ` · ${ups} Más PP` : ""}</small></span>`;
      b.addEventListener("click", () => {
        if (!ok) return;
        if (!((game.bag[it.key] || 0) > 0)) { this.toast("No te queda de ese objeto."); this.closeMenu(); return; }
        if (e.ppUp) raiseMaxPp(m);
        else m.pp = e.pp === 9999 ? m.maxPp : Math.min(m.maxPp, m.pp + e.pp);
        game.bag[it.key]--; if (game.bag[it.key] <= 0) delete game.bag[it.key];
        Audio.sfx("heal");
        this.toast(`${it.name}: ${name}.`);
        this.closeMenu();
      });
      body.append(b);
    });
    if (!p.moves.length) body.append(h("p", "emptyPad", "No tiene movimientos."));
    this.openMenu({ title: `${it.name} · ${nameOf(p)}`, body, onClose: () => onDone?.() });
  }

  // ---------------- Vuelo ----------------
  // Lista de ciudades ya visitadas para la MO Vuelo. Resuelve con el id de la
  // ciudad elegida o null si se cierra.
  townMap(game, towns) {
    return new Promise(resolve => {
      let settled = false;
      const finish = v => { if (settled) return; settled = true; resolve(v); };
      const body = h("div");
      for (const t of towns) {
        const b = h("button", "menuItem");
        b.type = "button";
        b.innerHTML = `<span class="ico">✦</span><span style="flex:1">${t.name}</span>`;
        b.addEventListener("click", () => {
          Audio.sfx("select");
          // Primero se devuelve la ciudad elegida y luego se cierra: al cerrar
          // se resuelve `onClose` con null y la elección se perdía, así que
          // Vuelo cerraba el mapa de ciudades sin viajar.
          finish(t.id);
          this.closeMenu();
        });
        body.append(b);
      }
      if (!towns.length) body.append(h("p", "emptyPad", "Todavía no conoces ninguna ciudad."));
      this.openMenu({ title: "Volar", body, footer: "Solo a ciudades que ya hayas visitado.", onClose: () => finish(null) });
    });
  }

  // ---------------- MT y MO ----------------
  // Una máquina se usa desde la mochila: se elige a quién enseñarla entre los
  // Pokémon compatibles y, si ya lleva cuatro movimientos, cuál olvida. No se
  // gasta, como en Rojo Fuego.
  tmScreen(game, key) {
    const it = itemData(key);
    // Las MT usan `effect.tm` y las MO `effect.hm`; el valor ya es la clave del
    // movimiento (Corte, Vuelo, Surf, Buceo...).
    const moveKey = it?.effect?.tm || it?.effect?.hm;
    const mov = moveData(moveKey);
    if (!mov) return this.toast("Esa MT no tiene movimiento.");
    const lista = game.party.filter(p => canLearnMachine(p, moveKey));
    const body = h("div");
    const abre = () => {
      body.innerHTML = "";
      // Sin ningún compatible, se avisa en vez de dejar la lista vacía.
      if (!lista.length) {
        body.append(h("p", "emptyPad", `Ninguno de tu equipo puede aprender ${mov.name}.`));
        return;
      }
      for (const p of lista) {
        const sabe = p.moves.some(m => m.key === moveKey);
        const row = h("button", "partyRow");
        row.type = "button";
        row.innerHTML = `${monImgTag(p)}<div style="flex:1">
          <div class="pname">${nameOf(p)}${p.shiny ? ' <span class="pill shiny">✦ SHINY</span>' : ""} ${sabe ? '<span class="pill" style="color:#8fe0b4;border-color:#8fe0b488;background:#8fe0b418">YA LO SABE</span>' : ""}</div>
          <div class="meta"><span>Nv. ${p.level}</span><span>${p.moves.length}/4 movimientos</span></div></div>`;
        row.addEventListener("click", async () => {
          Audio.sfx("select");
          if (sabe) return this.toast(`${nameOf(p)} ya sabe ${mov.name}.`);
          // Con cuatro movimientos decide el jugador: cambiar uno o dejarlo.
          if (p.moves.length >= 4) {
            const r = await this.elegirCambio(p, moveKey);
            // Si cerró con X se vuelve a la lista; si eligió, se sale del todo.
            if (r !== "cancel") this.closeMenu();
            return;
          }
          teachMove(p, moveKey);
          Audio.sfx("heal");
          this.toast(`${nameOf(p)} ha aprendido ${mov.name}.`);
          this.closeMenu();
        });
        body.append(row);
      }
      paintIcons(body);
    };
    abre();
    this.openMenu({
      title: `${it.name} · ${mov.name}`,
      body,
      footer: lista.length ? `Elige a quién se la enseñas. La ${it.effect?.hm ? "MO" : "MT"} no se gasta.` : ""
    });
  }

  // Con cuatro movimientos, el jugador decide si cambia uno por `moveKey` y por
  // cuál, o si lo deja todo como está. Devuelve `true` si cambió algo, `false`
  // si decidió no cambiarlo y `"cancel"` si cerró con X.
  elegirCambio(poke, moveKey) {
    const mov = moveData(moveKey);
    return new Promise(resolve => {
      let hecho = false;
      const fin = v => { if (!hecho) { hecho = true; resolve(v); } };
      const body = h("div");
      for (const m of poke.moves) {
        const name = moveData(m.key)?.name || m.key;
        const b = h("button", "menuItem");
        b.type = "button";
        b.innerHTML = `<span style="flex:1">${name}<small>${m.pp}/${m.maxPp} PP</small></span>`;
        b.addEventListener("click", () => {
          Audio.sfx("select");
          teachMove(poke, moveKey, m.key);
          Audio.sfx("heal");
          this.toast(`${nameOf(poke)} ha olvidado ${name} y ha aprendido ${mov.name}.`);
          fin(true);
          this.closeMenu();
        });
        body.append(b);
      }
      // También se puede decir que no: se queda con sus cuatro movimientos.
      const no = h("button", "menuItem");
      no.type = "button";
      no.innerHTML = `<span style="flex:1">No cambiar ningún movimiento<small>Se queda como está</small></span>`;
      no.addEventListener("click", () => {
        Audio.sfx("cancel");
        this.toast(`${nameOf(poke)} no aprende ${mov.name}.`);
        fin(false);
        this.closeMenu();
      });
      body.append(no);
      this.openMenu({
        title: `¿Cambia ${nameOf(poke)} un movimiento por ${mov.name}?`,
        body,
        footer: `Va a aprender ${mov.name}. Elige cuál olvida o que no cambie nada.`,
        onClose: () => fin("cancel")
      });
    });
  }

  // ---------------- Pokédex ----------------
  dexScreen(game) {
    const body = h("div");
    const tabs = h("div", "tabs");
    const grid = h("div", "dexGrid");
    const gens = [[1, 151, "Kanto"], [152, 251, "Johto"], [252, 386, "Hoenn"], [387, 493, "Sinnoh"], [494, 649, "Unova"], [650, 721, "Kalos"]];
    let current = 0;
    const draw = () => {
      const [a, b] = gens[current];
      grid.innerHTML = "";
      for (let id = a; id <= b; id++) {
        const sp = species(id);
        if (!sp) continue;
        const seen = game.dexSeen.has(id), caught = game.dexCaught.has(id);
        const cell = h("div", "dexCell" + (caught ? " caught" : "") + (seen ? "" : " unknown"));
        cell.innerHTML = `<div class="num">#${String(id).padStart(3, "0")}</div><img src="${spritePath(id)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'"><div>${seen ? sp.name : "???"}</div>`;
        if (seen) cell.addEventListener("click", () => this.dexEntry(game, id));
        grid.append(cell);
      }
      [...tabs.children].forEach((t, i) => t.classList.toggle("active", i === current));
    };
    gens.forEach((g, i) => {
      const t = h("button", "tab", g[2]);
      t.addEventListener("click", () => { current = i; Audio.sfx("click"); draw(); });
      tabs.append(t);
    });
    body.append(tabs, grid);
    const seen = game.dexSeen.size, caught = game.dexCaught.size;
    this.openMenu({ title: `Pokédex · vistos ${seen} · capturados ${caught}`, body });
    draw();
  }
  dexEntry(game, id) {
    const sp = species(id);
    const st = sp.baseStats;
    const body = h("div");
    body.innerHTML = `<div class="detail"><div><div class="sprite"><img src="${spritePath(id)}" alt=""></div><div style="text-align:center;font-size:11px;color:var(--dim)">#${String(id).padStart(3, "0")}</div></div>
      <div><h3 style="margin:0">${sp.name}</h3><p class="small muted" style="margin:4px 0">${sp.genus}</p>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin:6px 0">${sp.types.map(t => `<span class="pill" style="color:${TYPE_COLORS[t]};border-color:${TYPE_COLORS[t]}88;background:${TYPE_COLORS[t]}18">${typeName(t)}</span>`).join("")}</div>
      <div class="small">PS ${st.hp} · At ${st.atk} · Df ${st.def}<br>At.E ${st.spa} · Df.E ${st.spd} · Vel ${st.spe} <b>(Total ${sp.bst})</b></div>
      <div class="small muted" style="margin-top:6px">Habilidades: ${sp.abilities.map(a => a.name).join(", ")}</div>
      <div class="small muted">Ratio de captura: ${sp.captureRate}/255 · ${sp.isLegendary ? "Legendario" : sp.isMythical ? "Mítico" : "Común"}</div>
      <div class="small muted" style="margin-top:6px">${(sp.mega || []).length ? "Megaevoluciones: " + sp.mega.map(k => megaForm(k)?.name).join(", ") : ""}</div></div></div>`;
    this.openMenu({ title: "Pokédex", body });
  }

  // ---------------- Tienda ----------------
  shopScreen(game, stock) {
    const body = h("div");
    const draw = () => {
      body.innerHTML = `<p class="small muted" style="margin:0 0 8px">Dinero: <b style="color:var(--accent2)">${game.money} ₽</b></p>`;
      for (const key of stock) {
        const it = itemData(key);
        if (!it) continue;
        const b = h("button", "menuItem");
        b.innerHTML = `${iconTag(key, it.category)}<span style="flex:1">${it.name}<small>${it.desc}</small></span><b>${it.price} ₽</b>`;
        b.disabled = game.money < it.price;
        b.addEventListener("click", () => {
          if (game.money < it.price) return;
          game.money -= it.price;
          game.bag[key] = (game.bag[key] || 0) + 1;
          Audio.sfx("select");
          this.toast(`Compraste ${it.name}.`);
          draw();
        });
        body.append(b);
      }
      paintIcons(body);
    };
    draw();
    this.openMenu({ title: "Tienda Pokémon", body, footer: "Compra con las flechas y A. X para salir." });
  }

  // Carné del jugador: sustituye a la información que antes flotaba sobre la
  // pantalla (dinero, medallas, mapa) y añade el nivel máximo de la partida.
  trainerCard(game) {
    const info = levelCapInfo(game.badges, !!game.flags?.champion_win);
    const body = h("div", "carnet");
    const row = (label, value, extra = "") => {
      const r = h("div", "cardRow", `<span class="cardLabel">${label}</span><span class="cardValue">${value}</span>${extra}`);
      body.append(r);
    };
    const dots = game.badges.map(() => '<span class="badgeDot on"></span>').join("") +
      Array.from({ length: 8 - game.badges.length }, () => '<span class="badgeDot"></span>').join("");
    const won = GYM_ORDER.map(id => GYMS[id]).filter(g => game.badges.includes(g.badge)).map(g => g.badgeName);
    body.append(h("div", "cardTop", `
      <span class="cardFace" style="background-image:url(assets/characters/red.png)"></span>
      <span class="cardWho"><b>${escaparHtml(game.name || "Fer")}</b><small>Entrenador de Pueblo Paleta</small></span>
      <span class="cardCap">${info.postgame ? "Sin tope" : `Nv. ${info.cap}`}</span>`));
    row("Dinero", `${game.money} ₽`);
    row("Medallas", `${game.badges.length}/8`, `<span class="cardDots">${dots}</span>`);
    row("Insignias", won.length ? won.join(" · ") : "Ninguna todavía");
    row("Nivel máximo", info.postgame ? "Sin tope" : `Nv. ${info.cap}`, `<span class="cardHint">${info.postgame ? "Campeón vencido · tu equipo puede llegar a Nv. 100" : `${info.isLeague ? "Alto Mando y Campeón" : info.leader} · su mejor Pokémon es Nv. ${info.top}`}</span>`);
    const capCount = info.postgame ? 0 : game.party.filter(p => p.level >= info.cap).length;
    row("En el tope", `${capCount} del equipo`, `<span class="cardHint">${info.postgame ? "Campeón vencido · sin tope" : capCount ? (info.isLeague ? "no gana EXP hasta vencer al Campeón" : "no gana EXP hasta la próxima medalla") : "todo el equipo puede entrenar"}</span>`);
    row("Pokédex", `${game.dexSeen.size} vistos · ${game.dexCaught.size} capturados`);
    row("Equipo", `${game.party.length}/6 · Caja ${game.box.length}`);
    row("Tiempo", fmtTime(game.playSeconds));
    this.openMenu({
      title: "Carné del jugador",
      body,
      footer: info.postgame
        ? "Campeón vencido: tu equipo puede llegar al Nv. 100."
        : info.isLeague
          ? "Con las ocho medallas, el tope es el del Alto Mando y el Campeón."
          : "Nadie de tu equipo pasa del nivel máximo: sube al ganar la siguiente medalla."
    });
  }
}

export const UI = new UIEngine();
