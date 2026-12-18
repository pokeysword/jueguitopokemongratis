// Motor de combate por turnos, reglas de la 6.ª generación.
import { species, move as moveData, megaForm, item as itemData, typeName, D } from "../data/index.js";
import { typeEffect, effectivenessText } from "./types.js";
import {
  statsFor, typesOf, abilityOf, maxHpOf, nameOf, gainExp, expGain,
  evolutionTarget, isFainted, fullHeal, megaFormFor, SILVANO
} from "./pokemon.js";
import { chance, clamp, pick, randInt, rand } from "../core/rng.js";

const STAT_ES = { hp: "PS", atk: "Ataque", def: "Defensa", spa: "Ataque Especial", spd: "Defensa Especial", spe: "Velocidad", acc: "Precisión", eva: "Evasión" };
const STATUS_ES = { par: "parálisis", slp: "sueño", frz: "congelación", brn: "quemadura", psn: "veneno", tox: "veneno grave" };
const AILMENT = { 1: "par", 2: "slp", 3: "frz", 4: "brn", 5: "psn", 6: "confusion", 7: "attract", 8: "trap", 9: "nightmare", 12: "torment", 13: "disable", 14: "yawn", 15: "healblock", 17: "identified", 18: "leech", 19: "embargo", 20: "perish", 21: "ingrain" };

const RECHARGE = new Set(["hyper-beam", "giga-impact", "blast-burn", "hydro-cannon", "frenzy-plant", "rock-wrecker", "roar-of-time", "prismatic-laser"]);
const CHARGE = { "solar-beam": 0, "razor-wind": 0, "skull-bash": 0, "sky-attack": 0, "freeze-shock": 0, "ice-burn": 0, "bide": 0 };
const SEMI = new Set(["fly", "dig", "dive", "bounce", "phantom-force", "shadow-force"]);
const RECOIL = { "double-edge": 1 / 3, "take-down": 1 / 4, "brave-bird": 1 / 3, "flare-blitz": 1 / 3, "volt-tackle": 1 / 3, "wood-hammer": 1 / 3, "head-smash": 1 / 2, "submission": 1 / 4, "wild-charge": 1 / 4, "head-charge": 1 / 4 };
const BITE = new Set(["bite", "crunch", "fire-fang", "ice-fang", "thunder-fang", "poison-fang", "hyper-fang", "super-fang"]);
const PUNCH = new Set(["fire-punch", "ice-punch", "thunder-punch", "mach-punch", "bullet-punch", "drain-punch", "dynamic-punch", "focus-punch", "hammer-arm", "ice-hammer", "sky-uppercut", "comet-punch", "mega-punch", "meta-punch", "shadow-punch"]);
const ZERO_STAGES = { atk: 0, def: 0, spa: 0, spd: 0, spe: 0, acc: 0, eva: 0 };
const SELF_MOVES = new Set(["protect", "detect", "rest", "belly-drum", "substitute", "counter", "mirror-coat", "destiny-bond"]);
const FIELD_MOVES = new Set(["haze", "rain-dance", "sunny-day", "sandstorm", "hail", "trick-room", "tailwind", "wonder-room", "magic-room", "stealth-rock", "spikes", "toxic-spikes", "sticky-web", "light-screen", "reflect"]);
const PROTECT_BYPASS = new Set(["feint", "phantom-force", "shadow-force", "hyperspace-hole"]);
const FORCE_SWITCH = new Set(["dragon-tail", "circle-throw"]);
// Daño fijo (Gen 6): no usa la fórmula normal ni la efectividad de tipo, pero
// sí respeta inmunidades (Fantasma, Hada...) y el sustituto.
const FIXED_DAMAGE = {
  "dragon-rage": () => 40,
  "sonic-boom": () => 20,
  "night-shade": a => a.level,
  "seismic-toss": a => a.level,
  "super-fang": (a, d) => Math.max(1, Math.floor(d.hp / 2)),
  "endeavor": (a, d) => Math.max(0, d.hp - a.hp)
};
const OHKO = new Set(["horn-drill", "fissure", "guillotine", "sheer-cold"]);
const SELF_DESTRUCT = new Set(["explosion", "self-destruct"]);
const SELF_SWITCH = new Set(["u-turn", "volt-switch", "flip-turn"]);
// Bayas que el juego puede llevar como objeto y su Don Natural / Lanzamiento.
const BERRY_NATURAL = { sitrus: ["psychic", 60], oran: ["poison", 80], lum: ["flying", 80], aspear: ["ice", 80], leppa: ["fighting", 40] };
const FLING_POWER = { leftovers: 10, sitrus: 10, oran: 10, lum: 10, aspear: 10, leppa: 10, quickclaw: 80, focusband: 10 };
const SINGLES_ONLY = new Set(["rage-powder", "follow-me", "helping-hand", "after-you", "ally-switch", "quash", "snatch"]);
const SPREAD = new Set(["earthquake", "magnitude", "surf", "discharge", "lava-plume", "sludge-wave", "blizzard", "petal-blizzard", "explosion", "self-destruct", "rock-slide", "dazzling-gleam", "bulldoze", "heat-wave", "hyper-voice", "boomburst", "eruption", "water-spout", "origin-pulse", "precipice-blades"]);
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
    this.gravity = 0;
    this.terrain = null;
    this.terrainTurns = 0;
    this.waterSport = 0;
    this.mudSport = 0;
    this.ionDeluge = 0;
    this.fairyLock = 0;
    this.wish = null;
    this.healWish = null;
    this.lastMoveUsed = null;
    this.meFirstBoost = false;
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
    const base = { ...statsFor(poke, this.overrideFor(poke)) };
    const side = poke === this.p ? this.ps : poke === this.f ? this.fs : null;
    if (side?.vol.powerTrick) { const t = base.atk; base.atk = base.def; base.def = t; }
    if (side?.vol.statOverride) for (const k of ["atk", "def", "spa", "spd", "spe"]) if (side.vol.statOverride[k] != null) base[k] = side.vol.statOverride[k];
    const stages = this.st(poke).stages;
    const out = { ...base };
    for (const k of ["atk", "def", "spa", "spd", "spe"]) out[k] = Math.max(1, Math.floor(base[k] * this.stageMul(stages[k])));
    if (poke.status === "par") out.spe = Math.max(1, Math.floor(out.spe / 2));
    if (poke.status === "brn" && out.atk) out.atk = Math.max(1, Math.floor(out.atk / 2));
    return { raw: base, eff: out };
  }
  stageMul(s) { return s >= 0 ? (2 + s) / 2 : 2 / (2 - s); }
  typesOf(poke) {
    const st = poke === this.p ? this.ps : poke === this.f ? this.fs : null;
    if (st?.vol.typeOverride?.length) return st.vol.typeOverride;
    if (st?.vol.proteanType) return [st.vol.proteanType];
    return typesOf(poke, this.overrideFor(poke));
  }
  isGrounded(poke) {
    const st = this.st(poke);
    if (this.gravity > 0 || st.vol.grounded || st.vol.ingrain) return true;
    return !this.typesOf(poke).includes("flying") && !this.hasAbility(poke, "levitate") && !(st.vol.magnetRise > 0) && !(st.vol.telekinesis > 0);
  }
  powderImmune(poke, types = this.typesOf(poke)) {
    return types.includes("grass") || this.hasAbility(poke, "overcoat");
  }
  abilityKey(poke) {
    const side = poke === this.p ? this.ps : poke === this.f ? this.fs : null;
    if (side && side.vol.abilityOverride !== undefined) return side.vol.abilityOverride;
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
        this.restoreTransform(poke);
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
    // Mofa (Encore): mientras dure, solo se puede repetir el último movimiento.
    const enc = this.ps.vol.encore;
    if (enc) {
      const idx = p.moves.findIndex(m => m.key === enc.key);
      if (idx >= 0 && p.moves[idx].pp > 0) moveIndex = idx;
      else delete this.ps.vol.encore;
    }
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
      else {
        this.ps.protectCount = 0;
        await this.msg(`${nameOf(p)} sigue dormido.`);
        // Sonámbulo es el único movimiento que se puede usar dormido.
        if (p.moves[moveIndex]?.key !== "sleep-talk") return;
      }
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
    if (this.ps.vol.attract && chance(50)) { this.ps.protectCount = 0; await this.msg(`${nameOf(p)} está enamorado y no puede moverse.`); return; }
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
    if (this.fairyLock > 0) return true;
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
    this.restoreTransform(poke);
    this.resetActive(this.st(poke));
  }
  // Transformación: se guarda la forma original y se recupera al cambiar de
  // Pokémon o al acabar el combate, para no dejar Ditto convertido en la partida.
  restoreTransform(poke) {
    const t = poke?._transform;
    if (!t) return;
    poke.species = t.species;
    poke.moves = t.moves;
    delete poke._transform;
    poke.hp = Math.min(poke.hp, maxHpOf(poke));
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
    // Mofa: no se pueden usar movimientos de estado mientras dura.
    if (st.vol.taunt > 0 && md.category === "status" && !md.power) {
      await this.msg(`${nameOf(attacker)} está mofado y no puede usar ${md.name}.`);
      return;
    }
    // Sello: el rival no puede usar los movimientos que conoce quien lo selló.
    const foeSt = this.st(defender);
    if (foeSt.vol.imprison && defender.moves?.some(m => m.key === slot.key) && attacker !== defender) {
      await this.msg(`${nameOf(attacker)} no puede usar ${md.name} por el Sello de ${nameOf(defender)}.`);
      return;
    }
    // Polvos: si el rival usó Polvo y este movimiento es de Fuego, explota.
    if (st.vol.powder && md.type === "fire") {
      delete st.vol.powder;
      const d = Math.max(1, Math.floor(this.maxHp(attacker) / 4));
      attacker.hp = Math.max(0, attacker.hp - d);
      await this.msg(`¡El Polvo estalló! ${nameOf(attacker)} pierde ${d} PS.`);
      await this.sync();
      await this.checkFaint(attacker);
      return;
    }
    if (!["protect", "detect", "spiky-shield", "kings-shield"].includes(slot.key)) st.protectCount = 0;
    // Si se cambia de movimiento mientras se carga, se pierde la carga.
    if (st.vol.charging && st.vol.charging !== slot.key) { delete st.vol.charging; delete st.vol.semi; }
    // Sol bajo: Rayo Solar no necesita cargar.
    const sunSkip = slot.key === "solar-beam" && this.weather === "sunny-day";
    const isCharge = !sunSkip && (CHARGE[slot.key] !== undefined || SEMI.has(slot.key));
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
        if (slot.key === "bide") st.vol.bide = { dmg: 0 };
        if (slot.key === "skull-bash") await this.changeStat(attacker, "def", 1);
        await this.msg(slot.key === "bide" ? `${nameOf(attacker)} está acumulando fuerza.` : `${nameOf(attacker)} está cargando energía para ${md.name}.`);
        return;
      }
    } else {
      delete st.vol.charging; delete st.vol.semi;
      st.lastMove = slot.key;
    }
    // Venganza (Bide): al soltar devuelve el doble del daño recibido.
    if (st.vol.bide) {
      const dmg = (st.vol.bide.dmg || 0) * 2;
      delete st.vol.bide;
      if (dmg <= 0) { await this.msg("¡Pero no pasó nada!"); return; }
      await this.msg(`${nameOf(attacker)} libera su venganza.`);
      await this.directDamage(attacker, defender, dmg, md);
      await this.sync();
      await this.checkFaint(defender);
      return;
    }
    if (!["copycat", "mirror-move", "me-first", "assist", "metronome", "sleep-talk"].includes(slot.key)) this.lastMoveUsed = slot.key;
    if (this.hasAbility(attacker, "protean") && md.type && md.type !== "none") st.vol.proteanType = md.type;
    const selfOrField = isSelfOrFieldMove(md, slot.key);
    const prot = foeSt.vol.protect;
    if (prot && !selfOrField && !PROTECT_BYPASS.has(slot.key)) {
      await this.msg(`${nameOf(attacker)} usó ${md.name}.`);
      await this.msg(`${nameOf(defender)} se protegió del ataque.`);
      return;
    }
    if (slot.key === "feint" && prot) delete foeSt.vol.protect;
    // Guardias y Esterilla del lado al que va dirigido el movimiento.
    if (!selfOrField && attacker !== defender) {
      const priority = md.priority || 0;
      if (foeSt.vol.quickGuard && priority > 0) { await this.msg(`${nameOf(attacker)} usó ${md.name}.`); await this.msg("¡La Guardia Rápida lo detuvo!"); return; }
      if (foeSt.vol.matBlock && md.power) { await this.msg(`${nameOf(attacker)} usó ${md.name}.`); await this.msg("¡La Esterilla lo detuvo!"); return; }
      if (foeSt.vol.craftyShield && md.category === "status") { await this.msg(`${nameOf(attacker)} usó ${md.name}.`); await this.msg("¡El Escudo Astuto lo detuvo!"); return; }
      if (foeSt.vol.wideGuard && md.power && SPREAD.has(slot.key)) { await this.msg(`${nameOf(attacker)} usó ${md.name}.`); await this.msg("¡La Guardia Amplia lo detuvo!"); return; }
    }
    if (slot.key === "protect" || slot.key === "detect" || slot.key === "spiky-shield" || slot.key === "kings-shield") {
      await this.msg(`${nameOf(attacker)} usó ${md.name}.`);
      // Sexta generación: la probabilidad se divide entre 3 por cada uso
      // consecutivo (100 %, 33 %, 11 %, 3,7 %...), con un mínimo del 1 %.
      if (chance(Math.max(1, 100 / Math.pow(3, st.protectCount)))) {
        st.vol.protect = true;
        if (slot.key === "spiky-shield") st.vol.spikyShield = true;
        if (slot.key === "kings-shield") st.vol.kingsShield = true;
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
      if (st.vol.healBlock > 0) { await this.msg(`${nameOf(attacker)} no puede recuperar PS.`); return; }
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
      await this.directDamage(attacker, defender, dmg, md);
      await this.checkFaint(defender);
      return;
    }
    if (slot.key === "destiny-bond") {
      await this.msg(`${nameOf(attacker)} usó ${md.name}.`);
      st.vol.destinyBond = true;
      await this.msg(`${nameOf(attacker)} quiere compartir su destino.`);
      return;
    }
    // Daño fijo, golpes fulminantes, Sacrificio y Represión Metal.
    if (await this.specialDamage(attacker, defender, md, slot.key)) return;
    if (md.category === "status" && !md.power) {
      await this.msg(`${nameOf(attacker)} usó ${md.name}.`);
      if (!selfOrField && !this.accuracyPasses(attacker, defender, md)) { await this.msg("¡Pero falló!"); return; }
      const ok = await this.statusMove(attacker, defender, md, slot.key, slot);
      if (ok === "recharge") st.vol.recharge = true;
      await this.sync();
      return;
    }
    if (slot.key === "dream-eater" && defender.status !== "slp") {
      await this.msg(`${nameOf(attacker)} usó ${md.name}, pero ${nameOf(defender)} no está dormido.`);
      return;
    }
    if (slot.key === "snore" && attacker.status !== "slp") {
      await this.msg(`${nameOf(attacker)} usó ${md.name}, pero no está dormido.`);
      return;
    }
    if (slot.key === "fake-out" || slot.key === "first-impression") {
      if (st.vol.usedFirst) { await this.msg("¡Pero falló!"); return; }
      st.vol.usedFirst = true;
    }
    // Movimientos de daño con poder variable o efectos propios.
    let moveMd = md;
    let announce = true;
    if (slot.key === "magnitude") {
      await this.msg(`${nameOf(attacker)} usó ${md.name}.`);
      const r = randInt(1, 100);
      const n = r <= 5 ? 4 : r <= 15 ? 5 : r <= 35 ? 6 : r <= 65 ? 7 : r <= 85 ? 8 : r <= 95 ? 9 : 10;
      await this.msg(`¡Magnitud ${n}!`);
      moveMd = { ...md, power: { 4: 10, 5: 30, 6: 50, 7: 70, 8: 90, 9: 110, 10: 150 }[n] };
      announce = false;
    } else if (slot.key === "present") {
      const r = randInt(1, 100);
      if (r <= 20) {
        await this.msg(`${nameOf(attacker)} usó ${md.name}.`);
        if (foeSt.vol.substitute > 0) await this.msg("Pero no tuvo efecto.");
        else {
          const before = defender.hp;
          const heal = Math.max(1, Math.floor(this.maxHp(defender) / 4));
          defender.hp = Math.min(this.maxHp(defender), defender.hp + heal);
          await this.msg(`¡A ${nameOf(defender)} le gustó y recuperó ${defender.hp - before} PS!`);
          await this.sync();
        }
        return;
      }
      moveMd = { ...md, power: r <= 50 ? 40 : r <= 80 ? 80 : 120 };
    } else if (slot.key === "spit-up") {
      const n = st.vol.stockpile || 0;
      if (n <= 0) { await this.msg(`${nameOf(attacker)} usó ${md.name}, pero no tenía nada reservado.`); return; }
      moveMd = { ...md, power: 100 * n };
      delete st.vol.stockpile;
    } else if (slot.key === "trump-card") {
      const n = st.vol.trump || 0;
      st.vol.trump = n + 1;
      moveMd = { ...md, power: Math.min(160, 10 * Math.pow(2, n)) };
    } else if (slot.key === "natural-gift") {
      const berry = attacker.heldItem ? itemData(attacker.heldItem)?.effect?.held : null;
      const nat = BERRY_NATURAL[berry];
      if (!nat) { await this.msg(`${nameOf(attacker)} usó ${md.name}, pero no llevaba una baya.`); return; }
      attacker.heldItem = null;
      moveMd = { ...md, type: nat[0], power: nat[1] };
    } else if (slot.key === "fling") {
      const it = attacker.heldItem ? itemData(attacker.heldItem) : null;
      if (!it || it.category === "mega" || it.effect?.keyItem) { await this.msg(`${nameOf(attacker)} usó ${md.name}, pero no tenía nada que lanzar.`); return; }
      const pw = FLING_POWER[it.effect?.held] || 30;
      attacker.heldItem = null;
      moveMd = { ...md, power: pw };
    } else if (slot.key === "beat-up") {
      const team = attacker === this.p ? this.playerTeam : this.foeTeam;
      const n = Math.max(1, team.filter(p => !isFainted(p)).length);
      moveMd = { ...md, power: 5 * n, meta: { ...md.meta, minHits: 1, maxHits: 1 } };
    }
    const hits = moveMd.meta?.minHits ? randInt(moveMd.meta.minHits, moveMd.meta.maxHits || moveMd.meta.minHits) : 1;
    let total = 0, lastMult = 1, anyHit = false;
    for (let h = 0; h < hits; h++) {
      if (isFainted(attacker) || isFainted(defender)) break;
      const res = await this.hit(attacker, defender, moveMd, moveMd.meta?.drain ? moveMd.meta.drain / 100 : 0, h === 0 && announce);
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
      const sec = moveMd.meta || {};
      const grace = this.hasAbility(attacker, "serene-grace") ? 2 : 1;
      if (sec.ailment && chance(Math.min(100, (sec.ailmentChance || 100) * grace))) {
        const ail = sec.ailment === -1 ? pick(["par", "brn", "frz"]) : AILMENT[sec.ailment];
        await this.tryAilment(defender, ail, attacker);
      }
      if (sec.flinchChance && chance(Math.min(100, sec.flinchChance * grace))) this.st(defender).vol.flinch = true;
      if (md.statChanges?.length) {
        const tgt = statTarget(md) === "self" ? attacker : defender;
        for (const [stat, change] of md.statChanges) {
          if (chance(Math.min(100, (sec.statChance ?? 100) * grace))) await this.changeStat(tgt, stat, change, tgt === defender && attacker !== defender);
        }
      }
      await this.afterDamage(attacker, defender, slot.key);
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
    if (SELF_DESTRUCT.has(slot.key) && anyHit && !isFainted(attacker)) attacker.hp = 0;
    if (isFainted(defender)) await this.checkFaint(defender);
    if (this.over) return;
    if (SELF_SWITCH.has(slot.key) && !isFainted(attacker)) await this.selfSwitch(attacker);
    if (isFainted(attacker)) { await this.checkFaint(attacker); if (this.over) return; }
  }

  // Daño que no sale de la fórmula normal: fijo, fulminante, Sacrificio y
  // Represión Metal. Devuelve true si el movimiento ya se ha resuelto.
  async specialDamage(attacker, defender, md, key) {
    const st = this.st(attacker);
    const dst = this.st(defender);
    if (FIXED_DAMAGE[key]) {
      await this.msg(`${nameOf(attacker)} usó ${md.name}.`);
      if (dst.vol.semi) { await this.msg(`¡${nameOf(defender)} está fuera de alcance y el ataque falla!`); return true; }
      if (!this.accuracyPasses(attacker, defender, md)) { await this.msg("¡Pero falló!"); return true; }
      let immune = typeEffect(md.type, this.typesOf(defender)) === 0;
      if (immune && (md.type === "normal" || md.type === "fighting") && dst.vol.identified) immune = false;
      if (immune) { await this.msg(`No afecta a ${nameOf(defender)}…`); return true; }
      const dmg = Math.max(1, FIXED_DAMAGE[key](attacker, defender));
      if (key === "endeavor" && defender.hp <= attacker.hp) { await this.msg("Pero no tuvo efecto."); return true; }
      await this.directDamage(attacker, defender, dmg, md);
      await this.checkFaint(defender);
      return true;
    }
    if (OHKO.has(key)) {
      await this.msg(`${nameOf(attacker)} usó ${md.name}.`);
      if (!this.accuracyPasses(attacker, defender, md)) { await this.msg("¡Pero falló!"); return true; }
      let immune = typeEffect(md.type, this.typesOf(defender)) === 0;
      if (key === "sheer-cold" && this.typesOf(defender).includes("ice")) immune = true;
      if (immune) { await this.msg(`No afecta a ${nameOf(defender)}…`); return true; }
      if (defender.level > attacker.level) { await this.msg("¡Pero falló!") ; return true; }
      if (this.hasAbility(defender, "sturdy")) { await this.msg(`${nameOf(defender)} resiste gracias a Robustez.`); return true; }
      await this.msg("¡Golpe fulminante!");
      await this.directDamage(attacker, defender, defender.hp, md);
      await this.checkFaint(defender);
      return true;
    }
    if (key === "final-gambit") {
      await this.msg(`${nameOf(attacker)} usó ${md.name}.`);
      if (!this.accuracyPasses(attacker, defender, md)) { await this.msg("¡Pero falló!"); return true; }
      if (typeEffect(md.type, this.typesOf(defender)) === 0) { await this.msg(`No afecta a ${nameOf(defender)}…`); return true; }
      await this.directDamage(attacker, defender, attacker.hp, md);
      attacker.hp = 0;
      await this.sync();
      if (isFainted(defender)) await this.checkFaint(defender);
      if (this.over) return true;
      await this.checkFaint(attacker);
      return true;
    }
    if (key === "metal-burst") {
      await this.msg(`${nameOf(attacker)} usó ${md.name}.`);
      const last = st.lastDamage;
      if (!last || last.amount <= 0) { await this.msg("Pero no tuvo efecto."); return true; }
      const dmg = Math.max(1, Math.floor(last.amount * 1.5));
      await this.directDamage(attacker, defender, dmg, md);
      await this.checkFaint(defender);
      return true;
    }
    return false;
  }

  // Aplica daño directo (daño fijo, Contraataque, Represión Metal...).
  async directDamage(attacker, defender, dmg, md) {
    const dst = this.st(defender);
    if (dst.vol.substitute > 0 && attacker !== defender) {
      const sub = dst.vol.substitute;
      const subDmg = Math.min(dmg, sub);
      dst.vol.substitute = sub - subDmg;
      await this.msg(`El sustituto de ${nameOf(defender)} recibe ${subDmg} PS.`);
      if (dst.vol.substitute <= 0) { delete dst.vol.substitute; await this.msg("¡El sustituto se rompió!"); }
      await this.sync();
      return 0;
    }
    const finalDmg = Math.min(Math.max(0, dmg), defender.hp);
    defender.hp = Math.max(0, defender.hp - finalDmg);
    dst.lastDamage = { amount: finalDmg, category: md.category };
    if (dst.vol.bide) dst.vol.bide.dmg += finalDmg;
    await this.effect("hit", defender);
    await this.sync();
    await this.msg(`${nameOf(defender)} pierde ${finalDmg} PS.`);
    return finalDmg;
  }

  // Efectos que ocurren después de que un movimiento de daño acierte.
  async afterDamage(attacker, defender, key) {
    const dst = this.st(defender);
    if (["knock-off", "thief", "covet", "pluck", "bug-bite", "incinerate"].includes(key)) await this.itemAttack(attacker, defender, key);
    if (key === "wake-up-slap" && defender.status === "slp") { defender.status = null; defender.statusTurns = 0; await this.msg(`${nameOf(defender)} se despertó.`); }
    if (key === "smellingsalts" && defender.status === "par") { defender.status = null; await this.msg(`${nameOf(defender)} ya no está paralizado.`); }
    if (key === "smack-down" && !dst.vol.grounded) { dst.vol.grounded = true; await this.msg(`${nameOf(defender)} cayó al suelo.`); }
    if (key === "clear-smog") { this.st(defender).stages = { ...ZERO_STAGES }; await this.msg("¡Se anularon los cambios de estadísticas!"); }
    if (key === "rapid-spin") {
      const cond = this.st(attacker).conditions;
      if (cond.stealthRock || cond.spikes || cond.toxicSpikes || cond.stickyWeb) {
        delete cond.stealthRock; cond.spikes = 0; cond.toxicSpikes = 0; delete cond.stickyWeb;
        await this.msg("¡Se limpiaron los obstáculos del campo!");
        await this.sync();
      }
    }
  }

  async itemAttack(attacker, defender, key) {
    const it = defender.heldItem ? itemData(defender.heldItem) : null;
    if (!it) return;
    const held = it.effect?.held;
    const berry = ["sitrus", "oran", "lum", "aspear", "leppa"].includes(held);
    if (key === "incinerate") {
      if (berry) { defender.heldItem = null; await this.msg(`La ${it.name} de ${nameOf(defender)} se quemó.`); }
      return;
    }
    if (key === "pluck" || key === "bug-bite") {
      if (!berry) return;
      defender.heldItem = null;
      if (held === "sitrus" || held === "oran") {
        const h = held === "sitrus" ? Math.floor(this.maxHp(attacker) / 4) : 10;
        attacker.hp = Math.min(this.maxHp(attacker), attacker.hp + h);
        await this.msg(`${nameOf(attacker)} se come la ${it.name} de ${nameOf(defender)} y recupera ${h} PS.`);
      } else await this.msg(`${nameOf(attacker)} se come la ${it.name} de ${nameOf(defender)}.`);
      await this.sync();
      return;
    }
    if ((key === "thief" || key === "covet") && !attacker.heldItem && held) {
      attacker.heldItem = defender.heldItem; defender.heldItem = null;
      await this.msg(`${nameOf(attacker)} le roba ${it.name} a ${nameOf(defender)}.`);
      return;
    }
    if (key === "knock-off" && held) {
      defender.heldItem = null;
      await this.msg(`${nameOf(attacker)} le quita ${it.name} a ${nameOf(defender)}.`);
    }
  }

  // Cambio de Pokémon inmediato después de Ida y Vuelta, Voltiocambio, etc.
  async selfSwitch(poke) {
    const isPlayer = poke === this.p;
    const team = isPlayer ? this.playerTeam : this.foeTeam;
    if (!isPlayer && this.isWild) return;
    const idx = team.findIndex((p, i) => i !== (isPlayer ? this.playerIndex : this.foeIndex) && !isFainted(p));
    if (idx < 0) return;
    await this.switchOut(poke);
    if (isPlayer) {
      this.playerIndex = idx;
      await this.msg(`¡Adelante, ${nameOf(this.p)}!`);
      await this.intimidate(this.p);
      await this.applyEntryHazards(this.p);
      if (isFainted(this.p)) { await this.checkFaint(this.p); return; }
    } else {
      this.foeIndex = idx;
      await this.msg(`${this.trainer} envía a ${nameOf(this.f)}.`);
      await this.intimidate(this.f);
      await this.applyEntryHazards(this.f);
      if (isFainted(this.f)) { await this.checkFaint(this.f); return; }
      await this.tryFoeMega(this.f);
    }
    await this.sync();
  }

  // Ejecuta un movimiento que no está en la lista del Pokémon (Metrónomo,
  // Sonámbulo, Espejo, Copión...). Se añade un hueco temporal y se quita luego.
  async useMoveKey(attacker, defender, key) {
    if (!moveData(key)) return false;
    const slot = { key, pp: 1, maxPp: 1 };
    attacker.moves.push(slot);
    const idx = attacker.moves.length - 1;
    try { await this.useMove(attacker, defender, idx); }
    finally {
      const i = attacker.moves.indexOf(slot);
      if (i >= 0) attacker.moves.splice(i, 1);
    }
    return true;
  }

  async statusMove(attacker, defender, md, key, slot = null) {
    const sec = md.meta || {};
    let selfTarget = isSelfOrFieldMove(md, key);
    // Manto Mágico: devuelve al atacante los movimientos de estado que iban al rival.
    if (!selfTarget && attacker !== defender && this.st(defender).vol.magicCoat && !["haze", "roar", "whirlwind"].includes(key)) {
      await this.msg(`¡${nameOf(defender)} reflejó ${md.name} con su Manto Mágico!`);
      const tmp = attacker; attacker = defender; defender = tmp;
    }
    const defTypes = this.typesOf(defender);
    if (!selfTarget && this.st(defender).vol.substitute > 0 && !["haze", "roar", "whirlwind"].includes(key)) {
      await this.msg(`El sustituto de ${nameOf(defender)} lo protege.`);
      return;
    }
    // Reserva y Tragar dependen de cuánta energía se haya reservado.
    if (key === "stockpile") {
      const n = this.st(attacker).vol.stockpile || 0;
      if (n >= 3) { await this.msg("Pero no puede reservar más."); return; }
      this.st(attacker).vol.stockpile = n + 1;
      await this.changeStat(attacker, "def", 1);
      await this.changeStat(attacker, "spd", 1);
      await this.msg(`${nameOf(attacker)} reservó energía (${n + 1}).`);
      return;
    }
    if (key === "swallow") {
      const n = this.st(attacker).vol.stockpile || 0;
      if (n <= 0) { await this.msg("Pero no tenía nada reservado."); return; }
      if (this.st(attacker).vol.healBlock > 0) { await this.msg(`${nameOf(attacker)} no puede recuperar PS.`); return; }
      delete this.st(attacker).vol.stockpile;
      const before = attacker.hp;
      const heal = Math.max(1, Math.floor(this.maxHp(attacker) * ({ 1: 25, 2: 50, 3: 100 }[n]) / 100));
      attacker.hp = Math.min(this.maxHp(attacker), attacker.hp + heal);
      await this.msg(`${nameOf(attacker)} recuperó ${attacker.hp - before} PS.`);
      await this.sync();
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
      if (this.st(attacker).vol.healBlock > 0) { await this.msg(`${nameOf(attacker)} no puede recuperar PS.`); return; }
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
      const foeTarget = statTarget(md) === "foe";
      const tgt = foeTarget ? defender : attacker;
      for (const [stat, change] of md.statChanges) if (STAT_ES[stat]) await this.changeStat(tgt, stat, change, foeTarget);
      if (key === "parting-shot" && attacker !== defender) await this.selfSwitch(attacker);
      if (key === "memento") { attacker.hp = 0; await this.sync(); await this.checkFaint(attacker); }
      return;
    }
    if (sec.ailment > 0) {
      const ail = AILMENT[sec.ailment];
      const applied = await this.tryAilment(selfTarget ? attacker : defender, ail, attacker);
      if (!applied) await this.msg("Pero no tuvo efecto.");
      return;
    }
    if (await this.specialStatus(attacker, defender, md, key, slot)) return;
    await this.msg("Pero no pasó nada…");
    return null;
  }

  // Movimientos de estado con efecto propio (los que no salen de los datos
  // generales de statChanges, curación o estado alterado).
  async specialStatus(attacker, defender, md, key, slot) {
    const st = this.st(attacker);
    const dst = this.st(defender);
    const isPlayer = attacker === this.p;
    const onlySingles = async () => { await this.msg("No tiene efecto en un combate individual."); return true; };
    if (SINGLES_ONLY.has(key)) return onlySingles();
    switch (key) {
      case "focus-energy":
        if (st.vol.focusEnergy) { await this.msg("Pero no tuvo efecto."); return true; }
        st.vol.focusEnergy = true;
        await this.msg(`${nameOf(attacker)} se está concentrando.`);
        return true;
      case "taunt":
        if (dst.vol.taunt > 0) { await this.msg(`${nameOf(defender)} ya estaba mofado.`); return true; }
        dst.vol.taunt = 3;
        await this.msg(`${nameOf(defender)} está mofado y no puede usar movimientos de estado.`);
        return true;
      case "encore":
        if (dst.vol.encore) { await this.msg("Pero no tuvo efecto."); return true; }
        if (!dst.lastMove) { await this.msg("Pero falló."); return true; }
        dst.vol.encore = { key: dst.lastMove, turns: 3 };
        await this.msg(`${nameOf(defender)} debe repetir ${moveData(dst.lastMove)?.name || dst.lastMove}.`);
        return true;
      case "safeguard":
        if (st.conditions.safeguard > 0) { await this.msg("Pero no tuvo efecto."); return true; }
        st.conditions.safeguard = 5;
        await this.msg("¡El equipo está protegido por el Velo Sagrado!");
        return true;
      case "mist":
        if (st.conditions.mist > 0) { await this.msg("Pero no tuvo efecto."); return true; }
        st.conditions.mist = 5;
        await this.msg("¡La niebla protege al equipo!");
        return true;
      case "lucky-chant":
        if (st.conditions.luckyChant > 0) { await this.msg("Pero no tuvo efecto."); return true; }
        st.conditions.luckyChant = 5;
        await this.msg("¡El equipo está protegido contra golpes críticos!");
        return true;
      case "quick-guard":
        st.vol.quickGuard = true;
        await this.msg("¡El equipo está protegido contra ataques prioritarios!");
        return true;
      case "wide-guard":
        st.vol.wideGuard = true;
        await this.msg("¡El equipo está protegido contra ataques múltiples!");
        return true;
      case "mat-block":
        st.vol.matBlock = true;
        await this.msg("¡La Esterilla protege al equipo!");
        return true;
      case "crafty-shield":
        st.vol.craftyShield = true;
        await this.msg("¡El Escudo Astuto protege al equipo!");
        return true;
      case "gravity":
        this.gravity = 5;
        await this.msg("¡La gravedad aumentó!");
        return true;
      case "grassy-terrain": case "electric-terrain": case "misty-terrain": case "psychic-terrain":
        this.terrain = key; this.terrainTurns = 5;
        await this.msg(key === "grassy-terrain" ? "¡El campo se cubrió de hierba!" : key === "electric-terrain" ? "¡El campo se electrificó!" : key === "misty-terrain" ? "¡El campo se cubrió de niebla!" : "¡El campo se volvió psíquico!");
        return true;
      case "water-sport":
        this.waterSport = 5;
        await this.msg("¡Los movimientos de Fuego se debilitaron!");
        return true;
      case "mud-sport":
        this.mudSport = 5;
        await this.msg("¡Los movimientos Eléctricos se debilitaron!");
        return true;
      case "ion-deluge":
        this.ionDeluge = 5;
        await this.msg("¡Los movimientos Normales se volvieron Eléctricos!");
        return true;
      case "fairy-lock":
        this.fairyLock = 2;
        await this.msg("¡Nadie podrá huir el próximo turno!");
        return true;
      case "soak":
        dst.vol.typeOverride = ["water"];
        await this.msg(`${nameOf(defender)} se empapó y ahora es de tipo Agua.`);
        return true;
      case "reflect-type": {
        st.vol.typeOverride = [...this.typesOf(defender)];
        await this.msg(`${nameOf(attacker)} copió el tipo de ${nameOf(defender)}.`);
        return true;
      }
      case "camouflage":
        st.vol.typeOverride = ["normal"];
        await this.msg(`${nameOf(attacker)} se camufló y ahora es de tipo Normal.`);
        return true;
      case "conversion": {
        const mv = attacker.moves?.map(m => moveData(m.key)).find(m => m && m.type && m.type !== "none");
        st.vol.typeOverride = [mv?.type || "normal"];
        await this.msg(`${nameOf(attacker)} cambió de tipo.`);
        return true;
      }
      case "conversion-2": {
        const all = ["fire", "water", "electric", "grass", "ice", "fighting", "poison", "ground", "flying", "psychic", "bug", "rock", "ghost", "dragon", "dark", "steel", "fairy", "normal"];
        const cur = this.typesOf(attacker);
        st.vol.typeOverride = [pick(all.filter(t => !cur.includes(t)))];
        await this.msg(`${nameOf(attacker)} cambió de tipo.`);
        return true;
      }
      case "forests-curse": {
        const cur = this.typesOf(defender);
        if (cur.length >= 2 || cur.includes("grass")) { await this.msg("Pero no tuvo efecto."); return true; }
        dst.vol.typeOverride = [...cur, "grass"];
        await this.msg(`${nameOf(defender)} adoptó el tipo Planta.`);
        return true;
      }
      case "trick-or-treat": {
        const cur = this.typesOf(defender);
        if (cur.length >= 2 || cur.includes("ghost")) { await this.msg("Pero no tuvo efecto."); return true; }
        dst.vol.typeOverride = [...cur, "ghost"];
        await this.msg(`${nameOf(defender)} adoptó el tipo Fantasma.`);
        return true;
      }
      case "worry-seed":
        if (this.abilityKey(defender) === "insomnia") { await this.msg("Pero no tuvo efecto."); return true; }
        dst.vol.abilityOverride = "insomnia";
        await this.msg(`${nameOf(defender)} no podrá dormirse.`);
        return true;
      case "gastro-acid":
        if (this.abilityKey(defender) === null) { await this.msg("Pero no tuvo efecto."); return true; }
        dst.vol.abilityOverride = null;
        await this.msg(`Se anuló la habilidad de ${nameOf(defender)}.`);
        return true;
      case "simple-beam":
        dst.vol.abilityOverride = "simple";
        await this.msg(`${nameOf(defender)} se volvió más simple.`);
        return true;
      case "entrainment": {
        const ab = this.abilityKey(attacker);
        if (ab == null || this.abilityKey(defender) === ab) { await this.msg("Pero no tuvo efecto."); return true; }
        dst.vol.abilityOverride = ab;
        await this.msg(`${nameOf(defender)} copió la habilidad de ${nameOf(attacker)}.`);
        return true;
      }
      case "role-play": {
        const ab = this.abilityKey(defender);
        if (ab == null) { await this.msg("Pero no tuvo efecto."); return true; }
        st.vol.abilityOverride = ab;
        await this.msg(`${nameOf(attacker)} copió la habilidad de ${nameOf(defender)}.`);
        return true;
      }
      case "skill-swap": {
        const a = this.abilityKey(attacker), b = this.abilityKey(defender);
        if (a == null || b == null) { await this.msg("Pero no tuvo efecto."); return true; }
        st.vol.abilityOverride = b; dst.vol.abilityOverride = a;
        await this.msg(`${nameOf(attacker)} y ${nameOf(defender)} intercambiaron sus habilidades.`);
        return true;
      }
      case "imprison":
        if (st.vol.imprison) { await this.msg("Pero no tuvo efecto."); return true; }
        st.vol.imprison = true;
        await this.msg(`${nameOf(attacker)} selló los movimientos que comparte con ${nameOf(defender)}.`);
        return true;
      case "grudge":
        st.vol.grudge = true;
        await this.msg(`${nameOf(attacker)} guarda rencor.`);
        return true;
      case "telekinesis":
        if (dst.vol.telekinesis > 0) { await this.msg("Pero no tuvo efecto."); return true; }
        dst.vol.telekinesis = 3;
        await this.msg(`${nameOf(defender)} levita en el aire.`);
        return true;
      case "teleport":
        if (this.isWild && isPlayer) { this.over = true; this.result = { type: "run" }; await this.msg("¡Te alejaste del combate!"); return true; }
        await this.msg("No puedes huir de un combate de entrenador.");
        return true;
      case "magnet-rise":
        if (st.vol.magnetRise > 0) { await this.msg("Pero no tuvo efecto."); return true; }
        st.vol.magnetRise = 5;
        await this.msg(`${nameOf(attacker)} levita con magnetismo.`);
        return true;
      case "aqua-ring":
        if (st.vol.aquaRing) { await this.msg("Pero no tuvo efecto."); return true; }
        st.vol.aquaRing = true;
        await this.msg(`${nameOf(attacker)} se rodeó de un anillo de agua.`);
        return true;
      case "endure":
        st.vol.endure = true;
        await this.msg(`${nameOf(attacker)} se prepara para aguantar.`);
        return true;
      case "lock-on": case "mind-reader":
        st.vol.lockOn = true;
        await this.msg(`${nameOf(attacker)} fijó su objetivo.`);
        return true;
      case "pain-split": {
        const avg = Math.max(1, Math.floor((attacker.hp + defender.hp) / 2));
        attacker.hp = Math.min(this.maxHp(attacker), avg);
        defender.hp = Math.min(this.maxHp(defender), avg);
        await this.msg("¡Se repartieron los PS!");
        await this.sync();
        return true;
      }
      case "wish":
        this.wish = { side: isPlayer ? "p" : "f", turns: 2 };
        await this.msg(`${nameOf(attacker)} pidió un deseo.`);
        return true;
      case "healing-wish": case "lunar-dance":
        this.healWish = { side: isPlayer ? "p" : "f", lunar: key === "lunar-dance" };
        await this.msg(`${nameOf(attacker)} sacrificó sus fuerzas por su equipo.`);
        attacker.hp = 0;
        await this.sync();
        await this.checkFaint(attacker);
        return true;
      case "heal-bell": case "aromatherapy": {
        const team = isPlayer ? this.playerTeam : this.foeTeam;
        let any = false;
        for (const p of team) if (p.status) { p.status = null; p.statusTurns = 0; p.toxCounter = 0; any = true; }
        await this.msg(any ? "¡El equipo se curó de sus estados!" : "Pero no tuvo efecto.");
        return true;
      }
      case "refresh":
        if (["brn", "par", "psn", "tox"].includes(attacker.status)) { attacker.status = null; attacker.statusTurns = 0; attacker.toxCounter = 0; await this.msg(`${nameOf(attacker)} se curó.`); }
        else await this.msg("Pero no tuvo efecto.");
        return true;
      case "psycho-shift":
        if (!attacker.status || defender.status || defender.status === "slp") { await this.msg("Pero no tuvo efecto."); return true; }
        { const s = attacker.status, t = attacker.statusTurns;
          attacker.status = null; attacker.statusTurns = 0; attacker.toxCounter = 0;
          defender.status = s; defender.statusTurns = t; defender.toxCounter = s === "tox" ? 1 : 0;
          await this.msg(`${nameOf(attacker)} le pasó su estado a ${nameOf(defender)}.`);
          await this.sync(); }
        return true;
      case "psych-up":
        st.stages = { ...dst.stages };
        await this.msg(`${nameOf(attacker)} copió los cambios de estadísticas de ${nameOf(defender)}.`);
        await this.sync();
        return true;
      case "topsy-turvy":
        for (const k of Object.keys(dst.stages)) dst.stages[k] = -(dst.stages[k] || 0);
        await this.msg(`¡Se invirtieron los cambios de ${nameOf(defender)}!`);
        await this.sync();
        return true;
      case "guard-swap": case "power-swap": {
        const ks = key === "guard-swap" ? ["def", "spd"] : ["atk", "spa"];
        for (const k of ks) { const t = st.stages[k] || 0; st.stages[k] = dst.stages[k] || 0; dst.stages[k] = t; }
        await this.msg(key === "guard-swap" ? "Intercambiaron Defensa y Defensa Especial." : "Intercambiaron Ataque y Ataque Especial.");
        await this.sync();
        return true;
      }
      case "heart-swap": {
        const t = st.stages; st.stages = { ...dst.stages }; dst.stages = t;
        await this.msg("¡Intercambiaron todos sus cambios de estadísticas!");
        await this.sync();
        return true;
      }
      case "guard-split": case "power-split": {
        const rawA = this.statsOf(attacker).raw, rawB = this.statsOf(defender).raw;
        const ks = key === "guard-split" ? ["def", "spd"] : ["atk", "spa"];
        const over = {};
        for (const k of ks) over[k] = Math.floor((rawA[k] + rawB[k]) / 2);
        for (const s of [st, dst]) s.vol.statOverride = { ...(s.vol.statOverride || {}), ...over };
        await this.msg(key === "guard-split" ? "¡Se repartieron las defensas!" : "¡Se repartieron los ataques!");
        await this.sync();
        return true;
      }
      case "power-trick":
        st.vol.powerTrick = !st.vol.powerTrick;
        await this.msg(`${nameOf(attacker)} intercambió su Ataque y su Defensa.`);
        await this.sync();
        return true;
      case "acupressure": {
        const s = pick(["atk", "def", "spa", "spd", "spe", "acc", "eva"]);
        await this.changeStat(attacker, s, 2);
        return true;
      }
      case "curse":
        if (this.typesOf(attacker).includes("ghost")) {
          const cost = Math.floor(this.maxHp(attacker) / 2);
          if (attacker.hp <= cost) { await this.msg("Pero no tuvo efecto."); return true; }
          attacker.hp -= cost;
          dst.vol.curse = true;
          await this.msg(`${nameOf(attacker)} lanzó una maldición sobre ${nameOf(defender)}.`);
          await this.sync();
          return true;
        }
        await this.changeStat(attacker, "atk", 1);
        await this.changeStat(attacker, "def", 1);
        await this.changeStat(attacker, "spe", -1);
        return true;
      case "bestow": {
        if (dst.vol.substitute > 0 || defender.heldItem) { await this.msg("Pero no tuvo efecto."); return true; }
        if (!attacker.heldItem) { await this.msg("Pero no tenía nada que dar."); return true; }
        const it = itemData(attacker.heldItem);
        defender.heldItem = attacker.heldItem; attacker.heldItem = null;
        await this.msg(`${nameOf(attacker)} le dio ${it?.name || "su objeto"} a ${nameOf(defender)}.`);
        return true;
      }
      case "trick": case "switcheroo": {
        if (dst.vol.substitute > 0) { await this.msg("El sustituto lo protege."); return true; }
        if (!attacker.heldItem && !defender.heldItem) { await this.msg("Pero no tuvo efecto."); return true; }
        const a = attacker.heldItem, b = defender.heldItem;
        attacker.heldItem = b; defender.heldItem = a;
        await this.msg(`${nameOf(attacker)} y ${nameOf(defender)} intercambiaron sus objetos.`);
        return true;
      }
      case "recycle": {
        const berry = st.vol.lastBerry;
        if (attacker.heldItem || !berry) { await this.msg("Pero no tuvo efecto."); return true; }
        attacker.heldItem = berry; delete st.vol.lastBerry;
        await this.msg(`${nameOf(attacker)} recicló ${itemData(berry)?.name || "su objeto"}.`);
        return true;
      }
      case "spite": {
        const lm = dst.lastMove;
        const mv = defender.moves?.find(m => m.key === lm);
        if (!mv || mv.pp <= 0) { await this.msg("Pero no tuvo efecto."); return true; }
        const cut = Math.min(4, mv.pp);
        mv.pp -= cut;
        await this.msg(`${moveData(lm)?.name || lm} perdió ${cut} PP.`);
        return true;
      }
      case "me-first": {
        if (this.speedOf(attacker) < this.speedOf(defender)) { await this.msg("Pero falló."); return true; }
        const best = defender.moves.filter(m => (moveData(m.key)?.power || 0) > 0).sort((a, b) => (moveData(b.key)?.power || 0) - (moveData(a.key)?.power || 0))[0];
        if (!best) { await this.msg("Pero falló."); return true; }
        await this.msg(`${nameOf(attacker)} imita el movimiento de ${nameOf(defender)}.`);
        this.meFirstBoost = true;
        await this.useMoveKey(attacker, defender, best.key);
        this.meFirstBoost = false;
        return true;
      }
      case "metronome": {
        const banned = ["metronome", "assist", "copycat", "mirror-move", "sleep-talk", "sketch", "me-first", "transform", "fling", "natural-gift", "bide", "rama-primigenia"];
        const keys = Object.keys(D.moves).filter(k => !banned.includes(k));
        const k = pick(keys);
        await this.msg(`${nameOf(attacker)} agitó el dedo...`);
        await this.useMoveKey(attacker, defender, k);
        return true;
      }
      case "mirror-move": {
        if (!dst.lastMove) { await this.msg("Pero falló."); return true; }
        await this.useMoveKey(attacker, defender, dst.lastMove);
        return true;
      }
      case "copycat": {
        const k = this.lastMoveUsed;
        if (!k || k === "copycat") { await this.msg("Pero falló."); return true; }
        await this.useMoveKey(attacker, defender, k);
        return true;
      }
      case "assist": {
        const team = isPlayer ? this.playerTeam : this.foeTeam;
        const banned = ["assist", "metronome", "copycat", "mirror-move", "sleep-talk", "sketch", "me-first"];
        const pool = [];
        for (const p of team) for (const m of p.moves || []) if (!banned.includes(m.key)) pool.push(m.key);
        if (!pool.length) { await this.msg("Pero falló."); return true; }
        await this.useMoveKey(attacker, defender, pick(pool));
        return true;
      }
      case "nature-power": {
        const k = this.terrain === "grassy-terrain" ? "energy-ball" : this.terrain === "electric-terrain" ? "thunderbolt" : this.terrain === "misty-terrain" ? "moonblast" : this.terrain === "psychic-terrain" ? "psychic" : "tri-attack";
        await this.useMoveKey(attacker, defender, k);
        return true;
      }
      case "sleep-talk": {
        if (attacker.status !== "slp") { await this.msg("Pero no está dormido."); return true; }
        const usable = attacker.moves.filter(m => m.key !== "sleep-talk" && m.pp > 0 && moveData(m.key));
        if (!usable.length) { await this.msg("Pero no pudo usar ningún movimiento."); return true; }
        await this.useMoveKey(attacker, defender, pick(usable).key);
        return true;
      }
      case "mimic": case "sketch": {
        if (!slot || !dst.lastMove) { await this.msg("Pero no tuvo efecto."); return true; }
        if (key === "mimic" && attacker.moves.some(m => m.key === dst.lastMove)) { await this.msg("Pero ya conocía ese movimiento."); return true; }
        const md2 = moveData(dst.lastMove);
        if (!md2) { await this.msg("Pero no tuvo efecto."); return true; }
        slot.key = dst.lastMove;
        slot.maxPp = md2.pp || 10;
        slot.pp = key === "mimic" ? Math.min(5, slot.maxPp) : slot.maxPp;
        await this.msg(`${nameOf(attacker)} ${key === "sketch" ? "copió" : "imitó"} ${md2.name}.`);
        return true;
      }
      case "transform": {
        if (attacker._transform || defender._transform || dst.vol.substitute > 0) { await this.msg("Pero no tuvo efecto."); return true; }
        if (attacker === defender) { await this.msg("Pero no tuvo efecto."); return true; }
        const before = nameOf(attacker);
        const defTypes = [...this.typesOf(defender)];
        const defAbility = this.abilityKey(defender);
        const raw = { ...this.statsOf(defender).raw };
        const defStages = { ...dst.stages };
        attacker._transform = { species: attacker.species, moves: attacker.moves.map(m => ({ ...m })) };
        attacker.species = defender.species;
        attacker.moves = defender.moves.map(m => ({ key: m.key, pp: 5, maxPp: 5 }));
        st.vol.typeOverride = defTypes;
        st.vol.abilityOverride = defAbility;
        st.vol.statOverride = { ...(st.vol.statOverride || {}) };
        for (const s of ["atk", "def", "spa", "spd", "spe"]) st.vol.statOverride[s] = raw[s];
        st.stages = defStages;
        attacker.hp = Math.min(attacker.hp, this.maxHp(attacker));
        await this.msg(`${before} se transformó en ${nameOf(defender)}.`);
        await this.sync();
        return true;
      }
      case "baton-pass": {
        const team = isPlayer ? this.playerTeam : this.foeTeam;
        const opts = team.map((p, i) => ({ p, i })).filter(x => !isFainted(x.p) && x.p !== attacker);
        if (!opts.length) { await this.msg("Pero no tiene a quién pasar el relevo."); return true; }
        let next = null;
        if (isPlayer) {
          next = await this.ui.party(this, {});
          if (next == null || isFainted(this.playerTeam[next]) || next === this.playerIndex) { await this.msg("Pero no pasó nada."); return true; }
        } else {
          next = pick(opts).i;
        }
        const keepStages = { ...st.stages };
        const keepVol = { substitute: st.vol.substitute, focusEnergy: st.vol.focusEnergy, aquaRing: st.vol.aquaRing, ingrain: st.vol.ingrain };
        await this.switchOut(attacker);
        if (isPlayer) this.playerIndex = next; else this.foeIndex = next;
        const np = isPlayer ? this.p : this.f;
        const nst = this.st(np);
        nst.stages = keepStages;
        for (const [k, v] of Object.entries(keepVol)) if (v) nst.vol[k] = v;
        await this.msg(isPlayer ? `¡Adelante, ${nameOf(np)}!` : `${this.trainer} envía a ${nameOf(np)}.`);
        await this.intimidate(np);
        await this.applyEntryHazards(np);
        if (isFainted(np)) { await this.checkFaint(np); return true; }
        if (!isPlayer) await this.tryFoeMega(np);
        await this.sync();
        return true;
      }
      case "magic-coat":
        st.vol.magicCoat = true;
        await this.msg(`${nameOf(attacker)} se cubrió con un manto mágico.`);
        return true;
      case "powder":
        if (dst.vol.powder) { await this.msg("Pero no tuvo efecto."); return true; }
        dst.vol.powder = true;
        await this.msg(`${nameOf(defender)} quedó cubierto de polvo inflamable.`);
        return true;
      case "electrify":
        dst.vol.electrify = true;
        await this.msg(`El próximo movimiento de ${nameOf(defender)} será de tipo Eléctrico.`);
        return true;
      case "splash":
        await this.msg("Pero no pasó nada…");
        return true;
      default:
        return false;
    }
  }

  accuracyPasses(attacker, defender, md) {
    if (this.st(attacker).vol.lockOn) return true;
    if (this.st(defender).vol.telekinesis > 0) return true;
    const acc = md.accuracy == null ? 100 : md.accuracy;
    const accStage = this.st(attacker).stages.acc - this.st(defender).stages.eva;
    let finalAcc = acc * (accStage >= 0 ? (3 + accStage) / 3 : 3 / (3 - accStage));
    if (this.hasAbility(attacker, "compound-eyes")) finalAcc *= 1.3;
    if (this.hasAbility(attacker, "no-guard") || this.hasAbility(defender, "no-guard")) finalAcc = 100;
    if (this.hasAbility(attacker, "hustle") && md.category === "physical") finalAcc *= 0.8;
    return chance(finalAcc);
  }

  // Poder base de un movimiento: unos cuantos no usan el de los datos, sino
  // que lo calculan con los PS, la amistad, el peso, la velocidad, etc.
  basePower(attacker, defender, md) {
    const key = md.key;
    let p = md.power || 0;
    const hpFrac = attacker.hp / Math.max(1, this.maxHp(attacker));
    const pinch = x => x < 0.0417 ? 200 : x < 0.1042 ? 150 : x < 0.2084 ? 100 : x < 0.3542 ? 80 : x < 0.6875 ? 40 : 20;
    if (key === "return") p = Math.max(1, Math.floor((attacker.friendship ?? 70) / 2.5));
    else if (key === "frustration") p = Math.max(1, Math.floor((255 - (attacker.friendship ?? 70)) / 2.5));
    else if (key === "flail" || key === "reversal") p = pinch(hpFrac);
    else if (key === "low-kick" || key === "grass-knot") {
      const w = species(defender.species)?.weight || 1;
      p = w < 100 ? 20 : w < 250 ? 40 : w < 500 ? 60 : w < 1000 ? 80 : w < 2000 ? 100 : 120;
    } else if (key === "heavy-slam" || key === "heat-crash") {
      const a = species(attacker.species)?.weight || 1, d = species(defender.species)?.weight || 1;
      const r = a / d;
      p = r >= 5 ? 120 : r >= 4 ? 100 : r >= 3 ? 80 : r >= 2 ? 60 : 40;
    } else if (key === "gyro-ball") {
      p = Math.min(150, Math.floor(25 * this.speedOf(defender) / Math.max(1, this.speedOf(attacker))) + 1);
    } else if (key === "electro-ball") {
      const r = this.speedOf(defender) / Math.max(1, this.speedOf(attacker));
      p = r >= 4 ? 150 : r >= 3 ? 120 : r >= 2 ? 80 : r >= 1 ? 60 : 40;
    } else if (key === "fling") {
      const it = attacker.heldItem ? itemData(attacker.heldItem) : null;
      p = FLING_POWER[it?.effect?.held] || 30;
    } else if (key === "hex") { if (defender.status) p *= 2; }
    else if (key === "brine") { if (defender.hp <= this.maxHp(defender) / 2) p *= 2; }
    else if (key === "acrobatics") { if (!attacker.heldItem) p *= 2; }
    else if (key === "facade") { if (attacker.status) p *= 2; }
    else if (key === "venoshock") { if (["psn", "tox"].includes(defender.status)) p *= 2; }
    else if (key === "wake-up-slap") { if (defender.status === "slp") p *= 2; }
    else if (key === "smellingsalts") { if (defender.status === "par") p *= 2; }
    else if (key === "stored-power" || key === "power-trip") {
      let n = 0; for (const v of Object.values(this.st(attacker).stages)) if (v > 0) n += v;
      p = 20 + 20 * n;
    } else if (key === "punishment") {
      let n = 0; for (const v of Object.values(this.st(defender).stages)) if (v > 0) n += v;
      p = Math.min(200, 60 + 20 * n);
    } else if (key === "wring-out" || key === "crush-grip") {
      p = Math.max(1, Math.floor(120 * defender.hp / Math.max(1, this.maxHp(defender))));
    } else if (key === "knock-off") { if (defender.heldItem) p = Math.floor(p * 1.5); }
    else if (key === "weather-ball") { if (this.weather) p *= 2; }
    else if (key === "avalanche" || key === "revenge") { if (this.st(attacker).lastDamage) p *= 2; }
    else if (key === "psywave") { p = Math.max(1, Math.floor(attacker.level * randInt(50, 150) / 100)); }
    if (this.meFirstBoost) p = Math.floor(p * 1.5);
    return p;
  }

  async hit(attacker, defender, md, drainPct = 0, announce = true) {
    const name = md.name || md.key;
    if (announce) await this.msg(`${nameOf(attacker)} usó ${name}.`);
    if (this.st(defender).vol.semi) {
      await this.msg(`¡${nameOf(defender)} está fuera de alcance y el ataque falla!`);
      return { dodged: true, dmg: 0, mult: 1 };
    }
    if (!this.accuracyPasses(attacker, defender, md)) { await this.msg("¡Pero falló!"); return { dodged: true, dmg: 0, mult: 1 }; }

    let type = md.type;
    // Poder Oculto: el tipo sale de los IV del Pokémon (Gen 6).
    if (md.key === "hidden-power" && attacker.ivs) {
      const order = ["hp", "atk", "def", "spe", "spa", "spd"];
      const v = order.reduce((a, k, i) => a + ((attacker.ivs[k] || 0) & 1) * (1 << i), 0);
      type = ["fighting", "flying", "poison", "ground", "rock", "bug", "ghost", "steel", "fire", "water", "grass", "electric", "psychic", "ice", "dragon", "dark"][Math.floor(v * 15 / 63)];
    }
    // Meteorobola cambia de tipo con el clima; Electrificar y Diluvio Iónico
    // cambian el tipo del movimiento.
    if (md.key === "weather-ball" && this.weather) type = { "rain-dance": "water", "sunny-day": "fire", "sandstorm": "rock", "hail": "ice" }[this.weather] || type;
    if (this.st(attacker).vol.electrify) { type = "electric"; delete this.st(attacker).vol.electrify; }
    if (type === "normal" && this.ionDeluge > 0) type = "electric";
    if (this.hasAbility(attacker, "pixilate") && type === "normal") type = "fairy";
    if (this.hasAbility(attacker, "refrigerate") && type === "normal") type = "ice";
    if (this.hasAbility(attacker, "aerilate") && type === "normal") type = "flying";
    if (this.hasAbility(attacker, "galvanize") && type === "normal") type = "electric";

    const defTypes = this.typesOf(defender);
    const groundedDef = this.gravity > 0 || !!this.st(defender).vol.grounded || !!this.st(defender).vol.ingrain;
    let effTypes = defTypes;
    if (type === "ground" && groundedDef) effTypes = effTypes.filter(t => t !== "flying");
    if ((type === "normal" || type === "fighting") && this.st(defender).vol.identified) effTypes = effTypes.filter(t => t !== "ghost");
    let mult = typeEffect(type, effTypes);
    // Frío Polar es súper eficaz contra Agua aunque el tipo no lo sea.
    if (md.key === "freeze-dry" && defTypes.includes("water")) mult *= 4;
    if (this.hasAbility(defender, "wonder-guard") && mult <= 1 && type !== "none") {
      await this.msg(`${nameOf(defender)} es inmune gracias a Guarda Maravilla.`);
      return { dodged: true, dmg: 0, mult };
    }
    if (this.hasAbility(defender, "levitate") && type === "ground" && !groundedDef) {
      await this.msg(`${nameOf(defender)} flota y es inmune a los ataques de Tierra.`);
      return { dodged: true, dmg: 0, mult: 0 };
    }
    if (type === "ground" && (this.st(defender).vol.magnetRise > 0 || this.st(defender).vol.telekinesis > 0)) {
      await this.msg(`${nameOf(defender)} está en el aire y es inmune a los ataques de Tierra.`);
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
    // Movimientos que usan otra estadística para el cálculo.
    if (md.key === "body-press") A = ast.def;
    if (md.key === "foul-play") A = dst.atk;
    if (["psyshock", "psystrike", "secret-sword"].includes(md.key)) D = dst.def;
    if (physical && attacker.status === "brn" && !this.hasAbility(attacker, "guts") && md.key !== "facade") A = Math.floor(A * 0.5);
    if (this.hasAbility(attacker, "huge-power") || this.hasAbility(attacker, "pure-power")) A *= 2;
    if (this.hasAbility(attacker, "guts") && attacker.status) A = Math.floor(A * 1.5);
    if (this.hasAbility(attacker, "hustle") && physical) A = Math.floor(A * 1.5);
    let power = this.basePower(attacker, defender, md);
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
    const critStage = (md.meta?.critRate || 0) + (this.hasAbility(attacker, "super-luck") ? 1 : 0) + (this.st(attacker).vol.focusEnergy ? 2 : 0);
    const critChance = critStage >= 3 ? 50 : critStage === 2 ? 25 : critStage === 1 ? 12.5 : 6.25;
    if (!(this.st(defender).conditions.luckyChant > 0) && chance(critChance)) { crit = 1.5; }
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
    if (this.terrain === "electric-terrain" && type === "electric" && this.isGrounded(attacker)) dmg *= 1.5;
    if (this.terrain === "grassy-terrain" && ["earthquake", "bulldoze", "magnitude"].includes(md.key)) dmg *= 0.5;
    if (this.terrain === "misty-terrain" && type === "dragon" && this.isGrounded(defender)) dmg *= 0.5;
    if (this.waterSport > 0 && type === "fire") dmg *= 1 / 3;
    if (this.mudSport > 0 && type === "electric") dmg *= 1 / 3;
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
    const item = (this.magicRoom > 0 || this.st(attacker).vol.embargo > 0 || !attacker.heldItem) ? null : itemData(attacker.heldItem);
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
    if (this.st(defender).vol.endure && dmg >= defender.hp && defender.hp > 1) dmg = defender.hp - 1;
    const finalDmg = Math.min(dmg, defender.hp);
    defender.hp = Math.max(0, defender.hp - dmg);
    this.st(defender).lastDamage = { amount: finalDmg, category: md.category };
    if (this.st(defender).vol.bide) this.st(defender).vol.bide.dmg += finalDmg;
    if (crit > 1) await this.msg("¡Un golpe crítico!");
    if (mult > 1) await this.msg(effectivenessText(mult));
    else if (mult < 1) await this.msg(effectivenessText(mult));
    await this.effect("hit", defender);
    await this.sync();
    await this.msg(`${nameOf(defender)} pierde ${finalDmg} PS.`);
    // Contacto: habilidades reactivas.
    if (md.makesContact) {
      if (this.st(defender).vol.spikyShield) {
        const r = Math.max(1, Math.floor(this.maxHp(attacker) / 8));
        attacker.hp = Math.max(0, attacker.hp - r);
        await this.msg(`${nameOf(attacker)} sufre ${r} PS por la protección de ${nameOf(defender)}.`);
        await this.sync();
      }
      if (this.st(defender).vol.kingsShield) await this.changeStat(attacker, "atk", -1, true);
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
    if (drainPct > 0 && !isFainted(attacker) && !(this.st(attacker).vol.healBlock > 0)) {
      const heal = Math.max(1, Math.floor(finalDmg * drainPct));
      attacker.hp = Math.min(this.maxHp(attacker), attacker.hp + heal);
      await this.msg(`${nameOf(attacker)} drena ${heal} PS.`);
      await this.sync();
    }
    const defItem = (this.magicRoom > 0 || this.st(defender).vol.embargo > 0 || !defender.heldItem) ? null : itemData(defender.heldItem);
    if (defItem?.effect?.held === "focusband" && defender.hp === 0 && chance(10)) defender.hp = 1;
    return { dmg: finalDmg, mult, crit };
  }

  async changeStat(poke, stat, change, fromFoe = false) {
    if (!STAT_ES[stat] || stat === "hp") return;
    const side = this.st(poke);
    if (change < 0 && fromFoe) {
      if (side.conditions.mist > 0) { await this.msg(`La niebla protege a ${nameOf(poke)}.`); return; }
      const ab = this.abilityKey(poke);
      if (ab === "clear-body" || ab === "white-smoke" || ab === "full-metal-body") { await this.msg(`${nameOf(poke)} no puede bajar sus estadísticas.`); return; }
      if (ab === "hyper-cutter" && stat === "atk") { await this.msg(`${nameOf(poke)} no puede bajar su Ataque.`); return; }
      if (ab === "big-pecks" && stat === "def") { await this.msg(`${nameOf(poke)} no puede bajar su Defensa.`); return; }
      if (ab === "keen-eye" && stat === "acc") { await this.msg(`${nameOf(poke)} no puede bajar su Precisión.`); return; }
    }
    if (change > 0 && this.abilityKey(poke) === "simple") change *= 2;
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
      if (source && source !== poke && this.st(poke).conditions.safeguard > 0) return false;
      if (this.st(poke).vol.confusion > 0) return false;
      this.st(poke).vol.confusion = randInt(2, 5);
      await this.msg(`${nameOf(poke)} se confundió.`);
      return true;
    }
    if (ail === "attract") {
      if (!source || source === poke) return false;
      if (this.st(poke).vol.attract) return false;
      if (source.gender === poke.gender || !source.gender || !poke.gender) return false;
      this.st(poke).vol.attract = true;
      await this.msg(`${nameOf(poke)} se ha enamorado de ${nameOf(source)}.`);
      return true;
    }
    if (ail === "nightmare") {
      if (poke.status !== "slp" || this.st(poke).vol.nightmare) return false;
      this.st(poke).vol.nightmare = true;
      await this.msg(`${nameOf(poke)} está teniendo una pesadilla.`);
      return true;
    }
    if (ail === "identified") {
      if (this.st(poke).vol.identified) return false;
      this.st(poke).vol.identified = true;
      await this.msg(`${nameOf(poke)} quedó identificado.`);
      return true;
    }
    if (ail === "embargo") {
      if (this.st(poke).vol.embargo > 0) return false;
      this.st(poke).vol.embargo = 5;
      await this.msg(`${nameOf(poke)} no puede usar objetos.`);
      return true;
    }
    if (ail === "healblock") {
      if (this.st(poke).vol.healBlock > 0) return false;
      this.st(poke).vol.healBlock = 5;
      await this.msg(`${nameOf(poke)} no puede recuperar PS.`);
      return true;
    }
    if (ail === "perish") {
      if (this.st(poke).vol.perish) return false;
      this.ps.vol.perish = 4; this.fs.vol.perish = 4;
      await this.msg("¡Todos los que oyeron la canción se debilitarán en 3 turnos!");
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
    if (source && source !== poke && this.st(poke).conditions.safeguard > 0) {
      await this.msg(`${nameOf(poke)} está protegido por el Velo Sagrado.`);
      return false;
    }
    const grounded = this.isGrounded(poke);
    if (grounded && this.terrain === "misty-terrain") { await this.msg(`El campo de niebla protege a ${nameOf(poke)}.`); return false; }
    if (grounded && this.terrain === "electric-terrain" && ail === "slp") { await this.msg(`El campo electrificado despierta a ${nameOf(poke)}.`); return false; }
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
      if (!isFainted(foe)) { await this.msg(`${nameOf(poke)} intimida a ${nameOf(foe)}.`); await this.changeStat(foe, "atk", -1, true); }
    }
  }

  // ===================== IA =====================
  chooseFoeMove() {
    const f = this.f;
    const p = this.p;
    // Mofa (Encore): el rival debe repetir su último movimiento.
    if (this.fs.vol.encore) {
      const enc = this.fs.vol.encore;
      const idx = f.moves.findIndex(m => m.key === enc.key);
      if (idx >= 0 && f.moves[idx].pp > 0) return { key: enc.key, meta: moveData(enc.key) || { priority: 0 }, index: idx };
      delete this.fs.vol.encore;
    }
    // Mofado: no puede elegir movimientos de estado.
    const usable = f.moves.map((m, i) => ({ i, md: moveData(m.key), pp: m.pp }))
      .filter(x => x.md && x.pp > 0 && !(this.fs.vol.taunt > 0 && x.md.category === "status" && !x.md.power));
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
      else {
        this.fs.protectCount = 0;
        await this.msg(`${nameOf(f)} sigue dormido.`);
        if (chosen.key !== "sleep-talk") return;
      }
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
    if (this.fs.vol.attract && chance(50)) { this.fs.protectCount = 0; await this.msg(`${nameOf(f)} está enamorado y no puede moverse.`); return; }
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

  // Deseo Cura y Danza Lunar: el siguiente Pokémon del equipo entra curado.
  async applyHealingWish(poke) {
    if (!this.healWish) return;
    const side = poke === this.p ? "p" : "f";
    if (this.healWish.side !== side) return;
    const lunar = this.healWish.lunar;
    this.healWish = null;
    poke.hp = this.maxHp(poke);
    poke.status = null; poke.statusTurns = 0; poke.toxCounter = 0;
    if (lunar) for (const m of poke.moves) m.pp = m.maxPp;
    await this.msg(`${nameOf(poke)} ${lunar ? "recuperó todo su vigor" : "fue curado"} gracias al deseo.`);
    await this.sync();
  }

  async applyEntryHazards(poke) {
    if (!poke || isFainted(poke)) return;
    await this.applyHealingWish(poke);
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
      await this.changeStat(poke, "spe", -1, true);
    }
  }

  async checkFaint(poke) {
    if (!poke || !isFainted(poke)) return;
    if (poke !== this.f && poke !== this.p) return;
    if (isFainted(poke)) {
      const st = this.st(poke);
      // Rencor: si cae por un movimiento, ese movimiento se queda sin PP.
      if (st.vol.grudge) {
        delete st.vol.grudge;
        const foe = this.foeOf(poke);
        const lm = foe ? this.st(foe).lastMove : null;
        const mv = foe?.moves?.find(m => m.key === lm);
        if (mv) { mv.pp = 0; await this.msg(`${nameOf(foe)} no podrá volver a usar ${moveData(lm)?.name || lm}.`); }
      }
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
      delete st.vol.spikyShield; delete st.vol.kingsShield;
      delete st.vol.quickGuard; delete st.vol.wideGuard; delete st.vol.matBlock; delete st.vol.craftyShield;
      delete st.vol.magicCoat; delete st.vol.endure; delete st.vol.lockOn;
      delete st.vol.flinch;
      const noHeal = st.vol.healBlock > 0;
      // Restos / bayas (anulados por Sala Mágica).
      if (poke.heldItem && this.magicRoom <= 0 && st.vol.embargo <= 0) {
        const it = itemData(poke.heldItem);
        const held = it?.effect?.held;
        if (held === "leftovers" && poke.hp < this.maxHp(poke) && !noHeal) {
          const h = Math.max(1, Math.floor(this.maxHp(poke) / 16));
          poke.hp = Math.min(this.maxHp(poke), poke.hp + h);
          await this.msg(`${nameOf(poke)} recupera PS con Restos.`);
        }
        if ((held === "sitrus" || held === "oran") && poke.hp <= this.maxHp(poke) / 2 && !noHeal) {
          const h = held === "sitrus" ? Math.floor(this.maxHp(poke) / 4) : 10;
          poke.hp = Math.min(this.maxHp(poke), poke.hp + h);
          st.vol.lastBerry = poke.heldItem;
          poke.heldItem = null;
          await this.msg(`${nameOf(poke)} come su baya y recupera ${h} PS.`);
        }
        if (held === "lum" && poke.status) {
          poke.status = null; poke.statusTurns = 0; poke.toxCounter = 0; st.vol.lastBerry = poke.heldItem; poke.heldItem = null;
          await this.msg(`${nameOf(poke)} come su Baya Lum y se cura.`);
        }
        if (held === "aspear" && poke.status === "frz") {
          poke.status = null; poke.statusTurns = 0; st.vol.lastBerry = poke.heldItem; poke.heldItem = null;
          await this.msg(`${nameOf(poke)} come su Baya Frambu y deja de estar congelado.`);
        }
        // La Baya Zidra devuelve 10 PP al primer movimiento que se queda a cero.
        if (held === "leppa" && poke.moves?.some(m => m.pp <= 0)) {
          const mov = poke.moves.find(m => m.pp <= 0);
          mov.pp = Math.min(mov.maxPp, mov.pp + 10);
          st.vol.lastBerry = poke.heldItem;
          poke.heldItem = null;
          await this.msg(`${nameOf(poke)} come su Baya Zidra y recupera PP.`);
        }
      }
      if (this.hasAbility(poke, "aura-esmeralda") && poke.hp < this.maxHp(poke) && !noHeal) {
        const h = Math.max(1, Math.floor(this.maxHp(poke) / 16));
        poke.hp = Math.min(this.maxHp(poke), poke.hp + h);
        await this.msg(`El Aura Esmeralda de ${nameOf(poke)} le devuelve ${h} PS.`);
      }
      if (this.hasAbility(poke, "dry-skin")) {
        if (this.weather === "rain-dance" && poke.hp < this.maxHp(poke) && !noHeal) {
          const h = Math.max(1, Math.floor(this.maxHp(poke) / 8));
          poke.hp = Math.min(this.maxHp(poke), poke.hp + h);
          await this.msg(`${nameOf(poke)} recupera ${h} PS con Piel Seca.`);
        } else if (this.weather === "sunny-day" && !this.hasAbility(poke, "magic-guard")) {
          const d = Math.max(1, Math.floor(this.maxHp(poke) / 8));
          poke.hp = Math.max(0, poke.hp - d);
          await this.msg(`${nameOf(poke)} sufre ${d} PS por Piel Seca.`);
        }
      }
      if (this.hasAbility(poke, "rain-dish") && this.weather === "rain-dance" && poke.hp < this.maxHp(poke) && !noHeal) {
        const h = Math.max(1, Math.floor(this.maxHp(poke) / 16));
        poke.hp = Math.min(this.maxHp(poke), poke.hp + h);
        await this.msg(`${nameOf(poke)} recupera ${h} PS con Cura Lluvia.`);
      }
      if (this.hasAbility(poke, "ice-body") && this.weather === "hail" && poke.hp < this.maxHp(poke) && !noHeal) {
        const h = Math.max(1, Math.floor(this.maxHp(poke) / 16));
        poke.hp = Math.min(this.maxHp(poke), poke.hp + h);
        await this.msg(`${nameOf(poke)} recupera ${h} PS con Cuerpo Hielo.`);
      }
      if (isFainted(poke)) { await this.sync(); continue; }
      // Efectos volátiles con duración.
      if (st.vol.taunt > 0) { st.vol.taunt--; if (st.vol.taunt === 0) await this.msg(`${nameOf(poke)} ya no está mofado.`); }
      if (st.vol.encore) { st.vol.encore.turns--; if (st.vol.encore.turns <= 0) { delete st.vol.encore; await this.msg(`${nameOf(poke)} dejó de repetir su movimiento.`); } }
      if (st.vol.healBlock > 0) { st.vol.healBlock--; if (st.vol.healBlock === 0) await this.msg(`${nameOf(poke)} puede volver a recuperar PS.`); }
      if (st.vol.embargo > 0) { st.vol.embargo--; if (st.vol.embargo === 0) await this.msg(`${nameOf(poke)} puede volver a usar objetos.`); }
      if (st.vol.magnetRise > 0) { st.vol.magnetRise--; if (st.vol.magnetRise === 0) await this.msg(`${nameOf(poke)} dejó de levitar.`); }
      if (st.vol.telekinesis > 0) { st.vol.telekinesis--; if (st.vol.telekinesis === 0) await this.msg(`${nameOf(poke)} cayó al suelo.`); }
      if (st.vol.perish > 0) {
        st.vol.perish--;
        if (st.vol.perish === 0) { poke.hp = 0; await this.msg(`${nameOf(poke)} sucumbió a la canción mortal.`); }
      }
      if (poke.hp > 0 && st.vol.nightmare && poke.status === "slp" && !this.hasAbility(poke, "magic-guard")) {
        const d = Math.max(1, Math.floor(this.maxHp(poke) / 4));
        poke.hp = Math.max(0, poke.hp - d);
        await this.msg(`${nameOf(poke)} sufre ${d} PS por su pesadilla.`);
      }
      if (poke.hp > 0 && st.vol.curse && !this.hasAbility(poke, "magic-guard")) {
        const d = Math.max(1, Math.floor(this.maxHp(poke) / 4));
        poke.hp = Math.max(0, poke.hp - d);
        await this.msg(`${nameOf(poke)} sufre ${d} PS por la maldición.`);
      }
      if (poke.hp > 0 && st.vol.aquaRing && poke.hp < this.maxHp(poke) && !noHeal) {
        const h = Math.max(1, Math.floor(this.maxHp(poke) / 16));
        poke.hp = Math.min(this.maxHp(poke), poke.hp + h);
        await this.msg(`${nameOf(poke)} recupera ${h} PS con el Anillo de Agua.`);
      }
      if (isFainted(poke)) { await this.sync(); continue; }
      // Estados.
      const poisonHeal = this.hasAbility(poke, "poison-heal") && (poke.status === "psn" || poke.status === "tox");
      if (poisonHeal) {
        if (poke.hp < this.maxHp(poke) && !noHeal) {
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
      if (st.vol.ingrain && poke.hp < this.maxHp(poke) && !noHeal) {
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
      if (cond.safeguard > 0) { cond.safeguard--; if (cond.safeguard === 0) await this.msg("El Velo Sagrado se disipó."); }
      if (cond.mist > 0) { cond.mist--; if (cond.mist === 0) await this.msg("La niebla se disipó."); }
      if (cond.luckyChant > 0) { cond.luckyChant--; if (cond.luckyChant === 0) await this.msg("El Conjuro se disipó."); }
    }
    if (this.trickRoom > 0) { this.trickRoom--; if (this.trickRoom === 0) await this.msg("El espacio vuelve a la normalidad."); }
    if (this.wonderRoom > 0) { this.wonderRoom--; if (this.wonderRoom === 0) await this.msg("La Sala Extraña se cierra."); }
    if (this.magicRoom > 0) { this.magicRoom--; if (this.magicRoom === 0) await this.msg("La Sala Mágica se cierra."); }
    if (this.gravity > 0) { this.gravity--; if (this.gravity === 0) await this.msg("La gravedad vuelve a la normalidad."); }
    if (this.terrain) { this.terrainTurns--; if (this.terrainTurns <= 0) { this.terrain = null; await this.msg("El campo vuelve a la normalidad."); } }
    if (this.waterSport > 0) this.waterSport--;
    if (this.mudSport > 0) this.mudSport--;
    if (this.ionDeluge > 0) this.ionDeluge--;
    if (this.fairyLock > 0) this.fairyLock--;
    if (this.wish) {
      this.wish.turns--;
      if (this.wish.turns <= 0) {
        const side = this.wish.side;
        this.wish = null;
        const poke = side === "p" ? this.p : this.f;
        if (poke && !isFainted(poke) && !(this.st(poke).vol.healBlock > 0)) {
          const h = Math.max(1, Math.floor(this.maxHp(poke) / 2));
          poke.hp = Math.min(this.maxHp(poke), poke.hp + h);
          await this.msg(`¡El deseo de ${nameOf(poke)} se cumplió! Recuperó ${h} PS.`);
        }
      }
    }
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
  if (SELF_MOVES.has(key) || FIELD_MOVES.has(key) || key === "perish-song") return true;
  if (md.category !== "status" || md.power) return false;
  if ((md.meta?.healing || 0) > 0) return true;
  // Categoría 1 de PokéAPI: movimientos de estado alterado, siempre al rival.
  if (md.meta?.category === 1) return false;
  if (statTarget(md) !== "self") return false;
  return ![
    "torment", "disable", "mean-look", "block", "spider-web", "toxic", "poison-powder", "thunder-wave",
    "sleep-powder", "spore", "will-o-wisp", "glare", "hypnosis", "sing", "grass-whistle", "lovely-kiss",
    "yawn", "confuse-ray", "supersonic", "swagger", "flatter", "leech-seed", "roar", "whirlwind",
    "worry-seed", "taunt", "encore", "gastro-acid", "skill-swap", "role-play", "trick", "switcheroo",
    "bestow", "soak", "embargo", "heal-block", "telekinesis", "nightmare", "spite", "psycho-shift",
    "topsy-turvy", "forests-curse", "trick-or-treat", "entrainment", "simple-beam", "electrify", "powder",
    "quash", "pain-split", "guard-split", "power-split", "heart-swap", "guard-swap", "power-swap", "nature-power"
  ].includes(key);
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
