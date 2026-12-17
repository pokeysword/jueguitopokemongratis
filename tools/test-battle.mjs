// Prueba automática del motor de combate sin navegador.
import { readFileSync } from "node:fs";
import { D } from "../src/data/index.js";
import { Battle } from "../src/game/battle.js";
import { createPokemon, evolvePoke, gainExp, expForLevel, isFainted } from "../src/game/pokemon.js";
import { CHAMPION, GYMS } from "../src/game/story.js";
import { levelCapInfo, GYM_ORDER } from "../src/game/levelcap.js";

const load = f => JSON.parse(readFileSync(new URL("../data/" + f, import.meta.url), "utf8"));
D.dex = load("pokedex.json");
D.dexById = Object.fromEntries(D.dex.map(p => [p.id, p]));
D.moves = load("moves.json");
D.items = load("items.json");
D.megas = load("megas.json").forms;
D.megasByKey = Object.fromEntries(D.megas.map(m => [m.key, m]));
D.zones = load("zones.json");
D.meta = load("meta.json");
D.loaded = true;

let log = [];
const ui = {
  async msg(t) { log.push(t); if (log.length > 2500) throw new Error("MSGCAP: " + t); },
  sync() {}, fx() {}, toast() {}, expEvents() {},
  async command(b) {
    if (b.turn === 1 && b.megaAllowed && b.p.heldItem && !b.p.battleMega && !b.megaFailed) return { type: "mega" };
    return { type: "fight" };
  },
  async moves(b) {
    const idx = b.p.moves.map((m, i) => ({ m, i })).filter(x => x.m.pp > 0);
    if (!idx.length) return 0;
    return idx[Math.floor(Math.random() * idx.length)].i;
  },
  async party(b) { return b.playerTeam.findIndex(p => p.hp > 0); },
  async bag() { return null; },
  async choosePartyTarget() { return 0; }
};

function makeBattle(n, opts = {}) {
  const ids = [1, 4, 7, 25, 65, 94, 143, 149, 248, 282, 445, 448, 460, 700, 715, 6, 9, 3, 384, 383, 382];
  const a = createPokemon(ids[n % ids.length], 40 + (n % 20), { moves: ["tackle", "flamethrower", "surf", "thunderbolt"] });
  const b = createPokemon(ids[(n + 5) % ids.length], 38 + (n % 18), { moves: ["tackle", "ice-beam", "earthquake", "psychic"] });
  if (opts.mega) a.heldItem = "charizardite-x";
  return new Battle({
    playerTeam: [a], foeTeam: [b], trainer: null, bag: { pokeball: 5 },
    badgeCount: 8, megaAllowed: !!opts.mega, ui
  });
}

let ok = 0, fail = 0, maxTurns = 0;
for (let i = 0; i < 40; i++) {
  log = [];
  process.stdout.write("combate " + i + "… ");
  const b = makeBattle(i, { mega: i === 0 });
  try {
    const res = await b.run();
    maxTurns = Math.max(maxTurns, b.turn);
    if (!res) throw new Error("sin resultado");
    if (b.turn > 300) throw new Error("combate demasiado largo");
    ok++;
  } catch (e) {
    fail++;
    console.log("FALLO", i, e.stack.split("\n").slice(0, 3).join(" | "));
    console.log(log.slice(-6).join("\n"));
  }
}
// Comprobaciones concretas de los fallos corregidos.
let fixOk = 0, fixFail = 0;
const fix = (name, cond, extra = "") => {
  if (cond) fixOk++;
  else { fixFail++; console.log("FALLO fijo", name, extra); }
};
const mkBattle = (a, b, opts = {}) => new Battle({
  playerTeam: [a], foeTeam: [b], trainer: opts.trainer || null, bag: {}, badgeCount: 8, ui, ...opts
});

{
  // Confusión del jugador: no debe lanzar error.
  const p = createPokemon(1, 50, { moves: ["tackle"] });
  const f = createPokemon(4, 50, { moves: ["tackle"] });
  const b = mkBattle(p, f);
  b.ps.vol.confusion = 2;
  const hp = p.hp, old = Math.random;
  Math.random = () => 0;
  let err = null;
  try { await b.playerAction(p, 0, null); } catch (e) { err = e; }
  Math.random = old;
  fix("confusión del jugador", !err && p.hp < hp, err?.message || "");
}
{
  // Protect no bloquea movimientos propios y protectCount se reinicia.
  const p = createPokemon(1, 50, { moves: ["swords-dance", "tackle"] });
  const f = createPokemon(4, 50, { moves: ["tackle"] });
  const b = mkBattle(p, f);
  b.fs.vol.protect = true;
  await b.useMove(p, f, 0, null);
  fix("Protect no bloquea Swords Dance", b.ps.stages.atk === 2, "atk=" + b.ps.stages.atk);
  b.ps.protectCount = 2;
  await b.useMove(p, f, 1, null);
  fix("protectCount se reinicia", b.ps.protectCount === 0, "count=" + b.ps.protectCount);
}
{
  // Recarga: no gasta PP.
  const p = createPokemon(1, 50, { moves: ["hyper-beam"] });
  const f = createPokemon(4, 50, { moves: ["tackle"] });
  const b = mkBattle(p, f);
  b.ps.vol.recharge = true;
  const pp = p.moves[0].pp;
  await b.useMove(p, f, 0, null);
  fix("recarga no gasta PP", p.moves[0].pp === pp && !b.ps.vol.recharge, "pp=" + p.moves[0].pp);
}
{
  // Carga: gasta PP en el primer turno y no en el segundo.
  const p = createPokemon(1, 50, { moves: ["solar-beam"] });
  const f = createPokemon(4, 50, { moves: ["tackle"] });
  const b = mkBattle(p, f);
  const pp = p.moves[0].pp;
  await b.useMove(p, f, 0, null);
  const first = p.moves[0].pp;
  await b.useMove(p, f, 0, null);
  fix("carga gasta PP una vez", first === pp - 1 && p.moves[0].pp === pp - 1, "first=" + first + " second=" + p.moves[0].pp);
}
{
  // El rival que entra tras debilitarse no ataca en el mismo turno.
  const p = createPokemon(6, 80, { moves: ["tackle"] });
  const f1 = createPokemon(1, 5, { moves: ["tackle"] });
  const f2 = createPokemon(4, 50, { moves: ["tackle"] });
  f1.hp = 1;
  const b = new Battle({ playerTeam: [p], foeTeam: [f1, f2], trainer: "Rival", bag: {}, badgeCount: 8, ui });
  const hp = p.hp;
  await b.fight(0);
  fix("nuevo rival no ataca en el mismo turno", p.hp === hp && b.foeIndex === 1, "hp=" + p.hp + " idx=" + b.foeIndex);
}
{
  // Storm Drain absorbe Agua, no Vuelo.
  const p = createPokemon(1, 50, { moves: ["water-gun", "gust"] });
  const f = createPokemon(1, 50, { moves: ["tackle"] });
  f.abilityKey = "storm-drain";
  const b = mkBattle(p, f);
  const hp = f.hp;
  await b.hit(p, f, D.moves["water-gun"], 0);
  const waterOk = f.hp === hp && b.fs.stages.spa === 1;
  await b.hit(p, f, D.moves["gust"], 0);
  fix("Storm Drain absorbe Agua y no Vuelo", waterOk && f.hp < hp, "hp=" + f.hp + " spa=" + b.fs.stages.spa);
}
{
  // Poison Heal cura veneno y no bloquea parálisis.
  const p = createPokemon(1, 50, { moves: ["tackle"] });
  const f = createPokemon(4, 50, { moves: ["tackle"] });
  p.abilityKey = "poison-heal";
  p.status = "psn";
  p.hp = Math.floor(p.hp / 2);
  const b = mkBattle(p, f);
  const hp = p.hp;
  await b.endTurn();
  const healOk = p.hp > hp;
  p.status = null;
  const applied = await b.tryAilment(p, "par", null);
  fix("Poison Heal cura veneno y no bloquea parálisis", healOk && applied && p.status === "par", "hp=" + p.hp + " status=" + p.status);
}
{
  // Synchronize no paraliza a un Eléctrico.
  const p = createPokemon(25, 50, { moves: ["tackle"] });
  const f = createPokemon(1, 50, { moves: ["tackle"] });
  f.abilityKey = "synchronize";
  const b = mkBattle(p, f);
  await b.tryAilment(f, "par", p);
  fix("Synchronize respeta tipo Eléctrico", f.status === "par" && p.status === null, "p=" + p.status + " f=" + f.status);
}
{
  // Triple Kick da tres golpes.
  const p = createPokemon(1, 50, { moves: ["triple-kick"] });
  const f = createPokemon(4, 50, { moves: ["tackle"] });
  const b = mkBattle(p, f);
  let hits = 0;
  b.hit = async () => { hits++; return { dodged: false, dmg: 1, mult: 1 }; };
  await b.useMove(p, f, 0, null);
  fix("Triple Kick da tres golpes", hits === 3, "hits=" + hits);
}
{
  // Torment, Disable e Ingrain son estados volátiles, no estados principales.
  const p = createPokemon(1, 50, { moves: ["tackle"] });
  const f = createPokemon(4, 50, { moves: ["tackle"] });
  const b = mkBattle(p, f);
  await b.tryAilment(p, "torment", null);
  await b.tryAilment(p, "ingrain", null);
  b.ps.lastMove = "tackle";
  await b.tryAilment(p, "disable", null);
  fix("Torment/Disable/Ingrain son volátiles", p.status === null && b.ps.vol.torment && b.ps.vol.ingrain && b.ps.vol.disable?.key === "tackle", "status=" + p.status);
}
{
  // El Campeón megaevoluciona a Houndoom y Absol no lleva Houndoomita.
  const p = createPokemon(1, 50, { moves: ["tackle"] });
  const f = createPokemon(229, 57, { moves: ["tackle"], heldItem: "houndoominite" });
  const b = new Battle({ playerTeam: [p], foeTeam: [f], trainer: "Malvo", bag: {}, badgeCount: 8, ui, megaLine: CHAMPION.megaLine });
  await b.tryFoeMega(f);
  const absol = CHAMPION.team.find(t => t[0] === 359);
  fix("Mega Houndoom del Campeón y Absol sin Houndoomita", f.battleMega === "houndoom-mega" && absol && absol[2] === undefined, "mega=" + f.battleMega + " absol=" + JSON.stringify(absol));
}

{
  // Forcejeo cuando no quedan PP o no hay movimientos: el turno no se pierde.
  for (const [name, makeMoves] of [
    ["sin PP", () => { const p = createPokemon(1, 50, { moves: ["tackle"] }); p.moves[0].pp = 0; return p; }],
    ["sin movimientos", () => createPokemon(1, 50, { moves: [] })]
  ]) {
    const p = makeMoves();
    const f = createPokemon(143, 5, { moves: ["tackle"] });
    const b = mkBattle(p, f);
    const before = f.hp;
    await b.fight(0);
    fix(`Forcejeo ${name}`, f.hp < before, `hp=${f.hp}/${before}`);
  }
}
{
  // Un rival que debilita al jugador con más de un Pokémon sano no vuelve a
  // cambiar al que acaba de entrar (doble checkFaint).
  const p1 = createPokemon(1, 5, { moves: ["tackle"] }); p1.hp = 1;
  const p2 = createPokemon(4, 50, { moves: ["tackle"] });
  const p3 = createPokemon(7, 50, { moves: ["tackle"] });
  const f = createPokemon(143, 70, { moves: ["tackle"] });
  const b = new Battle({ playerTeam: [p1, p2, p3], foeTeam: [f], trainer: null, bag: {}, badgeCount: 8, ui });
  const hp2 = p2.hp, hp3 = p3.hp;
  await b.foeMove({ key: "tackle", meta: D.moves.tackle, index: 0 });
  fix("doble checkFaint no cambia dos veces", b.playerIndex === 1 && p2.hp === hp2 && p3.hp === hp3, "idx=" + b.playerIndex);
}
{
  // Drenadoras no cura al rival desde un Pokémon que se debilita con el veneno.
  const p = createPokemon(1, 50, { moves: ["tackle"] });
  const f = createPokemon(4, 50, { moves: ["tackle"] });
  p.hp = 1; p.status = "psn";
  f.hp = Math.floor(f.hp / 2);
  const before = f.hp;
  const b = mkBattle(p, f);
  b.ps.vol.leech = true;
  await b.endTurn();
  fix("Drenadoras no cura desde un debilitado", f.hp === before, `f=${f.hp}/${before}`);
}
{
  // Raíces no revive a un Pokémon que se debilita con la quemadura.
  const p = createPokemon(1, 50, { moves: ["tackle"] });
  const f = createPokemon(4, 50, { moves: ["tackle"] });
  p.hp = 1; p.status = "brn";
  const b = mkBattle(p, f);
  b.ps.vol.ingrain = true;
  await b.endTurn();
  fix("Raíces no revive a un debilitado", p.hp === 0 && b.result?.type === "lose", `hp=${p.hp} res=${b.result?.type}`);
}
{
  // La curación falla a PS completos.
  const p = createPokemon(1, 50, { moves: ["recover"] });
  const f = createPokemon(4, 50, { moves: ["tackle"] });
  const b = mkBattle(p, f);
  log = [];
  const hp = p.hp;
  await b.useMove(p, f, 0, null);
  fix("curación falla a PS completos", p.hp === hp && log.some(t => /no tuvo efecto/i.test(t)), log.join(" | "));
}
{
  // El contador de veneno grave se reinicia al acabar el combate, pero el sueño
  // conserva los turnos que le quedaban.
  const p = createPokemon(1, 50, { moves: ["tackle"] });
  const f = createPokemon(4, 50, { moves: ["tackle"] });
  p.status = "slp"; p.statusTurns = 2; p.toxCounter = 4;
  const b = mkBattle(p, f);
  b.over = true; b.result = { type: "run" };
  await b.run();
  fix("limpieza de toxCounter y sueño", p.toxCounter === 0 && p.statusTurns === 2, `tox=${p.toxCounter} slp=${p.statusTurns}`);
}
{
  // Evolucionar cambia la habilidad y limpia el «Ahora no».
  const p = createPokemon(129, 20, { moves: ["tackle"] });
  p.noEvolveAt = 20;
  evolvePoke(p, 130);
  fix("evolución actualiza habilidad", p.species === 130 && p.abilityKey === "intimidate" && p.noEvolveAt === null, `ability=${p.abilityKey}`);
}
{
  // La EXP no se pasa del tope de nivel.
  const p = createPokemon(1, 19, { moves: ["tackle"] });
  p.exp = expForLevel(D.dexById[1].growth, 20) - 1;
  gainExp(p, 100000, 20);
  fix("EXP no se acumula sobre el tope", p.level === 20 && p.exp === expForLevel(D.dexById[1].growth, 20), `lv=${p.level} exp=${p.exp}`);
}
{
  // En el último turno de confusión solo se anuncia la recuperación y ataca.
  const p = createPokemon(6, 50, { moves: ["tackle"] });
  const f = createPokemon(4, 50, { moves: ["tackle"] });
  const b = mkBattle(p, f);
  b.ps.vol.confusion = 1;
  log = [];
  await b.playerAction(p, 0, null);
  fix("confusión: recupera y ataca sin decir que sigue confuso",
    b.ps.vol.confusion === 0 && log.some(t => t.includes("se ha recuperado")) &&
    log.some(t => t.includes("usó")) && !log.some(t => / está confuso\./.test(t)),
    log.join(" | "));
}
{
  // La confusión se revisa antes que la parálisis y no se queda congelada.
  const p = createPokemon(6, 50, { moves: ["tackle"] });
  const f = createPokemon(4, 50, { moves: ["tackle"] });
  const b = mkBattle(p, f);
  p.status = "par"; b.ps.vol.confusion = 2; b.ps.protectCount = 2;
  const hp = p.hp, old = Math.random;
  Math.random = () => 0;
  await b.playerAction(p, 0, null);
  Math.random = old;
  fix("confusión va antes que parálisis y reinicia Protect",
    b.ps.vol.confusion === 1 && p.hp < hp && b.ps.protectCount === 0,
    `conf=${b.ps.vol.confusion} hp=${p.hp}/${hp} count=${b.ps.protectCount}`);
}
{
  // Si el jugador se debilita solo, el rival no golpea al que entra después.
  const p1 = createPokemon(6, 100, { moves: ["tackle"] }); p1.hp = 1;
  const p2 = createPokemon(25, 50, { moves: ["tackle"] });
  const f = createPokemon(143, 50, { moves: ["tackle"] });
  const b = new Battle({ playerTeam: [p1, p2], foeTeam: [f], trainer: null, bag: {}, badgeCount: 8, ui });
  b.ps.vol.confusion = 2;
  const hp2 = p2.hp, old = Math.random;
  Math.random = () => 0;
  await b.fight(0);
  Math.random = old;
  fix("autogolpe por confusión no expone al sustituto ese turno",
    isFainted(p1) && b.playerIndex === 1 && p2.hp === hp2,
    `idx=${b.playerIndex} p2=${p2.hp}/${hp2} res=${b.result?.type}`);
}
{
  // Protect y Detect anuncian su uso; el ataque bloqueado también se anuncia.
  const p = createPokemon(6, 50, { moves: ["protect", "tackle"] });
  const f = createPokemon(4, 50, { moves: ["tackle"] });
  const b = mkBattle(p, f);
  log = [];
  await b.useMove(p, f, 0, null);
  const own = log.some(t => t.includes("Protección")) && log.some(t => t.includes("se protege"));
  b.ps.vol.protect = true;
  log = [];
  const hp = p.hp;
  await b.useMove(f, p, 0, null);
  const blocked = log.some(t => t.includes("usó")) && log.some(t => t.includes("se protegió del ataque")) && p.hp === hp;
  fix("Protect anuncia su uso y el del ataque bloqueado", own && blocked, log.join(" | "));
}
{
  // Probabilidad de Protect de 6.ª generación (33 % al repetir) y reinicio al fallar.
  const p = createPokemon(6, 50, { moves: ["protect"] });
  const f = createPokemon(4, 50, { moves: ["tackle"] });
  const b = mkBattle(p, f);
  b.ps.protectCount = 1;
  log = [];
  const old = Math.random;
  Math.random = () => 0.4;
  await b.useMove(p, f, 0, null);
  Math.random = old;
  fix("Protect repetido falla al 40 % y reinicia el contador",
    !b.ps.vol.protect && b.ps.protectCount === 0 && log.some(t => t.includes("falló")),
    `prot=${b.ps.vol.protect} count=${b.ps.protectCount}`);
}
{
  // Turno de recarga automático: no pide orden, no avanza confusión ni sueño
  // y respeta la prioridad 0 aunque el primer movimiento sea Protect.
  const p = createPokemon(1, 5, { moves: ["protect", "tackle"] });
  p.hp = 999;
  const f = createPokemon(4, 50, { moves: ["tackle"] });
  const b = mkBattle(p, f, { ui: { ...ui, command() { throw new Error("no debe pedir orden"); } } });
  b.ps.vol.recharge = true; b.ps.vol.confusion = 2;
  p.status = "slp"; p.statusTurns = 2;
  log = [];
  const old = Math.random; Math.random = () => 0.5;
  let err = null;
  try { await b.doTurn(); } catch (e) { err = e; }
  Math.random = old;
  const iRec = log.findIndex(t => t.includes("debe recargarse"));
  const iHit = log.findIndex(t => t.includes("pierde"));
  // El rival es más rápido: su golpe va antes de la recarga (prioridad 0,
  // aunque el primer movimiento de la lista sea Protect con prioridad +4).
  fix("recarga automática sin menú y sin tocar confusión/sueño",
    !err && !b.ps.vol.recharge && b.ps.vol.confusion === 2 && p.statusTurns === 2 && iRec >= 0 && iHit >= 0 && iHit < iRec,
    `${err?.message || ""} log=${log.join(" | ")}`);
}
{
  // Cabeza Roca y Muro Mágico anulan el retroceso; Muro Mágico también el de Forcejeo.
  const old = Math.random;
  Math.random = () => 0.5;
  for (const ability of ["rock-head", "magic-guard"]) {
    const p = createPokemon(142, 50, { moves: ["double-edge"] });
    p.abilityKey = ability;
    const f = createPokemon(143, 90, { moves: ["tackle"] });
    const b = mkBattle(p, f);
    const hp = p.hp;
    await b.useMove(p, f, 0, null);
    fix(`${ability} anula el retroceso`, p.hp === hp, `hp=${p.hp}/${hp}`);
  }
  {
    const p = createPokemon(1, 50, { moves: [] });
    p.abilityKey = "magic-guard";
    const f = createPokemon(143, 90, { moves: ["tackle"] });
    const b = mkBattle(p, f);
    const hp = p.hp;
    await b.useStruggle(p, f);
    fix("Muro Mágico anula el retroceso de Forcejeo", p.hp === hp, `hp=${p.hp}/${hp}`);
  }
  {
    const p = createPokemon(142, 50, { moves: ["double-edge"] });
    p.abilityKey = "pressure";
    const f = createPokemon(143, 90, { moves: ["tackle"] });
    const b = mkBattle(p, f);
    const hp = p.hp;
    await b.useMove(p, f, 0, null);
    fix("retroceso normal sigue funcionando", p.hp < hp, `hp=${p.hp}/${hp}`);
  }
  Math.random = old;
}
{
  // Un segundo Rayo Confuso avisa en vez de quedarse callado.
  const p = createPokemon(6, 50, { moves: ["confuse-ray"] });
  const f = createPokemon(4, 50, { moves: ["tackle"] });
  const b = mkBattle(p, f);
  const md = D.moves["confuse-ray"];
  await b.statusMove(p, f, md, "confuse-ray");
  log = [];
  await b.statusMove(p, f, md, "confuse-ray");
  fix("Rayo Confuso repetido avisa de que ya está confuso", log.some(t => t.includes("ya está confuso")), log.join(" | "));
}
{
  // Carné: tras vencer al Campeón el tope desaparece y la liga deja de marcarlo.
  const badges = GYM_ORDER.map(id => GYMS[id].badge);
  const post = levelCapInfo(badges, true);
  const league = levelCapInfo(badges, false);
  fix("nivel máximo sin tope tras el Campeón",
    post.postgame && post.cap === 100 && !post.isLeague && !league.postgame && league.isLeague,
    JSON.stringify({ post, league }));
}

console.log(`Combates: ${ok} OK / ${fail} fallos · turnos máx: ${maxTurns}`);
console.log(`Casos concretos: ${fixOk} OK / ${fixFail} fallos`);
if (fail || fixFail) process.exit(1);
