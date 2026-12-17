// Interfaz de combate: mensajes, menús y efectos (el campo se dibuja en canvas).
import { UI } from "./overlay.js";
import { move as moveData, item as itemData, typeName } from "../data/index.js";
import { monImgTag } from "../core/images.js";
import { maxHpOf, nameOf, isFainted, typesOf, megaOverrideOf, megaFormFor } from "../game/pokemon.js";
import { TYPE_COLORS } from "../game/types.js";
import { Audio } from "../core/audio.js";
import { iconTag, paintIcons } from "./item-icon.js";
import { levelCapInfo } from "../game/levelcap.js";

const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

export class BattleUI {
  constructor(game) {
    this.game = game;
    this.root = document.getElementById("ui");
    this.text = "";
    this.fullText = "";
    this.typing = false;
    this.typer = null;
    this.typed = 0;
    this.waiting = null;
    this.listener = null;
    this.battle = null;
    this.lastHp = null;
    this._bind();
  }
  _bind() {
    this._onKey = e => {
      if (!this.waiting) return;
      if (["Enter", "KeyC", "NumpadEnter", "KeyX", "Escape"].includes(e.code)) {
        e.preventDefault(); e.stopPropagation();
        this.release();
      }
    };
    this._onClick = e => {
      if (!this.waiting) return;
      if (e.target.closest(".battleMenu,.menuWrap,.choices,.dialogue")) return;
      this.release();
    };
    window.addEventListener("keydown", this._onKey, true);
    document.getElementById("stage").addEventListener("pointerdown", this._onClick);
  }
  // Navegación con teclado de los menús de combate: flechas para moverse por
  // los botones (según su posición en pantalla, así sirve igual para la rejilla
  // de acciones que para listas), C/Enter para elegir y X/Esc para volver.
  keyNav(wrap, onBack = null) {
    const items = () => [...wrap.querySelectorAll("button:not(:disabled)")].filter(n => n.offsetParent !== null);
    const move = dir => {
      const list = items();
      if (!list.length) return;
      const cur = list.includes(document.activeElement) ? document.activeElement : list[0];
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
      (best || list[0]).focus();
      Audio.sfx("click");
    };
    const onKey = e => {
      const k = e.code;
      const arrows = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };
      const confirm = ["Enter", "NumpadEnter", "KeyC"];
      const back = ["KeyX", "Escape", "Backspace"];
      if (!arrows[k] && !confirm.includes(k) && !back.includes(k)) return;
      if (!wrap.isConnected) { off(); return; }
      e.preventDefault(); e.stopPropagation();
      if (arrows[k]) return move(arrows[k]);
      if (confirm.includes(k)) {
        const el = document.activeElement;
        if (el && wrap.contains(el) && el.tagName === "BUTTON" && !el.disabled) el.click();
        else items()[0]?.focus();
        return;
      }
      if (onBack) onBack();
    };
    const off = () => window.removeEventListener("keydown", onKey, true);
    window.addEventListener("keydown", onKey, true);
    return off;
  }

  release() {
    // Con el mensaje aún escribiéndose, el primer toque lo completa (como en la
    // caja de diálogo) y hace falta otro para cerrarlo.
    if (this.typing) { this.completeText(); return; }
    const w = this.waiting;
    this.waiting = null;
    if (w) w();
  }
  destroy() {
    window.removeEventListener("keydown", this._onKey, true);
    document.getElementById("stage")?.removeEventListener("pointerdown", this._onClick);
    clearInterval(this.typer);
    this.typer = null;
    this.typing = false;
    this.root.innerHTML = "";
    this.waiting = null;
  }

  completeText() {
    clearInterval(this.typer);
    this.typer = null;
    this.typing = false;
    this.text = this.fullText;
    this.game.battleText = this.fullText;
  }

  async msg(text, opts = {}) {
    if (opts.sfx) Audio.sfx(opts.sfx);
    clearInterval(this.typer);
    this.typer = null;
    this.fullText = text;
    // El cuadro del combate se pinta en canvas, no en la caja de diálogo, así
    // que escribe él mismo: mismos caracteres por tick que Pausa → Texto, y
    // con 0 (instantáneo) aparece entero desde el primer fotograma.
    const perTick = UI.textSpeeds[UI.textSpeed] ?? 2;
    this.typing = perTick > 0 && text.length > 0;
    this.typed = this.typing ? 0 : text.length;
    this.text = this.typing ? "" : text;
    this.game.battleText = this.text;
    if (this.typing) {
      this.typer = setInterval(() => {
        this.typed += perTick;
        this.text = text.slice(0, this.typed);
        this.game.battleText = this.text;
        if (this.typed >= text.length) this.completeText();
      }, 16);
    }
    await new Promise(resolve => { this.waiting = resolve; });
  }
  sync(battle) { this.battle = battle; this.game.battle = battle; }
  fx(kind, poke, battle) {
    if (!battle) return Promise.resolve();
    battle.fx = { kind, target: poke === battle.f ? "f" : "p", t: 0 };
    if (kind === "mega") Audio.sfx("mega");
    if (kind === "hit") Audio.sfx("hit");
    if (kind === "ball") Audio.sfx("ball");
    return Promise.resolve();
  }
  toast(text) { UI.toast(text); }
  expEvents(events, poke) {
    if (!this.battle) return;
    this.battle.notes = this.battle.notes || [];
    // `notePending` va en paralelo a `notes`: en la nota del movimiento que
    // queda pendiente guarda de quién es, para preguntar justo al enseñarla (ver
    // el final del combate en main.js).
    this.battle.notePending = this.battle.notePending || [];
    for (const e of events) {
      let nota = null, pend = null;
      if (e.t === "exp") nota = `${nameOf(poke)} gana ${e.amount} EXP.`;
      else if (e.t === "levelup") { nota = `¡${nameOf(poke)} sube al nivel ${e.level}!`; Audio.sfx("levelup"); }
      else if (e.t === "learn") nota = `${nameOf(poke)} aprende ${moveData(e.moveKey)?.name || e.moveKey}.`;
      else if (e.t === "pending") {
        nota = `${nameOf(poke)} quiere aprender ${moveData(e.moveKey)?.name || e.moveKey}.`;
        pend = { poke, moveKey: e.moveKey };
      } else if (e.t === "cap") nota = `${nameOf(poke)} ya está en el nivel máximo (Nv. ${e.level}).`;
      if (nota == null) continue;
      this.battle.notes.push(nota);
      this.battle.notePending.push(pend);
    }
  }

  // ---------------- Menús ----------------
  clearMenus() {
    this.root.querySelectorAll(".battleMenu,.menuWrap").forEach(n => n.remove());
  }

  async command(battle) {
    this.sync(battle);
    this.clearMenus();
    return new Promise(resolve => {
      const wrap = h("div", "battleMenu");
      const grid = h("div", "grid");
      const p = battle.p;
      const canMega = this.canMega(battle, p);
      let off = null;
      const finish = v => { off?.(); wrap.remove(); resolve(v); };
      // Cada orden lleva su icono, no una descripción debajo.
      const mk = (icon, label, fn, cls = "", disabled = false) => {
        const b = h("button", cls, `<span class="bIco" aria-hidden="true">${icon}</span><span>${label}</span>`);
        b.disabled = disabled;
        b.addEventListener("click", () => { Audio.sfx("select"); finish(fn()); });
        return b;
      };
      grid.append(
        mk("⚔️", "Luchar", () => ({ type: "fight" }), ""),
        mk("🎒", "Mochila", () => ({ type: "bag" })),
        mk("🔄", "Equipo", () => ({ type: "party" })),
        mk("🏃", "Huir", () => ({ type: "run" }), "", !battle.isWild)
      );
      if (canMega) {
        const mega = mk("✨", "Megaevolucionar", () => ({ type: "mega" }), "mega");
        mega.style.gridColumn = "1 / -1";
        grid.append(mega);
      }
      wrap.append(grid);
      this.root.append(wrap);
      off = this.keyNav(wrap);
      setTimeout(() => wrap.querySelector("button")?.focus(), 20);
    });
  }

  canMega(battle, poke) {
    if (!battle.megaAllowed || battle.usedMega || battle.megaFailed || poke.battleMega) return false;
    const form = megaFormFor(poke);
    return !!form && (!form.requiresMove || poke.moves.some(x => x.key === form.requiresMove));
  }

  async detailCommand(battle) {
    const cmd = battle.lastCommand;
    if (cmd?.type === "fight") return this.moves(battle);
    if (cmd?.type === "bag") return this.bag(battle);
    if (cmd?.type === "party") return this.party(battle, {});
    return this.command(battle);
  }

  async moves(battle) {
    this.sync(battle);
    this.clearMenus();
    return new Promise(resolve => {
      const wrap = h("div", "battleMenu");
      const grid = h("div", "battleMoves");
      let off = null;
      const finish = v => { off?.(); wrap.remove(); resolve(v); };
      const hasUsable = battle.p.moves.some(slot => slot.pp > 0);
      battle.p.moves.forEach((slot, i) => {
        const md = moveData(slot.key);
        const col = TYPE_COLORS[md?.type] || "#7a8a80";
        // Iconos en vez de la definición del movimiento: tipo, clase, poder,
        // precisión y PP, cada uno con su símbolo.
        const clase = md?.category === "status" ? "◌" : md?.category === "physical" ? "⚔" : "✦";
        const claseTxt = md?.category === "status" ? "Estado" : md?.category === "physical" ? "Físico" : "Especial";
        const b = h("button", "", `<span style="color:${col}">${md?.name || slot.key}</span> <span class="pp">PP ${slot.pp}/${slot.maxPp}</span><span class="mIco"><span class="chip" style="color:${col};border-color:${col}88;background:${col}18">${typeName(md?.type)}</span><span title="${claseTxt}">${clase}</span><span title="Poder">◆ ${md?.power || "-"}</span><span title="Precisión">◎ ${md?.accuracy ?? "-"}</span></span>`);
        b.disabled = slot.pp <= 0;
        b.addEventListener("click", () => { Audio.sfx("select"); finish(i); });
        grid.append(b);
      });
      if (!battle.p.moves.length) grid.innerHTML = '<p class="emptyPad">Sin movimientos: usarás Forcejeo.</p>';
      if (!hasUsable) {
        const force = h("button", "", `<span>Forcejeo</span> <span class="pp">Sin PP</span><span class="mIco"><span class="chip">???</span><span title="Físico">⚔</span><span title="Poder">◆ 50</span></span>`);
        force.addEventListener("click", () => { Audio.sfx("select"); finish(-1); });
        grid.append(force);
      }
      const back = h("button", "bigBtn ghost", "Volver");
      back.style.marginTop = "6px";
      back.addEventListener("click", () => { Audio.sfx("cancel"); finish(null); });
      wrap.append(grid, back);
      this.root.append(wrap);
      off = this.keyNav(wrap, () => { Audio.sfx("cancel"); finish(null); });
      setTimeout(() => (wrap.querySelector("button:not(:disabled)") || back)?.focus(), 20);
    });
  }

  async bag(battle) {
    this.sync(battle);
    this.clearMenus();
    return new Promise(resolve => {
      let done = false, off = null;
      const wrap = h("div", "menuWrap");
      const finish = v => { if (done) return; done = true; off?.(); wrap.remove(); resolve(v); };
      const menu = h("div", "menu");
      const head = h("div", "menuHead", "<span>Mochila</span>");
      const close = h("button", "close", "Volver (X)");
      head.append(close);
      const body = h("div", "menuBody");
      const usable = Object.entries(battle.bag).filter(([k, n]) => n > 0 && ["ball", "heal", "status", "pp"].includes(itemData(k)?.category));
      if (!usable.length) body.innerHTML = '<p class="emptyPad">No tienes objetos útiles.</p>';
      for (const [key, count] of usable) {
        const it = itemData(key);
        const b = h("button", "menuItem");
        b.innerHTML = `${iconTag(key, it.category)}<span style="flex:1">${it.name}<small>${it.desc}</small></span><b>×${count}</b>`;
        b.addEventListener("click", () => { Audio.sfx("select"); finish(key); });
        body.append(b);
      }
      paintIcons(body);
      menu.append(head, body);
      wrap.append(menu);
      this.root.append(wrap);
      const closeMenu = () => finish(null);
      close.addEventListener("click", closeMenu);
      off = this.keyNav(wrap, closeMenu);
      setTimeout(() => (body.querySelector("button:not(:disabled)") || close).focus(), 20);
    });
  }

  openParty(battle, opts = {}) {
    return new Promise(resolve => {
      let done = false, off = null;
      const wrap = h("div", "menuWrap");
      const finish = v => { if (done) return; done = true; off?.(); wrap.remove(); resolve(v); };
      this.sync(battle);
      const menu = h("div", "menu");
      const head = h("div", "menuHead", `<span>${opts.title || "Elige un Pokémon"}</span>`);
      const close = h("button", "close", "Volver (X)");
      head.append(close);
      const body = h("div", "menuBody");
      const capInfo = levelCapInfo(this.game.badges || [], !!this.game.flags?.champion_win);
      const cap = battle.levelCap ?? capInfo.cap;
      this.game.party.forEach((p, i) => {
        const ov = megaOverrideOf(p);
        const max = maxHpOf(p, ov);
        const pct = Math.max(0, Math.round(p.hp / max * 100));
        // Al usar un objeto sí se puede apuntar al Pokémon que está luchando;
        // solo al cambiar de Pokémon hay que elegir a otro.
        const cant = (opts.allowFainted ? false : isFainted(p)) || (p === battle.p && !opts.allowActive);
        const row = h("button", "partyRow");
        row.disabled = cant && !opts.allowFainted;
        row.style.opacity = row.disabled ? ".45" : "1";
        row.innerHTML = `${monImgTag(p)}<div style="flex:1"><div class="pname">${ov?.name || nameOf(p)} ${p.isSilvano ? "✦" : ""}${p.battleMega ? ' <span class="pill" style="color:#bc8cff;border-color:#bc8cff88;background:#bc8cff18">MEGA</span>' : ""}${p.shiny ? ' <span class="pill shiny">✦ SHINY</span>' : ""}</div>
          <div class="meta"><span>Nv. ${p.level}</span><span>${typesOf(p, ov).map(typeName).join("/")}</span>${p.status ? `<span class="pill ${p.status}">${p.status}</span>` : ""}<span>${p.hp}/${max} PS</span></div>
          <div class="bar ${pct < 25 ? "hpLow" : pct < 55 ? "hpMid" : ""}"><i style="width:${pct}%"></i></div></div>`;
        row.addEventListener("click", () => { Audio.sfx("select"); finish(i); });
        body.append(row);
      });
      // El tope también en combate, sin tener que salir a la pausa a mirarlo.
      body.append(h("p", "emptyPad", capInfo.postgame ? "Sin tope de nivel (Campeón vencido)" : `Nivel máximo: Nv. ${cap} (${capInfo.leader})`));
      body.lastChild.style.cssText = "padding:8px 0 2px;font-size:12px";
      menu.append(head, body);
      wrap.append(menu);
      this.root.append(wrap);
      const closeMenu = () => finish(null);
      close.addEventListener("click", closeMenu);
      off = this.keyNav(wrap, closeMenu);
      setTimeout(() => ([...body.querySelectorAll(".partyRow")].find(r => !r.disabled) || close).focus(), 20);
      if (![...body.querySelectorAll(".partyRow")].some(r => !r.disabled)) {
        body.append(h("p", "emptyPad", "No te quedan Pokémon en condiciones de luchar."));
        setTimeout(closeMenu, 80);
      }
    });
  }

  party(battle, opts = {}) {
    if (opts.forced) return this.openParty(battle, { title: "¡Tu Pokémon se debilitó! Elige otro", allowFainted: false }).then(i => i);
    return this.openParty(battle, { title: "Equipo", allowFainted: false });
  }
  choosePartyTarget(battle, item) {
    const revive = !!item.effect?.revive;
    return this.openParty(battle, { title: `Usar ${item.name} en…`, allowFainted: revive, allowActive: true }).then(i => i);
  }
}
