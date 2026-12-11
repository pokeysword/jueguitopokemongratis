// Motor de combate por turnos, reglas de la 6.ª generación.
import { species, move as moveData, megaForm, item as itemData, typeName } from "../data/index.js";
import { typeEffect, effectivenessText } from "./types.js";
import {
  statsFor, typesOf, abilityOf, maxHpOf, nameOf, gainExp, expGain,
  evolutionTarget, isFainted, fullHeal, SILVANO
} from "./pokemon.js";
import { chance, clamp, pick, randInt, rand } from "../core/rng.js";

const STAT_ES = { hp: "PS", atk: "Ataque", def: "Defensa", spa: "Ataque Especial", spd: "Defensa Especial", spe: "Velocidad", acc: "Precisión", eva: "Evasión" };
const STATUS_ES = { par: "parálisis", slp: "sueño", frz: "congelación", brn: "quemadura", psn: "veneno", tox: "veneno grave" };
const AILMENT = { 1: "par", 2: "slp", 3: "frz", 4: "brn", 5: "psn", 6: "confusion", 8: "trap", 12: "torment", 13: "disable", 14: "yawn", 18: "leech", 21: "ingrain" };

const RECHARGE = new Set(["hyper-beam", "giga-impact", "blast-burn", "hydro-cannon", "frenzy-plant", "rock-wrecker", "roar-of-time", "prismatic-laser"]);
const CHARGE = { "solar-beam": 0, "razor-wind": 0, "skull-bash": 0, "sky-attack": 0, "freeze-shock": 0, "ice-burn": 0 };
const SEMI = new Set(["fly", "dig", "dive", "bounce", "phantom-force", "shadow-force"]);
const RECOIL = { "double-edge": 1 / 3, "take-down": 1 / 4, "brave-bird": 1 / 3, "flare-blitz": 1 / 3, "volt-tackle": 1 / 3, "wood-hammer": 1 / 3, "head-smash": 1 / 2, "submission": 1 / 4, "wild-charge": 1 / 4, "head-charge": 1 / 4 };
const BITE = new Set(["bite", "crunch", "fire-fang", "ice-fang", "thunder-fang", "poison-fang", "hyper-fang", "super-fang"]);
const PUNCH = new Set(["fire-punch", "ice-punch", "thunder-punch", "mach-punch", "bullet-punch", "drain-punch", "dynamic-punch", "focus-punch", "hammer-arm", "ice-hammer", "sky-uppercut", "comet-punch", "mega-punch", "meta-punch", "shadow-punch"]);
const CONTACTLESS = new Set(["earthquake", "surf", "flamethrower", "thunderbolt", "ice-beam", "psychic", "shadow-ball", "sludge-bomb"]);

export class Battle {
  constructor(cfg) {
    this.cfg = cfg;
    this.ui = cfg.ui;
    this.playerTeam = cfg.playerTeam;
    this.foeTeam = cfg.foeTeam;
    this.trainer = cfg.trainer || null;
    this.trainerClass = cfg.trainerClass || "Entrenador";
    this.isWild = !this.trainer;
    this.bag = cfg.bag || {};
    this.badgeCount = cfg.badgeCount || 0;
    // Tope de nivel de la partida: dos niveles por encima del siguiente líder.
    this.levelCap = cfg.levelCap || 100;
    this.megaAllowed = !!cfg.megaAllowed;
    this.usedMega = false;
    this.turn = 0;
    this.over = false;
    this.result = null;
    this.playerIndex = this.firstHealthy(this.playerTeam);
    this.foeIndex = this.firstHealthy(this.foeTeam);
    this.sides = { p: this.newSide(), f: this.newSide() };
    this.started = false;
    this.weather = null;
    this.weatherTurns = 0;
    this.runAttempts = 0;
    this.money = cfg.money || 0;
    this.caught = null;
    this.bagUsed = {};
  }
  newSide() { return { stages: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0, acc: 0, eva: 0 }, vol: {}, protectCount: 0 }; }
  firstHealthy(team) { const i = team.findIndex(p => !isFainted(p)); return i < 0 ? 0 : i; }
  get p() { return this.playerTeam[this.playerIndex]; }
  get f() { return this.foeTeam[this.foeIndex]; }
  get ps() { return this.sides.p; }
  get fs() { return this.sides.f; }
  st(poke) { return poke === this.p ? this.ps : this.fs; }
  foeOf(poke) { return poke === this.p ? this.f : this.p; }
  isPlayer(poke) { return poke === this.p; }

  // --- overrides por Megaevolución / Regresión Primigenia ---
  overrideFor(poke) {
    if (!poke.battleMega) return null;
    const m = megaForm(poke.battleMega);
    if (!m) return null;
    return { stats: m.stats, types: m.types, abilities: m.abilities };
  }
  statsOf(poke) {
    const base = statsFor(poke, this.overrideFor(poke));
    const stages = this.st(poke).stages;
    const out = { ...base };
    for (const k of ["atk", "def", "spa", "spd", "spe"]) out[k] = Math.max(1, Math.floor(base[k] * this.stageMul(stages[k])));
    if (poke.status === "par") out.spe = Math.max(1, Math.floor(out.spe / 2));
    if (poke.status === "brn" && out.atk) out.atk = Math.max(1, Math.floor(out.atk / 2));
    return { raw: base, eff: out };
  }
  stageMul(s) { return s >= 0 ? (2 + s) / 2 : 2 / (2 - s); }
  typesOf(poke) { return typesOf(poke, this.overrideFor(poke)); }
  abilityKey(poke) {
    const ov = this.overrideFor(poke);
    if (ov?.abilities?.length) return ov.abilities[0].key;
    return poke.abilityKey || abilityOf(poke)?.key;
  }
  maxHp(poke) { return maxHpOf(poke, this.overrideFor(poke)); }

  async msg(text, opts = {}) { await this.ui.msg(text, opts); }
  async sync() { this.ui.sync(this); }
  async effect(kind, poke) { if (this.ui.fx) await this.ui.fx(kind, poke, this); }

  // ===================== FLUJO PRINCIPAL =====================
  async run() {
    const names = this.playerTeam.map(p => nameOf(p)).join(", ");
    if (this.trainer) {
      await this.msg(`${this.trainerClass} ${this.trainer} te reta a un combate.`);
      await this.msg(`${this.trainer} envía a ${nameOf(this.f)}.`);
    } else {
      await this.msg(`¡Un ${nameOf(this.f)} salvaje apareció!`);
    }
    await this.msg(`¡Adelante, ${nameOf(this.p)}!`);
    await this.intimidate(this.f);
    await this.sync();
    while (!this.over) {
      this.turn++;
      if (this.turn > 400) { this.over = true; this.result = { type: "run" }; await this.msg("El combate se alarga demasiado…"); break; }
      await this.doTurn();
    }
    for (const poke of this.playerTeam) {
      if (poke.battleMega) poke.battleMega = null;
      poke.statusTurns = 0;
    }
    return this.result;
  }

  async doTurn() {
    if (this.over) return;
    const cmd = await this.ui.command(this);
    if (this.over) return;
    if (cmd.type === "run") return this.tryRun();
    if (cmd.type === "fight") {
      const idx = await this.ui.moves(this);
      if (idx == null) return this.doTurn();
      return this.fight(idx);
    }
    if (cmd.type === "bag") {
      const key = await this.ui.bag(this);
      if (!key) return this.doTurn();
      return this.playerItem(key);
    }
    if (cmd.type === "party") {
      const idx = await this.ui.party(this, {});
      if (idx == null || idx === this.playerIndex) return this.doTurn();
      return this.playerSwitch(idx);
    }
    if (cmd.type === "mega") {
      if (this.megaFailed) {
        const idx = await this.ui.moves(this);
        return idx == null ? this.doTurn() : this.fight(idx);
      }
      const ok = await this.tryMega(this.p);
      if (!ok) { this.megaFailed = true; return this.doTurn(); }
      // La megaevolución no gasta el turno: se elige movimiento y se ataca ya
      // con los stats, tipos y habilidad de la mega. La forma dura todo el
      // combate (solo se limpia al terminar la batalla).
      const idx = await this.ui.moves(this);
      return idx == null ? this.doTurn() : this.fight(idx);
    }
    if (cmd.type === "move") return this.fight(cmd.index);
  }

  async fight(moveIndex) {
    const p = this.p;
    if (p.status === "slp") {
      p.statusTurns--;
      if (p.statusTurns <= 0) { p.status = null; await this.msg(`${nameOf(p)} se despierta.`); }
      else { await this.msg(`${nameOf(p)} sigue dormido.`); return this.foeAct().then(() => this.endTurn()); }
    }
    if (p.status === "frz") {
      if (chance(20)) { p.status = null; await this.msg(`${nameOf(p)} se descongela.`); }
      else { await this.msg(`${nameOf(p)} está congelado.`); return this.foeAct().then(() => this.endTurn()); }
    }
    if (p.status === "par" && chance(25)) { await this.msg(`${nameOf(p)} está paralizado y no puede moverse.`); return this.foeAct().then(() => this.endTurn()); }
    if (this.ps.vol.flinch) { delete this.ps.vol.flinch; await this.msg(`${nameOf(p)} se amedrentó.`); return this.foeAct().then(() => this.endTurn()); }
    if (this.ps.vol.confusion > 0) {
      this.ps.vol.confusion--;
      await this.msg(`${nameOf(p)} está confuso.`);
      if (this.ps.vol.confusion <= 0) { await this.msg(`${nameOf(p)} se ha recuperado de la confusión.`); }
      else if (chance(33)) {
        const dmg = Math.max(1, Math.floor(this.damageSelf(p)));
        p.hp = Math.max(0, p.hp - dmg);
        await this.msg(`¡Se golpeó a sí mismo! (${dmg} PS)`);
        await this.checkFaint(p);
        if (this.over) return;
        return this.foeAct().then(() => this.endTurn());
      }
    }
    // Obediencia.
    if (this.disobeys(p)) {
      const r = randInt(0, 2);
      if (r === 0) { await this.msg(`${nameOf(p)} no obedece y se queda mirando al cielo.`); }
      else if (r === 1) { await this.msg(`${nameOf(p)} se distrae y no ataca.`); }
      else {
        await this.msg(`${nameOf(p)} usa un movimiento al azar por su cuenta.`);
        const idx = randInt(0, Math.max(0, p.moves.length - 1));
        await this.useMove(p, this.f, idx);
      }
      if (this.over) return;
      return this.foeAct().then(() => this.endTurn());
    }
    const m = p.moves[moveIndex] ? moveData(p.moves[moveIndex].key) : null;
    if (!m) return this.foeAct().then(() => this.endTurn());
    const foeMove = this.chooseFoeMove();
    const pPri = m.priority + this.speedOf(p) / 1e6;
    const fPri = foeMove.meta.priority + this.speedOf(this.f) / 1e6;
    if (p.status === "par") { /* velocidad ya ajustada */ }
    const playerFirst = pPri > fPri || (pPri === fPri && chance(50));
    await this.sync();
    if (playerFirst) {
      await this.useMove(p, this.f, moveIndex, foeMove.key);
      if (this.over) return;
      if (!isFainted(this.f)) await this.foeMove(foeMove);
      if (this.over) return;
    } else {
      await this.foeMove(foeMove);
      if (this.over) return;
      if (!isFainted(p)) await this.useMove(p, this.f, moveIndex, foeMove.key);
      if (this.over) return;
    }
    await this.endTurn();
  }

  speedOf(p) {
    const s = this.statsOf(p).eff.spe;
    if (p.abilityKey === "quick-claw" || p.heldItem === "garra-rapida") return s;
    return s;
  }
  disobeys(p) {
    if (p.original) return false;
    const cap = 10 + this.badgeCount * 8;
    if (p.level <= cap) return false;
    if (p.isSilvano) return p.friendship < 120 && chance(35);
    return chance(60);
  }

  // ===================== ACCIONES =====================
  // Al salir del campo se pierden las etapas y los estados volátiles, pero no
  // la megaevolución: esa forma dura todo el combate.
  async switchOut(poke) {
    const side = this.st(poke);
    side.stages = { atk: 0, def: 0, spa: 0, spd: 0, spe: 0, acc: 0, eva: 0 };
    side.vol = {};
    side.protectCount = 0;
  }

  async playerSwitch(index) {
    const next = this.playerTeam[index];
    if (!next || isFainted(next)) { await this.msg("Ese Pokémon no puede combatir."); return; }
    if (index === this.playerIndex) { await this.msg(`${nameOf(next)} ya está en el campo.`); return; }
    await this.switchOut(this.p);
    this.playerIndex = index;
    this.sides.p = this.newSide();
    await this.msg(`¡Adelante, ${nameOf(this.p)}!`);
    await this.intimidate(this.p);
    await this.sync();
    if (!this.over) return this.foeAct().then(() => this.endTurn());
  }

  async playerItem(key) {
    const it = itemData(key);
    if (!it || !(this.bag[key] > 0)) { await this.msg("No te queda de ese objeto."); return this.doTurn(); }
    if (it.category === "ball") {
      if (!this.isWild) { await this.msg("¡No puedes capturar al Pokémon de otro entrenador!"); return this.doTurn(); }
      this.bag[key]--;
      return this.tryCapture(it);
    }
    if (it.effect?.heal || it.effect?.cure || it.effect?.revive || it.effect?.pp || it.effect?.ppAll) {
      const target = await this.ui.choosePartyTarget(this, it);
      if (target == null) return;
      const poke = this.playerTeam[target];
      const ok = this.applyItem(it, poke);
      if (!ok) { await this.msg("No tendría ningún efecto ahora mismo."); return; }
      this.bag[key]--;
      await this.sync();
      return this.foeAct().then(() => this.endTurn());
    }
    await this.msg("Ese objeto no se puede usar en combate.");
  }

  applyItem(it, poke) {
    let used = false;
    const e = it.effect || {};
    if (e.revive) {
      if (!isFainted(poke)) return false;
      poke.hp = Math.max(1, Math.floor(this.maxHp(poke) * e.revive));
      used = true;
      this.ui.toast(`${nameOf(poke)} ha revivido.`);
    } else if (e.heal || e.cure) {
      // Curación y estado se aplican juntos: el Restaurador Total lleva las dos
      // cosas y antes solo gastaba la parte de PS. La Cura Total, en cambio,
      // solo cuenta como usada si había un estado que quitar: con los PS bajos
      // pero sin estado se gastaba sin curar nada.
      if (isFainted(poke)) return false;
      if (e.heal) {
        const before = poke.hp;
        poke.hp = Math.min(this.maxHp(poke), poke.hp + e.heal);
        used = poke.hp > before;
      }
      if (e.cure) {
        const quita = e.cure === "all" ? !!poke.status : poke.status === e.cure;
        if (quita) { poke.status = null; poke.statusTurns = 0; used = true; }
      }
    } else if (e.ppAll) {
      // Elixir y Elixir Máximo: PP para todos los movimientos de golpe.
      for (const m of poke.moves) if (m.pp < m.maxPp) { m.pp = e.ppAll === 9999 ? m.maxPp : Math.min(m.maxPp, m.pp + e.ppAll); used = true; }
    } else if (e.pp) {
      // Éter y Éter Máximo son de un solo movimiento: en combate se los lleva
      // el que tenga más PP gastados en números absolutos, que es el que el
      // jugador querría rellenar (un movimiento de 10 PP con 3 gastados no
      // está más vacío que uno de 40 con 10). A igualdad, el primero.
      const m = poke.moves.filter(x => x.pp < x.maxPp).sort((a, b) => (b.maxPp - b.pp) - (a.maxPp - a.pp))[0];
      if (m) { m.pp = e.pp === 9999 ? m.maxPp : Math.min(m.maxPp, m.pp + e.pp); used = true; }
    }
    if (used) this.ui.toast(`${nameOf(poke)}: ${it.name}`);
    return used;
  }

  async tryRun() {
    if (!this.isWild) { await this.msg("¡No puedes huir de un combate de entrenador!"); return this.doTurn(); }
    this.runAttempts++;
    const a = this.statsOf(this.p).eff.spe;
    const b = this.statsOf(this.f).eff.spe;
    const odds = a >= b ? 100 : Math.floor((a * 128 / Math.max(1, b)) + 30 * this.runAttempts) % 256;
    if (chance(Math.min(95, odds / 256 * 100 + 30))) {
      this.over = true; this.result = { type: "run" };
      await this.msg("¡Escapaste sin problemas!");
    } else {
      await this.msg("¡No pudiste escapar!");
      await this.foeAct();
      if (!this.over) await this.endTurn();
    }
  }

  async tryCapture(ball) {
    const f = this.f;
    const sp = species(f.species);
    const maxHp = this.maxHp(f);
    const statusBonus = f.status === "slp" || f.status === "frz" ? 2.5 : f.status ? 1.5 : 1;
    const ballMul = ball.effect.ball;
    let a = ((3 * maxHp - 2 * f.hp) * sp.captureRate * ballMul) / (3 * maxHp) * statusBonus;
    if (ballMul >= 255) a = 255;
    await this.throwBallAnim(ball);
    await this.msg(`Has lanzado una ${ball.name}.`);
    if (a >= 255) return this.finishCapture(ball);
    const b = 65536 / Math.pow(255 / Math.max(1, a), 0.25);
    let shakes = 0;
    for (let i = 0; i < 4; i++) {
      this.ballShake();
      await this.msg(i === 0 ? `${ball.name} absorbe al Pokémon…` : `La ${ball.name} se mueve…`);
      if (rand(0, 65536) < b) shakes++; else break;
    }
    if (shakes >= 4) return this.finishCapture(ball);
    await this.msg(shakes === 3 ? "¡Casi lo atrapa!" : "¡El Pokémon se liberó!");
    // La bola se abre y el rival vuelve a la arena.
    this.ballBreak();
    await this.wait(320);
    await this.foeAct();
    if (!this.over) await this.endTurn();
  }

  // Animación de captura: la bola vuela, se lleva al rival y tiembla una vez
  // por intento. El dibujo y los tiempos de cada paso están en `drawCaptureBall`
  // (main.js); aquí solo se marcan los cambios.
  wait(ms) { return new Promise(r => setTimeout(r, ms)); }

  async throwBallAnim(ball) {
    await this.effect("ball", this.f);
    if (this.fx) { this.fx.ball = ball.key; this.fx.shakes = []; this.fx.caught = false; this.fx.open = false; }
    await this.wait(700);   // vuelo, absorción y caída de la bola
  }

  // Un temblor más de la bola, en el momento en que se pide.
  ballShake() {
    if (this.fx?.kind === "ball") this.fx.shakes.push(this.fx.t);
  }

  // La bola se abre: el dibujo la pinta abierta y, al rato, desaparece.
  ballBreak() {
    const fx = this.fx;
    if (fx?.kind !== "ball") return;
    fx.open = true;
    setTimeout(() => { if (this.fx === fx) this.fx = null; }, 420);
  }

  async finishCapture(ball) {
    this.over = true;
    this.caught = this.f;
    if (this.fx?.kind === "ball") this.fx.caught = true;
    this.result = { type: "captured", caught: this.f, ball: ball.key };
    await this.msg(`¡Has capturado a ${nameOf(this.f)}!`);
  }

  // ===================== MEGAEVOLUCIÓN =====================
  async tryMega(poke) {
    if (this.usedMega) { await this.msg("Solo puedes megaevolucionar una vez por combate."); return false; }
    if (!this.megaAllowed) { await this.msg("Necesitas el Mega-Aro para megaevolucionar."); return false; }
    if (poke.battleMega) { await this.msg(`${nameOf(poke)} ya ha megaevolucionado.`); return false; }
    const options = species(poke.species)?.mega || [];
    let form = null;
    const held = poke.heldItem ? itemData(poke.heldItem) : null;
    if (held?.effect?.mega) form = megaForm(held.effect.mega);
    if (!form) for (const key of options) {
      const m = megaForm(key);
      if (m && m.baseId === poke.species && (m.requiresMove ? poke.moves.some(x => x.key === m.requiresMove) : true)) { form = m; break; }
    }
    if (!form || form.baseId !== poke.species) { await this.msg(`${nameOf(poke)} no puede megaevolucionar con lo que lleva.`); return false; }
    if (form.requiresMove && !poke.moves.some(x => x.key === form.requiresMove)) {
      await this.msg(`${nameOf(poke)} necesita conocer ${moveData(form.requiresMove)?.name || form.requiresMove} para megaevolucionar.`);
      return false;
    }
    const oldMax = this.maxHp(poke);
    poke.battleMega = form.key;
    this.usedMega = true;
    const newMax = this.maxHp(poke);
    poke.hp = Math.min(newMax, poke.hp + (newMax - oldMax));
    await this.effect("mega", poke);
    const held2 = poke.heldItem ? itemData(poke.heldItem) : null;
    await this.msg(held2?.effect?.mega === form.key && form.key.endsWith("primal")
      ? `¡El ${held2.name} reacciona! ¡${nameOf(poke)} recupera su forma primigenia!`
      : `¡${nameOf(poke)} ha megaevolucionado en ${form.name}!`);
    await this.sync();
    return true;
  }

  // ===================== DAÑO Y MOVIMIENTOS =====================
  async useMove(attacker, defender, moveIndex, foeMoveKey) {
    const slot = attacker.moves[moveIndex];
    if (!slot) return;
    const md = moveData(slot.key);
    const st = this.st(attacker);
    if (!md) { await this.msg("Pero no pasó nada…"); return; }
    // Semiturno de carga previo (Solar Beam, Vuelo, Excavar…).
    const isCharge = CHARGE[slot.key] !== undefined || SEMI.has(slot.key);
    if (isCharge && st.vol.charging !== slot.key) {
      st.vol.charging = slot.key;
      st.vol.semi = SEMI.has(slot.key);
      await this.msg(`${nameOf(attacker)} está cargando energía para ${md.name}.`);
      return;
    }
    if (st.vol.charging === slot.key) { delete st.vol.charging; delete st.vol.semi; }
    if (slot.pp <= 0) {
      const other = attacker.moves.findIndex((m, i) => i !== moveIndex && m.pp > 0);
      if (other >= 0) { await this.msg(`${md.name} no tiene PP.`); return this.useMove(attacker, defender, other); }
      await this.msg(`${nameOf(attacker)} no tiene movimientos y usa Forcejeo.`);
      await this.hit(attacker, defender, { key: "struggle", name: "Forcejeo", type: "none", category: "physical", power: 50, accuracy: null, meta: {}, statChanges: [] }, 1 / 4);
      return;
    }
    slot.pp = Math.max(0, slot.pp - 1);
    const prot = this.st(defender).vol.protect;
    if (prot) {
      await this.msg(`${nameOf(defender)} se protegió del ataque.`);
      return;
    }
    if (st.vol.recharge) {
      delete st.vol.recharge;
      await this.msg(`${nameOf(attacker)} debe recargarse.`);
      return;
    }
    if (slot.key === "protect" || slot.key === "detect") {
      if (chance(Math.max(12, 100 / Math.pow(2, st.protectCount)))) {
        st.vol.protect = true;
        st.protectCount++;
        await this.msg(`${nameOf(attacker)} se protege.`);
      } else { await this.msg("¡Pero falló!"); }
      return;
    }
    if (slot.key === "rest") {
      if (attacker.hp >= this.maxHp(attacker)) { await this.msg("Pero no tuvo efecto."); return; }
      attacker.hp = this.maxHp(attacker);
      attacker.status = "slp"; attacker.statusTurns = 2;
      await this.msg(`${nameOf(attacker)} se durmió y recuperó todos sus PS.`);
      await this.sync(); return;
    }
    if (slot.key === "belly-drum" || slot.key === "substitute" || slot.key === "counter" || slot.key === "mirror-coat" || slot.key === "destiny-bond") {
      await this.msg(`${nameOf(attacker)} usó ${md.name}.`);
      await this.msg("Pero no pasó nada…");
      return;
    }
    if (md.category === "status" && !md.power) {
      await this.msg(`${nameOf(attacker)} usó ${md.name}.`);
      const ok = await this.statusMove(attacker, defender, md, slot.key);
      if (ok === "recharge") st.vol.recharge = true;
      await this.sync();
      return;
    }
    // Movimientos de daño.
    const hits = md.meta?.minHits ? randInt(Math.min(2, md.meta.minHits), md.meta.maxHits || md.meta.minHits) : 1;
    let total = 0, lastMult = 1, anyHit = false;
    for (let h = 0; h < hits; h++) {
      const res = await this.hit(attacker, defender, md, md.meta?.drain ? md.meta.drain / 100 : 0, h === 0);
      if (res === null) break;
      if (res.dodged) break;
      anyHit = true;
      total += res.dmg;
      lastMult = res.mult;
    }
    if (!anyHit) { return; }
    // Efectos secundarios.
    const sec = md.meta || {};
    const grace = this.hasAbility(attacker, "serene-grace") ? 2 : 1;
    if (sec.ailment && chance(Math.min(100, (sec.ailmentChance || 100) * grace))) {
      await this.tryAilment(defender, AILMENT[sec.ailment], attacker);
    }
    if (sec.flinchChance && chance(Math.min(100, sec.flinchChance * grace))) this.st(defender).vol.flinch = true;
    if (md.statChanges?.length) {
      const tgt = statTarget(md) === "self" ? attacker : defender;
      for (const [stat, change] of md.statChanges) {
        if (chance(Math.min(100, (sec.statChance ?? 100) * grace))) await this.changeStat(tgt, stat, change);
      }
    }
    if (RECOIL[slot.key]) {
      const r = Math.max(1, Math.floor(total * RECOIL[slot.key]));
      attacker.hp = Math.max(0, attacker.hp - r);
      await this.msg(`${nameOf(attacker)} sufre daño de retroceso (${r} PS).`);
      await this.sync();
      await this.checkFaint(attacker);
      if (this.over) return;
    }
    if (RECHARGE.has(slot.key)) st.vol.recharge = true;
    await this.checkFaint(defender);
  }

  async statusMove(attacker, defender, md, key) {
    const sec = md.meta || {};
    const selfTarget = statTarget(md) === "self" || sec.healing > 0;
    if (key === "leech-seed") {
      if (this.typesOf(defender).includes("grass")) { await this.msg("No afecta a los Pokémon de tipo Planta."); return; }
      if (this.st(defender).vol.leech) { await this.msg("Pero ya tenía semillas plantadas."); return; }
      this.st(defender).vol.leech = true;
      await this.msg(`${nameOf(defender)} quedó sembrado con Drenadoras.`);
      return;
    }
    if (key === "toxic" || key === "poison-powder" || key === "thunder-wave" || key === "sleep-powder" || key === "spore" || key === "will-o-wisp" || key === "glare" || key === "hypnosis" || key === "sing" || key === "grass-whistle" || key === "lovely-kiss" || key === "yawn" || key === "confuse-ray" || key === "supersonic" || key === "swagger" || key === "flatter") {
      if (key === "yawn") { this.st(defender).vol.yawn = 2; await this.msg(`${nameOf(defender)} empezó a bostezar.`); return; }
      const ail = key === "toxic" ? "tox" : key === "poison-powder" ? "psn" : key === "thunder-wave" || key === "glare" ? "par"
        : key === "will-o-wisp" ? "brn" : key === "confuse-ray" || key === "supersonic" ? "confusion"
          : key === "swagger" || key === "flatter" ? "confusion" : "slp";
      if (key === "swagger") await this.changeStat(attacker, "atk", 2);
      if (key === "flatter") await this.changeStat(attacker, "spa", 1);
      const applied = await this.tryAilment(defender, ail, attacker);
      if (!applied && ail !== "confusion") await this.msg("Pero no tuvo efecto.");
      return;
    }
    if (sec.healing > 0) {
      const heal = Math.floor(this.maxHp(attacker) * sec.healing / 100);
      attacker.hp = Math.min(this.maxHp(attacker), attacker.hp + heal);
      await this.msg(`${nameOf(attacker)} recuperó ${heal} PS.`);
      await this.sync();
      return;
    }
    if (key === "haze") {
      this.ps.stages = { atk: 0, def: 0, spa: 0, spd: 0, spe: 0, acc: 0, eva: 0 };
      this.fs.stages = { ...this.ps.stages };
      await this.msg("¡Todos los cambios de estadísticas se anularon!");
      return;
    }
    if (key === "roar" || key === "whirlwind" || key === "dragon-tail" || key === "circle-throw") {
      if (this.isWild || !this.trainer) { await this.msg("¡El Pokémon salvaje huyó del combate!"); this.over = true; this.result = { type: "run" }; return; }
      const next = this.foeTeam.findIndex((p, i) => i !== this.foeIndex && !isFainted(p));
      if (next >= 0) { this.foeIndex = next; this.sides.f = this.newSide(); await this.msg(`${this.trainer} envía a ${nameOf(this.f)}.`); await this.intimidate(this.f); }
      else await this.msg("Pero no pasó nada…");
      return;
    }
    if (key === "stealth-rock" || key === "spikes" || key === "toxic-spikes" || key === "sticky-web" || key === "light-screen" || key === "reflect" || key === "rain-dance" || key === "sunny-day" || key === "sandstorm" || key === "hail" || key === "trick-room" || key === "tailwind" || key === "wonder-room" || key === "magic-room") {
      if (key === "rain-dance" || key === "sunny-day" || key === "sandstorm" || key === "hail") {
        this.weather = key; this.weatherTurns = 5;
        await this.msg(key === "rain-dance" ? "¡Empezó a llover!" : key === "sunny-day" ? "¡Los rayos de sol son intensos!" : key === "sandstorm" ? "¡Se levantó una tormenta de arena!" : "¡Empezó a granizar!");
      } else {
        this.st(attacker).vol[key] = true;
        await this.msg(`${nameOf(attacker)} preparó el campo de batalla.`);
      }
      return;
    }
    if (md.statChanges?.length) {
      const tgt = statTarget(md) === "self" ? attacker : defender;
      for (const [stat, change] of md.statChanges) await this.changeStat(tgt, stat, change);
      return;
    }
    if (sec.ailment) {
      const ail = AILMENT[sec.ailment];
      const applied = await this.tryAilment(selfTarget ? attacker : defender, ail, attacker);
      if (!applied) await this.msg("Pero no tuvo efecto.");
      return;
    }
    await this.msg("Pero no pasó nada…");
    return null;
  }

  async hit(attacker, defender, md, drainPct = 0, announce = true) {
    const name = md.name || md.key;
    if (announce) await this.msg(`${nameOf(attacker)} usó ${name}.`);
    if (this.st(defender).vol.semi && md.power) {
      await this.msg(`¡${nameOf(defender)} está en el aire y el ataque falla!`);
      return { dodged: true, dmg: 0, mult: 1 };
    }
    const acc = md.accuracy == null ? 100 : md.accuracy;
    const accStage = this.st(attacker).stages.acc - this.st(defender).stages.eva;
    let finalAcc = acc * (accStage >= 0 ? (3 + accStage) / 3 : 3 / (3 - accStage));
    if (this.hasAbility(attacker, "compound-eyes")) finalAcc *= 1.3;
    if (this.hasAbility(attacker, "no-guard") || this.hasAbility(defender, "no-guard")) finalAcc = 100;
    if (this.hasAbility(attacker, "hustle") && md.category === "physical") finalAcc *= 0.8;
    if (!chance(finalAcc)) { await this.msg("¡Pero falló!"); return { dodged: true, dmg: 0, mult: 1 }; }
    if (!md.power) { await this.msg("Pero no pasó nada…"); return { dodged: true, dmg: 0, mult: 1 }; }

    let type = md.type;
    if (type === "none") type = "normal";
    if (this.hasAbility(attacker, "pixilate") && type === "normal") type = "fairy";
    if (this.hasAbility(attacker, "refrigerate") && type === "normal") type = "ice";
    if (this.hasAbility(attacker, "aerilate") && type === "normal") type = "flying";
    if (this.hasAbility(attacker, "galvanize") && type === "normal") type = "electric";
    if (this.hasAbility(attacker, "protean")) { /* cambia tipo, simplificado */ }

    const defTypes = this.typesOf(defender);
    let mult = typeEffect(type, defTypes);
    if (this.hasAbility(defender, "wonder-guard") && mult <= 1 && type !== "none") {
      await this.msg(`${nameOf(defender)} es inmune gracias a Guarda Maravilla.`);
      return { dodged: true, dmg: 0, mult };
    }
    if (this.hasAbility(defender, "levitate") && type === "ground") {
      await this.msg(`${nameOf(defender)} flota y es inmune a los ataques de Tierra.`);
      return { dodged: true, dmg: 0, mult: 0 };
    }
    if (this.hasAbility(defender, "flash-fire") && type === "fire") {
      await this.msg(`${nameOf(defender)} absorbe el fuego.`);
      return { dodged: true, dmg: 0, mult: 0 };
    }
    if (this.hasAbility(defender, "water-absorb") && type === "water") {
      const h = Math.floor(this.maxHp(defender) / 4);
      defender.hp = Math.min(this.maxHp(defender), defender.hp + h);
      await this.msg(`${nameOf(defender)} absorbe el agua y recupera ${h} PS.`);
      await this.sync();
      return { dodged: true, dmg: 0, mult: 0 };
    }
    if (this.hasAbility(defender, "volt-absorb") && type === "electric") {
      const h = Math.floor(this.maxHp(defender) / 4);
      defender.hp = Math.min(this.maxHp(defender), defender.hp + h);
      await this.msg(`${nameOf(defender)} absorbe la electricidad y recupera ${h} PS.`);
      await this.sync();
      return { dodged: true, dmg: 0, mult: 0 };
    }
    if (this.hasAbility(defender, "sap-sipper") && type === "grass") {
      await this.changeStat(defender, "atk", 1);
      await this.msg(`${nameOf(defender)} absorbe la energía vegetal.`);
      return { dodged: true, dmg: 0, mult: 0 };
    }
    if (this.hasAbility(defender, "storm-drain") && type === "flying") {
      await this.changeStat(defender, "spa", 1);
      await this.msg(`${nameOf(defender)} absorbe el vendaval.`);
      return { dodged: true, dmg: 0, mult: 0 };
    }
    if (mult === 0) {
      await this.msg(`No afecta a ${nameOf(defender)}…`);
      return { dodged: true, dmg: 0, mult };
    }
    const ast = this.statsOf(attacker).eff;
    const dst = this.statsOf(defender).eff;
    const physical = md.category === "physical";
    let A = physical ? ast.atk : ast.spa;
    let D = physical ? dst.def : dst.spd;
    if (physical && attacker.status === "brn" && !this.hasAbility(attacker, "guts")) A = Math.floor(A * 0.5);
    if (this.hasAbility(attacker, "huge-power") || this.hasAbility(attacker, "pure-power")) A *= 2;
    if (this.hasAbility(attacker, "guts") && attacker.status) A = Math.floor(A * 1.5);
    if (this.hasAbility(attacker, "hustle") && physical) A = Math.floor(A * 1.5);
    if (physical) { /* nada más */ }

    let power = md.power;
    if (this.hasAbility(attacker, "technician") && power <= 60) power *= 1.5;
    if (this.hasAbility(attacker, "tough-claws") && (md.makesContact !== false) && physical) power *= 1.33;
    if (this.hasAbility(attacker, "strong-jaw") && BITE.has(md.key)) power *= 1.5;
    if (this.hasAbility(attacker, "iron-fist") && PUNCH.has(md.key)) power *= 1.2;
    if (this.hasAbility(attacker, "reckless") && RECOIL[md.key]) power *= 1.2;
    if (this.hasAbility(attacker, "sheer-force") && md.meta?.ailment) power *= 1.3;
    if (this.hasAbility(attacker, "mega-launcher") && /aura|pulse/.test(md.key)) power *= 1.5;
    if (this.hasAbility(attacker, "aura-esmeralda") && type === "grass") power *= 1.3;
    if (this.hasAbility(attacker, "fairy-aura") && type === "fairy") power *= 1.33;
    if (this.hasAbility(attacker, "dark-aura") && type === "dark") power *= 1.33;
    if (this.hasAbility(attacker, "aura-break")) {
      if (type === "fairy" || type === "dark") power *= 0.75;
    }
    let crit = 1;
    const critStage = md.meta?.critRate || 0;
    const critChance = critStage >= 3 ? 50 : critStage === 2 ? 25 : critStage === 1 ? 12.5 : 6.25;
    if (this.hasAbility(attacker, "super-luck")) { /* +1 etapa */ }
    if (chance(critChance)) { crit = 1.5; }
    const base = Math.floor(Math.floor(Math.floor(2 * attacker.level / 5 + 2) * power * A / Math.max(1, D)) / 50) + 2;
    let dmg = base;
    const stab = this.typesOf(attacker).includes(type) ? (this.hasAbility(attacker, "adaptability") ? 2 : 1.5) : 1;
    dmg *= stab;
    dmg *= mult;
    if (crit > 1) dmg *= crit;
    dmg *= rand(0.85, 1);
    if (this.weather === "rain-dance" && type === "water") dmg *= 1.5;
    if (this.weather === "rain-dance" && type === "fire") dmg *= 0.5;
    if (this.weather === "sunny-day" && type === "fire") dmg *= 1.5;
    if (this.weather === "sunny-day" && type === "water") dmg *= 0.5;
    if (this.hasAbility(defender, "multiscale") && defender.hp >= this.maxHp(defender)) dmg *= 0.5;
    if (this.hasAbility(defender, "thick-fat") && (type === "fire" || type === "ice")) dmg *= 0.5;
    if ((this.hasAbility(defender, "filter") || this.hasAbility(defender, "solid-rock")) && mult > 1) dmg *= 0.75;
    if (this.hasAbility(attacker, "tinted-lens") && mult < 1) dmg *= 2;
    if (this.hasAbility(attacker, "neuroforce") && mult > 1) dmg *= 1.25;
    if (this.hasAbility(attacker, "sniper") && crit > 1) dmg *= 1.5;
    const item = attacker.heldItem ? itemData(attacker.heldItem) : null;
    if (item?.effect?.held === "boost" && item.effect.type === type) dmg *= 1.2;
    const pinch = { overgrow: "grass", blaze: "fire", torrent: "water", swarm: "bug" }[this.abilityKey(attacker)];
    if (pinch && type === pinch && attacker.hp <= this.maxHp(attacker) / 3) dmg *= 1.5;
    dmg = Math.max(1, Math.floor(dmg));
    if (this.hasAbility(defender, "sturdy") && defender.hp === this.maxHp(defender) && dmg >= defender.hp) dmg = defender.hp - 1;
    const finalDmg = Math.min(dmg, defender.hp);
    defender.hp = Math.max(0, defender.hp - dmg);
    if (crit > 1) await this.msg("¡Un golpe crítico!");
    if (mult > 1) await this.msg(effectivenessText(mult));
    else if (mult < 1) await this.msg(effectivenessText(mult));
    await this.effect("hit", defender);
    await this.sync();
    await this.msg(`${nameOf(defender)} pierde ${finalDmg} PS.`);
    // Contacto: habilidades reactivas.
    if (!CONTACTLESS.has(md.key) && md.category === "physical") {
      if (this.hasAbility(defender, "static") && chance(30) && !attacker.status) await this.tryAilment(attacker, "par", defender);
      if (this.hasAbility(defender, "flame-body") && chance(30) && !attacker.status) await this.tryAilment(attacker, "brn", defender);
      if (this.hasAbility(defender, "poison-point") && chance(30) && !attacker.status) await this.tryAilment(attacker, "psn", defender);
      if (this.hasAbility(defender, "effect-spore") && chance(30) && !attacker.status) await this.tryAilment(attacker, pick(["par", "psn", "slp"]), defender);
      if (this.hasAbility(defender, "rough-skin") || this.hasAbility(defender, "iron-barbs")) {
        const r = Math.max(1, Math.floor(this.maxHp(attacker) / 8));
        attacker.hp = Math.max(0, attacker.hp - r);
        await this.msg(`${nameOf(attacker)} sufre ${r} PS de daño por el contacto.`);
        await this.sync();
      }
    }
    if (drainPct > 0) {
      const heal = Math.max(1, Math.floor(finalDmg * drainPct));
      attacker.hp = Math.min(this.maxHp(attacker), attacker.hp + heal);
      await this.msg(`${nameOf(attacker)} drena ${heal} PS.`);
      await this.sync();
    }
    const defItem = defender.heldItem ? itemData(defender.heldItem) : null;
    if (defItem?.effect?.held === "focusband" && defender.hp === 0 && chance(10)) defender.hp = 1;
    return { dmg: finalDmg, mult, crit };
  }

  async changeStat(poke, stat, change) {
    if (!STAT_ES[stat]) return;
    const side = this.st(poke);
    const cur = side.stages[stat] || 0;
    const next = clamp(cur + change, -6, 6);
    if (next === cur) {
      await this.msg(`${STAT_ES[stat]} de ${nameOf(poke)} no puede ${change > 0 ? "subir" : "bajar"} más.`);
      return;
    }
    side.stages[stat] = next;
    await this.msg(`${STAT_ES[stat]} de ${nameOf(poke)} ${change > 0 ? "subió" : "bajó"}${Math.abs(change) > 1 ? " mucho" : ""}.`);
    await this.sync();
  }

  async tryAilment(poke, ail, source = null) {
    if (!ail) return false;
    if (ail === "confusion") {
      if (this.st(poke).vol.confusion > 0) return false;
      this.st(poke).vol.confusion = randInt(2, 5);
      await this.msg(`${nameOf(poke)} está confuso.`);
      return true;
    }
    if (ail === "trap") { this.st(poke).vol.trap = randInt(4, 5); await this.msg(`${nameOf(poke)} queda atrapado.`); return true; }
    if (ail === "yawn") { this.st(poke).vol.yawn = 2; return true; }
    if (ail === "leech") { this.st(poke).vol.leech = true; return true; }
    if (poke.status) return false;
    const key = this.abilityKey(poke);
    if (ail === "par" && (key === "limber" || key === "sweet-veil")) return false;
    if (ail === "slp" && (key === "insomnia" || key === "vital-spirit" || key === "sweet-veil")) return false;
    if (ail === "frz" && (key === "magma-armor" || key === "water-veil" || key === "sweet-veil")) return false;
    if (ail === "brn" && (key === "water-veil" || key === "water-bubble" || key === "sweet-veil")) return false;
    if ((ail === "psn" || ail === "tox") && (key === "immunity" || key === "past-veil" || key === "sweet-veil")) return false;
    if (this.typesOf(poke).includes("poison") && (ail === "psn" || ail === "tox")) return false;
    if (this.typesOf(poke).includes("poison") && (key === "poison-heal")) return false;
    if (this.typesOf(poke).includes("fire") && ail === "brn") return false;
    if (this.typesOf(poke).includes("electric") && ail === "par") return false;
    if (this.typesOf(poke).includes("ice") && ail === "frz") return false;
    if (this.typesOf(poke).includes("grass") && (ail === "slp" || key === "grass-pelt")) { if (ail === "slp") return false; }
    poke.status = ail;
    poke.statusTurns = ail === "slp" ? randInt(1, 3) : 0;
    poke.toxCounter = ail === "tox" ? 1 : 0;
    await this.msg(`${nameOf(poke)} sufre ${STATUS_ES[ail] || ail}!`);
    if (key === "synchronize" && source && !source.status && !this.typesOf(source).includes(ail === "brn" ? "fire" : ail)) {
      source.status = ail; source.statusTurns = poke.statusTurns;
      await this.msg(`${nameOf(poke)} sincroniza su estado con ${nameOf(source)}.`);
    }
    await this.sync();
    return true;
  }

  hasAbility(poke, key) {
    if (this.overrideFor(poke) === null && poke.battleMega) return false;
    return this.abilityKey(poke) === key;
  }
  async intimidate(poke) {
    if (this.hasAbility(poke, "intimidate")) {
      const foe = this.foeOf(poke);
      if (!isFainted(foe)) { await this.msg(`${nameOf(poke)} intimida a ${nameOf(foe)}.`); await this.changeStat(foe, "atk", -1); }
    }
  }

  // ===================== IA =====================
  chooseFoeMove() {
    const f = this.f;
    const p = this.p;
    const usable = f.moves.map((m, i) => ({ i, md: moveData(m.key), pp: m.pp })).filter(x => x.md && x.pp > 0);
    if (!usable.length) return { key: "struggle", meta: { priority: 0 }, index: -1 };
    const scored = usable.map(u => {
      const md = u.md;
      let score = 0;
      if (md.power) {
        const mult = typeEffect(md.type, this.typesOf(p));
        const stab = this.typesOf(f).includes(md.type) ? 1.5 : 1;
        score = md.power * mult * stab * ((md.accuracy ?? 100) / 100);
        if (md.meta?.ailment && score > 0) score += 12;
        if (md.meta?.drain) score += 8;
        if (md.category === "status") score = 0;
      } else {
        const sec = md.meta || {};
        if (sec.healing) score = f.hp < this.maxHp(f) * 0.45 ? 90 - (f.hp / this.maxHp(f)) * 60 : 0;
        else if (md.statChanges?.length) score = this.turn < 3 ? 42 : 12;
        else if (sec.ailment && !p.status) score = 38;
        else score = 8;
      }
      return { ...u, score };
    }).sort((a, b) => b.score - a.score);
    const best = scored[0];
    if (!best || best.score <= 0) {
      const dmg = scored.filter(s => s.md.power).sort((a, b) => b.score - a.score)[0];
      if (dmg) return { key: dmg.md.key, meta: dmg.md, index: dmg.i };
    }
    if (chance(15) && scored.length > 1) {
      const alt = pick(scored.slice(0, 2));
      return { key: alt.md.key, meta: alt.md, index: alt.i };
    }
    const chosen = best || scored[0];
    return { key: chosen.md.key, meta: chosen.md, index: chosen.i };
  }

  async foeMove(chosen) {
    const f = this.f, p = this.p;
    if (isFainted(f)) return;
    if (chosen.key === "struggle") {
      await this.msg(`${nameOf(f)} usa Forcejeo.`);
      await this.hit(f, p, { key: "struggle", name: "Forcejeo", type: "normal", category: "physical", power: 50, accuracy: null, meta: {}, statChanges: [] });
      await this.checkFaint(p);
      return;
    }
    if (f.status === "slp") {
      f.statusTurns--;
      if (f.statusTurns <= 0) { f.status = null; await this.msg(`${nameOf(f)} se despierta.`); }
      else { await this.msg(`${nameOf(f)} sigue dormido.`); return; }
    }
    if (f.status === "frz") {
      if (chance(20)) { f.status = null; await this.msg(`${nameOf(f)} se descongela.`); }
      else { await this.msg(`${nameOf(f)} está congelado.`); return; }
    }
    if (f.status === "par" && chance(25)) { await this.msg(`${nameOf(f)} está paralizado y no puede moverse.`); return; }
    if (this.fs.vol.flinch) { delete this.fs.vol.flinch; await this.msg(`${nameOf(f)} se amedrentó.`); return; }
    if (this.fs.vol.confusion > 0) {
      this.fs.vol.confusion--;
      if (chance(33)) {
        const dmg = Math.max(1, Math.floor(this.maxHp(f) / 8));
        f.hp = Math.max(0, f.hp - dmg);
        await this.msg(`¡${nameOf(f)} se golpeó a sí mismo! (${dmg} PS)`);
        await this.checkFaint(f);
        return;
      }
    }
    await this.useMove(f, p, chosen.index, null);
    if (!this.over) await this.checkFaint(p);
  }

  async foeAct() {
    if (this.over) return;
    if (isFainted(this.f)) { await this.replaceFoe(); if (this.over) return; }
    if (isFainted(this.p)) { await this.playerFaint(); if (this.over) return; }
    await this.foeMove(this.chooseFoeMove());
  }

  async replaceFoe() {
    const next = this.foeTeam.findIndex((p, i) => i > this.foeIndex && !isFainted(p));
    if (next < 0) {
      this.over = true;
      this.result = { type: "win" };
      if (this.trainer) await this.msg(`¡Has derrotado a ${this.trainer}!`);
      return;
    }
    this.foeIndex = next;
    this.sides.f = this.newSide();
    await this.msg(`${this.trainer} envía a ${nameOf(this.f)}.`);
    await this.intimidate(this.f);
    await this.sync();
  }

  async playerFaint() {
    await this.msg(`${nameOf(this.p)} se debilitó.`);
    await this.effect("faint", this.p);
    const healthy = this.playerTeam.map((p, i) => ({ p, i })).filter(x => !isFainted(x.p));
    if (!healthy.length) {
      this.over = true;
      this.result = { type: "lose" };
      await this.msg("No te quedan Pokémon en condiciones…");
      return;
    }
    let idx = await this.ui.party(this, { forced: true });
    if (idx == null || isFainted(this.playerTeam[idx]) || idx === this.playerIndex) {
      // Si la elección no es válida, entra el primer Pokémon sano disponible.
      const alt = healthy.find(x => x.i !== this.playerIndex) || healthy[0];
      if (!alt) { this.over = true; this.result = { type: "lose" }; return; }
      idx = alt.i;
    }
    this.playerIndex = idx;
    this.sides.p = this.newSide();
    await this.msg(`¡Adelante, ${nameOf(this.p)}!`);
    await this.intimidate(this.p);
    await this.sync();
  }

  async checkFaint(poke) {
    if (isFainted(poke)) {
      if (poke === this.f) {
        await this.msg(`${nameOf(poke)} se debilitó.`);
        await this.effect("faint", poke);
        this.giveExp(poke);
        if (!this.trainer) {
          this.over = true;
          this.result = { type: "win" };
        } else {
          await this.replaceFoe();
        }
      } else {
        // La forma mega dura hasta que el Pokémon cae.
        if (poke.battleMega) poke.battleMega = null;
        await this.playerFaint();
      }
      await this.sync();
    }
  }

  giveExp(foe) {
    const gain = expGain(foe.species, foe.level, !!this.trainer);
    const p = this.p;
    if (isFainted(p)) return;
    const events = gainExp(p, gain, this.levelCap);
    this.ui.expEvents(events, p);
    // Si está en el tope no suma experiencia: se avisa una vez por combate
    // para que no parezca que el combate se ha roto.
    if (events.some(e => e.t === "cap")) {
      this.capTold = this.capTold || new Set();
      if (!this.capTold.has(p)) {
        this.capTold.add(p);
        this.ui.toast?.(`${nameOf(p)} está en el nivel máximo de la partida (Nv. ${p.level}).`);
      }
    }
    if (p.friendship != null) p.friendship = Math.min(255, p.friendship + 2);
  }

  async endTurn() {
    if (this.over) return;
    if (this.weather) {
      this.weatherTurns--;
      if (this.weatherTurns <= 0) { await this.msg("El tiempo vuelve a la normalidad."); this.weather = null; }
    }
    for (const side of ["p", "f"]) {
      const poke = side === "p" ? this.p : this.f;
      if (!poke || isFainted(poke)) continue;
      const st = this.sides[side];
      st.vol.protect = false;
      // Restos / bayas.
      if (poke.heldItem) {
        const it = itemData(poke.heldItem);
        const held = it?.effect?.held;
        if (held === "leftovers" && poke.hp < this.maxHp(poke)) {
          const h = Math.max(1, Math.floor(this.maxHp(poke) / 16));
          poke.hp = Math.min(this.maxHp(poke), poke.hp + h);
          await this.msg(`${nameOf(poke)} recupera PS con Restos.`);
        }
        if ((held === "sitrus" || held === "oran") && poke.hp <= this.maxHp(poke) / 2) {
          const h = held === "sitrus" ? Math.floor(this.maxHp(poke) / 4) : 10;
          poke.hp = Math.min(this.maxHp(poke), poke.hp + h);
          poke.heldItem = null;
          await this.msg(`${nameOf(poke)} come su baya y recupera ${h} PS.`);
        }
        if (held === "lum" && poke.status) {
          poke.status = null; poke.statusTurns = 0; poke.heldItem = null;
          await this.msg(`${nameOf(poke)} come su Baya Lum y se cura.`);
        }
        if (held === "aspear" && poke.status === "frz") {
          poke.status = null; poke.statusTurns = 0; poke.heldItem = null;
          await this.msg(`${nameOf(poke)} come su Baya Frambu y deja de estar congelado.`);
        }
        // La Baya Zidra devuelve 10 PP al primer movimiento que se queda a cero.
        if (held === "leppa" && poke.moves?.some(m => m.pp <= 0)) {
          const mov = poke.moves.find(m => m.pp <= 0);
          mov.pp = Math.min(mov.maxPp, mov.pp + 10);
          poke.heldItem = null;
          await this.msg(`${nameOf(poke)} come su Baya Zidra y recupera PP.`);
        }
      }
      if (this.hasAbility(poke, "aura-esmeralda") && poke.hp < this.maxHp(poke)) {
        const h = Math.max(1, Math.floor(this.maxHp(poke) / 16));
        poke.hp = Math.min(this.maxHp(poke), poke.hp + h);
        await this.msg(`El Aura Esmeralda de ${nameOf(poke)} le devuelve ${h} PS.`);
      }
      // Estados.
      if (poke.status === "brn" && !this.hasAbility(poke, "magic-guard")) {
        const d = Math.max(1, Math.floor(this.maxHp(poke) / 16));
        poke.hp = Math.max(0, poke.hp - d);
        await this.msg(`${nameOf(poke)} sufre ${d} PS por la quemadura.`);
      }
      if (poke.status === "psn" && !this.hasAbility(poke, "magic-guard")) {
        const d = Math.max(1, Math.floor(this.maxHp(poke) / 8));
        poke.hp = Math.max(0, poke.hp - d);
        await this.msg(`${nameOf(poke)} sufre ${d} PS por el veneno.`);
      }
      if (poke.status === "tox" && !this.hasAbility(poke, "magic-guard")) {
        poke.toxCounter = (poke.toxCounter || 1);
        const d = Math.max(1, Math.floor(this.maxHp(poke) * poke.toxCounter / 16));
        poke.hp = Math.max(0, poke.hp - d);
        poke.toxCounter++;
        await this.msg(`${nameOf(poke)} sufre ${d} PS por el veneno grave.`);
      }
      if (st.vol.leech && !this.hasAbility(poke, "magic-guard")) {
        const d = Math.max(1, Math.floor(this.maxHp(poke) / 8));
        poke.hp = Math.max(0, poke.hp - d);
        const foePoke = side === "p" ? this.f : this.p;
        foePoke.hp = Math.min(this.maxHp(foePoke), foePoke.hp + d);
        await this.msg(`${nameOf(poke)} pierde ${d} PS por Drenadoras.`);
      }
      if (st.vol.trap > 0) {
        st.vol.trap--;
        if (st.vol.trap === 0) delete st.vol.trap;
      }
      if (st.vol.yawn > 0) {
        st.vol.yawn--;
        if (st.vol.yawn === 0) await this.tryAilment(poke, "slp", null);
      }
      if (poke.isSilvano && poke.friendship < 120) {
        poke.friendship = Math.min(255, poke.friendship + 1);
      }
      await this.sync();
    }
    for (const poke of [this.p, this.f]) {
      if (poke && isFainted(poke)) { await this.checkFaint(poke); if (this.over) return; }
    }
  }
}

// Decide si los cambios de estadística del movimiento afectan al usuario o al rival.
function statTarget(md) {
  const cat = md.meta?.category;
  const changes = md.statChanges || [];
  if (cat === 2 || cat === 7) {
    // "net-good-stats" y "damage+raise": algunos movimientos clásicos (Growl, Tail Whip)
    // usan la categoría 2 pero bajan estadísticas del rival.
    if (changes.length && changes.every(([, c]) => c < 0)) return "foe";
    return "self";
  }
  if (cat === 6) return "foe";
  if (changes.length && changes.every(([, c]) => c < 0)) return "foe";
  return "self";
}

export function makeTrainerTeam(defs) {
  const list = [];
  for (const d of defs) {
    const poke = d.poke || null;
    if (poke) list.push(poke);
  }
  return list;
}
