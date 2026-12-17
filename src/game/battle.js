// Motor de combate por turnos, reglas de la 6.ª generación.
import { species, move as moveData, megaForm, item as itemData, typeName } from "../data/index.js";
import { typeEffect, effectivenessText } from "./types.js";
import {
  statsFor, typesOf, abilityOf, maxHpOf, nameOf, gainExp, expGain,
  evolutionTarget, isFainted, fullHeal, megaFormFor, SILVANO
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
const ZERO_STAGES = { atk: 0, def: 0, spa: 0, spd: 0, spe: 0, acc: 0, eva: 0 };
const SELF_MOVES = new Set(["protect", "detect", "rest", "belly-drum", "substitute", "counter", "mirror-coat", "destiny-bond"]);
const FIELD_MOVES = new Set(["haze", "rain-dance", "sunny-day", "sandstorm", "hail", "trick-room", "tailwind", "wonder-room", "magic-room", "stealth-rock", "spikes", "toxic-spikes", "sticky-web", "light-screen", "reflect"]);
const PROTECT_BYPASS = new Set(["feint", "phantom-force", "shadow-force", "hyperspace-hole"]);
const FORCE_SWITCH = new Set(["dragon-tail", "circle-throw"]);
const STRUGGLE_MD = { key: "struggle", name: "Forcejeo", type: "none", category: "physical", power: 50, accuracy: null, meta: { priority: 0 }, statChanges: [], makesContact: true };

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
    this.dexCaught = cfg.dexCaught || 0;
    this.foeMegaLine = cfg.megaLine || null;
    this.foeMegaLineShown = false;
    this.foeUsedMega = false;
    this.trickRoom = 0;
    this.wonderRoom = 0;
    this.magicRoom = 0;
  }
  newSide() { return { stages: { ...ZERO_STAGES }, vol: {}, protectCount: 0, conditions: {}, lastMove: null, lastDamage: null }; }
  resetActive(side) {
    side.stages = { ...ZERO_STAGES };
    side.vol = {};
    side.protectCount = 0;
    side.lastMove = null;
    side.lastDamage = null;
  }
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
  typesOf(poke) {
    const st = this.st(poke);
    if (st.vol.proteanType) return [st.vol.proteanType];
    return typesOf(poke, this.overrideFor(poke));
  }
  powderImmune(poke, types = this.typesOf(poke)) {
    return types.includes("grass") || this.hasAbility(poke, "overcoat");
  }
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
      if (this.f.shiny) await this.msg(`¡${nameOf(this.f)} brilla con un color distinto!`, { sfx: "shiny" });
    }
    await this.msg(`¡Adelante, ${nameOf(this.p)}!`);
    await this.intimidate(this.f);
    await this.tryFoeMega(this.f);
    await this.sync();
    try {
      while (!this.over) {
        this.turn++;
        if (this.turn > 400) { this.over = true; this.result = { type: "run" }; await this.msg("El combate se alarga demasiado…"); break; }
        await this.doTurn();
      }
    } finally {
      for (const poke of [...this.playerTeam, ...this.foeTeam]) {
        if (poke.battleMega) poke.battleMega = null;
        if (poke.status !== "slp") poke.statusTurns = 0;
        poke.toxCounter = 0;
      }
    }
    return this.result;
  }

  async doTurn() {
    if (this.over) return;
    // Recarga (Hiperrayo, Gigaimpacto...): el turno se consume solo. No se
    // muestra el menú de órdenes ni se puede curar o cambiar para saltarla.
    if (this.ps.vol.recharge) return this.fight(0, true);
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

  async fight(moveIndex, forcedRecharge = false) {
    this.runAttempts = 0;
    const p = this.p;
    const slot = p.moves[moveIndex];
    const m = slot ? moveData(slot.key) : null;
    // En un turno de recarga la prioridad es 0 (no la del primer movimiento).
    const usedMove = forcedRecharge ? { key: "recharge", priority: 0 } : (m || STRUGGLE_MD);
    const foeMove = this.chooseFoeMove();
    const pPriority = usedMove.priority || 0;
    const fPriority = foeMove.meta.priority || 0;
    let playerFirst;
    if (pPriority !== fPriority) playerFirst = pPriority > fPriority;
    else {
      const pQuick = this.hasQuickClaw(p), fQuick = this.hasQuickClaw(this.f);
      if (pQuick && chance(20)) playerFirst = true;
      else if (fQuick && chance(20)) playerFirst = false;
      else {
        const ps = this.speedOf(p), fs = this.speedOf(this.f);
        if (ps !== fs) playerFirst = this.trickRoom > 0 ? ps < fs : ps > fs;
        else playerFirst = chance(50);
      }
    }
    this.ps.lastDamage = null;
    this.fs.lastDamage = null;
    await this.sync();
    if (playerFirst) {
      const foeBefore = this.f;
      await this.playerAction(p, moveIndex, foeMove.key, forcedRecharge);
      if (this.over) return;
      // Si el jugador se debilita solo (retroceso, confusión...), el rival no
      // ataca al Pokémon que acaba de entrar en el mismo turno. Un movimiento
      // propio o de campo del rival sí se ejecuta.
      const pDied = isFainted(p) && this.p !== p;
      if (this.f === foeBefore && !isFainted(this.f)) {
        if (!pDied || this.fs.vol.recharge) await this.foeMove(foeMove);
        else {
          const fm = foeMove.key === "struggle" ? null : moveData(foeMove.key);
          if (fm && isSelfOrFieldMove(fm, foeMove.key)) await this.foeMove(foeMove);
        }
      }
      if (this.over) return;
    } else {
      await this.foeMove(foeMove);
      if (this.over) return;
      if (!isFainted(p) && this.p === p) await this.playerAction(p, moveIndex, foeMove.key, forcedRecharge);
      if (this.over) return;
    }
    await this.endTurn();
  }

  async playerAction(p, moveIndex, foeMoveKey, forcedRecharge = false) {
    if (forcedRecharge) {
      // El turno de recarga no gasta PP ni hace avanzar sueño, confusión o
      // anulación; solo se recarga.
      delete this.ps.vol.recharge;
      await this.msg(`${nameOf(p)} debe recargarse.`);
      return;
    }
    if (p.status === "slp") {
      p.statusTurns--;
      if (p.statusTurns <= 0) { p.status = null; await this.msg(`${nameOf(p)} se despierta.`); }
      else { this.ps.protectCount = 0; await this.msg(`${nameOf(p)} sigue dormido.`); return; }
    }
    if (p.status === "frz") {
      if (chance(20)) { p.status = null; await this.msg(`${nameOf(p)} se descongela.`); }
      else { this.ps.protectCount = 0; await this.msg(`${nameOf(p)} está congelado.`); return; }
    }
    if (this.ps.vol.flinch) { delete this.ps.vol.flinch; this.ps.protectCount = 0; await this.msg(`${nameOf(p)} se amedrentó.`); return; }
    // La confusión se revisa antes que la parálisis. Solo en el último turno
    // se anuncia que se recupera, y ese mismo turno ya puede atacar.
    if (this.ps.vol.confusion > 0) {
      this.ps.vol.confusion--;
      if (this.ps.vol.confusion <= 0) {
        await this.msg(`${nameOf(p)} se ha recuperado de la confusión.`);
      } else {
        await this.msg(`${nameOf(p)} está confuso.`);
        if (chance(33)) {
          const dmg = this.confusionDamage(p);
          p.hp = Math.max(0, p.hp - dmg);
          this.ps.protectCount = 0;
          await this.msg(`¡${nameOf(p)} se golpeó a sí mismo! (${dmg} PS)`);
          await this.checkFaint(p);
          return;
        }
      }
    }
    if (p.status === "par" && chance(25)) { this.ps.protectCount = 0; await this.msg(`${nameOf(p)} está paralizado y no puede moverse.`); return; }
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
      return;
    }
    await this.useMove(p, this.f, moveIndex, foeMoveKey);
  }

  speedOf(p) {
    let s = this.statsOf(p).eff.spe;
    if (this.st(p).conditions.tailwind > 0) s *= 2;
    return s;
  }
  hasQuickClaw(poke) {
    if (this.magicRoom > 0) return false;
    const it = poke.heldItem ? itemData(poke.heldItem) : null;
    return it?.effect?.held === "quickclaw";
  }
  confusionDamage(poke) {
    const st = this.statsOf(poke).eff;
    const base = Math.floor(Math.floor(Math.floor(2 * poke.level / 5 + 2) * 40 * st.atk / Math.max(1, st.def)) / 50) + 2;
    return Math.max(1, Math.floor(base * rand(0.85, 1)));
  }
  disobeys(p) {
    if (p.original) return false;
    const cap = 10 + this.badgeCount * 8;
    if (p.level <= cap) return false;
    if (p.isSilvano) return p.friendship < 120 && chance(35);
    return chance(60);
  }
  isTrapped(poke) {
    const st = this.st(poke);
    if (st.vol.trap || st.vol.meanLook || st.vol.ingrain) return true;
    const foe = this.foeOf(poke);
    if (!foe || isFainted(foe)) return false;
    const types = this.typesOf(poke);
    if (this.hasAbility(foe, "shadow-tag") && !this.hasAbility(poke, "shadow-tag")) return true;
    if (this.hasAbility(foe, "arena-trap") && !types.includes("flying") && !this.hasAbility(poke, "levitate")) return true;
    if (this.hasAbility(foe, "magnet-pull") && types.includes("steel")) return true;
    return false;
  }

  // ===================== ACCIONES =====================
  // Al salir del campo se pierden las etapas y los estados volátiles, pero no
  // la megaevolución: esa forma dura todo el combate.
  async switchOut(poke) {
    this.resetActive(this.st(poke));
  }

  async playerSwitch(index) {
    const next = this.playerTeam[index];
    if (!next || isFainted(next)) { await this.msg("Ese Pokémon no puede combatir."); return this.doTurn(); }
    if (index === this.playerIndex) { await this.msg(`${nameOf(next)} ya está en el campo.`); return this.doTurn(); }
    if (this.isTrapped(this.p)) { await this.msg("¡No puedes cambiar de Pokémon!"); return this.doTurn(); }
    await this.switchOut(this.p);
    this.playerIndex = index;
    this.runAttempts = 0;
    await this.msg(`¡Adelante, ${nameOf(this.p)}!`);
    await this.intimidate(this.p);
    await this.applyEntryHazards(this.p);
    if (isFainted(this.p)) { await this.checkFaint(this.p); return; }
    await this.sync();
    if (!this.over) return this.foeAct().then(() => this.endTurn());
  }

  async playerItem(key) {
    const it = itemData(key);
    if (!it || !(this.bag[key] > 0)) { await this.msg("No te queda de ese objeto."); return this.doTurn(); }
    if (it.category === "ball") {
      if (!this.isWild) { await this.msg("¡No puedes capturar al Pokémon de otro entrenador!"); return this.doTurn(); }
      this.bag[key]--;
      this.runAttempts = 0;
      return this.tryCapture(it);
    }
    if (it.effect?.heal || it.effect?.cure || it.effect?.revive || it.effect?.pp || it.effect?.ppAll) {
      const target = await this.ui.choosePartyTarget(this, it);
      if (target == null) return this.doTurn();
      const poke = this.playerTeam[target];
      const ok = this.applyItem(it, poke);
      if (!ok) { await this.msg("No tendría ningún efecto ahora mismo."); return this.doTurn(); }
      this.bag[key]--;
      this.runAttempts = 0;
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
      poke.status = null; poke.statusTurns = 0; poke.toxCounter = 0;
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
        if (quita) { poke.status = null; poke.statusTurns = 0; poke.toxCounter = 0; used = true; }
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
    if (this.isTrapped(this.p)) {
      await this.msg("¡No puedes escapar!");
      await this.foeAct();
      if (!this.over) await this.endTurn();
      return;
    }
    this.runAttempts++;
    const a = this.statsOf(this.p).raw.spe;
    const b = this.statsOf(this.f).raw.spe;
    // Regla de la 5.ª generación en adelante: si eres igual o más rápido,
    // siempre huyes. Si eres más lento, la probabilidad sube con cada intento.
    const odds = a >= b ? 256
      : Math.floor((a * 32) / Math.max(1, Math.floor(b / 4) % 256)) + 30 * this.runAttempts;
    if (odds >= 256 || chance(odds / 256 * 100)) {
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
    const critChance = this.dexCaught >= 601 ? 5 : this.dexCaught >= 451 ? 4 : this.dexCaught >= 301 ? 3 : this.dexCaught >= 151 ? 2 : this.dexCaught >= 31 ? 1 : 0;
    if (critChance && chance(critChance)) {
      this.ballShake();
      await this.msg("¡Captura crítica!");
      if (rand(0, 65536) < b) return this.finishCapture(ball);
      await this.msg("¡El Pokémon se liberó!");
      this.ballBreak();
      await this.wait(320);
      await this.foeAct();
      if (!this.over) await this.endTurn();
      return;
    }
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
  async tryMega(poke, foe = false) {
    if (foe) {
      if (this.foeUsedMega || poke.battleMega) return false;
      const form = megaFormFor(poke);
      if (!form) return false;
      if (form.requiresMove && !poke.moves.some(x => x.key === form.requiresMove)) return false;
      if (this.foeMegaLine && !this.foeMegaLineShown) { this.foeMegaLineShown = true; await this.msg(this.foeMegaLine); }
      const oldMax = this.maxHp(poke);
      poke.battleMega = form.key;
      this.foeUsedMega = true;
      const newMax = this.maxHp(poke);
      poke.hp = Math.min(newMax, Math.max(1, poke.hp + (newMax - oldMax)));
      await this.effect("mega", poke);
      await this.msg(`¡${nameOf(poke)} ha megaevolucionado en ${form.name}!`);
      await this.sync();
      return true;
    }
    if (this.usedMega) { await this.msg("Solo puedes megaevolucionar una vez por combate."); return false; }
    if (!this.megaAllowed) { await this.msg("Necesitas el Mega-Aro para megaevolucionar."); return false; }
    if (poke.battleMega) { await this.msg(`${nameOf(poke)} ya ha megaevolucionado.`); return false; }
    const form = megaFormFor(poke);
    if (!form) { await this.msg(`${nameOf(poke)} no puede megaevolucionar con lo que lleva.`); return false; }
    if (form.requiresMove && !poke.moves.some(x => x.key === form.requiresMove)) {
      await this.msg(`${nameOf(poke)} necesita conocer ${moveData(form.requiresMove)?.name || form.requiresMove} para megaevolucionar.`);
      return false;
    }
    const oldMax = this.maxHp(poke);
    poke.battleMega = form.key;
    this.usedMega = true;
    const newMax = this.maxHp(poke);
    poke.hp = Math.min(newMax, Math.max(1, poke.hp + (newMax - oldMax)));
    await this.effect("mega", poke);
    const held2 = poke.heldItem ? itemData(poke.heldItem) : null;
    await this.msg(held2?.effect?.mega === form.key && form.key.endsWith("primal")
      ? `¡El ${held2.name} reacciona! ¡${nameOf(poke)} recupera su forma primigenia!`
      : `¡${nameOf(poke)} ha megaevolucionado en ${form.name}!`);
    await this.sync();
    return true;
  }
  async tryFoeMega(poke) {
    if (!this.trainer || this.foeUsedMega || !poke || poke.battleMega) return false;
    return this.tryMega(poke, true);
  }

  // ===================== DAÑO Y MOVIMIENTOS =====================
  async useStruggle(attacker, defender, reason = "no tiene movimientos") {
    await this.msg(`${nameOf(attacker)} ${reason} y usa Forcejeo.`);
    const res = await this.hit(attacker, defender, STRUGGLE_MD, 0);
    if (res && !res.dodged) {
      if (!isFainted(attacker) && !this.hasAbility(attacker, "magic-guard")) {
        const r = Math.max(1, Math.floor(res.dmg / 4));
        attacker.hp = Math.max(0, attacker.hp - r);
        await this.msg(`${nameOf(attacker)} sufre daño de retroceso (${r} PS).`);
        await this.sync();
      }
      await this.checkFaint(attacker);
      if (this.over) return;
      if (isFainted(defender)) await this.checkFaint(defender);
    }
  }
  async useMove(attacker, defender, moveIndex, foeMoveKey) {
    const slot = attacker.moves[moveIndex];
    const st = this.st(attacker);
    if (st.vol.recharge) {
      delete st.vol.recharge;
      await this.msg(`${nameOf(attacker)} debe recargarse.`);
      return;
    }
    if (!slot) { st.protectCount = 0; await this.useStruggle(attacker, defender); return; }
    const md = moveData(slot.key);
    if (!md) { st.protectCount = 0; await this.useStruggle(attacker, defender, "no tiene movimientos válidos"); return; }
    if (slot.key !== "protect" && slot.key !== "detect") st.protectCount = 0;
    // Si se cambia de movimiento mientras se carga, se pierde la carga.
    if (st.vol.charging && st.vol.charging !== slot.key) { delete st.vol.charging; delete st.vol.semi; }
    const isCharge = CHARGE[slot.key] !== undefined || SEMI.has(slot.key);
    const continuingCharge = isCharge && st.vol.charging === slot.key;
    if (!continuingCharge) {
      if (slot.pp <= 0) {
        const other = attacker.moves.findIndex((m, i) => i !== moveIndex && m.pp > 0);
        if (other >= 0) { await this.msg(`${md.name} no tiene PP.`); return this.useMove(attacker, defender, other); }
        await this.useStruggle(attacker, defender, "no tiene PP");
        return;
      }
      if (st.vol.torment && st.lastMove === slot.key) {
        await this.msg(`${nameOf(attacker)} no puede usar el mismo movimiento dos veces seguidas.`);
        return;
      }
      if (st.vol.disable?.key === slot.key) {
        await this.msg(`${md.name} está anulado.`);
        return;
      }
      slot.pp = Math.max(0, slot.pp - 1);
      st.lastMove = slot.key;
      if (isCharge) {
        st.vol.charging = slot.key;
        st.vol.semi = SEMI.has(slot.key);
        await this.msg(`${nameOf(attacker)} está cargando energía para ${md.name}.`);
        return;
      }
    } else {
      delete st.vol.charging; delete st.vol.semi;
      st.lastMove = slot.key;
    }
    if (this.hasAbility(attacker, "protean") && md.type && md.type !== "none") st.vol.proteanType = md.type;
    const selfOrField = isSelfOrFieldMove(md, slot.key);
    const prot = this.st(defender).vol.protect;
    if (prot && !selfOrField && !PROTECT_BYPASS.has(slot.key)) {
      await this.msg(`${nameOf(attacker)} usó ${md.name}.`);
      await this.msg(`${nameOf(defender)} se protegió del ataque.`);
      return;
    }
    if (slot.key === "feint" && prot) delete this.st(defender).vol.protect;
    if (slot.key === "protect" || slot.key === "detect") {
      await this.msg(`${nameOf(attacker)} usó ${md.name}.`);
      // Sexta generación: la probabilidad se divide entre 3 por cada uso
      // consecutivo (100 %, 33 %, 11 %, 3,7 %...), con un mínimo del 1 %.
      if (chance(Math.max(1, 100 / Math.pow(3, st.protectCount)))) {
        st.vol.protect = true;
        st.protectCount++;
        await this.msg(`${nameOf(attacker)} se protege.`);
      } else {
        st.protectCount = 0;
        await this.msg("¡Pero falló!");
      }
      return;
    }
    if (slot.key === "rest") {
      if (attacker.hp >= this.maxHp(attacker)) { await this.msg("Pero no tuvo efecto."); return; }
      attacker.hp = this.maxHp(attacker);
      attacker.status = "slp"; attacker.statusTurns = 2;
      await this.msg(`${nameOf(attacker)} se durmió y recuperó todos sus PS.`);
      await this.sync(); return;
    }
    if (slot.key === "belly-drum") {
      await this.msg(`${nameOf(attacker)} usó ${md.name}.`);
      if (attacker.hp <= Math.floor(this.maxHp(attacker) / 2) || (st.stages.atk || 0) >= 6) { await this.msg("Pero no tuvo efecto."); return; }
      attacker.hp -= Math.floor(this.maxHp(attacker) / 2);
      st.stages.atk = 6;
      await this.msg(`¡El Ataque de ${nameOf(attacker)} subió al máximo!`);
      await this.sync(); return;
    }
    if (slot.key === "substitute") {
      await this.msg(`${nameOf(attacker)} usó ${md.name}.`);
      if (st.vol.substitute > 0) { await this.msg("Pero ya tenía un sustituto."); return; }
      const cost = Math.floor(this.maxHp(attacker) / 4);
      if (attacker.hp <= cost) { await this.msg("Pero no tuvo efecto."); return; }
      attacker.hp -= cost;
      st.vol.substitute = cost;
      await this.msg(`${nameOf(attacker)} creó un sustituto.`);
      await this.sync(); return;
    }
    if (slot.key === "counter" || slot.key === "mirror-coat") {
      await this.msg(`${nameOf(attacker)} usó ${md.name}.`);
      const want = slot.key === "counter" ? "physical" : "special";
      const last = st.lastDamage;
      if (!last || last.category !== want) { await this.msg("Pero no tuvo efecto."); return; }
      const dmg = Math.max(1, Math.floor(last.amount * 2));
      defender.hp = Math.max(0, defender.hp - dmg);
      await this.msg(`${nameOf(defender)} pierde ${dmg} PS.`);
      await this.sync();
      await this.checkFaint(defender);
      return;
    }
    if (slot.key === "destiny-bond") {
      await this.msg(`${nameOf(attacker)} usó ${md.name}.`);
      st.vol.destinyBond = true;
      await this.msg(`${nameOf(attacker)} quiere compartir su destino.`);
      return;
    }
    if (md.category === "status" && !md.power) {
      await this.msg(`${nameOf(attacker)} usó ${md.name}.`);
      if (!this.accuracyPasses(attacker, defender, md)) { await this.msg("¡Pero falló!"); return; }
      const ok = await this.statusMove(attacker, defender, md, slot.key);
      if (ok === "recharge") st.vol.recharge = true;
      await this.sync();
      return;
    }
    // Movimientos de daño.
    const hits = md.meta?.minHits ? randInt(md.meta.minHits, md.meta.maxHits || md.meta.minHits) : 1;
    let total = 0, lastMult = 1, anyHit = false;
    for (let h = 0; h < hits; h++) {
      if (isFainted(attacker) || isFainted(defender)) break;
      const res = await this.hit(attacker, defender, md, md.meta?.drain ? md.meta.drain / 100 : 0, h === 0);
      if (res === null) break;
      if (res.dodged) break;
      anyHit = true;
      total += res.dmg;
      lastMult = res.mult;
    }
    if (!anyHit) { return; }
    let forced = false;
    if (!isFainted(attacker) && !isFainted(defender) && FORCE_SWITCH.has(slot.key)) forced = await this.forceSwitch(defender);
    if (!isFainted(attacker) && !forced && !isFainted(defender)) {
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
    }
    // Cabeza Roca anula el retroceso de los movimientos de retroceso; Muro
    // Mágico anula además el de Forcejeo y cualquier daño de retroceso.
    if (RECOIL[slot.key] && !isFainted(attacker) &&
      !this.hasAbility(attacker, "rock-head") && !this.hasAbility(attacker, "magic-guard")) {
      const r = Math.max(1, Math.floor(total * RECOIL[slot.key]));
      attacker.hp = Math.max(0, attacker.hp - r);
      await this.msg(`${nameOf(attacker)} sufre daño de retroceso (${r} PS).`);
      await this.sync();
      await this.checkFaint(attacker);
      if (this.over) return;
    }
    if (RECHARGE.has(slot.key)) st.vol.recharge = true;
    if (isFainted(attacker)) { await this.checkFaint(attacker); if (this.over) return; }
    await this.checkFaint(defender);
  }

  async statusMove(attacker, defender, md, key) {
    const sec = md.meta || {};
    const selfTarget = isSelfOrFieldMove(md, key);
    const defTypes = this.typesOf(defender);
    if (!selfTarget && this.st(defender).vol.substitute > 0 && !["haze", "roar", "whirlwind"].includes(key)) {
      await this.msg(`El sustituto de ${nameOf(defender)} lo protege.`);
      return;
    }
    // Polvo y esporas no afectan a Planta ni a Mantos Polvorientos; Onda Trueno
    // y Onda Anómala no afectan a los Pokémon de tipo Tierra.
    if (md.powder && key !== "rage-powder" && this.powderImmune(defender, defTypes)) {
      await this.msg(`No afecta a ${nameOf(defender)}…`);
      return;
    }
    if ((key === "thunder-wave" || key === "eerie-impulse") && defTypes.includes("ground")) {
      await this.msg(`No afecta a ${nameOf(defender)}…`);
      return;
    }
    if (key === "leech-seed") {
      if (defTypes.includes("grass")) { await this.msg("No afecta a los Pokémon de tipo Planta."); return; }
      if (this.st(defender).vol.leech) { await this.msg("Pero ya tenía semillas plantadas."); return; }
      this.st(defender).vol.leech = true;
      await this.msg(`${nameOf(defender)} quedó sembrado con Drenadoras.`);
      return;
    }
    if (key === "mean-look" || key === "block" || key === "spider-web") {
      if (this.st(defender).vol.meanLook) { await this.msg("Pero ya estaba atrapado."); return; }
      this.st(defender).vol.meanLook = true;
      await this.msg(`${nameOf(defender)} no puede huir.`);
      return;
    }
    if (key === "torment" || key === "disable" || key === "ingrain") {
      const applied = await this.tryAilment(selfTarget ? attacker : defender, key, attacker);
      if (!applied) await this.msg("Pero no tuvo efecto.");
      return;
    }
    if (key === "toxic" || key === "poison-powder" || key === "thunder-wave" || key === "sleep-powder" || key === "spore" || key === "will-o-wisp" || key === "glare" || key === "hypnosis" || key === "sing" || key === "grass-whistle" || key === "lovely-kiss" || key === "yawn" || key === "confuse-ray" || key === "supersonic" || key === "swagger" || key === "flatter") {
      if (key === "yawn") { this.st(defender).vol.yawn = 2; await this.msg(`${nameOf(defender)} empezó a bostezar.`); return; }
      const ail = key === "toxic" ? "tox" : key === "poison-powder" ? "psn" : key === "thunder-wave" || key === "glare" ? "par"
        : key === "will-o-wisp" ? "brn" : key === "confuse-ray" || key === "supersonic" ? "confusion"
          : key === "swagger" || key === "flatter" ? "confusion" : "slp";
      if (key === "swagger") await this.changeStat(defender, "atk", 2);
      if (key === "flatter") await this.changeStat(defender, "spa", 1);
      const applied = await this.tryAilment(defender, ail, attacker);
      if (!applied) {
        if (ail === "confusion" && this.st(defender).vol.confusion > 0) await this.msg(`${nameOf(defender)} ya está confuso.`);
        else await this.msg("Pero no tuvo efecto.");
      }
      return;
    }
    if (sec.healing > 0) {
      if (attacker.hp >= this.maxHp(attacker)) { await this.msg("Pero no tuvo efecto."); return; }
      const heal = Math.max(1, Math.floor(this.maxHp(attacker) * sec.healing / 100));
      attacker.hp = Math.min(this.maxHp(attacker), attacker.hp + heal);
      await this.msg(`${nameOf(attacker)} recuperó ${heal} PS.`);
      await this.sync();
      return;
    }
    if (key === "haze") {
      this.ps.stages = { ...ZERO_STAGES };
      this.fs.stages = { ...ZERO_STAGES };
      await this.msg("¡Todos los cambios de estadísticas se anularon!");
      return;
    }
    if (key === "roar" || key === "whirlwind") {
      if (attacker === this.p && this.isWild) {
        await this.msg("¡El Pokémon salvaje huyó del combate!");
        this.over = true; this.result = { type: "run" };
        return;
      }
      await this.forceSwitch(defender);
      return;
    }
    if (key === "stealth-rock" || key === "spikes" || key === "toxic-spikes" || key === "sticky-web") {
      const cond = this.st(defender).conditions;
      if (key === "stealth-rock") {
        if (cond.stealthRock) { await this.msg("Pero ya había rocas afiladas."); return; }
        cond.stealthRock = true;
        await this.msg("¡Rocas afiladas rodean al rival!");
        return;
      }
      if (key === "spikes") {
        if ((cond.spikes || 0) >= 3) { await this.msg("Pero no tuvo efecto."); return; }
        cond.spikes = (cond.spikes || 0) + 1;
        await this.msg("¡Púas esparcidas por el campo!");
        return;
      }
      if (key === "toxic-spikes") {
        if ((cond.toxicSpikes || 0) >= 2) { await this.msg("Pero no tuvo efecto."); return; }
        cond.toxicSpikes = (cond.toxicSpikes || 0) + 1;
        await this.msg("¡Púas tóxicas esparcidas por el campo!");
        return;
      }
      if (cond.stickyWeb) { await this.msg("Pero ya había una red pegajosa."); return; }
      cond.stickyWeb = true;
      await this.msg("¡Una red pegajosa cubre el campo!");
      return;
    }
    if (key === "light-screen" || key === "reflect" || key === "tailwind") {
      const cond = this.st(attacker).conditions;
      if (key === "light-screen") { cond.lightScreen = 5; await this.msg("¡Pantalla de Luz protege al equipo!"); return; }
      if (key === "reflect") { cond.reflect = 5; await this.msg("¡Reflejo protege al equipo!"); return; }
      cond.tailwind = 4;
      await this.msg("¡El viento está a favor!");
      return;
    }
    if (key === "rain-dance" || key === "sunny-day" || key === "sandstorm" || key === "hail") {
      this.weather = key; this.weatherTurns = 5;
      await this.msg(key === "rain-dance" ? "¡Empezó a llover!" : key === "sunny-day" ? "¡Los rayos de sol son intensos!" : key === "sandstorm" ? "¡Se levantó una tormenta de arena!" : "¡Empezó a granizar!");
      return;
    }
    if (key === "trick-room" || key === "wonder-room" || key === "magic-room") {
      if (key === "trick-room") { this.trickRoom = 5; await this.msg("¡El espacio se invirtió!"); }
      else if (key === "wonder-room") { this.wonderRoom = 5; await this.msg("¡La Sala Extraña cambió las defensas!"); }
      else { this.magicRoom = 5; await this.msg("¡La Sala Mágica anuló los objetos!"); }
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

  accuracyPasses(attacker, defender, md) {
    const acc = md.accuracy == null ? 100 : md.accuracy;
    const accStage = this.st(attacker).stages.acc - this.st(defender).stages.eva;
    let finalAcc = acc * (accStage >= 0 ? (3 + accStage) / 3 : 3 / (3 - accStage));
    if (this.hasAbility(attacker, "compound-eyes")) finalAcc *= 1.3;
    if (this.hasAbility(attacker, "no-guard") || this.hasAbility(defender, "no-guard")) finalAcc = 100;
    if (this.hasAbility(attacker, "hustle") && md.category === "physical") finalAcc *= 0.8;
    return chance(finalAcc);
  }

  async hit(attacker, defender, md, drainPct = 0, announce = true) {
    const name = md.name || md.key;
    if (announce) await this.msg(`${nameOf(attacker)} usó ${name}.`);
    if (this.st(defender).vol.semi && md.power) {
      await this.msg(`¡${nameOf(defender)} está fuera de alcance y el ataque falla!`);
      return { dodged: true, dmg: 0, mult: 1 };
    }
    if (!this.accuracyPasses(attacker, defender, md)) { await this.msg("¡Pero falló!"); return { dodged: true, dmg: 0, mult: 1 }; }
    if (!md.power) { await this.msg("Pero no pasó nada…"); return { dodged: true, dmg: 0, mult: 1 }; }

    let type = md.type;
    if (this.hasAbility(attacker, "pixilate") && type === "normal") type = "fairy";
    if (this.hasAbility(attacker, "refrigerate") && type === "normal") type = "ice";
    if (this.hasAbility(attacker, "aerilate") && type === "normal") type = "flying";
    if (this.hasAbility(attacker, "galvanize") && type === "normal") type = "electric";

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
      this.st(defender).vol.flashFire = true;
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
    if (this.hasAbility(defender, "dry-skin") && type === "water") {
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
    if (this.hasAbility(defender, "motor-drive") && type === "electric") {
      await this.changeStat(defender, "spe", 1);
      await this.msg(`${nameOf(defender)} absorbe la electricidad.`);
      return { dodged: true, dmg: 0, mult: 0 };
    }
    if (this.hasAbility(defender, "lightning-rod") && type === "electric") {
      await this.changeStat(defender, "spa", 1);
      await this.msg(`${nameOf(defender)} absorbe la electricidad.`);
      return { dodged: true, dmg: 0, mult: 0 };
    }
    if (this.hasAbility(defender, "sap-sipper") && type === "grass") {
      await this.changeStat(defender, "atk", 1);
      await this.msg(`${nameOf(defender)} absorbe la energía vegetal.`);
      return { dodged: true, dmg: 0, mult: 0 };
    }
    if (this.hasAbility(defender, "storm-drain") && type === "water") {
      await this.changeStat(defender, "spa", 1);
      await this.msg(`${nameOf(defender)} absorbe el agua.`);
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
    if (this.wonderRoom > 0) D = physical ? dst.spd : dst.def;
    if (physical && attacker.status === "brn" && !this.hasAbility(attacker, "guts")) A = Math.floor(A * 0.5);
    if (this.hasAbility(attacker, "huge-power") || this.hasAbility(attacker, "pure-power")) A *= 2;
    if (this.hasAbility(attacker, "guts") && attacker.status) A = Math.floor(A * 1.5);
    if (this.hasAbility(attacker, "hustle") && physical) A = Math.floor(A * 1.5);
    let power = md.power;
    if (this.hasAbility(attacker, "technician") && power <= 60) power *= 1.5;
    if (this.hasAbility(attacker, "tough-claws") && md.makesContact) power *= 1.33;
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
    const critStage = (md.meta?.critRate || 0) + (this.hasAbility(attacker, "super-luck") ? 1 : 0);
    const critChance = critStage >= 3 ? 50 : critStage === 2 ? 25 : critStage === 1 ? 12.5 : 6.25;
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
    if (this.st(attacker).vol.flashFire && type === "fire") dmg *= 1.5;
    if (this.hasAbility(defender, "dry-skin") && type === "fire") dmg *= 1.25;
    const defCond = this.st(defender).conditions;
    if (physical && defCond.reflect > 0) dmg *= 0.5;
    if (!physical && defCond.lightScreen > 0) dmg *= 0.5;
    if (this.hasAbility(defender, "multiscale") && defender.hp >= this.maxHp(defender)) dmg *= 0.5;
    if (this.hasAbility(defender, "thick-fat") && (type === "fire" || type === "ice")) dmg *= 0.5;
    if ((this.hasAbility(defender, "filter") || this.hasAbility(defender, "solid-rock")) && mult > 1) dmg *= 0.75;
    if (this.hasAbility(attacker, "tinted-lens") && mult < 1) dmg *= 2;
    if (this.hasAbility(attacker, "neuroforce") && mult > 1) dmg *= 1.25;
    if (this.hasAbility(attacker, "sniper") && crit > 1) dmg *= 1.5;
    const item = (this.magicRoom > 0 || !attacker.heldItem) ? null : itemData(attacker.heldItem);
    if (item?.effect?.held === "boost" && item.effect.type === type) dmg *= 1.2;
    const pinch = { overgrow: "grass", blaze: "fire", torrent: "water", swarm: "bug" }[this.abilityKey(attacker)];
    if (pinch && type === pinch && attacker.hp <= this.maxHp(attacker) / 3) dmg *= 1.5;
    dmg = Math.max(1, Math.floor(dmg));
    const sub = this.st(defender).vol.substitute || 0;
    if (sub > 0 && attacker !== defender) {
      const subDmg = Math.min(dmg, sub);
      this.st(defender).vol.substitute = sub - subDmg;
      await this.msg(`El sustituto de ${nameOf(defender)} recibe ${subDmg} PS.`);
      if (this.st(defender).vol.substitute <= 0) {
        delete this.st(defender).vol.substitute;
        await this.msg("¡El sustituto se rompió!");
      }
      await this.sync();
      return { dodged: true, dmg: 0, mult };
    }
    if (this.hasAbility(defender, "sturdy") && defender.hp === this.maxHp(defender) && dmg >= defender.hp) dmg = defender.hp - 1;
    const finalDmg = Math.min(dmg, defender.hp);
    defender.hp = Math.max(0, defender.hp - dmg);
    this.st(defender).lastDamage = { amount: finalDmg, category: md.category };
    if (crit > 1) await this.msg("¡Un golpe crítico!");
    if (mult > 1) await this.msg(effectivenessText(mult));
    else if (mult < 1) await this.msg(effectivenessText(mult));
    await this.effect("hit", defender);
    await this.sync();
    await this.msg(`${nameOf(defender)} pierde ${finalDmg} PS.`);
    // Contacto: habilidades reactivas.
    if (md.makesContact) {
      if (this.hasAbility(defender, "static") && chance(30) && !attacker.status) await this.tryAilment(attacker, "par", defender);
      if (this.hasAbility(defender, "flame-body") && chance(30) && !attacker.status) await this.tryAilment(attacker, "brn", defender);
      if (this.hasAbility(defender, "poison-point") && chance(30) && !attacker.status) await this.tryAilment(attacker, "psn", defender);
      // Ef. Espora es un efecto de polvo: no afecta a Planta ni a Mantos
      // Polvorientos, pero el sueño normal (Hipnosis, etc.) sí puede afectarles.
      if (this.hasAbility(defender, "effect-spore") && chance(30) && !attacker.status &&
        !this.powderImmune(attacker)) {
        await this.tryAilment(attacker, pick(["par", "psn", "slp"]), defender);
      }
      if (this.hasAbility(defender, "rough-skin") || this.hasAbility(defender, "iron-barbs")) {
        const r = Math.max(1, Math.floor(this.maxHp(attacker) / 8));
        attacker.hp = Math.max(0, attacker.hp - r);
        await this.msg(`${nameOf(attacker)} sufre ${r} PS de daño por el contacto.`);
        await this.sync();
      }
    }
    if (drainPct > 0 && !isFainted(attacker)) {
      const heal = Math.max(1, Math.floor(finalDmg * drainPct));
      attacker.hp = Math.min(this.maxHp(attacker), attacker.hp + heal);
      await this.msg(`${nameOf(attacker)} drena ${heal} PS.`);
      await this.sync();
    }
    const defItem = (this.magicRoom > 0 || !defender.heldItem) ? null : itemData(defender.heldItem);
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
      if (this.hasAbility(poke, "own-tempo")) return false;
      if (this.st(poke).vol.confusion > 0) return false;
      this.st(poke).vol.confusion = randInt(2, 5);
      await this.msg(`${nameOf(poke)} se confundió.`);
      return true;
    }
    if (ail === "trap") {
      if (this.st(poke).vol.trap) return false;
      this.st(poke).vol.trap = randInt(4, 5);
      await this.msg(`${nameOf(poke)} queda atrapado.`);
      return true;
    }
    if (ail === "yawn") { this.st(poke).vol.yawn = 2; return true; }
    if (ail === "leech") { this.st(poke).vol.leech = true; return true; }
    if (ail === "torment") {
      if (this.st(poke).vol.torment) return false;
      this.st(poke).vol.torment = true;
      await this.msg(`${nameOf(poke)} sufre tormento.`);
      return true;
    }
    if (ail === "ingrain") {
      if (this.st(poke).vol.ingrain) return false;
      this.st(poke).vol.ingrain = true;
      await this.msg(`${nameOf(poke)} echó raíces.`);
      return true;
    }
    if (ail === "disable") {
      const last = this.st(poke).lastMove;
      if (!last) return false;
      this.st(poke).vol.disable = { key: last, turns: 4 };
      await this.msg(`${nameOf(poke)} no podrá usar ${moveData(last)?.name || last} durante un tiempo.`);
      return true;
    }
    if (poke.status) return false;
    const key = this.abilityKey(poke);
    const types = this.typesOf(poke);
    if (ail === "par" && (key === "limber" || key === "sweet-veil")) return false;
    if (ail === "slp" && (key === "insomnia" || key === "vital-spirit" || key === "sweet-veil")) return false;
    if (ail === "frz" && (key === "magma-armor" || key === "water-veil" || key === "sweet-veil")) return false;
    if (ail === "brn" && (key === "water-veil" || key === "water-bubble" || key === "sweet-veil")) return false;
    if ((ail === "psn" || ail === "tox") && (key === "immunity" || key === "past-veil" || key === "sweet-veil")) return false;
    if ((types.includes("poison") || types.includes("steel")) && (ail === "psn" || ail === "tox")) return false;
    if (types.includes("fire") && ail === "brn") return false;
    if (types.includes("electric") && ail === "par") return false;
    if (types.includes("ice") && ail === "frz") return false;
    if (!STATUS_ES[ail]) return false;
    poke.status = ail;
    poke.statusTurns = ail === "slp" ? randInt(1, 3) : 0;
    poke.toxCounter = ail === "tox" ? 1 : 0;
    await this.msg(`${nameOf(poke)} sufre ${STATUS_ES[ail]}!`);
    if (key === "synchronize" && source && !source.status) {
      const applied = await this.tryAilment(source, ail, null);
      if (applied) await this.msg(`${nameOf(poke)} sincroniza su estado con ${nameOf(source)}.`);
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
    if (this.fs.vol.recharge) {
      delete this.fs.vol.recharge;
      await this.msg(`${nameOf(f)} debe recargarse.`);
      return;
    }
    if (chosen.key === "struggle") {
      await this.msg(`${nameOf(f)} usa Forcejeo.`);
      const res = await this.hit(f, p, { key: "struggle", name: "Forcejeo", type: "none", category: "physical", power: 50, accuracy: null, meta: {}, statChanges: [], makesContact: true }, 0);
      if (res && !res.dodged) {
        if (!isFainted(f) && !this.hasAbility(f, "magic-guard")) {
          const r = Math.max(1, Math.floor(res.dmg / 4));
          f.hp = Math.max(0, f.hp - r);
          await this.msg(`${nameOf(f)} sufre daño de retroceso (${r} PS).`);
          await this.sync();
        }
        await this.checkFaint(f);
        if (this.over) return;
      }
      await this.checkFaint(p);
      return;
    }
    if (f.status === "slp") {
      f.statusTurns--;
      if (f.statusTurns <= 0) { f.status = null; await this.msg(`${nameOf(f)} se despierta.`); }
      else { this.fs.protectCount = 0; await this.msg(`${nameOf(f)} sigue dormido.`); return; }
    }
    if (f.status === "frz") {
      if (chance(20)) { f.status = null; await this.msg(`${nameOf(f)} se descongela.`); }
      else { this.fs.protectCount = 0; await this.msg(`${nameOf(f)} está congelado.`); return; }
    }
    if (this.fs.vol.flinch) { delete this.fs.vol.flinch; this.fs.protectCount = 0; await this.msg(`${nameOf(f)} se amedrentó.`); return; }
    if (this.fs.vol.confusion > 0) {
      this.fs.vol.confusion--;
      if (this.fs.vol.confusion <= 0) {
        await this.msg(`${nameOf(f)} se ha recuperado de la confusión.`);
      } else {
        await this.msg(`${nameOf(f)} está confuso.`);
        if (chance(33)) {
          const dmg = this.confusionDamage(f);
          f.hp = Math.max(0, f.hp - dmg);
          this.fs.protectCount = 0;
          await this.msg(`¡${nameOf(f)} se golpeó a sí mismo! (${dmg} PS)`);
          await this.checkFaint(f);
          return;
        }
      }
    }
    if (f.status === "par" && chance(25)) { this.fs.protectCount = 0; await this.msg(`${nameOf(f)} está paralizado y no puede moverse.`); return; }
    await this.useMove(f, p, chosen.index, null);
  }

  async foeAct() {
    if (this.over) return;
    if (isFainted(this.f)) { await this.replaceFoe(); if (this.over) return; }
    if (isFainted(this.p)) { await this.playerFaint(); if (this.over) return; }
    await this.foeMove(this.chooseFoeMove());
  }

  async replaceFoe() {
    const next = this.foeTeam.findIndex((p, i) => i !== this.foeIndex && !isFainted(p));
    if (next < 0) {
      this.over = true;
      this.result = { type: "win" };
      if (this.trainer) await this.msg(`¡Has derrotado a ${this.trainer}!`);
      return;
    }
    this.foeIndex = next;
    this.resetActive(this.sides.f);
    await this.msg(`${this.trainer} envía a ${nameOf(this.f)}.`);
    await this.intimidate(this.f);
    await this.applyEntryHazards(this.f);
    if (isFainted(this.f)) { await this.checkFaint(this.f); return; }
    await this.tryFoeMega(this.f);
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
    this.resetActive(this.sides.p);
    await this.msg(`¡Adelante, ${nameOf(this.p)}!`);
    await this.intimidate(this.p);
    await this.applyEntryHazards(this.p);
    if (isFainted(this.p)) { await this.checkFaint(this.p); return; }
    await this.sync();
  }

  async forceSwitch(target) {
    if (!target || isFainted(target)) return false;
    if (this.st(target).vol.ingrain || this.hasAbility(target, "suction-cups")) {
      await this.msg(`${nameOf(target)} se aferra al suelo.`);
      return false;
    }
    if (target === this.f) {
      if (this.isWild) { await this.msg("Pero no pasó nada…"); return false; }
      const next = this.foeTeam.findIndex((p, i) => i !== this.foeIndex && !isFainted(p));
      if (next < 0) { await this.msg("Pero no pasó nada…"); return false; }
      this.foeIndex = next;
      this.resetActive(this.sides.f);
      await this.msg(`${this.trainer} envía a ${nameOf(this.f)}.`);
      await this.intimidate(this.f);
      await this.applyEntryHazards(this.f);
      if (isFainted(this.f)) { await this.checkFaint(this.f); return true; }
      await this.tryFoeMega(this.f);
      await this.sync();
      return true;
    }
    const next = this.playerTeam.findIndex((p, i) => i !== this.playerIndex && !isFainted(p));
    if (next < 0) { await this.msg("Pero no pasó nada…"); return false; }
    this.playerIndex = next;
    this.resetActive(this.sides.p);
    await this.msg(`¡Adelante, ${nameOf(this.p)}!`);
    await this.intimidate(this.p);
    await this.applyEntryHazards(this.p);
    if (isFainted(this.p)) { await this.checkFaint(this.p); return true; }
    await this.sync();
    return true;
  }

  async applyEntryHazards(poke) {
    if (!poke || isFainted(poke)) return;
    const cond = this.st(poke).conditions;
    const types = this.typesOf(poke);
    const magic = this.hasAbility(poke, "magic-guard");
    if (cond.stealthRock && !magic) {
      const mult = typeEffect("rock", types);
      const dmg = Math.max(1, Math.floor(this.maxHp(poke) * mult / 8));
      poke.hp = Math.max(0, poke.hp - dmg);
      await this.msg(`¡Las rocas afiladas dañan a ${nameOf(poke)}! (${dmg} PS)`);
      if (isFainted(poke)) return;
    }
    if (cond.spikes > 0 && !types.includes("flying") && !this.hasAbility(poke, "levitate") && !magic) {
      const frac = cond.spikes === 1 ? 8 : cond.spikes === 2 ? 6 : 4;
      const dmg = Math.max(1, Math.floor(this.maxHp(poke) / frac));
      poke.hp = Math.max(0, poke.hp - dmg);
      await this.msg(`¡Las púas dañan a ${nameOf(poke)}! (${dmg} PS)`);
      if (isFainted(poke)) return;
    }
    if (cond.toxicSpikes > 0 && !types.includes("flying") && !this.hasAbility(poke, "levitate")) {
      if (types.includes("poison")) {
        cond.toxicSpikes = 0;
        await this.msg(`${nameOf(poke)} absorbe las púas tóxicas.`);
      } else if (!types.includes("steel")) {
        await this.tryAilment(poke, cond.toxicSpikes >= 2 ? "tox" : "psn", null);
      }
    }
    if (cond.stickyWeb && !types.includes("flying") && !this.hasAbility(poke, "levitate")) {
      await this.changeStat(poke, "spe", -1);
    }
  }

  async checkFaint(poke) {
    if (!poke || !isFainted(poke)) return;
    if (poke !== this.f && poke !== this.p) return;
    if (isFainted(poke)) {
      const st = this.st(poke);
      if (st.vol.destinyBond) {
        delete st.vol.destinyBond;
        const foe = this.foeOf(poke);
        if (foe && !isFainted(foe)) {
          foe.hp = 0;
          await this.msg(`${nameOf(foe)} comparte el destino de ${nameOf(poke)}.`);
          await this.sync();
        }
      }
      if (poke.battleMega) poke.battleMega = null;
      poke.status = null; poke.statusTurns = 0; poke.toxCounter = 0;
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
      } else if (poke === this.p) {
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
    if (this.weather === "sandstorm" || this.weather === "hail") {
      for (const poke of [this.p, this.f]) {
        if (!poke || isFainted(poke)) continue;
        const types = this.typesOf(poke);
        const immune = this.weather === "sandstorm"
          ? types.some(t => ["rock", "ground", "steel"].includes(t)) || ["sand-rush", "sand-force", "sand-veil", "overcoat", "magic-guard"].some(a => this.hasAbility(poke, a))
          : types.includes("ice") || ["snow-cloak", "ice-body", "overcoat", "magic-guard"].some(a => this.hasAbility(poke, a));
        if (!immune) {
          const d = Math.max(1, Math.floor(this.maxHp(poke) / 16));
          poke.hp = Math.max(0, poke.hp - d);
          await this.msg(`${nameOf(poke)} sufre ${d} PS por el ${this.weather === "sandstorm" ? "tormenta de arena" : "granizo"}.`);
        }
      }
    }
    for (const side of ["p", "f"]) {
      const poke = side === "p" ? this.p : this.f;
      if (!poke || isFainted(poke)) continue;
      const st = this.sides[side];
      st.vol.protect = false;
      delete st.vol.flinch;
      // Restos / bayas (anulados por Sala Mágica).
      if (poke.heldItem && this.magicRoom <= 0) {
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
          poke.status = null; poke.statusTurns = 0; poke.toxCounter = 0; poke.heldItem = null;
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
      if (this.hasAbility(poke, "dry-skin")) {
        if (this.weather === "rain-dance" && poke.hp < this.maxHp(poke)) {
          const h = Math.max(1, Math.floor(this.maxHp(poke) / 8));
          poke.hp = Math.min(this.maxHp(poke), poke.hp + h);
          await this.msg(`${nameOf(poke)} recupera ${h} PS con Piel Seca.`);
        } else if (this.weather === "sunny-day" && !this.hasAbility(poke, "magic-guard")) {
          const d = Math.max(1, Math.floor(this.maxHp(poke) / 8));
          poke.hp = Math.max(0, poke.hp - d);
          await this.msg(`${nameOf(poke)} sufre ${d} PS por Piel Seca.`);
        }
      }
      if (this.hasAbility(poke, "rain-dish") && this.weather === "rain-dance" && poke.hp < this.maxHp(poke)) {
        const h = Math.max(1, Math.floor(this.maxHp(poke) / 16));
        poke.hp = Math.min(this.maxHp(poke), poke.hp + h);
        await this.msg(`${nameOf(poke)} recupera ${h} PS con Cura Lluvia.`);
      }
      if (this.hasAbility(poke, "ice-body") && this.weather === "hail" && poke.hp < this.maxHp(poke)) {
        const h = Math.max(1, Math.floor(this.maxHp(poke) / 16));
        poke.hp = Math.min(this.maxHp(poke), poke.hp + h);
        await this.msg(`${nameOf(poke)} recupera ${h} PS con Cuerpo Hielo.`);
      }
      if (isFainted(poke)) { await this.sync(); continue; }
      // Estados.
      const poisonHeal = this.hasAbility(poke, "poison-heal") && (poke.status === "psn" || poke.status === "tox");
      if (poisonHeal) {
        if (poke.hp < this.maxHp(poke)) {
          const h = Math.max(1, Math.floor(this.maxHp(poke) / 8));
          poke.hp = Math.min(this.maxHp(poke), poke.hp + h);
          await this.msg(`${nameOf(poke)} recupera ${h} PS con Antídoto.`);
        }
      } else {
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
      }
      if (isFainted(poke)) { await this.sync(); continue; }
      if (st.vol.leech && !this.hasAbility(poke, "magic-guard")) {
        const d = Math.max(1, Math.floor(this.maxHp(poke) / 8));
        poke.hp = Math.max(0, poke.hp - d);
        const foePoke = side === "p" ? this.f : this.p;
        if (foePoke && !isFainted(foePoke)) {
          foePoke.hp = Math.min(this.maxHp(foePoke), foePoke.hp + d);
        }
        await this.msg(`${nameOf(poke)} pierde ${d} PS por Drenadoras.`);
        if (isFainted(poke)) { await this.sync(); continue; }
      }
      if (st.vol.trap > 0) {
        if (!this.hasAbility(poke, "magic-guard")) {
          const d = Math.max(1, Math.floor(this.maxHp(poke) / 8));
          poke.hp = Math.max(0, poke.hp - d);
          await this.msg(`${nameOf(poke)} sufre ${d} PS por el atrapamiento.`);
        }
        st.vol.trap--;
        if (st.vol.trap === 0) delete st.vol.trap;
        if (isFainted(poke)) { await this.sync(); continue; }
      }
      if (st.vol.ingrain && poke.hp < this.maxHp(poke)) {
        const h = Math.max(1, Math.floor(this.maxHp(poke) / 16));
        poke.hp = Math.min(this.maxHp(poke), poke.hp + h);
        await this.msg(`${nameOf(poke)} recupera ${h} PS con Raíces.`);
      }
      if (st.vol.disable) {
        st.vol.disable.turns--;
        if (st.vol.disable.turns <= 0) {
          const k = st.vol.disable.key;
          delete st.vol.disable;
          await this.msg(`${nameOf(poke)} ya puede usar ${moveData(k)?.name || k}.`);
        }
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
    for (const side of ["p", "f"]) {
      const cond = this.sides[side].conditions;
      if (cond.lightScreen > 0) { cond.lightScreen--; if (cond.lightScreen === 0) await this.msg("La Pantalla de Luz se disipa."); }
      if (cond.reflect > 0) { cond.reflect--; if (cond.reflect === 0) await this.msg("El Reflejo se disipa."); }
      if (cond.tailwind > 0) { cond.tailwind--; if (cond.tailwind === 0) await this.msg("El viento deja de soplar."); }
    }
    if (this.trickRoom > 0) { this.trickRoom--; if (this.trickRoom === 0) await this.msg("El espacio vuelve a la normalidad."); }
    if (this.wonderRoom > 0) { this.wonderRoom--; if (this.wonderRoom === 0) await this.msg("La Sala Extraña se cierra."); }
    if (this.magicRoom > 0) { this.magicRoom--; if (this.magicRoom === 0) await this.msg("La Sala Mágica se cierra."); }
    if (this.weather) {
      this.weatherTurns--;
      if (this.weatherTurns <= 0) { await this.msg("El tiempo vuelve a la normalidad."); this.weather = null; }
    }
    for (const poke of [this.p, this.f]) {
      if (poke && isFainted(poke)) { await this.checkFaint(poke); if (this.over) return; }
    }
  }
}

// Movimientos que no se dirigen al rival: propios, de campo o de equipo.
// Protect no los bloquea y el sustituto del rival no los detiene.
function isSelfOrFieldMove(md, key) {
  if (SELF_MOVES.has(key) || FIELD_MOVES.has(key)) return true;
  if (md.category !== "status" || md.power) return false;
  if ((md.meta?.healing || 0) > 0) return true;
  if (statTarget(md) !== "self") return false;
  return !["torment", "disable", "mean-look", "block", "spider-web", "toxic", "poison-powder", "thunder-wave", "sleep-powder", "spore", "will-o-wisp", "glare", "hypnosis", "sing", "grass-whistle", "lovely-kiss", "yawn", "confuse-ray", "supersonic", "swagger", "flatter", "leech-seed", "roar", "whirlwind"].includes(key);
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
