// Enigmas de los dos gimnasios de Kanto que en Rojo Fuego cierran el paso hasta
// el líder. Las coordenadas salen del decomp (pret/pokefirered):
//   · Canela: `bg_events` de las placas del cuestionario (mirando hacia arriba)
//     y los `setmetatile` de CinnabarIsland_Gym_EventScript_OpenDoor1..6.
//   · Carmín: `bg_events` de los 15 cubos de basura y el haz eléctrico de
//     VermilionCity_Gym_EventScript_BeamOn/Off, que ocupa (3..7, 6..7) y deja
//     libre el hueco central (4..6, 6..7).

// Casillas que se vuelven suelo al abrir cada puerta del gimnasio de Canela.
const CINNABAR_DOORS = [
  [[26, 8], [27, 8], [26, 9], [27, 9], [26, 10], [27, 10], [28, 10]],
  [[17, 8], [18, 8], [17, 9], [18, 9], [17, 10], [18, 10], [19, 10]],
  [[17, 15], [18, 15], [17, 16], [18, 16], [17, 17], [18, 17], [19, 17]],
  [[11, 22], [11, 23]],
  [[5, 16], [6, 16], [5, 17], [6, 17], [5, 18], [6, 18], [7, 18]],
  [[5, 8], [6, 8], [5, 9], [6, 9], [5, 10], [6, 10], [7, 10]],
];

// Las seis preguntas del gimnasio, con la respuesta correcta del original.
const CINNABAR_QUIZ = [
  { q: "¿Caterpie evoluciona a Metapod?", correct: true },
  { q: "¿Existen nueve medallas oficiales de la Liga Pokémon?", correct: false },
  { q: "¿Poliwag evoluciona tres veces?", correct: false },
  { q: "¿Los movimientos eléctricos son eficaces contra los Pokémon de tipo Tierra?", correct: false },
  { q: "¿Dos Pokémon de la misma especie y nivel no son idénticos?", correct: true },
  { q: "¿La MT28 contiene Tumba Rocas?", correct: false },
];

// Placas del cuestionario: [x, y, puerta]. Cada puerta tiene placa izquierda y
// derecha, ambas con la misma pregunta.
const CINNABAR_PLAQUES = [
  [22, 10, 0], [23, 10, 0],
  [15, 2, 1], [16, 2, 1],
  [13, 10, 2], [14, 10, 2],
  [13, 17, 3], [14, 17, 3],
  [1, 18, 4], [2, 18, 4],
  [1, 10, 5], [2, 10, 5],
];

// Hueco que deja la valla eléctrica del gimnasio de Carmín al apagarse.
const VERMILION_GAP = [[4, 6], [5, 6], [6, 6], [4, 7], [5, 7], [6, 7]];

// Los 15 cubos de basura del gimnasio de Carmín. En el original el interruptor
// aparece en un cubo al azar; aquí está siempre en el centro de la sala.
const VERMILION_CANS = [];
for (const y of [10, 12, 14]) {
  for (const x of [1, 3, 5, 7, 9]) VERMILION_CANS.push({ x, y, on: x === 5 && y === 12 });
}

export const GYM_PUZZLES = {
  CinnabarIsland_Gym: {
    kind: "quiz",
    plaques: CINNABAR_PLAQUES.map(([x, y, door]) => ({ x, y, door })),
    doors: CINNABAR_DOORS,
    questions: CINNABAR_QUIZ,
  },
  VermilionCity_Gym: {
    kind: "trash",
    cans: VERMILION_CANS,
    cells: VERMILION_GAP,
  },
};
