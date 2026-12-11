// Conexiones del Kanto importado. El repositorio no trae capa de objetos,
// así que las transiciones se declaran aquí con coordenadas verificadas sobre
// las celdas transitables de cada mapa (documentado en GDD.md).
export const LINKS = [
  { from: "pallet", x: 18, y: 0, to: "route1", tx: 18, ty: 38, dir: "up" },
  { from: "route1", x: 17, y: 0, to: "viridian", tx: 23, ty: 38, dir: "up" },
  { from: "viridian", x: 20, y: 0, to: "route2", tx: 22, ty: 78, dir: "up" },
  { from: "route2", x: 24, y: 0, to: "pewter", tx: 25, ty: 44, dir: "up" },

  { from: "pewter", x: 51, y: 27, to: "route3", tx: 1, ty: 10, dir: "right" },
  { from: "route3", x: 70, y: 0, to: "route4", tx: 20, ty: 32, dir: "up" },
  // La Ruta 4 entra en Celeste por el oeste: borde este de la ruta y borde
  // oeste de la ciudad (antes apuntaba a dos celdas interiores del mismo lado
  // que el enlace con la Ruta 9).
  { from: "route4", x: 117, y: 17, to: "cerulean", tx: 0, ty: 20, dir: "right" },
  { from: "cerulean", x: 0, y: 20, to: "route4", tx: 117, ty: 17, dir: "left" },
  // Rutas 24 y 25 del decomp, al norte de Ciudad Celeste: la 24 sube por el
  // camino del norte de la ciudad (Puente Pepita) y la 25 sigue al este hasta
  // el cabo, donde está la casa de Bill. La 24 baja a la ciudad por la misma
  // carretera y la 25 vuelve a la 24 por su borde oeste.
  { from: "cerulean", x: 27, y: 0, to: "route24", tx: 11, ty: 39, dir: "up" },
  { from: "route24", x: 11, y: 39, to: "cerulean", tx: 27, ty: 0, dir: "down" },
  // La boca este de la Ruta 24 está en la calle horizontal del norte (filas
  // 7-9): el hueco de las filas 3-5 queda cerrado por las vallas del mapa.
  { from: "route24", x: 23, y: 8, to: "route25", tx: 0, ty: 8, dir: "right" },
  { from: "route25", x: 0, y: 8, to: "route24", tx: 23, ty: 8, dir: "left" },

  { from: "cerulean", x: 20, y: 39, to: "route5", tx: 20, ty: 1, dir: "down" },
  { from: "route5", x: 28, y: 39, to: "vermilion", tx: 27, ty: 1, dir: "down" },
  // Carmín tiene una sola boca al norte y la comparten la Ruta 5 (calles 27-28)
  // y la Ruta 6 (29): cada enlace sale y llega por su tramo, así que al volver
  // desde la Ruta 6 no se acaba en la 5.
  { from: "vermilion", x: 29, y: 0, to: "route6", tx: 26, ty: 39, dir: "up" },
  { from: "route6", x: 26, y: 0, to: "saffron", tx: 30, ty: 55, dir: "up" },

  { from: "saffron", x: 0, y: 30, to: "route7", tx: 26, ty: 23, dir: "left" },
  { from: "route7", x: 0, y: 17, to: "celadon", tx: 59, ty: 19, dir: "left" },
  { from: "saffron", x: 65, y: 30, to: "route8", tx: 0, ty: 13, dir: "right" },
  { from: "route8", x: 72, y: 14, to: "lavender", tx: 1, ty: 10, dir: "right" },

  { from: "cerulean", x: 47, y: 18, to: "route9", tx: 0, ty: 11, dir: "right" },
  { from: "route9", x: 0, y: 11, to: "cerulean", tx: 47, ty: 18, dir: "left" },
  { from: "route9", x: 71, y: 14, to: "route10", tx: 1, ty: 14, dir: "right" },
  { from: "route10", x: 10, y: 84, to: "lavender", tx: 10, ty: 1, dir: "down" },

  { from: "vermilion", x: 52, y: 18, to: "route11", tx: 1, ty: 30, dir: "right" },
  { from: "route11", x: 71, y: 30, to: "route12", tx: 1, ty: 10, dir: "right" },
  { from: "route12", x: 23, y: 14, to: "fuchsia", tx: 1, ty: 19, dir: "right" },

  // Ruta 21 en dos tramos de 24x50, los del repositorio (Route21_North /
  // Route21_South): Paleta baja al norte por el canal de x=10, y el sur
  // desemboca en Isla Canela.
  { from: "pallet", x: 10, y: 19, to: "route21n", tx: 10, ty: 1, dir: "down" },
  { from: "route21n", x: 12, y: 49, to: "route21s", tx: 12, ty: 1, dir: "down" },
  // La playa de la Ruta 21 Sur acaba en x=17 (18-19 son rocas y el tramo de
  // 20-23 es una isla sin salida) y la boca de Canela cae en x=19, así que el
  // enlace se pone lo más cerca posible: cruzarlo por x=12 dejaba al jugador
  // siete casillas al este de donde salió.
  { from: "route21s", x: 16, y: 49, to: "cinnabar", tx: 18, ty: 1, dir: "down" },

  { from: "viridian", x: 0, y: 17, to: "route22", tx: 21, ty: 10, dir: "left" },
  { from: "route22", x: 11, y: 0, to: "route23", tx: 11, ty: 28, dir: "up" },
  { from: "route23", x: 11, y: 0, to: "indigo", tx: 13, ty: 11, dir: "up" },
  { from: "indigo", x: 11, y: 13, to: "santuario", tx: 7, ty: 12, dir: "down" }
];

// Puertas: coordenada del alero inferior del edificio y tipo de interior.
// Las puertas detectadas no listadas se abren como casa.
//
// La tabla es el espejo de lo que deja el reparto del importador
// (`tools/build-kanto.mjs`): el color del tejado decide quién es Centro, tienda
// y gimnasio, `EXTRA_DOORS` y `FORCED_TYPES` los edificios con nombre propio, y
// aquí queda lo que abre cada puerta. Se mantiene al día porque es la que usa
// el juego para volver al Centro Pokémon al perder un combate (`main.js`) —la
// coordenada tiene que ser la del Centro de verdad, no la de una casa— y porque
// el importador siembra el tipo de cada puerta desde aquí. Las puertas de casa
// que el detector de fachada no ve (la del edificio de (32,6) en Carmín o la
// del (62,29) en Azafrán, sin arte de puerta) están puestas a mano para que el
// edificio no se quede sin entrada. `tools/test-doors.mjs` comprueba que la
// tabla y los mapas digan lo mismo.
export const DOOR_TYPES = {
  pallet: { "22,13": "laboratorio" },
  viridian: { "36,10": "gimnasio", "26,26": "centro", "36,19": "tienda" },
  pewter: { "19,22": "gimnasio", "21,31": "centro", "32,24": "tienda", "21,13": "museo" },
  cerulean: { "31,21": "gimnasio", "22,19": "centro", "29,28": "tienda", "13,28": "bici" },
  vermilion: { "19,25": "gimnasio", "20,6": "centro", "34,17": "tienda", "32,6": "casa" },
  celadon: { "11,36": "gimnasio", "48,17": "centro", "48,27": "tienda", "34,27": "casino" },
  lavender: { "18,6": "torre", "6,4": "centro", "20,15": "tienda" },
  fuchsia: { "9,33": "gimnasio", "25,32": "centro", "11,16": "tienda" },
  saffron: { "46,13": "gimnasio", "24,39": "centro", "40,22": "tienda", "40,13": "dojo", "33,31": "silph", "62,29": "casa" },
  cinnabar: { "26,4": "gimnasio", "20,11": "centro", "25,11": "tienda", "14,4": "laboratorio", "12,3": "casa" }
};

// Entradas especiales (cuevas, Liga y Santuario). Las cuevas son las del
// repositorio (MtMoon_1F/B1F/B2F y RockTunnel_1F/B1F): aquí solo van las bocas
// de la superficie; cada escalera entre plantas lleva su destino en el propio
// mapa (`caveWarps`, generado en tools/build-firered.mjs).
export const SPECIAL_WARPS = [
  // Monte Luna: boca oeste del macizo (Ruta 4) y boca este, que entra por la B1F.
  // Las coordenadas caen bajo el arco oscuro de la capa Mountain (GID 1071 del
  // tileset): (29,19) y (42,19); el warp va en la casilla de camino de delante.
  { from: "route4", x: 29, y: 20, to: "mtmoon", tx: 18, ty: 36, dir: "up" },
  { from: "route4", x: 42, y: 20, to: "mtmoon_b1f", tx: 46, ty: 4, dir: "up" },
  // Túnel Roca: boca norte, junto a la Ruta 9, y boca sur (la de la Lavanda).
  // Los arcos de la capa Mountain están en (8,24) y (8,62).
  { from: "route10", x: 8, y: 25, to: "rocktunnel", tx: 17, ty: 3, dir: "up" },
  { from: "route10", x: 8, y: 63, to: "rocktunnel", tx: 18, ty: 36, dir: "up" },
  // La puerta de la Liga entra por la sala de Nívea del repositorio (pret/pokefirered),
  // en la casilla delante de su salida inferior. Solo abre con las ocho medallas:
  // el guardia de la Meseta Añil cierra el paso (ver `doWarp` en main.js).
  { from: "indigo", x: 13, y: 8, to: "int:indigo:liga", tx: 6, ty: 11, dir: "up", fixed: true, minBadges: 8, blockX: 13, blockY: 9 },
  { from: "santuario", x: 7, y: 12, to: "indigo", tx: 11, ty: 13, dir: "up" }
];
