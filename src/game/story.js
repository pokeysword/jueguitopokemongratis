// Datos de la aventura: mapas, gimnasios, entrenadores, Alto Mando y guion.
import { createPokemon } from "./pokemon.js";

// Kanto real: los 22 mapas del repositorio más rutas/cuevas/Liga propios.
// Las conexiones viven en src/game/kanto-links.js.
export const MAPS = [
  // Paleta no tiene Centro Pokémon en Rojo Fuego: aquí tampoco hay enfermera.
  { id: "pallet", name: "Pueblo Paleta", kind: "town" },
  { id: "route1", name: "Ruta 1", kind: "route", zone: "ruta1" },
  { id: "viridian", name: "Ciudad Verde", kind: "town", nurse: true },
  { id: "route2", name: "Ruta 2", kind: "route", zone: "bosque_verdoso" },
  { id: "pewter", name: "Ciudad Plateada", kind: "town", nurse: true, gym: "pewter" },
  { id: "route3", name: "Ruta 3", kind: "route", zone: "cueva_gris" },
  { id: "route4", name: "Ruta 4", kind: "route", zone: "cueva_gris" },
  { id: "cerulean", name: "Ciudad Celeste", kind: "town", nurse: true, gym: "cerulean" },
  // Rutas del decomp al norte de la ciudad (Puente Pepita y cabo de Bill).
  { id: "route24", name: "Ruta 24", kind: "route", zone: "ruta1" },
  { id: "route25", name: "Ruta 25", kind: "route", zone: "ruta1" },
  { id: "route5", name: "Ruta 5", kind: "route", zone: "ruta_costa" },
  { id: "vermilion", name: "Ciudad Carmín", kind: "town", nurse: true, gym: "vermilion" },
  { id: "route6", name: "Ruta 6", kind: "route", zone: "ruta_costa" },
  { id: "saffron", name: "Ciudad Azafrán", kind: "town", nurse: true, gym: "saffron" },
  { id: "route7", name: "Ruta 7", kind: "route", zone: "ciudad_azulona" },
  { id: "celadon", name: "Ciudad Azulona", kind: "town", nurse: true, gym: "celadon" },
  { id: "route8", name: "Ruta 8", kind: "route", zone: "ruta_sombra" },
  { id: "lavender", name: "Pueblo Lavanda", kind: "town", nurse: true },
  { id: "route9", name: "Ruta 9", kind: "route", zone: "ruta_ceniza" },
  { id: "route10", name: "Ruta 10", kind: "route", zone: "central_electrica" },
  { id: "route11", name: "Ruta 11", kind: "route", zone: "ruta_mar" },
  { id: "route12", name: "Ruta 12", kind: "route", zone: "ruta_mar" },
  { id: "fuchsia", name: "Ciudad Fucsia", kind: "town", nurse: true, gym: "fuchsia" },
  { id: "route21n", name: "Ruta 21 (norte)", kind: "route", zone: "ruta_mar" },
  { id: "route21s", name: "Ruta 21 (sur)", kind: "route", zone: "ruta_mar" },
  { id: "cinnabar", name: "Isla Canela", kind: "town", nurse: true, gym: "cinnabar" },
  { id: "route22", name: "Ruta 22", kind: "route", zone: "ruta_anil" },
  { id: "route23", name: "Ruta 23", kind: "route", zone: "ruta_anil" },
  { id: "indigo", name: "Meseta Añil", kind: "town", league: true },
  { id: "mtmoon", name: "Monte Luna", kind: "cave", zone: "cueva_gris" },
  { id: "rocktunnel", name: "Túnel Roca", kind: "cave", zone: "central_electrica" },
  { id: "santuario", name: "Santuario Esmeralda", kind: "sanctuary", zone: "santuario_esmeralda" }
];
export const MAP_BY_ID = Object.fromEntries(MAPS.map(m => [m.id, m]));
export const MAP_INDEX = Object.fromEntries(MAPS.map((m, i) => [m.id, i]));

// Líderes canónicos de Kanto, en el orden que permite la geografía importada.
export const GYMS = {
  pewter: { leader: "Brock", cls: "Líder de Gimnasio", type: "rock", badge: "roca", badgeName: "Medalla Roca", town: "pewter", reward: "piedra-dura",
    team: [[74, 12], [95, 14]], intro: "¡Así que eres el nuevo reto! La montaña no perdona a los impacientes.", win: "¡Tu constancia ha movido la roca! Toma la Medalla Roca." },
  cerulean: { leader: "Misty", cls: "Líder de Gimnasio", type: "water", badge: "cascada", badgeName: "Medalla Cascada", town: "cerulean", reward: "agua-mistica",
    team: [[120, 18], [121, 21]], intro: "Mi equipo fluye como el río: no intentes detenerlo.", win: "Has sabido nadar contracorriente. Toma la Medalla Cascada." },
  vermilion: { leader: "Teniente Surge", cls: "Líder de Gimnasio", type: "electric", badge: "trueno", badgeName: "Medalla Trueno", town: "vermilion", reward: "iman",
    team: [[100, 21], [25, 24]], intro: "¡Chispas! ¿Has venido a que te dé una descarga?", win: "¡Impresionante! Te has conectado a la victoria." },
  celadon: { leader: "Erika", cls: "Líder de Gimnasio", type: "grass", badge: "hoja", badgeName: "Medalla Hoja", town: "celadon", reward: "semilla-milagro",
    team: [[70, 24], [114, 29]], intro: "Todo jardín necesita paciencia. ¿La tienes tú?", win: "¡Qué floración tan bonita! La Medalla Hoja es tuya." },
  fuchsia: { leader: "Koga", cls: "Líder de Gimnasio", type: "poison", badge: "alma", badgeName: "Medalla Alma", town: "fuchsia", reward: "punta-veneno",
    team: [[109, 37], [89, 39], [110, 43]], intro: "El veneno enseña a los débiles que nada es eterno.", win: "Has resistido el veneno. Medalla Alma para ti." },
  saffron: { leader: "Sabrina", cls: "Líder de Gimnasio", type: "psychic", badge: "mente", badgeName: "Medalla Mente", town: "saffron", reward: "cuchara-torcida",
    team: [[64, 38], [122, 40], [65, 43]], intro: "Ya sé por qué vienes. La pregunta es si sabes por qué luchas.", win: "Tu voluntad es nítida. La Medalla Mente te pertenece." },
  cinnabar: { leader: "Blaine", cls: "Líder de Gimnasio", type: "fire", badge: "llama", badgeName: "Medalla Llama", town: "cinnabar", reward: "carbon",
    team: [[58, 42], [78, 45], [59, 47]], intro: "El fuego purifica. ¡Demuéstrame que ardes con fuerza!", win: "¡Ese ardor merece la Medalla Llama!" },
  viridian: { leader: "Giovanni", cls: "Líder de Gimnasio", type: "ground", badge: "tierra", badgeName: "Medalla Tierra", town: "viridian", reward: "arena-fina",
    team: [[111, 45], [51, 46], [112, 50]], intro: "Bajo nuestros pies duerme Kanto entero. ¡Hazme temblar!", win: "¡El suelo ha temblado con tu fuerza! Medalla Tierra." }
};

// `palette` es el repintado del terreno de combate en graphics/battle_terrain/
// indoor del decomp: cada miembro del Alto Mando pelea con el suyo.
export const E4 = [
  { name: "Nívea", palette: "lorelei", cls: "Alto Mando", type: "ice", team: [[87, 48], [131, 49], [460, 50], [478, 51]] },
  { name: "Marcial", palette: "bruno", cls: "Alto Mando", type: "fighting", team: [[107, 49], [214, 50], [297, 51], [448, 53]] },
  { name: "Espectra", palette: "agatha", cls: "Alto Mando", type: "ghost", team: [[94, 50], [354, 51], [356, 52], [477, 53]] },
  { name: "Drakon", palette: "lance", cls: "Alto Mando", type: "dragon", team: [[373, 51], [334, 52], [306, 53], [149, 55]] }
];
// Salas del Alto Mando en el orden del repositorio (pret/pokefirered). Cada
// líder espera en la suya, y la puerta a la siguiente sala se abre al vencerlo.
export const LEAGUE_ROOMS = [
  "PokemonLeague_LoreleisRoom",
  "PokemonLeague_BrunosRoom",
  "PokemonLeague_AgathasRoom",
  "PokemonLeague_LancesRoom"
];
export const LEAGUE_CHAMPION_ROOM = "PokemonLeague_ChampionsRoom";

export const CHAMPION = {
  name: "Malvo", palette: "champion", cls: "Campeón de Kanto", type: "dark",
  team: [[248, 54], [625, 54], [262, 55], [359, 55], [635, 56], [229, 57, "houndoominite"]],
  intro: "Has llegado hasta aquí persiguiendo una mentira piadosa. Kanto no necesita un bosque que sueña: necesita músculo, orden… y alguien que no tema al vacío.",
  megaLine: "Lía… esto es por ti. ¡Megaevoluciona, Houndoom!",
  win: "…El Ánima no era un arma. Era un recuerdo. Mi hermana lo sabía y yo preferí no escucharla."
};

// Entrenadores repartidos por rutas y gimnasios.
export const TRAINERS = {
  route1: [
    // Leo va justo debajo del desnivel de la fila 20, mirando hacia abajo: en el
    // centro de la ruta caía sobre el propio desnivel. Los dos van un par de
    // niveles por debajo del inicial, que es el primer combate de la aventura.
    { name: "Leo", cls: "Joven", x: 18, y: 21, team: [[16, 3], [19, 3]], reward: 120 },
    { name: "Marta", cls: "Colegiala", team: [[10, 3], [13, 4]], reward: 130 }
  ],
  route2: [
    { name: "Iker", cls: "Bicho", team: [[11, 6], [14, 7]], reward: 190 },
    { name: "Sara", cls: "Cazabichos", team: [[265, 6], [266, 7], [268, 8]], reward: 210 }
  ],
  route3: [
    { name: "Roc", cls: "Montañés", team: [[74, 11], [74, 12]], reward: 300 }
  ],
  route4: [
    { name: "Nuria", cls: "Excavadora", team: [[95, 12], [41, 13]], reward: 320 },
    { name: "Teo", cls: "Científico", team: [[81, 13], [100, 14]], reward: 340 }
  ],
  route5: [
    { name: "Iván", cls: "Pescador", team: [[118, 15], [119, 16]], reward: 380 },
    { name: "Lola", cls: "Bañista", team: [[54, 15], [60, 16]], reward: 360 }
  ],
  route6: [
    { name: "Gael", cls: "Marinero", team: [[98, 17], [120, 18]], reward: 420 }
  ],
  route7: [
    { name: "Brais", cls: "Domador", team: [[58, 20], [58, 21]], reward: 500 },
    { name: "Candela", cls: "Bombera", team: [[37, 20], [126, 22]], reward: 520 }
  ],
  route8: [
    { name: "Uxía", cls: "Médium", team: [[92, 22], [200, 23]], reward: 620 },
    { name: "Damián", cls: "Ladrón", team: [[198, 22], [261, 23], [262, 24]], reward: 660 }
  ],
  route9: [
    { name: "Ainhoa", cls: "Sirena", team: [[116, 25], [222, 26]], reward: 700 }
  ],
  route10: [
    { name: "Chispa", cls: "Técnico", team: [[81, 27], [82, 28]], reward: 760 },
    { name: "Volta", cls: "Ingeniera", team: [[100, 27], [125, 29]], reward: 800 }
  ],
  route11: [
    { name: "Tizo", cls: "Aprendiz", team: [[37, 29], [38, 30]], reward: 820 }
  ],
  route12: [
    { name: "Ígnea", cls: "Vulcanóloga", team: [[126, 33], [219, 34]], reward: 900 }
  ],
  // Las islas de la Ruta 21 del decomp: los entrenadores van sobre tierra, en
  // los islotes a los que se llega nadando.
  route21n: [
    { name: "Marina", cls: "Nadadora", x: 14, y: 4, team: [[116, 34], [131, 35]], reward: 940 }
  ],
  // El tramo sur reparte a sus entrenadores por las curvas del camino.
  route21s: [
    { name: "Brisa", cls: "Nadadora", x: 9, y: 8, team: [[120, 35], [119, 36]], reward: 980 },
    { name: "Remo", cls: "Pescador", x: 9, y: 22, team: [[118, 36], [129, 37]], reward: 1000 },
    { name: "Coral", cls: "Bañista", x: 9, y: 37, team: [[98, 37], [121, 38]], reward: 1020 }
  ],
  route22: [
    { name: "Álex", cls: "Rival", team: [[18, 38], [65, 39], [59, 40], [9, 41]], reward: 2000, rival: true }
  ],
  route23: [
    { name: "Vera", cls: "Veterana", team: [[128, 40], [142, 41], [130, 42]], reward: 1200 }
  ],
  mtmoon: [
    { name: "Roc", cls: "Montañés", team: [[74, 12], [41, 13]], reward: 340 }
  ],
  rocktunnel: [
    { name: "Nuria", cls: "Excavadora", team: [[95, 28], [42, 29]], reward: 780 }
  ]
};

// NPCs con guion propio. kind: sign / item / npc.
export const SCRIPTED_NPCS = {
  // Tejo vive en el laboratorio y Mamá en casa: ninguno se queda en la calle.
  pallet: [],
  route3: [
    { id: "hiedra", name: "Maestra Hiedra", x: 10, y: 10, script: "hiedra" }
  ],
  route4: [
    { id: "silvano_avistamiento", name: "Silvano", x: 20, y: 26, script: "silvano_avistamiento" }
  ],
  route24: [
    // El recluta que cierra el Puente Pepita: espera al norte, al lado de la
    // casilla del disparador (10,15)/(11,15) del mapa del decomp. Su escena es
    // la que bloquea el paso del puente hasta que la terminas (el Combate
    // incluido) y deja la marca `pepita_done`.
    { id: "pepita_recluta", name: "Recluta Rocket", x: 12, y: 15, script: "pepita_puente" }
  ],
  celadon: [
    { id: "malvo1", name: "Malvo", x: 14, y: 30, script: "carmin_malvo" }
  ],
  saffron: [
    { id: "umbral_jefe", name: "Capataz Umbral", x: 39, y: 23, script: "azafran_umbral" }
  ],
  route23: [
    { id: "silvano_union", name: "Silvano", x: 11, y: 20, script: "anil_silvano" }
  ],
  indigo: [
    // El guardia de la puerta de la Liga, al lado del umbral (13,8). Sin las
    // ocho medallas el paso lo cierra el propio warp (`minBadges` en
    // kanto-links.js); él lo explica y abre el aviso de `liga_open`.
    { id: "liga_guardia", name: "Guardia de la Liga", x: 12, y: 9, script: "liga_guardia" }
  ],
  santuario: [
    { id: "altar", name: "Altar Esmeralda", x: 7, y: 2, script: "altar" }
  ]
};

export const SIGNS = {};

// ---------- Guion ----------
export const SCRIPTS = {
  intro: [
    // En casa: Mamá presenta al profesor y él te lleva al laboratorio.
    // {PLAYER} lo cambia main.js por el nombre que se escribe al empezar.
    { say: [["Mamá", "{PLAYER}, mira quién ha venido a casa. El profesor Tejo lleva toda la mañana preguntando por ti."]] },
    { say: [["Prof. Tejo", "¡Ah, por fin! Soy Tejo, el profesor de Pueblo Paleta: estudio el Ánima de Kanto.\nTu madre dice que no le tienes miedo al bosque, y eso es justo lo que necesito."]] },
    { say: [["Mamá", "Dice que un chico como tú debería llevar un Pokémon al lado. Y yo también lo creo."]] },
    { say: [["Prof. Tejo", "Ven conmigo al laboratorio. Allí te lo explico con calma y eliges compañero."]] },
    { say: [["Mamá", "Anda, ve con él. Y no vuelvas tarde."]] },
    // Tejo va a la estera de la puerta y el jugador le sigue hasta ella. El
    // cambio a la calle va con fundido; al volver a casa, Tejo ya no está.
    { npcWalk: ["tejo_casa", 4, 8] },
    { walk: [5, 8] },
    // Sale a la calle por la puerta (6,7): aparece en (6,8), frente a Tejo,
    // que espera a su derecha en (7,8).
    { warp: ["pallet", 6, 8, "right"] },
    { say: [["Prof. Tejo", "El laboratorio está calle abajo. Sígueme, no te quedes atrás."]] },
    // Los dos bajan la calle a la vez, él un paso delante, hasta la puerta del
    // laboratorio en (16,13); la casilla de delante es la (16,14).
    { escort: ["tejo_calle", [16, 14], [15, 14]] },
    { say: [["Prof. Tejo", "Este es mi laboratorio. Pasa, pasa."]] },
    { npcRemove: "tejo_calle" },
    { walk: [16, 14] },
    // Dentro se entra por delante del warp de la puerta, en (6,11), y se sube
    // hasta (6,4) para hablar con el profesor (6,3) cara a cara.
    { warp: ["fr:PalletTown_ProfessorOaksLab", 6, 11, "up"] },
    { walk: [6, 4] },
    { say: [["Prof. Tejo", "Bienvenido a mi laboratorio. Lo que voy a contarte no sale en los periódicos, así que escucha."]] },
    { say: [["Prof. Tejo", "El Bosque Esmeralda lleva mil años latiendo bajo nuestras ciudades.\nSu guardián es Silvano, un Skiddo que no envejece: mientras el Ánima lata, él respira."]] },
    { say: [["Prof. Tejo", "Pero el Ánima se está apagando. Alguien la está drenando… y no sé quién."]] },
    { say: [["Prof. Tejo", "Si se apaga del todo, Silvano se apagará con ella.\nY sin guardián, el bosque se quedará quieto para siempre."]] },
    { say: [["Narrador", "Tejo abre un cajón de su mesa y saca una bandeja con tres Poké Balls.\nAl lado, un medidor zumba y su aguja cae de golpe."]] },
    { say: [["Prof. Tejo", "¿Lo oyes? El Ánima acaba de encogerse otra vez… y mira esto:\nlas tres llevan aquí semanas y nunca habían brillado así."]] },
    { say: [["Narrador", "Al otro lado de la ventana del laboratorio cruza una sombra de cuernos dorados, demasiado rápida para ser un Pokémon cualquiera."]] },
    { say: [["Prof. Tejo", "Silvano ha venido a verte… y a ver cómo eliges.\nUno de estos tres se irá contigo esta noche. Elige bien: ellos ya te han elegido a ti."]] },
    { ask: { q: "Elige a tu primer compañero:", options: [
      { label: "Bulbasaur", sub: "Planta / Veneno", steps: [{ giveMon: [1, 5] }, { flag: "starter_bulbasaur" }] },
      { label: "Charmander", sub: "Fuego", steps: [{ giveMon: [4, 5] }, { flag: "starter_charmander" }] },
      { label: "Squirtle", sub: "Agua", steps: [{ giveMon: [7, 5] }, { flag: "starter_squirtle" }] }
    ] } },
    { give: ["pokeball", 10] }, { give: ["pocion", 3] },
    // Caramelo Raro infinito: el profesor lo entrega al empezar y no se gasta.
    { give: ["caramelo-infinito", 1] },
    { say: [["Prof. Tejo", "Y llévate esto: un Caramelo Raro que nunca se acaba.\nÚsalo desde la Mochila y dime cuántos niveles quieres subir; si te pasas, el Pokémon se queda en el tope de la partida."]] },
    { setItem: ["pokedex", 1] }, { setItem: ["mapa", 1] },
    // Movimientos ocultos: el profesor los deja en la mochila al empezar.
    { setItem: ["mo-corte", 1] }, { setItem: ["mo-vuelo", 1] },
    { setItem: ["mo-surf", 1] }, { setItem: ["mo-buceo", 1] },
    { flag: "has_starter" }, { flag: "intro_done" },
    { say: [["Prof. Tejo", "Ya tienes tu equipo. Sal por la puerta de abajo, cruza el pueblo hacia el norte y toma la Ruta 1.\nSi el Bosque sufre, los Pokémon lo notarán. ¡Cuida de tu equipo y cuídate tú!"]] }
  ],
  mama: [
    { ifFlag: "intro_done", say: [["Mamá", "¿Ya te vas? Lleva pociones y no te metas en hierba alta sin Pokémon.\nY saluda a la Maestra Hiedra si pasas por el bosque."]] },
    { ifFlag: "intro_done", say: [["Mamá", "Tu ropa está limpia, tu mochila llena… y mi corazón un poco inquieto."]] }
  ],
  umbral_verde: [
    { ifFlag: "umbral_verde_done", say: [["Grunge Umbral", "El pozo está seco… por ahora. Malvo no tardará en abrir otro.", "villain"]] },
    { ifNotFlag: "umbral_verde_done", say: [["Grunge Umbral", "¡Alto! Este pozo pertenece al Team Umbral.\nEl Ánima de Kanto nos pertenece a nosotros, no a un ciervo viejo.", "villain"]] },
    { ifNotFlag: "umbral_verde_done", battle: { trainer: "Grunge", cls: "Team Umbral", team: [[41, 9], [109, 10]], reward: 260, winFlag: "umbral_verde_win" } },
    { ifNotFlag: "umbral_verde_done", say: [["Grunge Umbral", "Tsk… Esto no ha terminado. Malvo sabrá qué hacer contigo.", "villain"]] },
    { ifNotFlag: "umbral_verde_done", flag: "umbral_verde_done" }
  ],
  hiedra: [
    { say: [["Maestra Hiedra", "Detente, entrenador. El bosque te ha dejado pasar, así que te reconoceré."]] },
    { ifNotFlag: "hiedra_lore", say: [["Maestra Hiedra", "El Mega-Aro lo talló el bosque con una rama que Silvano dejó caer.\nPor eso despierta lo que ya dormía en tu Pokémon, sin arrancárselo."]] },
    { ifNotFlag: "hiedra_lore", say: [["Maestra Hiedra", "Las Megapiedras del Team Umbral no se tallan: se arrancan del Ánima.\nCada una que veas fuera es un trozo de bosque que ya no respira."]] },
    { ifNotFlag: "hiedra_lore", flag: "hiedra_lore" },
    { ifFlag: "hiedra_done", say: [["Maestra Hiedra", "El Mega-Aro ya es tuyo. Úsalo con respeto: una megaevolución por combate."]] },
    { ifNotFlag: "hiedra_done", say: [["Maestra Hiedra", "Toma el Mega-Aro. Con él podrás despertar la forma verdadera de un Pokémon que lleve su Megapiedra."]] },
    { ifNotFlag: "hiedra_done", give: ["megapiedra-aro", 1] },
    { ifNotFlag: "hiedra_done", grantStarterStone: true },
    { ifNotFlag: "hiedra_done", flag: "hiedra_done" },
    { ifNotFlag: "hiedra_blessing", flag: "hiedra_blessing" },
    { say: [["Maestra Hiedra", "Silvano lleva siglos protegiendo este bosque.\nSi el Team Umbral lo encuentra antes que tú, Kanto perderá su último sueño."]] }
  ],
  // Bloqueo del Puente Pepita (Ruta 24). Se dispara al pisar la salida norte
  // del puente, como los `coord_events` del original, y no por hablarle: al
  // ganar el combate queda `pepita_done` y la escena no vuelve a saltar.
  pepita_puente: [
    { ifFlag: "pepita_done", say: [["Recluta Rocket", "Con esa fuerza serías todo un líder del Team Rocket.\nPiénsalo, chaval.", "villain"]] },
    { ifNotFlag: "pepita_done", say: [["Recluta Rocket", "¡Alto ahí! Has vencido a los cinco entrenadores del puente…\n¡y eso se paga con un premio fabuloso!", "villain"]] },
    { ifNotFlag: "pepita_done", say: [["Recluta Rocket", "Un Lingote de oro, cortesía de unos amigos.\nY ahora, la oferta de verdad.", "villain"]] },
    { ifNotFlag: "pepita_done", say: [["Recluta Rocket", "¿Te gustaría unirte al Team Rocket?\nSomos profesionales del crimen, ¡especializados en Pokémon!\n¿Que no? ¡Pues te convenzo a la fuerza!", "villain"]] },
    { ifNotFlag: "pepita_done", battle: { trainer: "Recluta Rocket", cls: "Team Rocket", team: [[23, 15], [41, 15]], reward: 300, winFlag: "pepita_win" } },
    { ifNotFlag: "pepita_done", say: [["Recluta Rocket", "¡Argh! ¡No está mal!", "villain"]] },
    { ifNotFlag: "pepita_done", say: [["Recluta Rocket", "Anda, sigue tu camino. El cabo está al este…\ny Bill no recibe visitas.", "villain"]] },
    { ifNotFlag: "pepita_done", flag: "pepita_done" }
  ],
  tejo_calle: [
    { say: [["Prof. Tejo", "El laboratorio está calle abajo. Sígueme, no te quedes atrás."]] }
  ],
  tejo_lab: [
    { ifNotFlag: "intro_done", say: [["Prof. Tejo", "Ven, que aquí fuera no se puede hablar de esto."]] },
    { ifFlag: "intro_done", say: [["Prof. Tejo", "El Ánima de Kanto late bajo nuestras ciudades. Mi trabajo es escucharla, no romperla."]] },
    { ifFlag: "intro_done", ifNotFlag: "silvano_seen", say: [["Prof. Tejo", "Si ves un Skiddo de cuernos dorados, no lo persigas: déjale que te mire él a ti."]] }
  ],
  silvano_avistamiento: [
    { say: [["Narrador", "Un resplandor verde cruza la ceniza. Un Skiddo de cuernos dorados te observa desde la colina."]] },
    { say: [["Silvano", "Hueles a bosque… y al Aro de Hiedra. Pero también hueles a prisa.\nLos humanos siempre tenéis prisa por llegar antes que vuestra propia sombra.", "legend"]] },
    { say: [["Silvano", "Los pozos de los hombres grises me duelen en las raíces.\nY alguien llora muy lejos, creyendo que el bosque es su enemigo.", "legend"]] },
    { say: [["Silvano", "Cuando tu vínculo sea más fuerte que tu ambición, volveremos a hablar.", "legend"]] },
    { flag: "silvano_seen" }
  ],
  carmin_malvo: [
    { ifFlag: "malvo_carmin_done", say: [["Malvo", "Nos veremos en la Liga. Allí no habrá bosque que te salve.", "villain"]] },
    { ifNotFlag: "malvo_carmin_done", say: [["Malvo", "Así que tú eres quien deshace mis pozos de Ánima.\nTejo te habrá contado que soy un monstruo. Es lo que haría él.", "villain"]] },
    { ifNotFlag: "malvo_carmin_done", say: [["Malvo", "Mi hija Lía lleva tres años en coma. El ciervo guarda lo único que puede despertarla,\ny no pienso pedírselo de rodillas. Si Kanto debe dormir para que ella despierte, Kanto dormirá.", "villain"]] },
    { ifNotFlag: "malvo_carmin_done", battle: { trainer: "Malvo", cls: "Team Umbral", team: [[262, 32], [229, 34]], reward: 1500, winFlag: "malvo_carmin_win" } },
    { ifNotFlag: "malvo_carmin_done", say: [["Malvo", "…Interesante. Aún no comprendes lo que estás protegiendo.\nNos veremos en la Liga. Allí no habrá bosque que te salve.", "villain"]] },
    { ifNotFlag: "malvo_carmin_done", flag: "malvo_carmin_done" }
  ],
  azafran_umbral: [
    { ifFlag: "umbral_azafran_done", say: [["Capataz Umbral", "La torre está apagada. El jefe está en la Liga… y no piensa rendirse.", "villain"]] },
    { ifNotFlag: "umbral_azafran_done", say: [["Capataz Umbral", "¡La torre ya está llena! El Ánima de Azafrán alimenta nuestras Megapiedras artificiales.", "villain"]] },
    { ifNotFlag: "umbral_azafran_done", battle: { trainer: "Capataz", cls: "Team Umbral", team: [[110, 36], [89, 37], [169, 38]], reward: 900, winFlag: "umbral_azafran_win" } },
    { ifNotFlag: "umbral_azafran_done", say: [["Capataz Umbral", "El jefe está en la Liga. Y el ciervo… el ciervo ya no os ayudará.", "villain"]] },
    { ifNotFlag: "umbral_azafran_done", flag: "umbral_azafran_done" }
  ],
  anil_silvano: [
    { ifFlag: "silvano_joined", say: [["Silvano", "El bosque te acompaña. No lo olvides en la Liga.", "legend"]] },
    { ifNotFlag: "silvano_joined", say: [["Silvano", "Has llegado lejos. He visto tus combates: no luchas para dominar, luchas para sostener.", "legend"]] },
    { ifNotFlag: "silvano_joined", say: [["Silvano", "Sé lo que busca Malvo. Su hija duerme y él cree que mi Ánima es una medicina.\nEl Ánima responde al dolor, y el suyo pesa más que el de todo Kanto.", "legend"]] },
    { ifNotFlag: "silvano_joined", say: [["Silvano", "Pero arrancada no despierta a nadie: solo deja el bosque sin voz.\nPor eso he esperado a alguien que llegara hasta aquí sin llevarse nada.", "legend"]] },
    { ifNotFlag: "silvano_joined", say: [["Silvano", "Acepta mi vínculo. No seré tu arma: seré tu compañero.\nMi Rama Primigenia aún recuerda el primer bosque; la compartiré contigo.", "legend"]] },
    { ifNotFlag: "silvano_joined", say: [["Silvano", "Y si tus medallas no bastan para merecer mi respeto, te desobedeceré.\nAsí lo manda el bosque, no mi orgullo.", "legend"]] },
    { ifNotFlag: "silvano_joined", joinSilvano: true },
    { ifNotFlag: "silvano_joined", flag: "silvano_joined" },
    { say: [["Silvano", "Vamos. La Liga espera y el bosque aún respira.", "legend"]] }
  ],
  liga_guardia: [
    { say: [["Guardia de la Liga", "Para cruzar necesitas las ocho medallas de Kanto.\nCuando las tengas, el Alto Mando te recibirá."]] },
    { ifBadges: 8, say: [["Guardia de la Liga", "Ocho medallas… Adelante. Malvo ya está dentro, y no parece él mismo."]] },
    { ifBadges: 8, flag: "liga_open" }
  ],
  // Malvo espera en la sala del Campeón del repositorio. Se llega a ella tras
  // vencer a los cuatro miembros del Alto Mando en sus propias salas, así que
  // el combate no depende del aviso del guardia de la entrada.
  meseta_malvo: [
    { ifFlag: "champion_win", say: [["Malvo", "…Lía ha abierto los ojos. Y el bosque sigue verde.\nQuizá el Ánima no quería ser robada, sino compartida."]] },
    { ifFlag: "champion_win", say: [["Prof. Tejo", "¡Lo has conseguido! Kanto respira, y Silvano ha recuperado su brillo.\nEl Santuario Esmeralda se ha abierto al sur de la Liga. Allí te esperan los legendarios."]] },
    { ifFlag: "champion_win", flag: "postgame" },
    { ifNotFlag: "champion_win", say: [["Malvo", "Bienvenido al último escalón. He despertado el Ánima del subsuelo.\nKanto entero se apagará esta noche, y Lía despertará mañana.", "villain"]] },
    { ifNotFlag: "champion_win", say: [["Malvo", "El Alto Mando ha caído o se ha apartado. Solo quedo yo.\nSi el bosque te ha prestado algo, que se note ahora: demuéstrame que ese vínculo vale más que mi dolor.", "villain"]] },
    { ifNotFlag: "champion_win", league: true }
  ],
  // Placa del Salón de la Fama: se lee al entrar (main.js, enterMap) y muestra
  // el equipo con el que se ganó la Liga, guardado al vencer al Campeón.
  hall_fama: [
    { hallOfFame: true }
  ],
  altar: [
    { say: [["Narrador", "El Altar Esmeralda palpita. Los Pokémon legendarios de todas las regiones han acudido al llamado del bosque."]] },
    { ifNotFlag: "altar_done", say: [["Silvano", "Aquí no hay dueños, solo invitados. Enfréntate a ellos si tu corazón aguanta el peso de su mirada.", "legend"]] },
    { ifNotFlag: "altar_done", flag: "altar_done" },
    { altar: true }
  ]
};

export function buildTeam(defs) {
  return defs.map(d => createPokemon(d[0], d[1], { heldItem: d[2] || null }));
}

export const ZONE_MUSIC = { cave: "cave", route: "route", forest: "forest" };

export const NICKS = {
  silvano: "Silvano"
};
