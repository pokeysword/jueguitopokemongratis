# PROGRESS · Pokémon: La Senda Esmeralda

Estado: **versión 1.0 completa y jugable** (25 de noviembre de 2026).

## Hitos

| Hito | Estado | Entregado |
| --- | --- | --- |
| 0 · Diseño | ✅ | GDD, arquitectura de módulos, historia, `progress.json` y `progreso.html` |
| 1 · Movimiento y mapa | ✅ | Kanto Tiled (22 mapas del repo) + 14 mapas propios, cámara, colisiones derivadas, puertas, warps, audio |
| 2 · Datos, sprites y combate | ✅ | 721 especies, 350 relaciones de evolución, 595 movimientos, 111 objetos, 771 sprites, motor de turnos |
| 3 · Captura y equipo | ✅ | Balls, equipo de 6, PC, Pokédex, EXP, niveles, evolución |
| 4 · Primeras ciudades | ✅ | Pueblo Paleta, Ruta 1, Ciudad Verde, Ruta 2, Ciudad Plateada y gimnasio de Brock |
| 5 · Historia y NPCs | ✅ | Tejo, rival, Team Umbral, Malvo, escenas, tiendas y Centros |
| 6 · Megaevoluciones | ✅ | 48 + 2 formas, Mega-Aro, una por combate, tipos/habilidad/stats y FX |
| 7 · Silvano | ✅ | Skiddo legendario Planta/Hada, aura, Rama Primigenia, vínculo |
| 8 · Liga y post-game | ✅ | 8 gimnasios canónicos, Alto Mando, Campeón, Santuario con 54 legendarios |
| 9 · QA y pulido | ✅ | Pruebas de combate, sprites, navegador, guardado y documentación |

## Mapas de Kanto: repositorio y propios

Base: [Shipairtime/Pokemon-Kanto-Tiled-Maps](https://github.com/Shipairtime/Pokemon-Kanto-Tiled-Maps) — 22 `.tmx` (11 ciudades, 11 rutas), tileset exterior `Outside1 Spring` (4.544 tiles, 32 px), sin capas de objetos, colisiones ni puertas, y **sin licencia declarada**.

### Del repositorio (22)

`pallet`, `viridian`, `pewter`, `cerulean`, `vermilion`, `celadon`, `lavender`, `fuchsia`, `saffron`, `cinnabar`, `indigo`, `route1` … `route11`.

### Interiores importados de pret/pokefirered (77)

52 edificios con puerta a la calle más sus 25 plantas enlazadas, convertidos desde los layouts y tilesets GBA del decomp con `tools/build-firered.mjs`: `PalletTown_ProfessorOaksLab`, `CinnabarIsland_PokemonLab_Entrance` (y sus salas), los 8 gimnasios (`<Ciudad>_Gym`), los 10 centros (`<Ciudad>_PokemonCenter_1F` y `_2F`), las 9 tiendas (`<Ciudad>_Mart`, con `CeladonCity_DepartmentStore_1F` a `_Roof`), las casas de cada ciudad (con su 2F), `PokemonTower_1F` a `_7F` y casas de reserva.

Los NPC se colocan en las coordenadas de los `object_events` del decomp: el principal de cada edificio (enfermera `NURSE` detrás del mostrador, `CLERK` en las tiendas, `BROCK`/`MISTY`/`LT_SURGE`/`ERIKA`/`KOGA`/`SABRINA`/`BLAINE`/`GIOVANNI` al fondo de cada gimnasio, `PROF_OAK` en el laboratorio, donde el juego pone al Prof. Tejo con ese sprite) y **también los secundarios** (ayudantes, viandantes y los entrenadores de gimnasio del repo, con un equipo propio), cada uno en su celda y orientación. Cada entrenador de gimnasio lleva **dos Pokémon distintos** del tipo principal de su gimnasio (Kanto, sin legendarios ni crías o capullos de BST < 300, emparejados por fuerza parecida) y con el nivel escalonado por su posición: el más flojo junto a la puerta y el más duro junto al líder, siempre por debajo del Pokémon más flojo del líder, así que la tropa no desequilibra el gimnasio. Se habla a través del mostrador cuando la casilla de enfrente es sólida. Ningún NPC se coloca sobre un warp, y tras cada colocación `pathsReachable` comprueba que el edificio siga siendo recorrible hasta todas las salidas (con los teletransportes del gimnasio de Azafrán) y hasta el líder —excepto en Canela y Carmín, donde el líder está detrás del enigma—; si no, se prueba la celda libre más próxima. El filtro de objetos decorativos del conversor ancla los nombres, así que ya no descarta por error a los `ROCKER` ni a los `ROCKET_M`: los ocho gimnasios y las casas muestran todos los `object_events` del repo (Fucsia pasa de 3 a 7 secundarios). Los entrenadores genéricos antiguos solo aparecen en gimnasios sin entrenadores en el repo.

Los dos gimnasios que en Rojo Fuego cierran el paso al líder ya se pueden completar, con las coordenadas del propio decomp (`bg_events` de las placas y `setmetatile` de las aperturas): en el gimnasio de Canela las seis placas del cuestionario (de (22,10) a (2,10)) formulan su pregunta al pulsar el botón de interactuar y abren la puerta correspondiente si se acierta —fallar deja la puerta cerrada y hace que el entrenador de esa sala te rete, como en Rojo Fuego, con el entrenador más cercano a las placas de la puerta asignado a cada sala (`quizRoomTrainer`) y sin repetir a nadie; si ya lo habías vencido, solo sale el aviso—, y en el de Carmín el cubo de basura con interruptor (columna 5, fila 12) apaga la valla eléctrica de (4..6, 6..7). Así se llega a Blaine y al Teniente Surge sin atravesar muros. Ver `src/game/gym-puzzles.js`.

Los NPC secundarios hablan con **el texto real del decomp**. `tools/build-firered.mjs` sigue el script de cada `object_event` en `data/maps/<Mapa>/scripts.inc` —`msgbox` y `trainerbattle_single` del propio bloque y, solo si el bloque no dice nada, las ramas a las que salta con `call`/`goto_if_*`, como la de la madre del jugador— y recoge la frase de `text.inc`, convirtiendo `\n`/`\p` en las páginas del diálogo y quitando los códigos de control (`{PLAYER}`, `{RIVAL}` se resuelven al hablar). 107 de los 153 secundarios tienen ya su frase: 53 con nombre real (`.trainerName` de `src/data/trainers.h` —Liam, Kay, Bridget…— o el que va delante de la frase, tipo «BILL:»/«MR. FUJI:», que se quita del texto) y 41 entrenadores con su presentación y su frase tras el combate (`intro`/`post`). Los 13 que se quedan sin texto son casos sin `msgbox` propio (Pokémon que solo gritan, NPC de intercambios con texto de otro fichero) y mantienen la frase de reserva. Los `object_events` invisibles (`graphics_id` 0, `MOVEMENT_TYPE_INVISIBLE`) ya no se convierten en vecinos fantasma.

El gimnasio de Verde tiene su mecánica de suelo: las doce casillas con flechas (los metatiles 649-652 y 699-700 del tileset `viridian_gym`) empujan al jugador en esa dirección sin tocar las teclas, y el empujón solo termina al chocar con una pared o un personaje o al pisar una de las trece casillas amarillas con cuadraditos. Cada flecha que se pisa manda: si el jugador pasa por encima de otra que apunta a otro lado, la dirección pasa a ser la de la última (como en Rojo Fuego); la única que se ignora es la que lo devolvería de golpe por donde vino, para que dos flechas enfrentadas no reboten en bucle. Se guardan como `frSpins`/`frStops` en `data/kanto/firered.json` y el recorrido lo aplica `world.update`.

Las 30 placas del gimnasio de Azafrán teletransportan **a la placa de destino**, no a la primera casilla libre hasta ocho celdas más allá: al saltar dentro del mismo mapa el jugador aparece en la propia placa (o en la de al lado si algo la ocupa), así que el laberinto se recorre como en Rojo Fuego.

Cada `warp_event` conserva su destino: la puerta de la calle devuelve al frente de la puerta del pueblo y cada escalera/ascensor lleva a la planta enlazada en la casilla de su warp, de modo que entrar en una casa deja al jugador delante del felpudo y subir las escaleras abre la habitación de arriba. El reparto puerta → mapa y el grafo de warps están en `data/kanto/firered.json` y `FIRERED_DOORS`. El ascensor del centro comercial no necesita mapa propio: su botón (casilla sólida) abre un selector de planta y lleva a la casilla del ascensor de la planta elegida, así que no quedan casillas muertas. Sin convertir: solo los salones de enlace multijugador (Union Room, Trade Center).

### Propios (14, formato Tiled)

| Mapa | Tipo | Motivo |
| --- | --- | --- |
| `int_centro`, `int_tienda`, `int_casa`, `int_laboratorio`, `int_gimnasio`, `int_liga` | Plantillas | Reserva para puertas sin interior en el repo |
| `route12`, `route21n`, `route21s`, `route22`, `route23` | Rutas | Conectan Fucsia, Canela e Indigo con la red del repo (la 21 en dos tramos de 24×50, como el repo) |
| `mtmoon`, `rocktunnel` | Cuevas | Dungeons opcionales |
| `santuario` | Post-game | Altar de legendarios |

Los interiores y cuevas usan tilesets propios (`assets/maps/custom/interiores.tsx`, `cueva.tsx`); las rutas propias reutilizan el tileset exterior del repositorio. Generación: `node tools/build-kanto.mjs`.

La Ruta 21 ya no es un pasillo recto: cada tramo de 24×50 sigue un sendero serpenteante de dos casillas (`waypoints`), con lagunas (`lakes`) y salientes de roca (`cliffs`) que estrechan el paso, y sus entrenadores van repartidos por el camino (coordenadas propias en `TRAINERS`: Marina en el tramo norte; Brisa, Remo y Coral en el sur). Cada uno sigue conectando las bocas de arriba y abajo: pallet ↔ norte ↔ sur ↔ Canela.

## Automatizaciones de contenido

- `tools/build-data.mjs` genera la base de datos desde los CSV de PokéAPI en `tools/pokeapi/`:
  - 721 especies, 54 legendarios/míticos, 50 formas mega/primigenias.
  - 668 especies repartidas en 11 zonas; las 508 restantes (no legendarias) aparecen en los 6 pools rotativos del Parque Nacional.
  - Mapa explícito de Megapiedras con nombres en español; ninguna mega queda sin piedra.
- `tools/fetch-sprites.mjs` descarga los 771 sprites del set *bank* de pokemondb.net a 1,2 s por petición, con User-Agent identificable, reanudación y reporte en `assets/sprites/download-report.json`.
- `tools/build-kanto.mjs` importa los TMX del repositorio de Kanto, deriva colisiones/puertas, convierte los interiores de Rojo Fuego y sus plantas (`tools/build-firered.mjs`, con caché en `tools/.firered/`, siguiendo el grafo de `warp_events` del decomp) y genera los 14 mapas propios en Tiled (`tools/kanto-custom.mjs`).
- `tools/build-characters.mjs` lee las tablas y PNG de `tools/pokefirered`, recorta los 9 fotogramas de cada personaje y genera `assets/characters/` (65 hojas) con `characters-manifest.json` y `characters-data.js`.
- `tools/import-item-sprites.mjs` importa los iconos de objeto de `graphics/items/icons` del decomp siguiendo `src/data/item_icon_table.h`: 57 objetos con su sprite de 24×24 en `assets/items/`, con la paleta de `icon_palettes` cocida en el PNG (descarta el índice 0 como transparencia).
- `tools/import-battle-bg.mjs` trae los fondos de combate de `graphics/battle_terrain` del decomp: los tiles de cada terreno, la ventana de 30×14 casillas que se ve de su tilemap (64×32 en dos bloques), las paletas JASC (la propia del terreno y las alternativas de gimnasio, interior y Liga) y la capa animada (`anim.png` + `anim.bin`, tilemap de 32×14), todo en `assets/battle/`.

## Verificación realizada

| Prueba | Resultado |
| --- | --- |
| `node tools/build-data.mjs` | 721 especies · 350 evoluciones · 595 movimientos · 111 objetos · 50 formas · megas sin piedra: ninguna |
| `node tools/test-battle.mjs` | 40/40 combates simulados sin errores |
| Integridad de sprites | 771 PNG válidos (firma PNG y tamaño > 500 B) |
| `node tools/build-kanto.mjs` | 36 mapas (22 del repo + 14 propios), 3 tilesets, puertas derivadas y enlaces verificados sin celdas sólidas |
| Auditoría de conectividad, puertas e interiores | 99 mapas cargados (29 exteriores + 70 interiores): 0 warps duplicados, 0 warps sobre celdas sólidas, 0 NPCs sobre warps, 0 componentes de salida separados y 0 NPCs que corten el paso. Las 70 puertas de edificio tienen su interior con una boca de 3 casillas transitables en el borde inferior y salida al chocar contra él desde cualquiera de ellas; al salir se aterriza en la celda justo delante de la puerta exterior y al entrar se aparece una celda por encima de la puerta interior. Los 29 enlaces de ruta/ciudad anclan el warp al borde del mapa y cubren todo el hueco transitable del pasillo (195 celdas de borde con salida al chocar contra el límite, más 6 del corredor local de la Liga y el Santuario; 2–8 por boca), de modo que no hay que acertar un cuadrado concreto: las últimas casillas se pueden pisar y el cambio salta al chocar contra el borde; al llegar se aterriza en una celda interior libre junto al warp de destino (nunca sobre el warp), mirando hacia el interior, sin pasar por encima de NPCs ni de otras transiciones. Si dos carreteras comparten boca, el hueco se reparte en tramos contiguos. La Liga se entra por su puerta de Meseta Añil y comparte la misma regla. Los tejados se dibujan por encima del personaje y los carteles bloquean |
| Puertas y vallas en navegador | Entrada pisando la puerta de una casa de Paleta y salida a la calle; colisión de vallas, cancelas y carteles comprobada en los mapas afectados |
| Partida en navegador | Paleta renderizado, enlace Paleta→Ruta 1, puerta del laboratorio, gimnasio de Plateada con Brock (Medalla Roca), Hiedra con Mega-Aro, guardia y Malvo en la Liga, guardado y carga |
| Menús | Pokédex (151 celdas en Kanto, 6 pestañas), Equipo, Mochila, PC, Tienda, Guardar |
| Control de medallas | La Liga exige las 8 medallas; el guardia activa `liga_open` y Malvo inicia el Alto Mando |
| Scripts | Hiedra entrega Mega-Aro y Venusaurita; Silvano se une en Ruta 23; guardia y Malvo abren el Alto Mando en la Liga |
| Sprites de personajes | 65 hojas de pret/pokefirered, 9 fotogramas cada una, 0 fotogramas vacíos; 50 con animación de piernas y 15 estáticos por diseño del original |
| Sprites en navegador | Jugador (Red) camina abajo/arriba/derecha/izquierda; Brock visible en su gimnasio; Alto Mando y Malvo en la Sala de la Liga; PNJ y entrenadores con su clase |
| Iconos de objeto | 57 de los 111 objetos con sprite del decomp (incluye Balls, Pociones con sus cuatro paletas, piedras evolutivas, bayas, objetos equipados y el Mapa); las 50 Megapiedras y los objetos clave inventados siguen con el símbolo de su categoría. Mochila y tienda muestran los `<img>` cargados (`naturalWidth > 0`) sin errores en consola |
| Las cuatro escenas, jugadas en partida | Recorrido real de los cuatro guiones (con el teclado simulado y la interfaz de combate): Hiedra en la Ruta 3 (5 cajas la primera vez, entrega del Mega-Aro —`bag['megapiedra-aro']=1`— y flags `hiedra_lore`/`hiedra_done`/`hiedra_blessing`; la segunda visita se queda en 3 cajas sin las explicaciones), el avistamiento de la Ruta 4 (4 cajas y `silvano_seen`), Malvo en Carmín (2 cajas, combate ganado por Silvano y `malvo_carmin_win`/`malvo_carmin_done`, +1500 ₽) y la unión de la Ruta 23 (6 cajas y Silvano al equipo en el segundo hueco: nv 40, amistad 90, Rama Primigenia/Drenadoras/Bomba Germen/Meditación, 150 PS, flag `silvano_joined`). Con amistad 90 desobedeció una vez («usa un movimiento al azar por su cuenta»), como marca el diseño |
| Explicación del Mega-Aro una sola vez | Las dos cajas nuevas de Hiedra (el Aro tallado del bosque y las Megapiedras arrancadas del Ánima) van detrás de `hiedra_lore`, que se fija tras decirlas. Simulado con la lógica de `runScript`: primera visita 7 pasos (las dos explicaciones + entrega del Aro y de la Megapiedra inicial) y siguientes 3 cajas (saludo, «El Mega-Aro ya es tuyo» y el aviso de Silvano) |
| Carné del jugador y nivel máximo | Fuera el HUD de la pantalla (dinero, medallas y nombre del mapa): todo eso, más nombre, insignias, Pokédex, equipo/caja y tiempo, vive en **🪪 Carné** dentro del menú de pausa, con el retrato de Rojo recortado de `assets/characters/red.png`. El carné incluye el **nivel máximo**, calculado en `src/game/levelcap.js` como un nivel por encima del Pokémon más fuerte del siguiente líder (0 medallas → 15 Brock, 1 → 22 Misty, 2 → 25 Surge, 3 → 30 Erika, 4 → 44 Koga, 5 → 44 Sabrina, 6 → 48 Blaine, 7 → 51 Giovanni; con las ocho, Alto Mando y Campeón → 58). `gainExp(poke, exp, cap)` corta en el tope y, si ya está en él, no acumula experiencia; `Battle` recibe `levelCap` desde `startBattle`. Verificado: desde nv 5 con 999 999 de EXP se queda en 15, desde 14 llega a 15, un nv 40 no gana nada; abriendo el carné en partida real aparecen 3 000 ₽, 0/8 medallas con ocho puntos, «Nivel máximo Nv. 15 — Brock, su mejor Pokémon es Nv. 14», y al añadir la Medalla Roca pasa a Nv. 22 (Misty) con un punto encendido |
| Caminar sin saltitos | `World.drawPlayer` sumaba un balanceo vertical (`sin(p.walking / 60) * 2`) al pie del sprite y alternaba la pose cada 110 ms, independiente del paso: con la marcha a 0,16 casillas por fotograma el personaje se veía botando. Ahora avanza 4 px exactos por fotograma (0,125 casillas → 8 fotogramas / 133 ms por casilla), la pose (fotogramas 3 y 4 de la hoja) cambia una vez por casilla con `(x + y) % 2`, no hay rebote y el sprite se dibuja en píxeles enteros. Medido llamando a `world.update(16, {isDown: 'down'})`: 192, 196, 200… 224 (8 pasos por casilla) y el pie siempre a 32 px de `py` |
| Prólogo en casa y en el laboratorio | Tejo y Mamá ya no están clavados en mitad de Pueblo Paleta: la partida arranca dentro de la casa del jugador, Mamá presenta al profesor y él te lleva al laboratorio con un paso `warp` nuevo en `runSteps`. Toda la historia (Ánima, Silvano, medidor, sombra) y la elección de inicial ocurren allí. En la casa, la mamá del repo pasa a `script: mama` (nombre en español, sin su frase en inglés); Tejo se coloca junto a ella solo mientras no esté `intro_done`, y al ponerlo se limpia la caché de interiores para que desaparezca. Verificado jugando de principio a fin: 14 cajas en casa/laboratorio, `Bulbasaur` nv 5, 10 Poké Balls, 3 Pociones, Pokédex, mapa, flags `starter_bulbasaur`/`has_starter`/`intro_done`; en la calle ya no queda ningún NPC de guion, la casa queda solo con Mamá y las puertas de casa y laboratorio devuelven a la calle en (12,8) y (22,14). Pulido de textos para que cuadren con el interior: la bandeja ya no «sale del laboratorio» sino de un cajón de la mesa, la sombra cruza «al otro lado de la ventana del laboratorio» (antes «por la calle») y Tejo despide con «cuando salgas, la Ruta 1 sube al norte del pueblo» en vez de «ahí fuera». Reprobado con recarga forzada sin caché: arranque en `int:pallet:casa:12:7` en (6,8) con Mamá y Tejo, 5 cajas de presentación, salto al laboratorio y 9 cajas de historia, elección de Bulbasaur y —andando de verdad, con la flecha abajo desde (6,11)— salida por la puerta del laboratorio a Pueblo Paleta en (22,14) |
| Megaevolución sin gastar turno | `doTurn` ya no termina el turno tras megaevolucionar: tras `tryMega` pide movimiento y resuelve `fight`, así que el ataque sale en el mismo turno con los stats de la mega (el daño usa `statsOf`, línea 602). La forma dura todo el combate: no se limpia al cambiar de Pokémon (solo etapas y volátiles en `switchOut`) y sí al debilitarse o al acabar la batalla. También apareció y se arregló que `playerSwitch` llamaba a `switchOut`, que no existía: cambiar de Pokémon lanzaba TypeError. Verificado con una batalla instrumentada: Charizard + Charizardita X → «¡Charizard ha megaevolucionado en Mega Charizard X!», «Charizard usó Ataque Ala», 190 PS de daño en el mismo turno, atk 91→137; tras cambiar y volver seguía mega; al caer, `battleMega` vuelve a null. Reprobado en partida real con los menús de combate (Charizard nv 50 + Charizardita X contra un Chansey de 999 PS dormido): ✨ Megaevolucionar → Ataque (87→149 de Ataque) → «¡Charizard ha megaevolucionado en Mega Charizard X!», «Charizard usó Ataque Ala», «Chansey pierde 351 PS» y «Chansey sigue dormido» en el turno 1→2; tras 🔄 Equipo a Pidgey y volver, Charizard sigue mega con 149 de Ataque; el menú ya no ofrece ✨ |
| Iconos en el menú de combate | Las órdenes ya no llevan la definición debajo («Elige movimiento», «Cambiar Pokémon»…): son icono + nombre (⚔️ Luchar, 🎒 Mochila, 🔄 Equipo, 🏃 Huir, ✨ Megaevolucionar) y los botones bajan a 38 px sin sublínea. Los movimientos cambian la frase de texto por fichas: tipo en píldora de color, clase (⚔/✦/◌), poder (◆) y precisión (◎). Verificado instanciando `BattleUI` sobre una batalla real: 4 botones con icono y 0 sublíneas, y Placaje/Gruñido con fichas Normal · ⚔ · ◆ 40 · ◎ 100 |
| Objeto equipado en el PC | Las dos listas de `pcScreen` (equipo y caja) usan el mismo `heldChip()` que Equipo y ficha y llaman a `paintIcons` tras cada `draw()`, así que al mover un Pokémon entre equipo y caja el icono se repinta. Comprobado abriendo el PC desde el menú: Bulbasaur «Nv. 5 · 20/20 PS Restos», Charizard de la caja «Nv. 24 Charizardita X» (gema teñida) y Pidgey sin objeto sin chip; icono 18×18, retrato 52×52 y las tres filas a la misma altura (70 px) |
| Objeto equipado en Equipo y ficha | Las filas de `partyScreen` pintan el icono (`iconTag` + `paintIcons`, con el teñido de Megapiedras incluido) y el nombre del objeto junto a los PS, y `summary` añade la línea «Objeto:» con el mismo icono o «ninguno». Medido en partida: Bulbasaur con Restos y Charizard con Charizardita X muestran icono cargado y nombre en su fila; la ficha del Charizard dice «Objeto: Charizardita X» con icono teñido y el retrato sigue a 52 px en la fila y 72 px en la ficha, con el icono a 18×18 |
| Iconos de Megapiedras y piedras inventadas | pret/pokefirered no tiene icono de Megapiedra, así que se importa su gema de Rubí/Zafiro (`gItemIcon_Gem` → `assets/items/gema.png`) y `src/ui/item-icon.js` repinta la paleta por tipo primario de la mega conservando la luminancia; las cinco piedras y el Mega-Aro llevan color propio y la Pokédex usa la caja de MT (`gItemIcon_TMCase`). Medido pintando los 111 objetos del juego: 111 con sprite y 0 símbolos ◆ (Charizardita X 179,105,52 naranja; Gengarita 107,83,149 morado; Venusaurita 103,154,77 verde; Mewtwonita X 183,48,89 rosa; Mega-Aro 189,151,43 oro) |
| Prólogo antes del compañero | El intro de Paleta ahora encadena, antes de la elección, el descompás del medidor del laboratorio, las tres Poké Balls encendiéndose y la sombra de cuernos dorados cruzando la calle: 8 cajas de diálogo leídas enteras en partida nueva y la elección sigue entregando el Pokémon. Tejo pasa a la puerta de su laboratorio (21,14) y Mamá a la de casa (12,17); el Capataz de Azafrán salía sobre una casilla de puerta sólida (35,22) y ahora está delante de la torre (39,23). Los NPC ya no dibujan su nombre encima: la franja sobre la cabeza de Tejo queda con 60/780 píxeles oscuros (sombra del muro, no el rectángulo de la etiqueta) |
| Hilo de Silvano en los diálogos | Tejo, Hiedra, el avistamiento de la Ruta 4, Malvo en Carmín, el Capataz de Azafrán, la unión de la Ruta 23 y la Liga cuentan la trama del Skiddo (el Ánima como su vida, el Aro tallado del bosque frente a las Megapiedras arrancadas, la cura de Lía y la Rama Primigenia). Verificado en partida nueva: los 4 diálogos del prólogo se leen enteros, la elección de compañero sigue dando el Pokémon y la caja más alta (102 px de 216) no desborda |
| Paletas del Alto Mando | Nívea, Marcial, Espectra y Drakon pelean en la Sala de la Liga con `indoor:lorelei/bruno/agatha/lance` y Malvo con `champion`: las cinco pieles dan imágenes distintas (58 % de los píxeles cambian entre dos miembros y el 100 % frente al Campeón). En un combate real contra Nívea en `int:indigo:liga:0:0` el terreno es `indoor:lorelei` y el campo pintado coincide píxel a píxel con esa piel |
| Capa animada del combate | Agua, cueva y hierba componen su banda de primer plano (256×112) y cambian de fotograma con el tiempo (hash de la franja distinto cada ~0,8 s); quitar la capa cambia el dibujo, así que se pinta de verdad. En agua se mece en horizontal (amplitud 24 px), en cueva sube y baja 2 px |
| Fondos de combate | 10 terrenos/paletas compuestos sin huecos (hierba, hierba alta, cueva, agua, arena, edificio de gimnasio, interior 1/2 y Liga); en un combate salvaje real en Ruta 1 (`longgrass`) el píxel de pantalla coincide con el del fondo compuesto, y `terrainFor` elige bien en gimnasio, Liga, casa, cueva, mar, hierba alta y arena |

## Incidencias y decisiones

- **B-01** Formas mega con tipos `null` por un `map` sobre cadenas → corregido en el generador.
- **B-02** Los menús de equipo y mochila resolvían la promesa con `null` al cerrar antes de seleccionar → corregido con guardas de resolución.
- **B-03** Pyroar usaba el slug `pyroar-male` (404) → se descargó `pyroar.png` como `668.png`.
- **B-04** Una megaevolución imposible podía repetir el menú en bucle → ahora el botón desaparece y el turno continúa.
- La descarga de sprites se interrumpió en 660/771 tras reiniciarse el entorno; se reanudó con el mismo script y terminó con 771 archivos válidos.
- No se usan dependencias externas ni build: solo `node` para servir y regenerar datos.

## Limitaciones

- Sin combates dobles, clima persistente ni animaciones de sprites de combate.
- Intercambios sustituidos por la Piedra Vínculo.
- Los sprites de combate son estáticos y algunos movimientos de contraataque se simplifican.
- Los líderes de gimnasio y algunos PNJ no tienen ciclo de caminar en pret/pokefirered: se muestran estáticos, como en el original. La asignación de clases es una tabla curada, no un volcado automático de todo el repositorio.

## Cómo comprobar

```bash
node tools/build-data.mjs
node tools/test-battle.mjs
node tools/serve.mjs
# Abrir http://127.0.0.1:8080/ y http://127.0.0.1:8080/progreso.html
```
