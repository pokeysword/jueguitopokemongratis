// Entrenadores de las rutas del decomp que se convierten enteras (Ruta 24 y
// Ruta 25, como la Ruta 21). La celda, el sprite y el equipo salen del propio
// repositorio (`object_events`, `trainers.h` y `trainer_parties.h`); aquí solo
// viven la clase y lo que dicen, porque el juego está en español.
//
// La clave es el nombre del guion del object_event (`Route24_EventScript_Ethan`
// -> `Ethan`). `intro` se dice al retarte y `post` al perder: son las mismas
// cajas que el decomp parte en varias páginas, así que se respeta ese corte.
//
// El recluta del Puente Pepita no está aquí: no es un entrenador de paso, es el
// bloqueo del puente y vive en `SCRIPTED_NPCS` de `src/game/story.js`.
export const ROUTE_TRAINER_ES = {
  // --------------------------- Ruta 24 (Puente Pepita) ---------------------
  // Los cinco del puente se numeran del sur al norte, como en Rojo Fuego.
  Cale: {
    trainer: "TRAINER_BUG_CATCHER_CALE",
    cls: "Cazabichos", sprite: "bug_catcher",
    intro: [
      "A este puente lo llaman…\n¡el Puente Pepita!",
      "Si nos ganas a los cinco\nentrenadores, ¡te llevas un premio fabuloso!",
      "¿Crees que tienes lo que hay que tener?"
    ],
    post: ["He dado todo lo que tengo.\nNo me arrepiento de nada."]
  },
  Ali: {
    trainer: "TRAINER_LASS_ALI",
    cls: "Colegiala", sprite: "lass",
    intro: ["¡Soy la segunda!\n¡Ahora va en serio!"],
    post: ["Lo he dado todo,\nasí que no me arrepiento de nada."]
  },
  Timmy: {
    trainer: "TRAINER_YOUNGSTER_TIMMY",
    cls: "Joven", sprite: "youngster",
    intro: ["¡Aquí llega el número 3!\n¡Conmigo no será fácil!"],
    post: ["He hecho lo que he podido.\n¡No me arrepiento de nada!"]
  },
  Reli: {
    trainer: "TRAINER_LASS_RELI",
    cls: "Colegiala", sprite: "lass",
    intro: ["¡Soy la número 4!\n¿Ya estás cansado?"],
    post: ["He dado lo mejor de mí,\nasí que no me arrepiento de nada."]
  },
  Ethan: {
    trainer: "TRAINER_CAMPER_ETHAN",
    cls: "Excursionista", sprite: "camper",
    intro: ["¡Vale! ¡Soy el número 5!\n¡Te voy a aplastar!"],
    post: ["He hecho lo que he podido.\n¡No me arrepiento de nada!"]
  },
  // Espera escondido en la hierba, al oeste del puente.
  Shane: {
    trainer: "TRAINER_CAMPER_SHANE",
    cls: "Excursionista", sprite: "camper",
    intro: ["¡He visto tu hazaña desde la hierba!"],
    post: ["Me escondí porque la gente\ndel puente me daba miedo."]
  },

  // ------------------------------- Ruta 25 ---------------------------------
  Franklin: {
    trainer: "TRAINER_HIKER_FRANKLIN",
    cls: "Montañero", sprite: "hiker",
    intro: ["Acabo de bajar del Monte Luna\ny todavía me queda gasolina."],
    post: ["¡Vaya!\nUn Zubat me mordió en esa cueva."]
  },
  Joey: {
    trainer: "TRAINER_YOUNGSTER_JOEY",
    cls: "Joven", sprite: "youngster",
    intro: ["Los entrenadores de la zona\nvienen aquí a practicar."],
    post: [
      "Todos los Pokémon tienen debilidades.\nHasta los más fuertes.",
      "Por eso conviene entrenar\nPokémon de tipos distintos."
    ]
  },
  Wayne: {
    trainer: "TRAINER_HIKER_WAYNE",
    cls: "Montañero", sprite: "hiker",
    intro: ["¿Que vas a ver a Bill?\n¡Primero, un combate!"],
    post: ["El sendero de abajo es un atajo\na Ciudad Celeste."]
  },
  Dan: {
    trainer: "TRAINER_YOUNGSTER_DAN",
    cls: "Joven", sprite: "youngster",
    intro: ["Mi padre me llevó a una fiesta\nen el S.S. Anne, en Ciudad Carmín."],
    post: ["En el S.S. Anne vi entrenadores\nde todo el mundo."]
  },
  Kelsey: {
    trainer: "TRAINER_PICNICKER_KELSEY",
    cls: "Campista", sprite: "picnicker",
    intro: ["¡Hola!\n¡Mi novio es genial!"],
    post: ["Ojalá mi novio fuera tan bueno\ncomo tú."]
  },
  Nob: {
    trainer: "TRAINER_HIKER_NOB",
    cls: "Montañero", sprite: "hiker",
    intro: ["Voy al cabo a ver la colección\nde un Pokémaníaco."],
    post: [
      "El Pokémaníaco hace honor a su nombre.",
      "Su colección tiene especies\nde Pokémon rarísimas."
    ]
  },
  Flint: {
    trainer: "TRAINER_CAMPER_FLINT",
    cls: "Excursionista", sprite: "camper",
    intro: ["Soy un tipo genial.\n¡Tengo novia!"],
    post: ["En fin.\nMi novia me animará."]
  },
  Chad: {
    trainer: "TRAINER_YOUNGSTER_CHAD",
    cls: "Joven", sprite: "youngster",
    intro: ["Tenía el presentimiento…\n¡de que debía luchar contigo!"],
    post: [
      "Si tu Pokémon se confunde,\ncámbialo.",
      "Es una buena táctica."
    ]
  },
  Haley: {
    trainer: "TRAINER_LASS_HALEY",
    cls: "Colegiala", sprite: "lass",
    intro: ["Mi amiga tiene un montón\nde Pokémon monos. ¡Qué envidia!"],
    post: ["¿Vienes del Monte Luna?\n¿Me das un Clefairy?"]
  }
};
