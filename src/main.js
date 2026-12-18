// Punto de entrada: bucle, escenas, guion, combates y guardado.
import { loadData, D, species, item as itemData, move as moveData, megaForm } from "./data/index.js";
import { Input } from "./core/input.js";
import { Audio } from "./core/audio.js";
import { FX } from "./core/screen-fx.js";
import { UI } from "./ui/overlay.js";
import { BattleUI } from "./ui/battle-ui.js";
import { iconTag, paintIcons } from "./ui/item-icon.js";
import { World, drawTrainer, drawSilvano } from "./game/world.js";
import { Battle } from "./game/battle.js";
import { battleBg, terrainFor } from "./game/battle-bg.js";
import {
  createPokemon, createSilvano, fullHeal, maxHpOf, expGain, gainExp, expForLevel,
  evolutionTarget, evolvePoke, isFainted, nameOf, levelFromExp, healPoke, teachMove
} from "./game/pokemon.js";
import { MAPS, GYMS, E4, CHAMPION, TRAINERS, SCRIPTS, buildTeam } from "./game/story.js";
import { monImgTag, preloadSprites, spriteFor } from "./core/images.js";
import { preloadKanto, KANTO_BY_ID } from "./game/kanto.js";
import { preloadCharacters } from "./game/characters.js";
import { DOOR_TYPES } from "./game/kanto-links.js";
import { levelCapInfo } from "./game/levelcap.js";
import { diveIdFor, isDiveId } from "./game/dive.js";

const SAVE_KEY = "senda_esmeralda_save_v1";
// Copia de seguridad: antes de escribir el guardado nuevo, el anterior pasa a
// esta clave. Si el principal se corrompe, se carga el respaldo.
const SAVE_KEY_BACKUP = SAVE_KEY + "_prev";
// Dos huecos de guardado, cada uno con su copia de seguridad. El primero usa la
// clave de siempre, así las partidas que ya existían siguen en su sitio.
const SAVE_KEY_2 = SAVE_KEY + "_2";
const HUECOS = [
  { n: 1, key: SAVE_KEY, prev: SAVE_KEY_BACKUP },
  { n: 2, key: SAVE_KEY_2, prev: SAVE_KEY_2 + "_prev" }
];
// Casa del jugador en Pueblo Paleta: adonde se vuelve al perder antes de pisar
// ningún Centro Pokémon.
// Casa del jugador en el Paleta del decomp: la puerta está en (6,7) del pueblo.
// La casa del jugador en el Paleta del decomp: la misma que abre la puerta
// (6,7) del pueblo, para que entrar y empezar usen un único mapa.
const HOME_MAP = "fr:PalletTown_PlayersHouse_1F";
const canvas = document.getElementById("screen");
const ctx = canvas.getContext("2d");
ctx.imageSmoothingEnabled = false;

const game = {
  mode: "title",
  name: "Fer",
  gender: "m",
  money: 3000,
  // Fichas del Casino (máximo 9.999, como el MONEDERO de Rojo Fuego).
  coins: 0,
  badges: [],
  flags: {},
  bag: {},
  party: [],
  box: [],
  dexSeen: new Set(),
  dexCaught: new Set(),
  playSeconds: 0,
  mapId: "pallet",
  mapName: "",
  // Última ciudad con Centro Pokémon: es adonde se vuelve al perder un combate.
  lastCenter: "viridian",
  // Retorno de la Cuerda Huida y pasos que quedan de repelente.
  caveReturn: null,
  repelSteps: 0,
  battle: null,
  battleText: "",
  megaAllowed: false,
  // Equipo con el que se ganó la Liga, para la placa del Salón de la Fama.
  hallOfFame: null,
  // Hueco de guardado en el que escribe esta partida (1 o 2).
  slot: 1,
  steps: 0,
  world: new World(),
  battleUI: null,
  scriptRunning: false,
  cooldown: 0
};

const STARTER_STONES = { starter_bulbasaur: "venusaurite", starter_charmander: "charizardite-x", starter_squirtle: "blastoisinite" };
const STONE_KEYS = {
  "fire-stone": "piedra-fuego", "water-stone": "piedra-agua", "thunder-stone": "piedra-trueno",
  "leaf-stone": "piedra-hoja", "moon-stone": "piedra-lunar", "sun-stone": "piedra-solar",
  "dawn-stone": "piedra-alba", "dusk-stone": "piedra-noche", "ice-stone": "piedra-hielo",
  "shiny-stone": "piedra-brillo", "trade": "piedra-vinculo"
};

// ---------------- Velocidad del texto ----------------
// Se elige en la portada o en Pausa → Texto y se recuerda en este navegador
// para las partidas nuevas; cada partida guarda además la suya.
const TEXT_SPEEDS = ["normal", "fast", "instant"];
const TEXT_SPEED_KEY = "senda_esmeralda_texto";
function leerVelocidadTexto() {
  try { const v = localStorage.getItem(TEXT_SPEED_KEY); return TEXT_SPEEDS.includes(v) ? v : null; } catch { return null; }
}
function guardarVelocidadTexto() {
  try { localStorage.setItem(TEXT_SPEED_KEY, UI.textSpeed); } catch { /* sin almacenamiento */ }
}
function refrescarBotonTexto() {
  const b = document.getElementById("btnText");
  if (!b) return;
  b.textContent = `💬 Texto: ${UI.textSpeedLabel}`;
  b.classList.toggle("instant", UI.textSpeed === "instant");
}
function ciclarVelocidadTexto() {
  UI.setTextSpeed(TEXT_SPEEDS[(TEXT_SPEEDS.indexOf(UI.textSpeed) + 1) % TEXT_SPEEDS.length]);
  guardarVelocidadTexto();
  refrescarBotonTexto();
  return UI.textSpeedLabel;
}

// ---------------- Arranque ----------------
async function init() {
  UI.init();
  UI.setTextSpeed(leerVelocidadTexto() || "normal");
  // Marcas de los textos: el nombre sale siempre del jugador, nunca en crudo.
  UI.setTextVars(() => ({ PLAYER: game.name || "Tú", RIVAL: "Malvo" }));
  try {
    await loadData();
  } catch (err) {
    document.getElementById("titleScreen").innerHTML = `<div class="panelBox"><h3>No se pudieron cargar los datos</h3><p class="muted">${err.message}</p><p class="small">Abre el juego con <b>node tools/serve.mjs</b> y visita <b>http://127.0.0.1:8080</b>.</p></div>`;
    return;
  }
  wireTitle();
  refrescarBotonTexto();
  wireInput();
  preloadKanto();
  preloadCharacters();
  getImage(BALL_ICON);   // el indicador de equipo ya tiene su sprite al empezar
  actualizarBotonContinuar();
  requestAnimationFrame(loop);
}

function wireTitle() {
  document.getElementById("btnNew").addEventListener("click", () => {
    Audio.init(); Audio.sfx("select");
    document.getElementById("titleScreen").classList.add("hidden");
    document.getElementById("nameScreen").classList.remove("hidden");
    document.getElementById("nameInput").focus();
  });
  document.getElementById("nameBack").addEventListener("click", () => {
    document.getElementById("nameScreen").classList.add("hidden");
    document.getElementById("titleScreen").classList.remove("hidden");
  });
  document.querySelectorAll(".genderBtn").forEach(b => b.addEventListener("click", () => {
    document.querySelectorAll(".genderBtn").forEach(x => x.classList.remove("active"));
    b.classList.add("active");
    game.gender = b.dataset.gender;
  }));
  const start = () => {
    const nm = (document.getElementById("nameInput").value || "Fer").trim().slice(0, 10) || "Fer";
    game.name = nm;
    document.getElementById("nameScreen").classList.add("hidden");
    // Antes de empezar se elige el hueco, para saber dónde se guarda.
    showSlots("new");
  };
  document.getElementById("nameOk").addEventListener("click", start);
  document.getElementById("nameInput").addEventListener("keydown", e => { if (e.key === "Enter") start(); });
  document.getElementById("btnContinue").addEventListener("click", () => { Audio.init(); Audio.sfx("select"); showSlots("load"); });
  document.getElementById("slotBack").addEventListener("click", volverDeHuecos);
  document.getElementById("btnText").addEventListener("click", () => {
    Audio.init(); Audio.sfx("click");
    ciclarVelocidadTexto();
  });
}

function wireInput() {
  Input.onKey(k => {
    if (game.mode === "world" && !UI.busy && !game.scriptRunning && k === "a") {
      if (performance.now() < game.cooldown) return;
      interact();
    }
    if (k === "menu") {
      // El mismo X que abre el menú llega aquí en el acto: se cierra solo si ha
      // pasado un momento desde que se abrió (ver `openedAt` en overlay.js).
      const modal = UI.currentModal;
      if (UI.busy && modal?.type === "menu") {
        if (performance.now() - (modal.openedAt || 0) > 350) UI.closeMenu();
        return;
      }
      if (game.mode === "world" && !UI.busy && !game.scriptRunning) openMainMenu();
    }
  });
}

// ---------------- Partida ----------------
function newGame() {
  game.party = []; game.bag = { pokeball: 0 }; game.money = 3000; game.coins = 0;
  game.badges = []; game.flags = {};
  game.dexSeen = new Set(); game.dexCaught = new Set(); game.box = [];
  game.playSeconds = 0; game.megaAllowed = false;
  game.lastCenter = "viridian"; game.hallOfFame = null;
  game.caveReturn = null; game.repelSteps = 0; game.steps = 0;
  game.battle = null; game.battleText = ""; game.battleUI = null;
  game.scriptRunning = false; game.endBattleSeq = false;
  pendingLearn = false; pendingWaitStep = false;
  UI.setTextSpeed(leerVelocidadTexto() || "normal");
  refrescarBotonTexto();
  game.mode = "world";
  game.world = new World();
  game.world.flagsRef = game.flags;
  game.world.getFlags = () => game.flags;
  game.world.canSurf = canSurf;
  // La aventura empieza en casa, delante de Mamá y del profesor.
  enterMap(HOME_MAP, "south", { x: 8, y: 5, exact: true }, "up");
  Audio.startMusic("town");
  setTimeout(() => runScript("intro").catch(err => console.error("intro", err)), 350);
}

const AUTO_SCRIPTS = {
  route3: { script: "hiedra", minBadges: 1 },
  route4: { script: "silvano_avistamiento", minBadges: 2 },
  celadon: { script: "carmin_malvo", minBadges: 3 },
  saffron: { script: "azafran_umbral", minBadges: 5 },
  route23: { script: "anil_silvano", minBadges: 8 }
};

// Ciudades con Centro Pokémon: la tabla de puertas es la que sabe qué edificio
// es cada uno. Pallet y la Meseta Añil no tienen, así que al perder se vuelve a
// la primera ciudad que sí lo tenga (Verde para quien empieza en Pallet).
const townHasCenter = id => Object.values(DOOR_TYPES[id] || {}).includes("centro");
function centerTownOf(id) {
  if (townHasCenter(id)) return id;
  return Object.keys(DOOR_TYPES).find(townHasCenter) || "viridian";
}

// Lanza una escena al entrar en un mapa en cuanto el juego vuelve a estar
// disponible. Antes se rendía a los 420 ms: si el jugador abría el menú o
// seguía otro guion, la escena se perdía para siempre y la bandera ya estaba
// marcada como hecha.
function runWhenReady(fn) {
  let tries = 0;
  const attempt = () => {
    if (game.mode !== "world") return;
    if (!UI.busy && !game.scriptRunning && !FX.active()) { fn(); return; }
    if (++tries < 80) setTimeout(attempt, 250);
  };
  setTimeout(attempt, 420);
}

function enterMap(id, fromDir = "south", spawn = null, arriveDir = null) {
  const map = game.world.enter(id, fromDir, spawn, arriveDir);
  game.mapId = map.id;
  game.mapName = map.name;
  game.mode = "world";
  const music = map.music || (map.kind === "route" ? "route" : "town");
  Audio.startMusic(music);
  // Un Centro Pokémon es lo único que fija el punto al que se vuelve al perder:
  // entrar en una casa de una ciudad con Centro no cuenta. Mientras no se haya
  // pisado ninguno, el jugador vuelve a casa de su madre (`center_visited`).
  if (map.interiorType === "centro" || map.id.includes(":centro:")) {
    const town = map.interiorOf || map.id.split(":")[1];
    game.flags.center_visited = true;
    if (townHasCenter(town)) game.lastCenter = town;
  }
  // Salón de la Fama: al entrar se lee la placa con el equipo que ganó la Liga
  // (se guarda al vencer al Campeón, en `runLeague`).
  if (map.id === "fr:PokemonLeague_HallOfFame" && game.hallOfFame) {
    runWhenReady(() => {
      if (game.mapId === map.id) runScript("hall_fama").catch(() => {});
    });
  }
  // Ciudad visitada: la MO Vuelo solo deja ir a sitios donde ya has estado.
  if (map.kind === "town") game.flags["town_" + map.id] = true;
  const auto = AUTO_SCRIPTS[map.id];
  if (auto && !game.flags["auto_" + auto.script] && game.badges.length >= auto.minBadges) {
    runWhenReady(() => {
      if (game.mapId !== map.id || game.flags["auto_" + auto.script]) return;
      game.flags["auto_" + auto.script] = true;
      runScript(auto.script).catch(err => console.error("script", auto.script, err));
    });
  }
  return map;
}

async function interact() {
  const w = game.world;
  const p = w.player;
  const f = w.facingTile();
  // Objetos en el suelo: se cogen de frente (la casilla bloquea hasta que se
  // recogen) o, en partidas antiguas, bajo los propios pies.
  // Árbol cortable de frente: se corta con la MO Corte y un Pokémon que sepa el
  // movimiento. El árbol desaparece y su bandera evita que vuelva.
  const arbol = w.treeAt(f.x, f.y);
  if (arbol) {
    if (!(game.bag["mo-corte"] > 0)) return UI.say([[null, "Un árbol corta el paso.\nNecesitas la MO Corte."]]);
    if (!knowsMove("cut")) return UI.say([[null, "Ningún Pokémon de tu equipo sabe Corte."]]);
    game.flags[arbol.flag] = true;
    Audio.sfx("select");
    return UI.say([[null, "¡Has cortado el árbol! El paso queda libre."]]);
  }
  // Buceo: bajo el agua se sube desde el punto de subida; en la superficie, una
  // zona de buceo pide la MO Buceo y un Pokémon que sepa el movimiento.
  if (w.map?.kind === "dive") {
    const a = w.map.ascent;
    if (a && Math.abs(p.x - a.x) + Math.abs(p.y - a.y) <= 1) return diveUp();
  }
  const zona = w.diveSpotAt(p.x, p.y);
  if (zona) {
    if (!canDive()) return UI.say([[null, "Aquí el mar es muy hondo.\nNecesitas la MO Buceo y un Pokémon que sepa Buceo."]]);
    return diveDown(zona);
  }
  // Pesca: agua justo delante y una caña en la mochila.
  if (bestRod() && w.tileAt(f.x, f.y) === 3) return pescar();
  const here = w.itemAt(f.x, f.y) || w.itemAt(p.x, p.y);
  if (here) {
    game.flags[here.flag] = true;
    game.bag[here.key] = (game.bag[here.key] || 0) + 1;
    Audio.sfx("select");
    return UI.say([[null, `¡Has encontrado ${itemData(here.key)?.name || here.key}!`]]);
  }
  const npc = w.npcInFront();
  if (npc) {
    if (npc.kind === "sign") {
      // Las tragamonedas del Casino se pueden jugar; las averiadas, las
      // reservadas y las que tienen llaves detrás solo se leen.
      if (npc.slot === "play") return slotMachine(npc);
      // Los carteles del repo pueden traer varias páginas; los propios, una sola.
      const pages = npc.pages?.length ? npc.pages : [npc.text];
      return UI.say(pages.filter(Boolean).map(t => [null, frLine(t)]));
    }
    // Mesas del Casino: la de cambio de fichas y el hombre que regala diez.
    if (npc.role === "coins") return coinsClerk(npc);
    if (npc.role === "coins10") return gamblerCoins(npc);
    // Gurús Pesca: entregan su caña con el guion del decomp.
    if (npc.role === "rod") return rodGift(npc);
    if (npc.kind === "nurse") return nurseMenu(npc);
    if (npc.kind === "clerk") return UI.shopScreen(game, ["pokeball", "superball", "pocion", "superpocion", "antidoto", "antiparalisis", "cuerda-huida", "repelente"]);
    if (npc.kind === "leader") return gymMenu(npc);
    if (npc.kind === "league") return leagueMemberBattle(npc);
    if (npc.kind === "trainer") return trainerBattle(npc);
    if (npc.kind === "npc") return UI.say(npcPages(npc, npc.lines, "…"));
    if (npc.kind === "script") {
      if (npc.script) return runScript(npc.script).catch(err => console.error("script", npc.script, err));
      return UI.say(npcPages(npc, npc.lines, "…"));
    }
  }
  // Placas del cuestionario de Canela y cubos de basura de Carmín: son parte
  // del muro, así que se leen mirándolas de frente.
  const puzzle = w.puzzleNode(f.x, f.y);
  if (puzzle) return gymPuzzle(w, puzzle);
  // Hablar mirando al altar.
  const t = w.tileAt(f.x, f.y);
  if (w.map.kind === "sanctuary" && t === 14) return runScript("altar");
}

// Entrenador de cada sala del cuestionario de Canela: el más cercano a las dos
// placas de esa puerta, sin repetir a nadie (cada sala tiene el suyo, como en el
// original). Se calcula una vez por mapa y queda en `map.puzzle.trainers`.
function quizRoomTrainer(w, door) {
  const p = w.map?.puzzle;
  if (p?.kind !== "quiz") return null;
  if (!p.trainers) {
    const trainers = w.map.npcs.filter(n => n.kind === "trainer" && n.team?.length);
    const pairs = [];
    for (let d = 0; d < p.doors.length; d++) {
      const plaques = p.plaques.filter(pl => pl.door === d);
      if (!plaques.length) continue;
      const cx = plaques.reduce((s, pl) => s + pl.x, 0) / plaques.length;
      const cy = plaques.reduce((s, pl) => s + pl.y, 0) / plaques.length;
      for (const n of trainers) pairs.push({ door: d, npc: n, dist: Math.abs(n.x - cx) + Math.abs(n.y - cy) });
    }
    pairs.sort((a, b) => a.dist - b.dist);
    p.trainers = new Map();
    const used = new Set();
    for (const { door: d, npc } of pairs) {
      if (p.trainers.has(d) || used.has(npc.id)) continue;
      p.trainers.set(d, npc);
      used.add(npc.id);
    }
  }
  return p.trainers.get(door) || null;
}

// Cuestionario del gimnasio de Canela (Blaine) y valla eléctrica del de Carmín
// (Teniente Surge). Acertar la pregunta abre la puerta correspondiente; el cubo
// con interruptor apaga el haz eléctrico.
async function gymPuzzle(w, node) {
  const p = w.map.puzzle;
  if (p.kind === "quiz") {
    if (p.opened.has(node.door)) return UI.say([[null, "La puerta ya está abierta."]]);
    const q = p.questions[node.door];
    // La misma pulsación que lee la placa no debe contestar la pregunta: el
    // modal de opciones se abre en el siguiente turno del bucle de eventos.
    await new Promise(r => setTimeout(r, 0));
    Audio.sfx("select");
    const answer = await UI.ask(q.q, [{ label: "Sí" }, { label: "No" }]);
    if (answer < 0) return;
    if ((answer === 0) === q.correct) {
      w.unlockCells(p.doors[node.door]);
      p.opened.add(node.door);
      Audio.sfx("select");
      return UI.say([[null, "¡Respuesta correcta! La puerta se abre."]]);
    }
    // Como en Rojo Fuego, fallar hace que el entrenador de esa sala te rete; la
    // puerta sigue cerrada aunque le ganes.
    const trainer = quizRoomTrainer(w, node.door);
    if (trainer && !game.flags[trainer.flag]) {
      await UI.say([[null, "Respuesta incorrecta. La puerta sigue cerrada… y el entrenador de la sala se acerca."]]);
      return trainerBattle(trainer);
    }
    return UI.say([[null, "Respuesta incorrecta. La puerta sigue cerrada."]]);
  }
  if (p.open) return UI.say([[null, "La valla eléctrica está apagada."]]);
  if (node.on) {
    w.unlockCells(p.cells);
    p.open = true;
    Audio.sfx("select");
    return UI.say([[null, "¡Has encontrado el interruptor! La valla eléctrica se apaga."]]);
  }
  return UI.say([[null, "Solo hay basura y cables pelados."]]);
}

// ---------------- Menú principal ----------------
function openMainMenu() {
  if (UI.busy) return;
  Audio.sfx("click");
  const body = document.createElement("div");
  body.className = "menuGrid";
  const item = (ico, label, sub, fn) => {
    const b = document.createElement("button");
    b.className = "menuItem";
    b.innerHTML = `<span class="ico">${ico}</span><span style="flex:1">${label}<small>${sub || ""}</small></span>`;
    b.addEventListener("click", () => { UI.closeMenu(); setTimeout(fn, 40); });
    body.append(b);
  };
  item("📖", "Pokédex", `Vistos ${game.dexSeen.size} · Capturados ${game.dexCaught.size}`, () => UI.dexScreen(game));
  item("🎒", "Mochila", "Objetos y Megapiedras", async () => {
    const key = await UI.bagScreen(game, { onUse: true });
    if (key) handleBagItem(key);
  });
  item("⚔️", "Equipo", `${game.party.length}/6 Pokémon`, () => UI.partyScreen(game));
  item("🪪", "Carné", "Dinero, medallas y nivel máximo", () => UI.trainerCard(game));
  if (canFly() && game.world.map?.kind !== "dive") item("🕊️", "Volar", "Ir a una ciudad ya visitada", flyMenu);
  item("💾", "Guardar", `Hueco ${game.slot} · elige dónde guardar`, () => showSlots("save"));
  item("💻", "PC", `Caja: ${game.box.length} Pokémon`, () => pcScreen());
  item("💬", "Texto", `Velocidad: ${UI.textSpeedLabel}`, () => { ciclarVelocidadTexto(); });
  item("🎵", "Música", Audio.musicOn ? "Activada" : "Desactivada", () => { const on = Audio.toggleMusic(); if (on) Audio.startMusic(game.world.map?.music || "town"); });
  item("🏠", "Título", "Volver a la pantalla inicial", () => { game.mode = "title"; document.getElementById("titleScreen").classList.remove("hidden"); Audio.stopMusic(); });
  UI.openMenu({ title: "Pausa", body, footer: "Flechas para moverte · Z o Shift para correr · C para elegir · X para cerrar el menú" });
}

// ---------------- Vuelo (MO) ----------------
// Hace falta la MO en la mochila y un Pokémon del equipo que sepa Vuelo.
const knowsMove = key => game.party.some(p => p.moves?.some(m => m.key === key));
function canFly() { return (game.bag["mo-vuelo"] || 0) > 0 && knowsMove("fly"); }
// Surf y Buceo: hace falta la MO en la mochila y un Pokémon que sepa el movimiento.
const canSurf = () => (game.bag["mo-surf"] || 0) > 0 && knowsMove("surf");
// Pesca: la mejor caña de la mochila elige la tabla de agua de la zona (común,
// media o rara). Se pesca con agua justo delante y el botón de acción.
const RODS = [["supercaña", "super"], ["caña-buena", "buena"], ["caña-vieja", "vieja"]];
const bestRod = () => RODS.find(([k]) => (game.bag[k] || 0) > 0)?.[1] || null;
const canDive = () => (game.bag["mo-buceo"] || 0) > 0 && knowsMove("dive");

// ---------------- Buceo (MO) ----------------
// En una zona de buceo se baja a su fondo marino y allí se sube desde el punto
// de subida. Cada zona tiene su propio fondo (`dive:` + mapa + casilla).
function diveDown(zona) {
  Audio.sfx("select");
  UI.toast("Bajas al fondo del mar.");
  FX.play("fade", { close: 200, open: 240, onMid: () => {
    enterMap(diveIdFor(game.mapId, zona.x, zona.y), "south");
    const a = game.world.map.ascent;
    if (a) game.world.placePlayer(a.x, a.y);
    game.world.player.dir = "up";
  }});
}
function diveUp() {
  const up = game.world.map.diveUp;
  if (!up) return;
  Audio.sfx("select");
  FX.play("fade", { close: 200, open: 240, onMid: () => {
    enterMap(up.to, "south");
    game.world.placePlayer(up.x, up.y);
    game.world.player.dir = "down";
  }});
}
async function flyMenu() {
  const here = game.world.map?.kind === "town" ? game.world.map.id : null;
  const towns = Object.values(KANTO_BY_ID)
    .filter(m => m.kind === "town" && game.flags["town_" + m.id] && m.id !== here)
    .map(m => ({ id: m.id, name: m.name }));
  if (!towns.length) return UI.toast("Todavía no conoces otra ciudad.");
  const id = await UI.townMap(game, towns);
  if (!id) return;
  // La entrada se pasa antes de colocar al jugador: sprite, cámara y casilla
  // lógica quedan en el mismo punto.
  const entry = KANTO_BY_ID[id]?.entry;
  const map = enterMap(id, "south", entry ? { x: entry.x, y: entry.y } : null, "down");
  Audio.sfx("select");
  UI.toast(`Vuelo a ${map.name}.`);
}

function handleBagItem(key) {
  const it = itemData(key);
  if (!it) return;
  // Las MT y las MO se usan desde aquí: se elige a quién se le enseña (ver
  // `tmScreen`). Sin esto la MO Corte se quedaba en la mochila y ningún Pokémon
  // podía aprender el movimiento, así que no había forma de cortar un árbol.
  if (it.effect?.tm || it.effect?.hm) return UI.tmScreen(game, key);
  if (it.category === "ball") return UI.toast("Las Poké Balls solo se usan en combate.");
  if (["heal", "status", "pp"].includes(it.category)) return UI.menuUseItem(game, key, () => { game.cooldown = performance.now() + 150; });
  if (it.category === "stone") return useStone(key);
  if (it.category === "candy" || it.effect?.levelUp) return useCandy(key);
  if (it.category === "held" || it.category === "mega") return equipItem(key);
  // Cañas: se usan en el agua, mirando al agua y pulsando el botón de acción.
  if (it.effect?.rod) return UI.say([[null, "Apunta al agua y pulsa C para pescar."]]);
  if (it.effect?.repel) return useRepel(key);
  if (it.effect?.escape) return useRope(key);
  UI.toast(it.desc || it.name);
}

// Cuerda Huida: saca al jugador de la cueva y lo deja en la boca por la que
// entró. Fuera de una cueva no hace nada y no se gasta.
async function useRope(key) {
  const it = itemData(key);
  const back = game.caveReturn;
  if (game.world.map?.kind !== "cave" || !back) {
    return UI.toast("La Cuerda Huida solo sirve dentro de una cueva.");
  }
  game.bag[key]--; if (game.bag[key] <= 0) delete game.bag[key];
  Audio.sfx("select");
  await UI.say([[null, `${it.name}: la cueva se queda atrás.`]]);
  FX.play("fade", {
    close: 130, open: 190, onMid: () => {
      enterMap(back.map, "south", { x: back.x, y: back.y });
      game.caveReturn = null;
      game.world.warpLock = true;
    }
  });
}

// Repelente: por unos pasos no salen Pokémon salvajes. Se lleva uno a la vez:
// usar otro repone los pasos que queden, como en Rojo Fuego.
async function useRepel(key) {
  const it = itemData(key);
  const pasos = it.effect?.repel || 0;
  if (!pasos) return;
  game.bag[key]--; if (game.bag[key] <= 0) delete game.bag[key];
  game.repelSteps = pasos;
  Audio.sfx("select");
  await UI.say([[null, `Usas ${it.name}. Los Pokémon salvajes no saldrán en ${pasos} pasos.`]]);
}

// Evolución que provoca esa piedra en ese Pokémon, o null si no reacciona.
function stoneEvolution(p, key) {
  const sp = species(p.species);
  const list = sp.evolutions || (sp.evolution ? [sp.evolution] : []);
  let ev = list.find(x => x.method === "item" && (STONE_KEYS[x.item] || x.item) === key);
  if (!ev && key === "piedra-vinculo") ev = list.find(x => x.method === "trade");
  return ev || null;
}

async function useStone(key) {
  const idx = await UI.partyScreen(game, {
    title: "¿A quién le das " + itemData(key).name + "?",
    onSelect: true,
    // El Equipo marca (y pone primero) a quién le sirve la piedra.
    mark: p => { const ev = stoneEvolution(p, key); return ev ? `→ ${species(ev.to).name}` : null; }
  });
  if (idx == null) return;
  const p = game.party[idx];
  const ev = stoneEvolution(p, key);
  if (!ev) return UI.toast(`${nameOf(p)} no reacciona a esa piedra.`);
  const before = p.species;
  evolvePoke(p, ev.to);
  game.bag[key]--; if (game.bag[key] <= 0) delete game.bag[key];
  game.dexSeen.add(ev.to); game.dexCaught.add(ev.to);
  Audio.sfx("levelup");
  await UI.say([[null, `¡${species(before).name} evoluciona en ${species(ev.to).name}!`]]);
}

// Caramelos Raros: suben niveles y nunca pasan del tope de la partida. El del
// profesor es infinito y deja elegir cuántos niveles; los que se encuentran por
// el mundo suben uno y se gastan como cualquier objeto.
async function useCandy(key) {
  const it = itemData(key);
  const infinito = !!it.effect?.infinite;
  const idx = await UI.partyScreen(game, { title: `¿A quién le das ${it.name}?`, onSelect: true });
  if (idx == null) return;
  const p = game.party[idx];
  const cap = levelCapInfo(game.badges, !!game.flags.champion_win).cap;
  if (p.level >= cap) return UI.toast(`${nameOf(p)} ya está en el nivel máximo de la partida (Nv. ${cap}).`);
  if (isFainted(p)) return UI.toast(`${nameOf(p)} está debilitado: cúralo antes de darle niveles.`);
  // Solo el infinito pregunta cuántos niveles: un caramelo normal sube uno.
  let pedidos = 1;
  if (infinito) {
    const pick = await UI.ask(`¿Cuántos niveles sube ${nameOf(p)}?`, [
      { label: "1 nivel", sub: `Nv. ${p.level + 1}` },
      { label: "5 niveles", sub: `Nv. ${Math.min(p.level + 5, cap)}` },
      { label: "10 niveles", sub: `Nv. ${Math.min(p.level + 10, cap)}` },
      { label: "20 niveles", sub: `Nv. ${Math.min(p.level + 20, cap)}` },
      { label: "Hasta el tope", sub: `Nv. ${cap}, el máximo de la partida` }
    ]);
    if (pick < 0) return;
    pedidos = [1, 5, 10, 20, cap - p.level][pick];
  }
  const target = Math.min(p.level + pedidos, cap);
  const events = gainExp(p, Math.max(0, expForLevel(species(p.species).growth, target) - p.exp), cap);
  const subidas = events.filter(e => e.t === "levelup").length;
  const notas = [];
  if (subidas === 1) notas.push(`¡${nameOf(p)} sube al nivel ${p.level}!`);
  else if (subidas > 1) notas.push(`¡${nameOf(p)} sube ${subidas} niveles y llega al nivel ${p.level}!`);
  for (const e of events) {
    if (e.t === "learn") notas.push(`¡${nameOf(p)} aprende ${moveData(e.moveKey).name}!`);
    if (e.t === "pending") notas.push(`${nameOf(p)} quiere aprender ${moveData(e.moveKey).name}.`);
  }
  // Si pediste más niveles de los que quedaban, se avisa dónde se ha parado.
  if (subidas && subidas < pedidos) notas.push(`${nameOf(p)} se queda en el nivel máximo de la partida (Nv. ${cap}).`);
  if (subidas) {
    Audio.sfx("levelup");
    // El caramelo normal se gasta al usarlo; el del profesor, no.
    if (!infinito) { game.bag[key] = (game.bag[key] || 1) - 1; if (game.bag[key] <= 0) delete game.bag[key]; }
  }
  if (notas.length) await UI.say(notas.map(t => [null, t]));
  UI.toast(infinito ? "El Caramelo Raro ∞ no se gasta." : `Has usado ${it.name}.`);
  if (subidas) await checkEvolutions();
  game.cooldown = performance.now() + 150;
}

async function equipItem(key) {
  const idx = await UI.partyScreen(game, { title: "Equipar " + itemData(key).name, onSelect: true });
  if (idx == null) return;
  const p = game.party[idx];
  if (p.heldItem) { game.bag[p.heldItem] = (game.bag[p.heldItem] || 0) + 1; }
  p.heldItem = key;
  game.bag[key]--; if (game.bag[key] <= 0) delete game.bag[key];
  UI.toast(`${nameOf(p)} lleva ${itemData(key).name}.`);
}

// Objeto equipado con su icono, como en Equipo y en la ficha.
function heldChip(p) {
  const it = p.heldItem ? itemData(p.heldItem) : null;
  return it ? `<span class="heldIco">${iconTag(p.heldItem, it.category)}${it.name}</span>` : "";
}
const shinyPill = p => p.shiny ? ' <span class="pill shiny">✦ SHINY</span>' : "";

function pcScreen() {
  const body = document.createElement("div");
  const draw = () => {
    body.innerHTML = "";
    const list = document.createElement("div");
    list.innerHTML = `<p class="small muted">Equipo (${game.party.length}/6)</p>`;
    game.party.forEach((p, i) => {
      const row = document.createElement("button");
      row.className = "partyRow";
      row.innerHTML = `${monImgTag(p)}<div style="flex:1"><div class="pname">${nameOf(p)}${shinyPill(p)}</div><div class="meta">Nv. ${p.level} · ${p.hp}/${maxHpOf(p)} PS ${heldChip(p)}</div></div>`;
      if (game.party.length > 1) row.addEventListener("click", () => {
        const enviado = game.party.splice(i, 1)[0];
        if (game.box.length) game.party.push(game.box.shift());
        game.box.push(enviado);
        draw();
      });
      list.append(row);
    });
    const box = document.createElement("div");
    box.style.marginTop = "10px";
    box.innerHTML = `<p class="small muted">Caja (${game.box.length})</p>`;
    if (!game.box.length) box.innerHTML += '<p class="emptyPad">La caja está vacía.</p>';
    game.box.forEach((p, i) => {
      const row = document.createElement("button");
      row.className = "partyRow";
      row.innerHTML = `${monImgTag(p)}<div style="flex:1"><div class="pname">${nameOf(p)}${shinyPill(p)}</div><div class="meta">Nv. ${p.level} ${heldChip(p)}</div></div>`;
      row.addEventListener("click", () => {
        if (game.party.length < 6) { game.party.push(game.box.splice(i, 1)[0]); draw(); }
        else UI.toast("Tu equipo está lleno.");
      });
      box.append(row);
    });
    body.append(list, box);
    paintIcons(body);
  };
  draw();
  UI.openMenu({ title: "PC de almacenamiento", body, footer: "Pulsa uno del equipo para enviarlo a la caja, o uno de la caja para pasarlo al equipo." });
}

// ---------------- Guardado ----------------
// Versión del formato del guardado: al subirla hay que añadir su paso en
// `migrateSave` para que las partidas viejas se adapten sin perderse.
const SAVE_VERSION = 4;
function migrateSave(d) {
  if (!d || typeof d !== "object" || Array.isArray(d)) return null;
  // Datos base saneados: una partida con campos cambiados de tipo no debe
  // reventar al cargar ni al abrir el Carné.
  if (!Array.isArray(d.party)) d.party = [];
  if (!Array.isArray(d.box)) d.box = [];
  if (!Array.isArray(d.badges)) d.badges = [];
  if (!Array.isArray(d.dexSeen)) d.dexSeen = [];
  if (!Array.isArray(d.dexCaught)) d.dexCaught = [];
  // Cada Pokémon guardado recupera los campos que se añadieron después (y los
  // movimientos su máximo de PP): una partida vieja o editada a mano no debe
  // reventar al abrir la ficha o el combate.
  const sanearPoke = p => {
    if (!p || typeof p !== "object" || !species(p.species)) return null;
    p.level = Math.max(1, Math.min(100, Math.floor(Number(p.level) || 1)));
    p.exp = Math.max(0, Number(p.exp) || 0);
    p.nature = p.nature || "Fuerte";
    p.ivs = { hp: 15, atk: 15, def: 15, spa: 15, spd: 15, spe: 15, ...(p.ivs || {}) };
    p.evs = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0, ...(p.evs || {}) };
    if (p.friendship == null) p.friendship = 70;
    p.moves = (Array.isArray(p.moves) ? p.moves : []).filter(m => m && m.key).map(m => {
      const pp = Number(m.maxPp) || Number(m.pp) || moveData(m.key)?.pp || 10;
      return { ...m, maxPp: Math.max(1, pp), pp: Math.max(0, Math.min(pp, Number(m.pp) || 0)) };
    });
    p.pendingMoves = Array.isArray(p.pendingMoves) ? p.pendingMoves.filter(k => moveData(k)) : [];
    p.noEvolveAt = p.noEvolveAt ?? null;
    p.battleMega = null;
    p.hp = Math.max(0, Math.min(maxHpOf(p), Math.floor(Number(p.hp) || 0)));
    return p;
  };
  d.party = d.party.map(sanearPoke).filter(Boolean).slice(0, 6);
  d.box = d.box.map(sanearPoke).filter(Boolean);
  if (!d.flags || typeof d.flags !== "object" || Array.isArray(d.flags)) d.flags = {};
  if (!d.bag || typeof d.bag !== "object" || Array.isArray(d.bag)) d.bag = {};
  if (typeof d.name !== "string" || !d.name) d.name = "Fer";
  d.gender = d.gender === "f" ? "f" : "m";
  if (d.money != null && Number.isFinite(Number(d.money))) d.money = Number(d.money);
  else d.money = 3000;
  if (d.coins != null && Number.isFinite(Number(d.coins))) d.coins = Math.max(0, Math.floor(Number(d.coins)));
  else d.coins = 0;
  if (!Number.isFinite(Number(d.playSeconds)) || Number(d.playSeconds) < 0) d.playSeconds = 0;
  else d.playSeconds = Number(d.playSeconds);
  const v = d.v || 1;
  // v2: velocidad del texto (Pausa → Texto). Las partidas viejas iban a normal.
  if (v < 2) d.textSpeed = d.textSpeed || "normal";
  // v3: fichas del Casino y blanqueo en una ciudad con Centro.
  if (!townHasCenter(d.lastCenter)) d.lastCenter = "viridian";
  // v4: el blanqueo vuelve a casa mientras no se haya pisado ningún Centro. Una
  // partida vieja ya jugaba con el retorno al Centro, así que se queda así.
  if (v < 4) d.flags = { ...(d.flags || {}), center_visited: true };
  // El Caramelo Raro ∞ se entrega en el prólogo, así que una partida guardada
  // de antes se quedó sin él. Se le añade al cargar si falta y la partida ya
  // tiene equipo, sin mirar banderas: así lo reciben también las partidas viejas
  // que no guardaron `intro_done`. Como no se gasta nunca, repetir la
  // comprobación en cada carga no hace daño.
  if (d.party?.length && !d.bag?.["caramelo-infinito"]) {
    d.bag = { ...(d.bag || {}), "caramelo-infinito": 1 };
    d.candyAdded = true;
  }
  d.v = SAVE_VERSION;
  return d;
}
// Hueco por número (1 o 2). Cualquier otro valor cae en el primero.
const huecoDe = n => HUECOS.find(h => h.n === n) || HUECOS[0];

// Nombre del mapa para la ficha del hueco.
function nombreDeMapa(id) {
  if (typeof id === "string" && id.startsWith("int:")) {
    const [, town, type] = id.split(":");
    const ciudad = KANTO_BY_ID[town]?.name;
    const tipo = { centro: "Centro Pokémon", tienda: "Tienda", gimnasio: "Gimnasio", casa: "Casa", laboratorio: "Laboratorio", torre: "Torre Pokémon", casino: "Casino", museo: "Museo", dojo: "Dojo", silph: "Silph S.A.", liga: "Liga Pokémon" }[type];
    if (ciudad && tipo) return `${tipo} · ${ciudad}`;
    if (ciudad) return ciudad;
  }
  const m = KANTO_BY_ID[id];
  return m?.name || id || "Kanto";
}

// Fecha del guardado, en corto: 14/12/2026, 18:30.
function fechaDeGuardado(t) {
  const d = new Date(t || Date.now());
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("es-ES", {
    day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit"
  });
}

// Partida de un hueco. Si la clave principal no se puede leer se usa su copia de
// seguridad, y `deCopia` avisa de ello. Devuelve null si el hueco está vacío.
function leerHueco(n) {
  const h = huecoDe(n);
  try {
    const d = parseSave(localStorage.getItem(h.key));
    if (d) return { n: h.n, d, deCopia: false };
  } catch { /* se prueba la copia */ }
  try {
    const d = parseSave(localStorage.getItem(h.prev));
    if (d) return { n: h.n, d, deCopia: true };
  } catch { /* nada guardado */ }
  return null;
}

// El botón Continuar depende de que haya partida en algún hueco.
function actualizarBotonContinuar() {
  document.getElementById("btnContinue").disabled = !HUECOS.some(h => leerHueco(h.n));
}

function saveGame({ auto = false, slot = game.slot } = {}) {
  const h = huecoDe(slot);
  const data = {
    v: SAVE_VERSION, slot: h.n, name: game.name, gender: game.gender, money: game.money, coins: game.coins, badges: game.badges,
    flags: game.flags, bag: game.bag, party: game.party, box: game.box,
    dexSeen: [...game.dexSeen], dexCaught: [...game.dexCaught], playSeconds: game.playSeconds,
    mapId: game.mapId,
    x: game.world.player.x, y: game.world.player.y,
    lastCenter: game.lastCenter, megaAllowed: game.megaAllowed, textSpeed: UI.textSpeed,
    hallOfFame: game.hallOfFame,
    caveReturn: game.caveReturn || null, repelSteps: game.repelSteps || 0,
    savedAt: Date.now()
  };
  // El guardado que había en ese hueco pasa a su copia de seguridad. Solo si se
  // puede leer: una partida corrupta no debe pisar un respaldo bueno.
  try {
    const prev = localStorage.getItem(h.key);
    if (prev) {
      try { JSON.parse(prev); localStorage.setItem(h.prev, prev); } catch { /* se queda el respaldo anterior */ }
    }
    localStorage.setItem(h.key, JSON.stringify(data));
  } catch {
    UI.toast("No se pudo guardar la partida. Revisa el espacio del navegador.");
    return false;
  }
  game.slot = h.n;
  if (!auto) Audio.sfx("save");
  UI.toast(`Partida guardada en el hueco ${h.n}.`);
  actualizarBotonContinuar();
  return true;
}
// Guardado automático en los hitos que se perderían al cerrar la pestaña:
// medalla, captura, combate de gimnasio y Liga.
function autoSave() { saveGame({ auto: true }); }
// Lee una partida de una clave. Devuelve null si no hay nada y falla si el
// texto no es una partida utilizable.
function parseSave(raw) {
  if (!raw) return null;
  const d = migrateSave(JSON.parse(raw));
  if (!d || typeof d.mapId !== "string" || !d.mapId) throw new Error("partida incompleta");
  return d;
}
function loadGame(slot = game.slot) {
  // Si el guardado del hueco no se puede leer, se prueba su copia anterior.
  const leido = leerHueco(slot);
  if (!leido) return UI.toast("Ese hueco está vacío.");
  const d = leido.d, restored = leido.deCopia;
  try {
    Object.assign(game, {
      name: d.name, gender: d.gender || "m", money: d.money, coins: d.coins || 0,
      badges: d.badges || [], flags: d.flags || {},
      bag: d.bag || {}, party: d.party || [], box: d.box || [], playSeconds: d.playSeconds || 0,
      dexSeen: new Set(d.dexSeen || []), dexCaught: new Set(d.dexCaught || []),
      lastCenter: d.lastCenter || "viridian", megaAllowed: !!d.megaAllowed, hallOfFame: d.hallOfFame || null,
      caveReturn: d.caveReturn && typeof d.caveReturn === "object" ? d.caveReturn : null,
      repelSteps: Math.max(0, Number(d.repelSteps) || 0), steps: 0,
      battle: null, battleText: "", battleUI: null, scriptRunning: false, endBattleSeq: false
    });
    UI.setTextSpeed(d.textSpeed || leerVelocidadTexto() || "normal");
    refrescarBotonTexto();
    game.slot = leido.n;
    game.mode = "world";
    game.world = new World();
    // Sin esto, tras cargar una partida el mundo no veía las banderas: los
    // entrenadores vencidos volvían a avistar y los objetos recogidos volvían.
    game.world.flagsRef = game.flags;
    game.world.getFlags = () => game.flags;
    game.world.canSurf = canSurf;
    document.getElementById("titleScreen").classList.add("hidden");
    const mapId = (KANTO_BY_ID[d.mapId] || (typeof d.mapId === "string" && d.mapId.startsWith("int:")) || isDiveId(d.mapId)) ? d.mapId : "pallet";
    pendingLearn = false; pendingWaitStep = false;
    const spawn = Number.isFinite(Number(d.x)) && Number.isFinite(Number(d.y))
      ? { x: Number(d.x), y: Number(d.y) } : null;
    try { enterMap(mapId, "south", spawn); }
    catch {
      // Un mapa interior inexistente en una partida editada no debe dejar la
      // pantalla a medias: se cae al pueblo inicial.
      enterMap("pallet", "south");
    }
    game.cooldown = performance.now() + 250;
    UI.toast(restored ? "Partida restaurada de la copia de seguridad." : "Partida cargada.");
    if (d.candyAdded) UI.toast("El profesor te deja un Caramelo Raro ∞: está en la Mochila.", 4000);
  } catch (e) { UI.toast("La partida está dañada."); }
}

// ---------------- Pantalla de huecos ----------------
// Sirve para cargar, para guardar (sobrescribir) y para elegir el hueco de una
// partida nueva. Cada tarjeta enseña nombre, mapa y fecha del guardado.
let huecoPendiente = null;   // hueco que espera un segundo toque para sobrescribirse
let modoHuecos = "load";

function showSlots(modo) {
  modoHuecos = modo;
  huecoPendiente = null;
  const pantalla = document.getElementById("slotScreen");
  pantalla.dataset.modo = modo;
  document.getElementById("slotTitle").textContent = modo === "load" ? "Cargar partida"
    : modo === "save" ? "Guardar partida" : "¿Dónde empiezo?";
  document.getElementById("slotHint").textContent = modo === "load"
    ? "Elige la partida que quieres continuar."
    : modo === "save"
      ? "Elige el hueco. El guardado anterior queda de reserva."
      : "Elige el hueco de esta aventura.";
  const lista = document.getElementById("slotList");
  lista.innerHTML = "";
  for (const h of HUECOS) {
    const leido = leerHueco(h.n);
    const d = leido?.d;
    const b = document.createElement("button");
    b.className = "slotCard" + (d ? "" : " empty");
    if (modo === "load" && !d) b.disabled = true;
    const num = document.createElement("span");
    num.className = "slotNum";
    num.textContent = String(h.n);
    const cuerpo = document.createElement("span");
    cuerpo.className = "slotBody";
    const nombre = document.createElement("span");
    nombre.className = "slotName";
    nombre.textContent = d ? (d.name || "Sin nombre") : "Hueco vacío";
    // Mapa y fecha van en dos líneas: así la fecha nunca se corta.
    const mapa = document.createElement("span");
    mapa.className = "slotMeta";
    mapa.textContent = d
      ? `${nombreDeMapa(d.mapId)}${leido.deCopia ? " · copia" : ""}`
      : "Ninguna partida guardada";
    cuerpo.append(nombre, mapa);
    if (d) {
      const fecha = document.createElement("span");
      fecha.className = "slotDate";
      fecha.textContent = fechaDeGuardado(d.savedAt);
      cuerpo.append(fecha);
    }
    const etiqueta = document.createElement("span");
    etiqueta.className = "slotTag";
    etiqueta.textContent = modo === "save" && h.n === game.slot ? "Actual" : "";
    b.append(num, cuerpo, etiqueta);
    b.addEventListener("click", () => elegirHueco(h.n, !!d, b, nombre));
    lista.append(b);
  }
  pantalla.classList.remove("hidden");
  // Mientras se elige, el mundo no anda por detrás.
  if (modo === "save") game.scriptRunning = true;
}

function elegirHueco(n, tienePartida, boton, nombreEl) {
  // Sobrescribir un hueco pide dos toques: el segundo confirma. Una partida
  // nueva siempre pide confirmación, aunque el hueco sea el de la partida en
  // curso: al empezar de cero esa partida se perderá con el primer guardado.
  // Al guardar sí vale el hueco en uso, porque su copia anterior queda de
  // reserva.
  const pisa = tienePartida && (modoHuecos === "new" || n !== game.slot);
  if (modoHuecos !== "load" && pisa && huecoPendiente !== n) {
    huecoPendiente = n;
    boton.classList.add("confirm");
    nombreEl.textContent = "Pulsa otra vez para sobrescribir";
    return;
  }
  // Elegir un hueco cierra solo la pantalla de huecos. `volverDeHuecos` es para
  // el botón Volver: en una partida nueva volvería a enseñar la pantalla del
  // nombre encima del juego.
  if (modoHuecos === "load") { volverDeHuecos(true); return loadGame(n); }
  if (modoHuecos === "save") { volverDeHuecos(); return saveGame({ slot: n }); }
  cerrarHuecos();
  game.slot = n;
  newGame();
}

// Cierra la pantalla de huecos sin abrir otra cosa encima.
function cerrarHuecos() {
  document.getElementById("slotScreen").classList.add("hidden");
  huecoPendiente = null;
  game.scriptRunning = false;
}

function volverDeHuecos(cargando = false) {
  const pantalla = document.getElementById("slotScreen");
  const modo = pantalla.dataset.modo;
  cerrarHuecos();
  if (modo === "new") document.getElementById("nameScreen").classList.remove("hidden");
  // Al cargar no se enseña la portada un instante antes de entrar a la partida.
  else if (modo !== "save" && !cargando) document.getElementById("titleScreen").classList.remove("hidden");
}

// ---------------- Caminar durante los guiones ----------------
// Los guiones solo eligen casilla de destino: el movimiento lo anima el propio
// mundo (`world.update` para el jugador, `world.updateNpcs` para los NPC) y
// aquí solo se espera a que acabe cada paso. Pasos: `walk`, `npcWalk`,
// `escort` y `npcRemove`.
const sleep = ms => new Promise(r => setTimeout(r, ms));
const dirTowards = (ax, ay, bx, by) => bx > ax ? "right" : bx < ax ? "left" : by > ay ? "down" : "up";

function npcById(idOrName) {
  return (game.world.map?.npcs || []).find(n => n.id === idOrName || n.name === idOrName) || null;
}

// Lleva a un actor (el jugador o un NPC) hasta la casilla `tx,ty`. `pathTo`
// devuelve las casillas a pisar; cada una se anuncia con `moving` y el mundo
// la interpola. Si no hay camino se avisa por consola y el actor se queda.
async function walkTo(actor, tx, ty) {
  const w = game.world, esJugador = actor === w.player;
  const path = w.pathTo(actor.x, actor.y, tx, ty, esJugador ? null : actor);
  if (!path) {
    console.warn(`[guion] sin camino para ${esJugador ? "el jugador" : actor.name || actor.id} de ${actor.x},${actor.y} a ${tx},${ty} en ${w.map?.id}`);
    return false;
  }
  for (const [nx, ny] of path) {
    actor.dir = dirTowards(actor.x, actor.y, nx, ny);
    actor.tx = nx; actor.ty = ny; actor.moving = true;
    while (actor.moving) await sleep(16);
  }
  return true;
}

// Se planta en la casilla de al lado del NPC y los dos se miran.
async function walkInFrontOf(npc) {
  const p = game.world.player;
  const spots = [[npc.x, npc.y + 1], [npc.x, npc.y - 1], [npc.x - 1, npc.y], [npc.x + 1, npc.y]];
  const dist = ([x, y]) => Math.abs(x - p.x) + Math.abs(y - p.y);
  const spot = spots.filter(([x, y]) => !game.world.blocked(x, y) && game.world.pathTo(p.x, p.y, x, y)).sort((a, b) => dist(a) - dist(b))[0];
  if (!spot) { console.warn(`[guion] no hay casilla libre junto a ${npc.name || npc.id} para hablarle`); return false; }
  await walkTo(p, spot[0], spot[1]);
  p.dir = dirTowards(p.x, p.y, npc.x, npc.y);
  npc.dir = dirTowards(npc.x, npc.y, p.x, p.y);
  return true;
}

// ---------------- Guion ----------------
async function runScript(id) {
  const steps = SCRIPTS[id];
  if (!steps || game.scriptRunning) return;
  if (id === "intro" && game.flags.intro_done) {
    return UI.say([["Prof. Tejo", "Tu aventura ya está en marcha. La Ruta 1 te espera al norte."]]);
  }
  if (game.flags["running_" + id]) return;
  game.scriptRunning = true;
  game.flags["running_" + id] = true;
  try {
    for (const step of steps) {
      if (step.ifFlag && !game.flags[step.ifFlag]) continue;
      if (step.ifNotFlag && game.flags[step.ifNotFlag]) continue;
      if (step.ifBadges != null && game.badges.length < step.ifBadges) continue;
      await runStep(step);
    }
  } finally {
    game.scriptRunning = false;
    delete game.flags["running_" + id];
    game.cooldown = performance.now() + 250;
  }
}

async function runStep(step) {
  if (step.say) {
    // Los textos de guion también llevan {PLAYER}: así sale el nombre que se
    // escribió al empezar y no un nombre fijo.
    for (const line of step.say) await UI.say([line.map(t => (t == null ? t : frLine(t)))]);
  } else if (step.hallOfFame) {
    // Placa del Salón de la Fama: el equipo con el que se ganó la Liga, tres
    // Pokémon por página para que quepan en la caja de diálogo.
    const h = game.hallOfFame;
    if (!h?.team?.length) return;
    const fecha = h.at ? new Date(h.at).toLocaleDateString("es-ES") : "";
    await UI.say([["Placa del Salón de la Fama",
      `${h.name || "Campeón"} venció a la Liga${fecha ? ` el ${fecha}` : ""}\ncon ${h.team.length} Pokémon.`]]);
    for (let i = 0; i < h.team.length; i += 3) {
      const page = h.team.slice(i, i + 3).map(m => `· ${m.nick || species(m.species).name}${m.shiny ? " ✦ SHINY" : ""} · Nv. ${m.level}`).join("\n");
      await UI.say([["Placa del Salón de la Fama", page]]);
    }
  } else if (step.ask) {
    let i = -1;
    while (i < 0) i = await UI.ask(frLine(step.ask.q), step.ask.options);
    if (step.ask.options[i]?.steps) await runSteps(step.ask.options[i].steps);
  } else if (step.give) {
    const [key, qty] = step.give;
    game.bag[key] = (game.bag[key] || 0) + qty;
    Audio.sfx("select");
    UI.toast(`Obtienes ${qty} × ${itemData(key)?.name || key}`);
  } else if (step.setItem) {
    game.bag[step.setItem[0]] = step.setItem[1] || 1;
  } else if (step.giveMon) {
    const [sid, lvl] = step.giveMon;
    const p = createPokemon(sid, lvl);
    if (game.party.length < 6) game.party.push(p);
    else game.box.push(p);
    game.dexSeen.add(sid); game.dexCaught.add(sid);
    Audio.sfx("catch");
    await UI.say([[null, game.party.includes(p) ? `¡${species(sid).name} se une a tu equipo!` : `¡${species(sid).name} se ha enviado al PC!`]]);
    await avisoTope(p);
  } else if (step.walk) {
    if (typeof step.walk === "string") {
      const npc = npcById(step.walk);
      if (npc) await walkInFrontOf(npc);
    } else await walkTo(game.world.player, step.walk[0], step.walk[1]);
  } else if (step.npcWalk) {
    const npc = npcById(step.npcWalk[0]);
    if (npc) await walkTo(npc, step.npcWalk[1], step.npcWalk[2]);
  } else if (step.escort) {
    const [npcId, npcTo, playerTo] = step.escort;
    const npc = npcById(npcId);
    const destino = casillaDePaso(playerTo[0], playerTo[1]);
    await Promise.all([
      walkTo(game.world.player, destino.x, destino.y),
      npc ? walkTo(npc, npcTo[0], npcTo[1]) : null
    ]);
  } else if (step.npcRemove) {
    const npc = npcById(step.npcRemove);
    if (npc) game.world.map.npcs = game.world.map.npcs.filter(n => n !== npc);
  } else if (step.warp) {
    const [mapId, wx, wy, wdir] = step.warp;
    // El cambio de mapa va dentro del fundido: se tapa la pantalla, se carga
    // el mapa y se coloca al jugador en su casilla, y vuelve a abrirse ya allí.
    await FX.play("fade", { close: 130, open: 190, onMid: () => {
      enterMap(mapId, "south");
      if (wx != null) {
        const c = casillaDePaso(wx, wy);
        game.world.placePlayer(c.x, c.y);
        game.world.player.dir = wdir || "down";
      }
    } });
  } else if (step.flag) {
    game.flags[step.flag] = true;
    // Los mapas se cachean: al terminar el prólogo la casa y el pueblo se
    // reconstruyen sin el profesor, que ya está en el laboratorio.
    if (step.flag === "intro_done") {
      game.world.interiors = new Map();
      game.world.cache = new Map();
    }
  } else if (step.battle) {
    await trainerScriptBattle(step.battle);
  } else if (step.joinSilvano) {
    const s = createSilvano(40);
    const alEquipo = game.party.length < 6;
    if (alEquipo) game.party.push(s); else game.box.push(s);
    game.dexSeen.add(672); game.dexCaught.add(672);
    game.flags.silvano_joined = true;
    Audio.sfx("legend");
    UI.toast(alEquipo ? "¡Silvano se ha unido a tu equipo!" : "Equipo lleno: Silvano te espera en el PC.");
  } else if (step.grantStarterStone) {
      for (const [flag, stone] of Object.entries(STARTER_STONES)) {
        if (game.flags[flag]) { game.bag[stone] = (game.bag[stone] || 0) + 1; UI.toast(`Obtienes ${itemData(stone)?.name || stone}.`); }
      }
      game.megaAllowed = true;
    } else if (step.heal) {
    healParty();
    UI.toast("Tu equipo está completamente curado.");
  } else if (step.league) {
    await runLeague();
  } else if (step.altar) {
    await altarEncounter();
  }
}
async function runSteps(steps) { for (const s of steps) await runStep(s); }

// Casilla de paso de un guion (los `warp` y `escort` del prólogo llevan las
// coordenadas escritas). Si en el mapa cargado esa casilla no se pisa o es una
// salida, se usa la pisable más cercana. Así el mismo prólogo vale para el
// Pueblo Paleta actual y para el mapa viejo de Tiled, que tenía otras medidas.
function casillaDePaso(x, y) {
  const w = game.world;
  const m = w.map;
  if (!m) return { x, y };
  const puertas = m.doors || m.tiled?.doors || [];
  const ocupada = (cx, cy) => cx < 0 || cy < 0 || cx >= m.w || cy >= m.h ||
    w.blocked(cx, cy) || !!w.warpAt(cx, cy) ||
    puertas.some(d => d.x === cx && d.y === cy);
  if (!ocupada(x, y)) return { x, y };
  for (let r = 1; r <= 8; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) + Math.abs(dy) !== r) continue;
        if (!ocupada(x + dx, y + dy)) return { x: x + dx, y: y + dy };
      }
    }
  }
  return { x, y };
}

async function trainerScriptBattle(cfg) {
  const win = await startBattle({
    trainer: cfg.trainer, cls: cfg.cls, team: buildTeam(cfg.team),
    reward: cfg.reward, canRun: false
  });
  if (win) {
    if (cfg.winFlag) game.flags[cfg.winFlag] = true;
    game.flags["beat_" + cfg.trainer] = true;
  }
}

// ---------------- Entrenadores ----------------
// Diálogo de un NPC: una página por elemento de `lines`. Los textos que vienen
// del repo (pret/pokefirered) traen {PLAYER}/{RIVAL} y saltos de línea ya
// montados; el resto del juego sigue igual.
function frLine(t) {
  return String(t).replace(/\{PLAYER\}/g, game.name || "Tú").replace(/\{RIVAL\}/g, "Malvo");
}
function npcPages(npc, pages, fallback) {
  const list = (pages?.length ? pages : [fallback]).filter(Boolean);
  return list.map(t => [npc.name, frLine(t)]);
}

// Entrenador que te ve al pasar por delante: se gira, suelta el «!» sobre su
// cabeza y se acerca a la casilla de al lado para desafiarte. Mientras camina
// el jugador no se mueve (`scriptRunning`) y después entra el combate de
// siempre, con su presentación y sus frases.
async function spottedBy(npc) {
  if (!npc || game.scriptRunning || UI.busy) return;
  game.scriptRunning = true;
  const w = game.world, p = w.player;
  // Casilla de origen: al acabar el combate vuelve a ella, para no quedarse
  // parado en mitad del camino (o tapando una puerta si el avistamiento lo
  // llevó hasta ella) y para que al volver al mapa no cambie de sitio.
  npc.homeX ??= npc.x;
  npc.homeY ??= npc.y;
  try {
    npc.dir = dirTowards(npc.x, npc.y, p.x, p.y);
    // El «!» se dibuja comparando contra `performance.now()` (el reloj que recibe
    // `world.draw`), así que la marca va con el mismo reloj.
    npc.alert = performance.now();
    Audio.sfx("click");
    await sleep(420);
    npc.alert = 0;
    // La casilla de al lado del jugador, por el lado del entrenador: la línea de
    // visión es recta, así que ese es el único paso que le falta.
    const tx = p.x + Math.sign(npc.x - p.x), ty = p.y + Math.sign(npc.y - p.y);
    if ((tx !== npc.x || ty !== npc.y) && w.pathTo(npc.x, npc.y, tx, ty, npc)) await walkTo(npc, tx, ty);
    npc.dir = dirTowards(npc.x, npc.y, p.x, p.y);
    await sleep(150);
    await trainerBattle(npc);
  } finally {
    // De vuelta a su casilla, igual que cuando se reconstruye el mapa. Ya no hay
    // nadie mirando al jugador desde una casilla suelta.
    if (npc.homeX != null && (npc.x !== npc.homeX || npc.y !== npc.homeY)) {
      npc.x = npc.homeX; npc.y = npc.homeY;
      npc.moving = false; npc.tx = npc.x; npc.ty = npc.y;
      // Sin limpiar la posición dibujada, el NPC seguía pintándose donde se
      // acercó a retar al jugador aunque su casilla lógica ya era la de casa.
      npc.px = null; npc.py = null;
    }
    npc.alert = 0;
    game.scriptRunning = false;
    game.cooldown = performance.now() + 250;
  }
}

// Revancha: un entrenador ya vencido repite el combate con su equipo subido.
// Cada vuelta añade seis niveles y el premio sube a la mitad. El tope es el
// nivel máximo de la partida más dos, para que no se quede por debajo.
function rematchTeam(npc) {
  const cap = levelCapInfo(game.badges, !!game.flags.champion_win).cap;
  const veces = Number(game.flags["revancha_" + npc.flag]) || 0;
  const subida = 6 * (veces + 1);
  return (npc.team || []).map(([sp, lv]) => [sp, Math.min(cap + 2, lv + subida)]);
}

async function trainerBattle(npc) {
  const say = (pages, fallback) => UI.say(npcPages(npc, pages, fallback));
  // Entrenador ya vencido: ofrece revancha con el equipo más fuerte.
  if (npc.flag && game.flags[npc.flag] && npc.team?.length) {
    const team = rematchTeam(npc);
    const nivel = Math.max(...team.map(t => t[1]));
    const i = await UI.ask(
      `${npc.cls} ${npc.name}: «¡Vaya, has vuelto! He entrenado desde entonces.»\n¿Repetimos el combate?`,
      [{ label: "Revancha", sub: `Su equipo llega al Nv. ${nivel}` }, { label: "Ahora no" }]
    );
    if (i !== 0) return UI.say([[npc.name, "¡Hasta la próxima!"]]);
    const win = await startBattle({
      trainer: npc.name, cls: npc.cls, team: buildTeam(team),
      reward: Math.round((npc.reward || 200) * 1.5), canRun: false
    });
    if (win) {
      game.flags["revancha_" + npc.flag] = (Number(game.flags["revancha_" + npc.flag]) || 0) + 1;
      autoSave();
      await UI.say([[npc.name, "¡Buen combate otra vez! Vuelve cuando quieras."]]);
    }
    return;
  }
  if (game.flags[npc.flag]) return say(npc.post, "¡Buen combate! Sigue entrenando.");
  if (npc.intro?.length) await say(npc.intro);
  else await UI.say([[npc.cls + " " + npc.name, `${npc.name} te ha visto y se acerca.`]]);
  const win = await startBattle({ trainer: npc.name, cls: npc.cls, team: buildTeam(npc.team), reward: npc.reward || 200, canRun: false });
  if (win) {
    game.flags[npc.flag] = true;
    npc.defeated = true;
    if (game.mapId.includes(":gimnasio:")) autoSave();
    if (npc.post?.length) await say(npc.post);
  }
}

async function gymMenu(npc) {
  const gym = GYMS[npc.gym];
  if (game.badges.includes(gym.badge)) return UI.say([[gym.leader, `Mi ${gym.badgeName} ya es tuya. Demuestra ese brillo en la Liga.`]]);
  await UI.say([[gym.cls + " " + gym.leader, gym.intro]]);
  const win = await startBattle({ trainer: gym.leader, cls: gym.cls, team: buildTeam(gym.team), reward: 1200, canRun: false, music: "gym" });
  if (!win) return;
  game.badges.push(gym.badge);
  game.megaAllowed = game.megaAllowed || game.flags.hiedra_done || false;
  Audio.sfx("badge");
  await UI.say([[gym.leader, gym.win]]);
  if (gym.reward) { game.bag[gym.reward] = (game.bag[gym.reward] || 0) + 1; UI.toast(`Obtienes ${itemData(gym.reward)?.name || gym.reward}.`); }
  // MT del líder: el `giveitem_msg` y el `msgbox` de después, con el texto del
  // decomp. Igual que las MT del suelo, entra en la mochila y se enseña desde
  // ella con `handleBagItem`.
  const tm = game.world.map.tiled?.frTm;
  if (tm) {
    game.bag[tm.item] = (game.bag[tm.item] || 0) + 1;
    await UI.say((tm.received || []).map(t => [null, frLine(t)]));
    await UI.say((tm.explain || []).map(t => [null, frLine(t)]));
    UI.toast(`Obtienes ${itemData(tm.item)?.name || tm.item}.`);
  }
  UI.toast(`Nivel máximo: ${levelCapInfo(game.badges, !!game.flags.champion_win).cap}.`);
  autoSave();
}

// Cañas de pescar: los tres Gurús Pesca de Rojo Fuego preguntan si te gusta
// pescar y, si dices que sí, entregan su caña. Todo el texto (la pregunta, la
// entrega, el aviso de lo recibido y la explicación, o la decepción si dices
// que no) viene del `text.inc` de su mapa, traducido en `firered-npcs-es.js`.
async function rodGift(npc) {
  const g = npc.gift;
  if (!g) return UI.say(npcPages(npc, npc.lines, "…"));
  const flag = "caña_" + g.item;
  const say = pages => UI.say((pages || []).map(t => [null, frLine(t)]));
  if (game.flags[flag]) return say(g.again);
  await say(g.ask);
  const i = await UI.ask("¿Te gusta pescar?", [{ label: "Sí, me encanta" }, { label: "No mucho" }]);
  if (i !== 0) return say(g.no);
  await say(g.give);
  game.bag[g.item] = (game.bag[g.item] || 0) + 1;
  game.flags[flag] = true;
  Audio.sfx("select");
  await say(g.received);
  await say(g.explain);
  UI.toast(`Obtienes ${itemData(g.item)?.name || g.item}.`);
  autoSave();
}

async function nurseMenu() {
  const i = await UI.ask("¿Quieres que cuidemos de tu equipo?", [{ label: "Sí, por favor" }, { label: "Ver el PC" }, { label: "No, gracias" }]);
  if (i === 0) { healParty(); Audio.sfx("heal"); await UI.say([[null, "¡Listo! Tu equipo está como nuevo. ¡Buena suerte!"]]); }
  else if (i === 1) pcScreen();
}

function healParty() { game.party.forEach(fullHeal); }

// ---------------- Combate ----------------
// Aviso del tope ANTES de empezar: en combates de entrenador va en la
// presentación (una caja) y en los salvajes sale como toast, con un minuto de
// espera para no repetirlo en cada paso por la hierba.
let capWarnAt = 0;
async function avisoTopeAntes(cfg) {
  const lead = game.party[0];
  if (!lead) return;
  const info = levelCapInfo(game.badges, !!game.flags.champion_win);
  if (info.postgame || lead.level < info.cap) return;
  const final = info.isLeague
    ? `El tope es el del Alto Mando y el Campeón (Nv. ${info.cap}).`
    : `El tope sube al ganar la siguiente medalla (ahora manda ${info.leader}).`;
  const line = info.isLeague
    ? `Tu ${nameOf(lead)} está en el nivel máximo de la partida (Nv. ${info.cap}): no ganará EXP hasta que suba el tope.`
    : `Tu ${nameOf(lead)} está en el nivel máximo de la partida (Nv. ${info.cap}): no ganará EXP hasta la próxima medalla.`;
  if (cfg.trainer) {
    await UI.say([[null, line], [null, final]]);
    return;
  }
  if (performance.now() < capWarnAt) return;
  capWarnAt = performance.now() + 60000;
  UI.toast(line, 3000);
}

async function startBattle(cfg) {
  if (!game.party.length || game.party.every(isFainted)) { UI.toast("No tienes Pokémon en condiciones."); return false; }
  game.endBattleSeq = false;
  if (game.party[0] && isFainted(game.party[0])) {
    // Sacar al primero sano.
    const i = game.party.findIndex(p => !isFainted(p));
    if (i > 0) { const [p] = game.party.splice(i, 1); game.party.unshift(p); }
  }
  await avisoTopeAntes(cfg);
  // Destellos y cortinillas: el combate se monta a mitad del fundido, así el
  // campo ya está dibujado cuando la pantalla se abre.
  let bui = null;
  let battle = null;
  await FX.play("battle", {
    close: 420,
    open: 280,
    onMid: () => {
      game.mode = "battle";
      // En la Liga, cada miembro del Alto Mando (y el Campeón) pelea con su paleta.
      const leagueFoe = [CHAMPION, ...E4].find(e => e.name === cfg.trainer) || null;
      game.battleTerrain = terrainFor(game.world.map, game.world.player.x, game.world.player.y, leagueFoe);
      UI.busy = true;
      document.getElementById("hud")?.classList.add("hidden");
      for (const p of cfg.team || []) game.dexSeen.add(p.species);
      Audio.startMusic(cfg.music || "battle");
      Audio.sfx("encounter");
      bui = new BattleUI(game);
      game.battleUI = bui;
      battle = new Battle({
        playerTeam: game.party,
        foeTeam: cfg.team,
        trainer: cfg.trainer || null,
        trainerClass: cfg.cls || "Entrenador",
        bag: game.bag,
        badgeCount: game.badges.length,
        levelCap: levelCapInfo(game.badges, !!game.flags.champion_win).cap,
        megaAllowed: game.megaAllowed,
        megaLine: cfg.megaLine || null,
        dexCaught: game.dexCaught.size,
        money: game.money,
        ui: bui
      });
      game.battle = battle;
      battle.notes = [];
      game.battleText = "";
    }
  });
  // Si una transición se pisó a otra y el combate no llegó a montarse, se sale
  // sin tocar nada: la pantalla no debe quedarse bloqueada.
  if (!battle) return false;
  let result = null;
  try {
    result = await battle.run();
  } catch (err) {
    console.error("Error en combate", err);
    result = { type: "error" };
    UI.toast("Error inesperado en el combate. Revisa la consola.");
  }
  // Desde aquí y hasta el final de las notas no se pregunta por los movimientos
  // pendientes: si no, la pregunta se abría entre dos avisos del final del
  // combate y quedaba debajo del siguiente.
  game.endBattleSeq = true;
  // Vuelta al mapa con el mismo fundido de las puertas, más corto: el combate
  // se desmonta a mitad y el mapa aparece ya con el equipo al día.
  await FX.play("fade", {
    close: 180,
    open: 220,
    onMid: () => {
      bui.clearMenus();
      bui.waiting = null;
      bui.destroy();
      game.battleUI = null;
      game.battle = null;
      UI.busy = false;
      game.mode = "world";
      UI.root.innerHTML = "";
      document.getElementById("hud")?.classList.remove("hidden");
    }
  });
  const win = result && (result.type === "win" || result.type === "captured");
  // Notas de experiencia. La del movimiento pendiente se pregunta en el acto:
  // el jugador elige justo después de leer «quiere aprender …», no al final de
  // todas las notas.
  if (battle.notes.length) {
    for (let i = 0; i < battle.notes.length; i++) {
      await UI.say([[null, battle.notes[i]]]);
      const pend = battle.notePending?.[i];
      if (pend) await atenderMovimiento(pend.poke, pend.moveKey);
    }
  }
  if (result?.type === "captured") {
    const caught = result.caught;
    caught.hp = Math.max(1, caught.hp);
    game.dexSeen.add(caught.species); game.dexCaught.add(caught.species);
    if (game.party.length < 6) game.party.push(caught);
    else { game.box.push(caught); await UI.say([[null, `Tu equipo está lleno: ${nameOf(caught)} se ha enviado al PC.`]]); }
    await avisoTope(caught);
    await checkEvolutions();
    autoSave();
  }
  if (win && cfg.trainer) {
    const prize = cfg.reward || 500;
    game.money += prize;
    await UI.say([[null, `Has ganado ${prize} ₽.`]]);
    // Los entrenadores de gimnasio guardan en `trainerBattle` cuando ya tienen
    // su bandera marcada; los líderes guardan en `gymMenu`.
  }
  if (result?.type === "lose") {
    const loss = Math.floor(game.money / 2);
    game.money -= loss;
    healParty();
    if (game.flags.center_visited) {
      await UI.say([[null, "Corres al Centro Pokémon más cercano…"]]);
      game.lastCenter = centerTownOf(game.lastCenter);
      enterMap(game.lastCenter, "south");
      const cDoor = Object.entries(DOOR_TYPES[game.lastCenter] || {}).find(([, t]) => t === "centro");
      if (cDoor) { const [cx, cy] = cDoor[0].split(","); enterMap(`int:${game.lastCenter}:centro:${cx}:${cy}`, "south"); }
    } else {
      // Todavía no has pisado ningún Centro: te recoge tu madre en casa. Es el
      // retorno de los primeros combates (la Ruta 1), como en Rojo Fuego.
      await UI.say([[null, "Vuelves a casa, al lado de tu madre…"]]);
      enterMap("pallet", "south");
      enterMap(HOME_MAP, "south");
      await UI.say([["Mamá", "¡Qué cara traes! Deja, que te curo a tus Pokémon."],
        ["Mamá", "Ya están como nuevos. ¡Descansa un poco antes de volver a salir!"]]);
    }
    UI.toast(`Has perdido ${loss} ₽.`);
  }
  if (win && !result?.type?.includes("captured")) await checkEvolutions();
  game.endBattleSeq = false;
  game.cooldown = performance.now() + 250;
  Audio.startMusic(game.world.map?.music || "town");
  return win;
}

// Aviso al recibir un Pokémon que ya está en el nivel máximo o por encima: no
// va a ganar experiencia en combate hasta que suba el tope, y así no se lleva
// la sorpresa en el siguiente combate.
async function avisoTope(poke) {
  const info = levelCapInfo(game.badges, !!game.flags.champion_win);
  if (poke.level < info.cap) return;
  const nivel = info.postgame
    ? `${nameOf(poke)} está en el nivel máximo absoluto (Nv. ${info.cap}): de ahí no se pasa.`
    : poke.level > info.cap
      ? `${nameOf(poke)} es Nv. ${poke.level}, por encima del nivel máximo de la partida (Nv. ${info.cap}).`
      : `${nameOf(poke)} está justo en el nivel máximo de la partida (Nv. ${info.cap}).`;
  const subir = info.postgame
    ? "Tras vencer al Campeón ya no hay tope de la aventura: solo el límite del juego."
    : info.isLeague
      ? "Con las ocho medallas el tope ya no sube: es el del Alto Mando y el Campeón."
      : `El tope sube al ganar la siguiente medalla (ahora manda ${info.leader}).`;
  await UI.say([
    [null, info.postgame ? nivel : `${nivel} No ganará experiencia en combate hasta que suba el tope.`],
    [null, subir]
  ]);
}

async function checkEvolutions() {
  for (const p of game.party) {
    const target = evolutionTarget(p);
    if (!target) continue;
    // Si ya dijo «Ahora no» en este nivel no se le vuelve a preguntar tras cada
    // combate: la pregunta se pospone hasta que suba otro nivel, como en los
    // originales (el valor guardado deja de coincidir con el nivel nuevo).
    if (p.noEvolveAt === p.level) continue;
    const sp = species(target);
    const yes = await UI.ask(`¿${nameOf(p)} está listo para evolucionar a ${sp.name}?`, [{ label: "¡Sí, evoluciona!" }, { label: "Ahora no" }]);
    if (yes !== 0) { p.noEvolveAt = p.level; continue; }
    p.noEvolveAt = null;
    const before = species(p.species).name;
    evolvePoke(p, target);
    game.dexSeen.add(target); game.dexCaught.add(target);
    Audio.sfx("levelup");
    await UI.say([[null, `¡${before} ha evolucionado en ${sp.name}!`]]);
  }
}

// Pesca: lanza la caña con agua delante. La caña decide qué tabla se usa y no
// se gasta nada; como mucho, no pica nada.
async function pescar() {
  const rod = bestRod();
  if (!rod) return;
  const enc = game.world.fishEncounter(rod);
  if (!enc) return UI.say([[null, "Aquí no pica nada."]]);
  await UI.say([[null, "¡Has lanzado la caña!"]]);
  if (Math.random() > 0.7) return UI.say([[null, "No pica nada. Prueba otra vez."]]);
  Audio.sfx("encounter");
  await UI.say([[null, "¡Algo muerde el anzuelo!"]]);
  await startBattle({ team: [enc.poke], wild: true, canRun: true });
}

async function wildBattle(map, kind = "grass") {
  const enc = kind === "surf" ? game.world.waterEncounter(map) : game.world.encounter(map);
  if (!enc) return;
  Audio.sfx("encounter");
  const win = await startBattle({ team: [enc.poke], wild: true, canRun: true });
  if (!win && game.party.every(isFainted)) return;
}

// Combate contra un miembro del Alto Mando en su propia sala. Al ganar se
// abre la puerta de la sala siguiente (ver LEAGUE_GATES en kanto.js).
async function leagueMemberBattle(npc) {
  const e = E4[npc.e4];
  if (!e) return;
  if (game.flags["e4_" + e.name]) {
    return UI.say([[e.name, "Ya has demostrado lo que vales. La puerta del siguiente está abierta."]]);
  }
  healParty();
  await UI.say([[e.cls + " " + e.name, `Bienvenido al Alto Mando. Soy ${e.name}, especialista de tipo ${D.meta.typeNames[e.type] || e.type}.`]]);
  const win = await startBattle({ trainer: e.name, cls: e.cls, team: buildTeam(e.team), reward: 3000, canRun: false, music: "league" });
  if (!win) return;
  game.flags["e4_" + e.name] = true;
  autoSave();
  Audio.sfx("badge");
  UI.toast(`${e.name} ha caído. La puerta se abre.`);
}

// Combate final: el Campeón, en la sala del Campeón del repositorio.
async function runLeague() {
  healParty();
  await UI.say([[CHAMPION.cls + " " + CHAMPION.name, CHAMPION.intro]]);
  const win = await startBattle({ trainer: CHAMPION.name, cls: CHAMPION.cls, team: buildTeam(CHAMPION.team), reward: 8000, canRun: false, music: "league", megaLine: CHAMPION.megaLine });
  if (!win) return;
  game.flags.champion_win = true;
  Audio.sfx("badge");
  // El equipo con el que se gana queda grabado en la placa del Salón de la
  // Fama (sala al norte de la del Campeón).
  game.hallOfFame = {
    name: game.name, at: Date.now(),
    team: game.party.map(p => ({ species: p.species, level: p.level, nick: p.nickname || null, shiny: !!p.shiny }))
  };
  // Se dice aquí mismo, no solo en el Carné: al vencer al Campeón el tope cae.
  const sinTope = levelCapInfo(game.badges, true).cap;
  await UI.say([
    [CHAMPION.name, CHAMPION.win],
    [null, "Vuestros nombres quedan grabados en el Salón de la Fama, al norte de esta sala."],
    [null, `Con la Liga en tus manos ya no hay tope de nivel: tu equipo puede llegar hasta el Nv. ${sinTope}.`]
  ]);
  game.flags.postgame = true;
  autoSave();
}

async function altarEncounter() {
  const zone = D.zones.santuario_esmeralda;
  const options = zone.legendaries.filter(l => !game.dexCaught.has(l.species)).slice(0, 6);
  if (!options.length) return UI.say([[null, "El altar duerme. Has conocido a todos sus invitados."]]);
  const list = options.map(l => ({ label: species(l.species).name, sub: `Nv. ${l.level} · ${species(l.species).types.map(t => D.meta.typeNames[t]).join("/")}` }));
  list.push({ label: "Retirarse" });
  const i = await UI.ask("¿A qué legendario desafías?", list);
  if (i < 0 || i >= options.length) return;
  const l = options[i];
  const poke = createPokemon(l.species, l.level, { original: false });
  Audio.startMusic("legendary");
  await UI.say([[null, `¡${species(l.species).name} desciende del altar!`]]);
  const win = await startBattle({ team: [poke], wild: true, canRun: true, music: "legendary" });
  if (win) game.flags["legend_" + l.species] = true;
}

// ---------------- Bucle ----------------
// Entrada muda: durante un guion el mundo sigue animando (pasos de `walk` y
// `npcWalk`) pero el jugador no acepta teclas ni cruza puertas por su cuenta.
const SIN_ENTRADA = { isDown: () => false, mute: true };

// Probabilidad de encuentro salvaje por paso en hierba alta. Antes era 0.14 y
// salían demasiado a menudo; con 0.07 un combate llega cada catorce pasos de
// media. En el agua, nadando, es algo más baja: el mar es un camino largo y no
// conviene cortarlo cada pocos pasos.
const WILD_STEP_RATE = 0.07;
const SURF_STEP_RATE = 0.05;

// Movimientos que se aprenden al subir de nivel con cuatro movimientos ya
// ocupados: `gainExp` los deja pendientes y aquí el jugador elige si cambia uno
// o si no aprende nada. Se atiende en cuanto se puede volver a andar, así sirve
// tanto al salir de un combate como al usar el Caramelo Raro.
let pendingLearn = false;
// Cerrada la pregunta con X, el movimiento sigue pendiente y se vuelve a
// preguntar al dar el siguiente paso, no en el acto.
let pendingWaitStep = false;

const quitarPendiente = (poke, moveKey) => {
  const i = (poke.pendingMoves || []).indexOf(moveKey);
  if (i >= 0) poke.pendingMoves.splice(i, 1);
};

// Pregunta por un movimiento pendiente: con hueco entra solo; con cuatro, el
// jugador elige cambiar uno o dejarlo. Se usa al final del combate (justo
// después de su nota) y en el mundo, al volver a poder andar.
async function atenderMovimiento(poke, moveKey) {
  const nombre = moveData(moveKey)?.name || moveKey;
  if (poke.moves.some(m => m.key === moveKey)) { quitarPendiente(poke, moveKey); return; }
  if (poke.moves.length < 4) {
    quitarPendiente(poke, moveKey);
    teachMove(poke, moveKey);
    UI.toast(`${nameOf(poke)} ha aprendido ${nombre}.`);
    return;
  }
  const r = await UI.elegirCambio(poke, moveKey);
  // Con X no se decide nada: el movimiento no se pierde y se pregunta otra vez
  // al dar el siguiente paso.
  if (r === "cancel") pendingWaitStep = true;
  else quitarPendiente(poke, moveKey);
}

function resolvePendingMoves() {
  if (pendingLearn || pendingWaitStep || game.mode !== "world" || UI.busy || UI.currentModal || game.scriptRunning || game.endBattleSeq || FX.active()) return;
  const poke = game.party.find(p => p.pendingMoves?.length);
  if (!poke) return;
  const moveKey = poke.pendingMoves[0];
  if (!moveKey) return;
  pendingLearn = true;
  atenderMovimiento(poke, moveKey).finally(() => { pendingLearn = false; });
}

function update(dt) {
  FX.update(dt);
  if (game.mode === "world") {
    game.playSeconds += dt / 1000;
    const jugable = !UI.busy && !game.scriptRunning && !FX.active();
    const res = game.world.update(dt, jugable ? Input : SIN_ENTRADA);
    if (jugable) {
      if (res?.warp) { doWarp(res.warp); }
      else if (res?.stepped) {
        // Un paso más: ya se puede volver a preguntar por el movimiento que
        // quedó pendiente tras cerrar la pregunta con X.
        pendingWaitStep = false;
        const w = game.world.finishStep();
        if (w?.warp) { doWarp(w.warp); }
        else {
          // Primera vez en una zona de buceo: se avisa de que se puede bajar.
          if (canDive() && game.world.diveSpotAt(game.world.player.x, game.world.player.y)) {
            const hint = "divehint_" + game.mapId;
            if (!game.flags[hint]) { game.flags[hint] = true; UI.toast("Agua profunda: pulsa C para bucear."); }
          }
          // Casilla de guion (`coord_events` del decomp): la escena se lanza al
          // terminar el paso y solo una vez. En la Ruta 24 así se dispara el
          // bloqueo del Puente Pepita.
          const tr = game.world.triggerAt(game.world.player.x, game.world.player.y);
          if (tr) {
            game.flags[tr.flag] = true;
            runScript(tr.script).catch(err => console.error("script", tr.script, err));
          } else {
            // Un entrenador que te ve se acerca antes de que puedas dar otro
            // paso, y antes de cualquier encuentro salvaje.
            const seen = game.world.spotter();
            if (seen) {
              spottedBy(seen).catch(err => console.error("avistamiento", err));
            } else {
              const tile = game.world.tileAt(game.world.player.x, game.world.player.y);
              // Encuentros a pie en la hierba alta y nadando en el agua. Cada uno
              // con su ritmo y su tabla: la del agua es la misma que la de la
              // pesca, así que el mar deja de ser camino vacío.
              const enHierba = tile === 1;
              const nadando = tile === 3 && !!game.world.surfingAt?.();
              if ((enHierba || nadando) && game.world.map.zone && !game.flags.no_encounters) {
                game.steps++;
                // El repelente gasta un paso en cada ocasión de encuentro y no
                // deja salir Pokémon salvajes mientras le queden pasos.
                if (game.repelSteps > 0) {
                  game.repelSteps--;
                  if (!game.repelSteps) UI.toast("El repelente ya no hace efecto.");
                } else if (Math.random() < (nadando ? SURF_STEP_RATE : WILD_STEP_RATE)) {
                  wildBattle(game.world.map, nadando ? "surf" : "grass");
                }
              }
            }
          }
        }
      }
    }
    if (!UI.busy && !game.scriptRunning) resolvePendingMoves();
    drawWorld();
  } else if (game.mode === "battle") {
    updateBattleFx(dt);
    drawBattle();
  }
  FX.draw(ctx, canvas.width, canvas.height);
  Input.endFrame();
}

let last = performance.now();
function loop(ts) {
  const dt = Math.min(60, ts - last);
  last = ts;
  update(dt);
  requestAnimationFrame(loop);
}

// Tick manual para pruebas automatizadas (el navegador puede pausar rAF en segundo plano).
window.__tick = (dt = 16, times = 1) => { for (let i = 0; i < times; i++) update(dt); };

function doWarp(w) {
  // Devuelve al jugador a la casilla de delante del warp cuando una puerta o un
  // sello le impiden cruzar (nunca a una casilla sólida).
  const retrocede = () => {
    const p = game.world.player;
    const d = { up: [0, 1], down: [0, -1], left: [1, 0], right: [-1, 0] }[w.dir];
    if (!d) return;
    const x = p.x + d[0], y = p.y + d[1];
    if (!game.world.blocked(x, y)) game.world.placePlayer(x, y);
  };
  if (w.require && !game.flags[w.require]) {
    UI.say([[null, w.requireText || "La puerta está cerrada."]]);
    return;
  }
  // Puertas que exigen medallas (la de la Liga, en la Meseta Añil): el guardia
  // no deja pasar y al jugador se le devuelve al escalón de delante.
  if (w.minBadges && game.badges.length < w.minBadges) {
    const faltan = w.minBadges - game.badges.length;
    UI.say([[null, w.minBadgesText ||
      `Guardia de la Liga: «Para cruzar necesitas las ${w.minBadges} medallas de Kanto.\nTe falta${faltan === 1 ? "" : "n"} ${faltan}».`]]);
    if (w.blockX != null && w.blockY != null) game.world.placePlayer(w.blockX, w.blockY);
    game.cooldown = performance.now() + 200;
    return;
  }
  if (w.gate) {
    const gym = GYMS[w.gate];
    if (gym && !game.badges.includes(gym.badge)) {
      UI.say([[null, `Un control de la Liga bloquea el paso.\nNecesitas la ${gym.badgeName} para continuar.`]]);
      retrocede();
      return;
    }
  }
  if ((w.to === "santuario" || w.to === "santuario_esmeralda") && !game.flags.postgame) {
    UI.say([[null, "Un sello de la Liga cierra el sendero.\nSolo tras vencer al Campeón podrás cruzarlo."]]);
    retrocede();
    return;
  }
  // Ascensor sin mapa propio: se elige planta y se va a la casilla del ascensor
  // de esa planta.
  if (w.elevator?.length) return elevatorMenu(w);
  // Todas las transiciones aterrizan en la celda declarada del mapa destino;
  // así no se reaparece en el centro de una ruta (que podía ser sólido).
  // Las placas del gimnasio de Azafrán llevan a otra placa del mismo mapa: ahí
  // se aterriza exactamente en la placa de destino (o al lado), sin buscar una
  // casilla "libre de warps" hasta ocho celdas más allá.
  const sameMap = w.to === game.world.map?.id;
  const spawn = w.tx != null && w.ty != null ? { x: w.tx, y: w.ty, exact: sameMap } : null;
  // De dónde se entra a la cueva: la Cuerda Huida devuelve ahí.
  const from = { kind: game.world.map?.kind, id: game.world.map?.id, x: game.world.player.x, y: game.world.player.y };
  const go = () => {
    enterMap(w.to, w.dir === "up" ? "south" : "north", spawn, w.dir);
    const now = game.world.map;
    if (now?.kind === "cave" && from.kind !== "cave") game.caveReturn = { map: from.id, x: from.x, y: from.y };
    else if (now?.kind !== "cave") game.caveReturn = null;
    // Las puertas cortan la marcha: el jugador aparece en la casilla de la
    // fachada (o del felpudo) y no sigue andando por la dirección que llevaba
    // pulsada. Los enlaces de ruta no se tocan: ahí el paso puede seguir.
    if (w.door) game.world.warpLock = true;
  };
  // Puertas, escaleras y placas funden a negro y vuelven con el mapa nuevo ya
  // cargado; el cruce del borde de una ruta va sin fundido para que el paso
  // siga siendo continuo.
  if (w.door) FX.play("fade", { close: 130, open: 190, onMid: go });
  else go();
}

// ---------------- Casino ----------------
// Fichas y tragamonedas: el decomp vende 50 fichas por 1.000₽ y 500 por 10.000₽
// (con el MONEDERO lleno a las 9.999), y sus menús están en `frCoins`. El giro
// es propio del juego: tres fichas por tirada y premios de 300 (tres sietes),
// 100 (tres iguales), 18 (dos sietes) o 8 (pareja).
const MAX_COINS = 9999;
const COIN_PACKS = [
  { coins: 50, price: 1000, label: "50 FICHAS — 1.000₽" },
  { coins: 500, price: 10000, label: "500 FICHAS — 10.000₽" }
];
const SLOT_SYMBOLS = ["7", "BAR", "CEREZA", "CAMPANA", "UVA", "ESTRELLA"];
const coinLine = (pages, fallback) => frLine((pages?.[0] || fallback));

async function coinsClerk(npc) {
  const t = game.world.map.tiled?.frCoins || {};
  if (t.welcome?.length) await UI.say([[npc.name, frLine(t.welcome[0])], [npc.name, frLine(t.welcome[1] || "")]].filter(p => p[1]));
  const i = await UI.ask(`Tienes ${game.money}₽ y ${game.coins} FICHAS.\n¿Cuántas quieres?`,
    [...COIN_PACKS.map(p => ({ label: p.label })), { label: "Ahora no" }]);
  const pack = COIN_PACKS[i];
  if (!pack) return;
  if (game.coins + pack.coins > MAX_COINS) {
    return UI.say([[null, coinLine(t.full, "¡Vaya!\nTu MONEDERO está lleno.")]]);
  }
  if (game.money < pack.price) {
    return UI.say([[null, coinLine(t.poor, "No te llega el dinero.")]]);
  }
  game.money -= pack.price;
  game.coins += pack.coins;
  Audio.sfx("select");
  autoSave();
  return UI.say([[null, coinLine(t.here, "Gracias.\n¡Aquí tienes tus FICHAS!")],
    [null, `Ahora tienes ${game.coins} FICHAS.`]]);
}

async function gamblerCoins(npc) {
  const t = game.world.map.tiled?.frCoins || {};
  if (game.flags.fichas_pescador) {
    const line = coinLine(t.winsComeAndGo, npc.lines?.[0] || "Las rachas van y vienen.");
    return UI.say([[npc.name, line]]);
  }
  if (game.coins + 10 > MAX_COINS) {
    return UI.say([[null, coinLine(t.coins10Full, "¡No te hacen falta mis FICHAS!")]]);
  }
  game.coins += 10;
  game.flags.fichas_pescador = true;
  Audio.sfx("select");
  autoSave();
  return UI.say([[null, coinLine(t.coins10, "{PLAYER} ha recibido 10 FICHAS del hombre.")]]);
}

async function slotMachine(npc) {
  const pregunta = `${frLine(npc.pages?.[0] || npc.text || "Una tragaperras.")}\nTienes ${game.coins} FICHAS.`;
  const i = await UI.ask(pregunta, [{ label: "Jugar (3 FICHAS)" }, { label: "Ahora no" }]);
  if (i !== 0) return;
  if (game.coins < 3) {
    return UI.say([[null, `Te faltan FICHAS.\nHacen falta 3 para jugar y tienes ${game.coins}.`]]);
  }
  game.coins -= 3;
  const reels = [0, 1, 2].map(() => SLOT_SYMBOLS[Math.floor(Math.random() * SLOT_SYMBOLS.length)]);
  const sietes = reels.filter(r => r === "7").length;
  const triple = reels.every(r => r === reels[0]);
  const pareja = !triple && (reels[0] === reels[1] || reels[1] === reels[2] || reels[0] === reels[2]);
  const premio = triple && sietes === 3 ? 300 : triple ? 100 : sietes === 2 ? 18 : pareja ? 8 : 0;
  game.coins = Math.min(MAX_COINS, game.coins + premio);
  Audio.sfx(premio ? "select" : "click");
  autoSave();
  await UI.say([[null, `La máquina gira…\n${reels.join("  ·  ")}`]]);
  return UI.say([[null, premio ? `¡Has ganado ${premio} FICHAS!` : "No has ganado nada."],
    [null, `Te quedan ${game.coins} FICHAS.`]]);
}

// Selector de planta del ascensor del centro comercial (en Rojo Fuego el menú
// está dentro de la cabina; aquí se abre al pisar el botón). Cada planta lleva
// el texto que le da el decomp ("2P: MERCADO DEL ENTRENADOR"); las de Silph,
// que en el original son solo el número, se quedan con su planta.
async function elevatorMenu(w) {
  const floors = w.elevator || [];
  if (!floors.length) return;
  const i = await UI.ask("¿A qué planta quieres ir?", floors.map(f => ({ label: f.desc || `Planta ${f.label}` })));
  if (i < 0 || i >= floors.length) return;
  const f = floors[i];
  Audio.sfx("select");
  enterMap(f.to, "south", { x: f.tx, y: f.ty }, "up");
}

function updateBattleFx(dt) {
  const b = game.battle;
  if (!b) return;
  // La captura dura más que un golpe: su efecto se queda hasta que el combate
  // lo quita (bola cerrada o abierta). El resto se borra a los 900 ms.
  if (b.fx) { b.fx.t += dt; if (b.fx.kind !== "ball" && b.fx.t > 900) b.fx = null; }
  if (!b._hpShown) b._hpShown = { p: b.p.hp, f: b.f.hp };
  for (const side of ["p", "f"]) {
    const poke = side === "p" ? b.p : b.f;
    const target = Math.max(0, poke.hp);
    b._hpShown[side] += (target - b._hpShown[side]) * Math.min(1, dt / 120);
    if (Math.abs(target - b._hpShown[side]) < 0.5) b._hpShown[side] = target;
  }
}

// ---------------- Dibujo ----------------
function drawWorld() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!game.world.map) return;
  game.world.draw(ctx, canvas.width, canvas.height, performance.now());
  if (game.world.map.kind === "route" && game.world.map.zone) drawEncounterHint();
}
function drawEncounterHint() {
  ctx.save();
  ctx.globalAlpha = 0.7 + Math.sin(performance.now() / 700) * 0.2;
  ctx.fillStyle = "#0a1510cc";
  ctx.fillRect(canvas.width - 132, 8, 124, 22);
  ctx.fillStyle = "#9fe8b8";
  ctx.font = "bold 10px ui-sans-serif, system-ui";
  ctx.textAlign = "right";
  ctx.fillText("Hierba alta · Pokémon salvajes", canvas.width - 14, 23);
  ctx.textAlign = "left";
  ctx.restore();
}

function wrap(ctx, text, maxW) {
  const lines = [];
  for (const para of String(text).split("\n")) {
    let line = "";
    for (const word of para.split(" ")) {
      if (ctx.measureText(line + word).width > maxW && line) { lines.push(line.trim()); line = word + " "; }
      else line += word + " ";
    }
    lines.push(line.trim());
  }
  return lines;
}

function drawBattle() {
  const b = game.battle;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!b) return;
  const W = canvas.width, H = canvas.height;
  // Fondo. Si el del repo ya está compuesto, es el campo de 240x112 del GBA al
  // doble, pegado arriba; la caja de texto empieza justo donde acaba (224 px).
  // La plataforma del rival cambia con su tipo: los acuáticos nadan y los
  // voladores flotan (ver paintPlatform en battle-bg.js). El agua manda sobre el
  // vuelo: Gyarados, que es agua/volador, tiene que nadar, no levitar.
  const foeTypes = b.typesOf(b.f);
  const deco = foeTypes.includes("water") ? "water" : foeTypes.includes("flying") ? "flying" : null;
  const bg = battleBg(game.battleTerrain || "grass", deco);
  if (bg.ready) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(bg.canvas, 0, 0, W, 224);
    ctx.imageSmoothingEnabled = true;
  } else {
    const sky = ctx.createLinearGradient(0, 0, 0, 210);
    sky.addColorStop(0, "#123a2c");
    sky.addColorStop(0.55, "#1e5d43");
    sky.addColorStop(1, "#2b7a55");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, 214);
    ctx.fillStyle = "#1b4d39";
    ctx.beginPath(); ctx.ellipse(90, 190, 180, 90, 0, 0, 7); ctx.fill();
    ctx.fillStyle = "#205a42";
    ctx.beginPath(); ctx.ellipse(420, 180, 200, 100, 0, 0, 7); ctx.fill();
    ctx.fillStyle = "#2e6b47";
    ctx.fillRect(0, 190, W, H - 190);
    ctx.fillStyle = "#357a51";
    ctx.fillRect(0, 196, W, H - 196);
    ctx.fillStyle = "#3e8b5c";
    ctx.beginPath(); ctx.ellipse(352, 170, 92, 22, 0, 0, 7); ctx.fill();
    ctx.fillStyle = "#4a9c68";
    ctx.beginPath(); ctx.ellipse(352, 166, 82, 17, 0, 0, 7); ctx.fill();
    ctx.fillStyle = "#3e8b5c";
    ctx.beginPath(); ctx.ellipse(154, 252, 108, 26, 0, 0, 7); ctx.fill();
    ctx.fillStyle = "#4a9c68";
    ctx.beginPath(); ctx.ellipse(154, 247, 96, 20, 0, 0, 7); ctx.fill();
  }

  const shake = b.fx && b.fx.kind === "hit" && b.fx.t < 260 ? Math.sin(b.fx.t / 18) * 4 : 0;
  ctx.save();
  ctx.translate(shake, 0);
  // El rival no se coloca por el centro de la caja del sprite sino por los
  // pies: cada PNG trae distinto aire abajo, así que se busca su última fila
  // opaca y se apoya en FOE_FEET_Y. Así todos los rivales quedan a la misma
  // altura sobre la plataforma (Pidgeot, Rattata o Gyarados). La losa del
  // fondo no se mueve (FOE_PLATFORM en battle-bg.js), así que el charco y la
  // sombra de vuelo siguen donde estaban.
  // Con la bola cerrándose, el rival ya no está en la arena.
  const absorbed = b.fx?.kind === "ball" && b.fx.t >= 600;
  if (!absorbed) {
    drawMonSprite(b, "f", 352, 124, 112, false, FOE_FEET_Y);
    drawShinySparkles(b, "f", 352, 124, 112);
  }
  drawMonSprite(b, "p", 154, 214, 128, true);
  drawShinySparkles(b, "p", 154, 214, 128);
  ctx.restore();

  // Destello de megaevolución.
  if (b.fx?.kind === "mega" && b.fx.t < 1500) {
    const a = Math.max(0, 1 - b.fx.t / 1500);
    const g = ctx.createRadialGradient(W / 2, 150, 10, W / 2, 150, 260);
    g.addColorStop(0, `rgba(255,246,200,${0.85 * a})`);
    g.addColorStop(0.5, `rgba(143,240,184,${0.35 * a})`);
    g.addColorStop(1, "rgba(143,240,184,0)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }

  drawHpBox(b, "f");
  drawHpBox(b, "p");
  if (b.fx?.kind === "ball") drawCaptureBall(b);
  drawTeamPips(b);
  drawBattleText(b);
}

// Icono del indicador de equipo: el mismo sprite de Poké Ball del inventario
// (`assets/items/pokeball.png`, 24x24). Se dibuja a su tamaño natural, sin
// escalar, para que los píxeles salgan exactos.
const BALL_ICON = "assets/items/pokeball.png";
const BALL_R = 6;           // medio lado del sprite: la bola ocupa 12 px
const BALL_GAP = 15;        // casilla de cada bola en la fila, pegadas

// Silueta negra de la bola, al tamaño pedido. Se pinta en un lienzo aparte para
// que el relleno negro no toque el resto del combate, y se guarda: el sprite no
// cambia de forma.
const blackBalls = new Map();
function blackBall(r) {
  if (blackBalls.has(r)) return blackBalls.get(r);
  const rec = getImage(BALL_ICON);
  if (!rec.ok) return null;
  const c = document.createElement("canvas");
  c.width = c.height = r * 2;
  const g = c.getContext("2d");
  g.imageSmoothingEnabled = false;
  g.drawImage(rec.img, 0, 0, r * 2, r * 2);
  g.globalCompositeOperation = "source-atop";
  g.fillStyle = "#0d1510";
  g.fillRect(0, 0, r * 2, r * 2);
  blackBalls.set(r, c);
  return c;
}

// Una Poké Ball del indicador. La del Pokémon debilitado va entera en negro, así
// que se distingue de un vistazo. Si el PNG todavía no ha cargado se dibuja un
// círculo del color del bando para que la fila nunca quede vacía.
function drawBallIcon(cx, cy, r, { faint = false, color = "#e2694f" } = {}) {
  const rec = getImage(BALL_ICON);
  ctx.save();
  const negra = faint ? blackBall(r) : null;
  if (negra) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(negra, Math.round(cx - r), Math.round(cy - r));
  } else if (rec.ok) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(rec.img, Math.round(cx - r), Math.round(cy - r), r * 2, r * 2);
  } else {
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7);
    ctx.fillStyle = faint ? "#0d1510" : color;
    ctx.fill();
  }
  ctx.restore();
}

// Bolas del equipo: una por Pokémon del rival y una por cada uno tuyo. Solo en
// combates contra entrenadores (en uno salvaje el rival siempre es uno). La del
// debilitado va en negro y la que está en el campo lleva un aro amarillo. No se
// escribe ningún número: las bolas ya dicen cuántos quedan.
function drawTeamPips(b) {
  if (!b?.trainer) return;
  const fila = (team, actual, x, y, color) => {
    const total = Math.min(6, team.length);
    ctx.save();
    for (let i = 0; i < total; i++) {
      drawBallIcon(x + i * BALL_GAP, y, BALL_R, { faint: isFainted(team[i]), color });
    }
    // El aro de la que está en el campo va por dentro del borde de la bola, para
    // que no se salga de la fila: la de arriba tiene la caja de PS justo encima
    // y la de abajo, la caja de diálogo justo debajo.
    if (actual >= 0 && actual < total) {
      ctx.beginPath(); ctx.arc(x + actual * BALL_GAP, y, BALL_R - 1.5, 0, 7);
      ctx.strokeStyle = "#f7e58a";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.restore();
  };
  fila(b.foeTeam, b.foeIndex, 22, 84, "#e2694f");
  fila(b.playerTeam, b.playerIndex, 286, 212, "#4fbf7a");
}

// Línea de apoyo del rival: la fila del lienzo en la que acaban sus pies. Va
// justo encima del panel de PS del jugador (empieza en y=148) para que las
// patas no queden tapadas, y por debajo del borde superior del campo.
const FOE_FEET_Y = 146;

// Fila opaca más baja de un sprite, como fracción de su alto (0..1). Se mide
// una vez por imagen leyendo el canal alfa de un lienzo auxiliar; mientras el
// PNG no ha cargado se usa 1 (el borde inferior de la caja).
const feetCache = new Map();
function spriteFeet(path) {
  if (feetCache.has(path)) return feetCache.get(path);
  const rec = getImage(path);
  const frac = rec.ok ? measureFeet(rec.img) : 1;
  // Mientras el PNG no ha cargado no se guarda: se mide en cuanto esté listo.
  if (rec.ok) feetCache.set(path, frac);
  return frac;
}

function measureFeet(img) {
  let frac = 1;
  {
    const cv = document.createElement("canvas");
    cv.width = img.width; cv.height = img.height;
    const c = cv.getContext("2d");
    c.drawImage(img, 0, 0);
    const data = c.getImageData(0, 0, cv.width, cv.height).data;
    for (let y = cv.height - 1; y >= 0 && frac === 1; y--) {
      for (let x = 0; x < cv.width; x++) {
        if (data[(y * cv.width + x) * 4 + 3] > 8) { frac = (y + 1) / cv.height; break; }
      }
    }
  }
  return frac;
}

// `feetY`, si se pasa, es la fila del lienzo donde deben acabar los pies: el
// sprite se sube o se baja lo que haga falta según su última fila opaca.
function drawMonSprite(b, side, cx, cy, size, flip = false, feetY = null) {
  const poke = side === "p" ? b.p : b.f;
  const path = spriteFor(poke);
  const cached = getImage(path);
  // Durante la captura el rival se desvanece dentro de la bola.
  const absorb = b.fx?.kind === "ball" && b.fx.target === side && b.fx.t > 380
    ? Math.max(0, Math.min(1, (b.fx.t - 380) / 200)) : 0;
  const fade = (b.fx?.kind === "hit" && b.fx.target === side && b.fx.t < 200 ? 0.5 : 1) * (1 - absorb);
  if (fade <= 0.01) return;
  const top = feetY == null ? cy - size / 2 : feetY - size * spriteFeet(path);
  ctx.save();
  ctx.globalAlpha = fade;
  if (flip) { ctx.translate(cx, cy); ctx.scale(-1, 1); ctx.translate(-cx, -cy); }
  if (cached.ok) ctx.drawImage(cached.img, cx - size / 2, top, size, size);
  else {
    ctx.fillStyle = "rgba(20,50,35,.8)";
    ctx.beginPath(); ctx.arc(cx, cy, size * 0.36, 0, 7); ctx.fill();
    ctx.fillStyle = "#d9f2e3"; ctx.font = "bold 11px ui-monospace"; ctx.textAlign = "center";
    ctx.fillText(nameOf(poke).slice(0, 12), cx, cy);
    ctx.textAlign = "left";
  }
  ctx.restore();
}

// Destellos dorados alrededor de un Pokémon shiny en el campo de batalla.
function drawShinySparkles(b, side, cx, cy, size) {
  const poke = side === "p" ? b.p : b.f;
  if (!poke?.shiny) return;
  const t = performance.now() / 1000;
  ctx.save();
  ctx.strokeStyle = "#fff3a8";
  ctx.lineCap = "round";
  for (let i = 0; i < 3; i++) {
    const ph = t * 1.7 + i * 2.3;
    const a = Math.sin(ph);
    if (a < 0.2) continue;
    const sx = cx + Math.cos(ph * 0.9 + i * 2.6) * size * 0.34;
    const sy = cy - size * 0.05 + Math.sin(ph * 1.2 + i * 1.7) * size * 0.3;
    const r = 1.8 + a * 2.8;
    ctx.globalAlpha = Math.min(1, a * 1.1);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(sx - r, sy); ctx.lineTo(sx + r, sy);
    ctx.moveTo(sx, sy - r); ctx.lineTo(sx, sy + r);
    ctx.moveTo(sx - r * 0.45, sy - r * 0.45); ctx.lineTo(sx + r * 0.45, sy + r * 0.45);
    ctx.moveTo(sx - r * 0.45, sy + r * 0.45); ctx.lineTo(sx + r * 0.45, sy - r * 0.45);
    ctx.stroke();
  }
  ctx.restore();
}

const imgCache = new Map();
function getImage(path) {
  if (!imgCache.has(path)) {
    const img = new Image();
    const rec = { img, ok: false };
    img.onload = () => { rec.ok = true; };
    img.src = path;
    imgCache.set(path, rec);
  }
  return imgCache.get(path);
}

function hpColor(pct) { return pct > 50 ? "#3fbf72" : pct > 22 ? "#f7d060" : "#e04b4b"; }

// Captura: la Poké Ball sale del lado del jugador, vuela en arco hasta el
// rival, se lo traga, cae al suelo y tiembla una vez por intento. Si sale bien
// se queda cerrada con destellos; si falla, se abre y el rival vuelve.
const CAP_FLY = 420, CAP_ABSORB = 200, CAP_FALL = 180;
function drawCaptureBall(b) {
  const fx = b.fx, t = fx.t;
  const x0 = 154, y0 = 214, x1 = 352, y1 = 96, ySuelo = 140;
  let x = x1, y = ySuelo;
  if (t < CAP_FLY) {
    const k = t / CAP_FLY;
    x = x0 + (x1 - x0) * k;
    y = y0 + (y1 - y0) * k - Math.sin(k * Math.PI) * 90;
  } else if (t < CAP_FLY + CAP_ABSORB) {
    y = y1;
  } else {
    const k = Math.min(1, (t - CAP_FLY - CAP_ABSORB) / CAP_FALL);
    y = y1 + (ySuelo - y1) * k;
  }
  // Temblor: cada intento es un vaivén que se apaga solo.
  let ang = 0;
  for (const s of fx.shakes || []) {
    const d = t - s;
    if (d < 0 || d > 900) continue;
    ang += Math.sin(d / 900 * Math.PI * 4) * 0.45 * (1 - d / 900);
  }
  const R = 13;
  // Sombra en el suelo cuando ya está abajo.
  if (t > CAP_FLY + CAP_ABSORB) {
    ctx.save();
    ctx.fillStyle = "rgba(8,18,13,.35)";
    ctx.beginPath(); ctx.ellipse(x1, ySuelo + 10, 13, 4, 0, 0, 7); ctx.fill();
    ctx.restore();
  }
  ctx.save();
  ctx.translate(x, y);
  if (ang) ctx.rotate(ang);
  const rec = getImage("assets/items/pokeball.png");
  if (rec.ok) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(rec.img, -R, -R, R * 2, R * 2);
  } else {
    ctx.beginPath(); ctx.arc(0, 0, R, Math.PI, 0); ctx.fillStyle = "#e2694f"; ctx.fill();
    ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI); ctx.fillStyle = "#f4f6f2"; ctx.fill();
    ctx.fillStyle = "#1a1f1c"; ctx.fillRect(-R, -2, R * 2, 4);
    ctx.beginPath(); ctx.arc(0, 0, 4, 0, 7); ctx.fillStyle = "#f4f6f2"; ctx.fill();
  }
  if (fx.open) {
    // Abierta: una raja clara en mitad y el destello de la salida.
    ctx.fillStyle = "rgba(255,255,255,.85)";
    ctx.fillRect(-R, -1, R * 2, 2);
  }
  ctx.restore();
  // Destello al tragarse al rival.
  const mid = CAP_FLY + 60;
  if (t > CAP_FLY - 40 && t < CAP_FLY + CAP_ABSORB + 40) {
    const k = Math.max(0, 1 - Math.abs(t - mid) / 180);
    ctx.save();
    ctx.fillStyle = `rgba(255,255,255,${0.75 * k})`;
    ctx.beginPath(); ctx.arc(x1, y1, 12 + 26 * (1 - k), 0, 7); ctx.fill();
    ctx.restore();
  }
  // Destellos de captura: tres chispas que suben y se apagan.
  if (fx.caught) {
    const d = Math.max(0, t - (CAP_FLY + CAP_ABSORB + CAP_FALL));
    const k = Math.max(0, 1 - d / 900);
    ctx.save();
    ctx.strokeStyle = `rgba(255,246,200,${k})`;
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const a = -Math.PI / 2 + (i - 1) * 0.7;
      const r = 16 + 14 * (d / 900);
      const sx = x1 + Math.cos(a) * r, sy = ySuelo - 4 + Math.sin(a) * r;
      ctx.beginPath(); ctx.moveTo(sx - 3, sy); ctx.lineTo(sx + 3, sy);
      ctx.moveTo(sx, sy - 3); ctx.lineTo(sx, sy + 3); ctx.stroke();
    }
    ctx.restore();
  }
}

function drawHpBox(b, side) {
  const poke = side === "p" ? b.p : b.f;
  const max = maxHpOf(poke, poke.battleMega ? megaForm(poke.battleMega) : null);
  const shown = b._hpShown ? b._hpShown[side] : poke.hp;
  const pct = Math.max(0, Math.min(100, shown / max * 100));
  const w = 186, hgt = 52;
  const x = side === "p" ? 278 : 14, y = side === "p" ? 148 : 18;
  ctx.save();
  ctx.fillStyle = "rgba(8,18,13,.88)";
  ctx.strokeStyle = "#3b6a51"; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, hgt, 8);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#dff2e6";
  ctx.font = "bold 12px ui-monospace, monospace";
  // Con la mega activa el panel enseña el nombre de la forma mega.
  const monName = poke.battleMega ? (megaForm(poke.battleMega)?.name || nameOf(poke)) : nameOf(poke);
  ctx.fillText(monName.slice(0, 16), x + 10, y + 18);
  ctx.font = "bold 10px ui-monospace, monospace";
  ctx.fillStyle = "#9ab3a4";
  ctx.fillText("Nv." + poke.level, x + w - 42, y + 18);
  ctx.fillStyle = "#0b1712";
  ctx.fillRect(x + 10, y + 26, w - 20, 10);
  ctx.fillStyle = hpColor(pct);
  ctx.fillRect(x + 11, y + 27, (w - 22) * pct / 100, 8);
  // El estado y el MEGA van en etiquetas propias a la izquierda y los PS a la
  // derecha: antes el estado y los números compartían la línea de abajo y se
  // pisaban.
  const names = { par: "PAR", slp: "DOR", frz: "CON", brn: "QUE", psn: "ENV", tox: "TOX" };
  let tagX = x + 10;
  const tag = (texto, color) => {
    ctx.font = "bold 9px ui-monospace, monospace";
    const ancho = ctx.measureText(texto).width + 8;
    ctx.fillStyle = "rgba(10,22,16,.92)";
    ctx.beginPath(); ctx.roundRect(tagX, y + 38, ancho, 12, 3); ctx.fill();
    ctx.fillStyle = color;
    ctx.fillText(texto, tagX + 4, y + 47);
    tagX += ancho + 4;
  };
  const st = b.st(poke);
  if (poke.status) tag(names[poke.status] || poke.status.toUpperCase(), "#f7d060");
  if (st.vol.confusion > 0) tag("CONF", "#ffb86b");
  if (st.vol.recharge) tag("REC", "#8bdcff");
  if (poke.battleMega) tag("MEGA", "#bc8cff");
  if (poke.shiny) tag("✦ SHINY", "#f7e58a");
  ctx.fillStyle = "#dff2e6";
  ctx.font = "bold 9px ui-monospace, monospace";
  ctx.textAlign = "right";
  ctx.fillText(`${Math.round(shown)}/${max}`, x + w - 10, y + 47);
  ctx.textAlign = "left";
  ctx.restore();
}

function drawBattleText(b) {
  const text = game.battleText || "";
  const menuOpen = UI.root.querySelector(".battleMenu,.menuWrap");
  // Mientras el mensaje se está escribiendo no se anuncia el avance.
  const typing = !!game.battleUI?.typing;
  // La caja arranca justo donde acaba el campo (224 px): así no queda costura.
  const y = 224;
  ctx.save();
  ctx.fillStyle = "rgba(8,18,13,.94)";
  ctx.strokeStyle = "#3b6a51"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(10, y, 460, 94, 10); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#e8f4ec";
  ctx.font = "13px ui-sans-serif, system-ui";
  const lines = wrap(ctx, text, 428).slice(0, 3);
  lines.forEach((l, i) => ctx.fillText(l, 22, y + 24 + i * 19));
  if (!menuOpen && !typing) {
    ctx.fillStyle = "#f7d060";
    ctx.font = "bold 10px ui-monospace";
    ctx.textAlign = "right";
    ctx.fillText("Enter/C / clic ▶", 458, y + 66);
    ctx.textAlign = "left";
  }
  ctx.restore();
}

// Polyfill de roundRect para navegadores antiguos.
if (!CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
    const rad = typeof r === "number" ? r : 6;
    this.beginPath();
    this.moveTo(x + rad, y);
    this.arcTo(x + w, y, x + w, y + h, rad);
    this.arcTo(x + w, y + h, x, y + h, rad);
    this.arcTo(x, y + h, x, y, rad);
    this.arcTo(x, y, x + w, y, rad);
    this.closePath();
    return this;
  };
}

window.__game = game;
// Ayuda de depuración, como __game/__battle: la velocidad de texto vive en el
// motor de interfaz (Pausa → Texto).
window.__ui = UI;
window.__debugWild = () => wildBattle(game.world.map);
window.__warp = id => enterMap(id, "south");
window.__battle = cfg => startBattle(cfg);
window.__fx = FX;
window.__team = buildTeam;
window.__mon = createPokemon;
init();
