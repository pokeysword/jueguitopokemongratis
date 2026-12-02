# GDD · Pokémon: La Senda Esmeralda

## 1. Ficha

| Campo | Valor |
| --- | --- |
| Título | Pokémon: La Senda Esmeralda |
| Género | RPG por turnos / aventura |
| Plataforma | Navegador (HTML5 Canvas + JS), teclado y táctil |
| Idioma | Español de España |
| Región | Kanto (mapas Tiled del repositorio + mapas propios) |
| Duración | 6–9 h para la historia principal; post-game de legendarios |
| Público | Fans de Pokémon de 1.ª a 6.ª generación |
| Motor | Módulos ES propios con cargador Tiled, sin dependencias ni build |

## 2. Pitch

El Bosque Esmeralda lleva mil años latiendo bajo Kanto. Su guardián, un Skiddo inmortal llamado **Silvano**, mantiene el Ánima: la energía que hace posible que humanos y Pokémon vivan en equilibrio. Cuando el **Team Umbral** empieza a drenarla para fabricar Megapiedras artificiales, el jugador recibe del **Prof. Tejo** su primer Pokémon y una Pokédex, y recorre ocho gimnasios hasta la Liga para descubrir que el líder del Team Umbral, **Malvo**, no busca poder: busca despertar a su hija Lía de un coma de tres años.

## 3. Historia y capítulos

La historia original se conserva, pero ahora ocurre sobre la geografía real de Kanto y sus ocho gimnasios canónicos.

1. **Pueblo Paleta.** Nadie espera en mitad de la calle: la partida empieza dentro de casa (`int:pallet:casa:12:7`), donde Mamá presenta al Prof. Tejo. En vez de un salto, el prólogo se anda: Tejo sale por la puerta de casa, el jugador le sigue a pie, lo encuentra esperándole en la calle (`tejo_calle`) y bajan juntos hasta el laboratorio (`int:pallet:laboratorio:22:13`) con el paso `escort`; dentro, el jugador se planta en la casilla de al lado del profesor y los dos se miran (paso `walk` con el id del NPC), y allí explica el Ánima y el hilo de Silvano, el medidor se descompasa, las tres Poké Balls se encienden y una sombra de cuernos dorados pasa ante la ventana, de modo que el guardián parece estar mirando la elección. Después entrega a Bulbasaur, Charmander o Squirtle, 10 Poké Balls, 3 Pociones, Pokédex y mapa. La Ruta 1 sale al norte. Los NPC no llevan el nombre flotando encima: se les reconoce por su sprite y se presentan al hablar. Esos paseos tienen un solo animador: los guiones solo piden casilla (`walk`, `npcWalk`, `escort`, `npcRemove` en `runSteps` llaman a `walkTo`) y `world.pathTo` calcula el camino con BFS sobre `world.blocked`; el paso lo interpola el propio mundo, `world.update` para el jugador y `world.updateNpcs` para los NPC, a la velocidad de la marcha normal. `drawNpc` dibuja en `n.px/n.py` y cambia la pose mientras el NPC anda; si no hay camino, el guion avisa por consola y el actor se queda donde está en vez de teletransportarse.
2. **Ciudad Verde y Ruta 2.** Primeros entrenadores y llegada a Ciudad Plateada.
3. **Ciudad Plateada.** Gimnasio de Roca (Brock, Medalla Roca).
4. **Ruta 3.** La Maestra Hiedra entrega el **Mega-Aro** y la Megapiedra del inicial.
5. **Ruta 4 y Monte Luna.** Primer avistamiento de Silvano; cueva opcional con encuentros.
6. **Ciudad Celeste.** Gimnasio de Agua (Misty, Medalla Cascada).
7. **Rutas 5–6 y Ciudad Carmín.** Gimnasio Eléctrico (Teniente Surge, Medalla Trueno).
8. **Ruta 7 y Ciudad Azulona.** Gimnasio de Planta (Erika, Medalla Hoja) y primera escena de Malvo.
9. **Rutas 8–10, Pueblo Lavanda y Túnel Roca.** El Team Umbral en Ciudad Azafrán; gimnasio Psíquico (Sabrina, Medalla Mente).
10. **Rutas 11–12 y Ciudad Fucsia.** Gimnasio de Veneno (Koga, Medalla Alma).
11. **Ruta 21 e Isla Canela.** Gimnasio de Fuego (Blaine, Medalla Llama).
12. **Ciudad Verde.** Gimnasio de Tierra (Giovanni, Medalla Tierra), el octavo.
13. **Rutas 22–23.** Silvano acepta unirse al equipo al nivel 40 (Planta/Hada).
14. **Meseta Añil.** Alto Mando (Nívea, Marcial, Espectra, Drakon) y Campeón Malvo con Mega Houndoom. Se pelea sala por sala, en las cinco salas que el repositorio trae para la Liga: al vencer a cada miembro se abre la puerta de la siguiente. La puerta de entrada, en la Meseta Añil, solo abre con las **ocho medallas** (`minBadges` del warp en `kanto-links.js`, comprobado al pisarla): el guardia de la Liga espera junto al umbral, avisa de las medallas que faltan y, sin ellas, el jugador se queda en el escalón de delante. Al entrar se aparece en la casilla del enlace (6,11), el umbral de la puerta inferior del repo: esas puertas caen en el muro del borde con el umbral sólido, así que `openDoorThresholds` (`src/game/kanto.js`) abre la casilla de delante cuando a dos pasos ya hay suelo (las salas de Nívea, Marcial y Espectra), y así la puerta sirve también para salir. Al vencer al Campeón el equipo queda registrado en el **Salón de la Fama**, la sala al norte de la del Campeón: su placa se lee al entrar (nombre, fecha y el equipo en páginas de tres) y la puerta solo se abre con `champion_win`.
15. **Epílogo.** Lía despierta, el bosque respira y se abre el **Santuario Esmeralda** con 54 legendarios.

## 4. Mundo

### 4.1 Mapas del repositorio

La base del mundo es [Shipairtime/Pokemon-Kanto-Tiled-Maps](https://github.com/Shipairtime/Pokemon-Kanto-Tiled-Maps), importada a `assets/maps/kanto/` conservando la estructura y las rutas relativas de sus tilesets. Contenido real verificado antes de integrar:

- **22 mapas `.tmx`** de Tiled 1.10/1.11.2, ortogonales, `tilewidth`/`tileheight` de **32 px**, `infinite="0"`.
- **11 ciudades**: Pallet, Viridian, Pewter, Cerulean, Vermilion, Celadon, Lavender, Fuchsia, Saffron, Cinnabar e Indigo Plateau (27×20 a 66×56 tiles).
- **11 rutas**: Ruta 1 a Ruta 11, algunas de 90×26 o 118×34 tiles.
- **Tilesets externos** `.tsx`: un único exterior (`Outside1 Spring.tsx`, 4.544 tiles, imagen de 256×18.176) para todos los mapas, más tilesets de interiores, gimnasios, cuevas, tienda, torre, etc. que el repositorio incluye pero **no usa en ningún mapa**.
- **Capas de tiles**: `Ground`, `Water`, `Shore`, `Paths`, `Objects`, `Buildings`/`Building`, `Trees`, `Mountains`/`Mountain`, `Grass`, `Arch`.
- **No hay** capas de objetos (`<objectgroup>`), propiedades de tiles, colisiones, puertas, transiciones, encuentros ni puntos de aparición. `nextobjectid` es 1 en todos los mapas.
- **No hay README ni licencia**: la API de GitHub devuelve `license: null`. Se documenta en `CREDITS.md` y en el panel de progreso.

### 4.2 Cómo se derivan colisiones, puertas y transiciones

El repositorio solo aporta arte. El importador `tools/build-kanto.mjs` genera `data/kanto/maps.js|json` y aplica reglas explícitas, documentadas aquí:

- **Colisión:** una celda es sólida si tiene tile en `Buildings`, `Building`, `Trees`, `Mountains`, `Mountain`, `Water` o `Arch`. Además, las vallas del layer `Objects` (GIDs 1351–1734 y 2369–2393, más el seto 951), los carteles (GIDs 1305–1307), los buzones (GIDs 1323–1324), las estatuas de la explanada de la Meseta Añil (GID 1311) y sus pedruscos (GIDs 1319 y 1327) bloquean el paso, igual que el resto de props con volumen del layer (`PROP_GIDS`): setos y arbustos (740, 921–923, 929–931, 937, 950, 952, 1300), piedras y rocas (1066–1102), la boca de cueva decorativa de Ciudad Celeste (1071 y 1075), postes y vallas (1091, 1095, 1629) y las macetas, papeleras, farolillos y bicicletas aparcadas (945–947, 1315–1316, 1333–1334, 1340–1349). Solo siguen siendo decorativos los que son arte de suelo: las flores (1308 y 1309) y el borde de ladrillo (1083, 1087 y 1101), que se dejó pisable porque es el único paso en varios corredores de una casilla y bloqueaba rutas enteras. `PROP_PASS` reúne las dieciséis casillas de prop que tienen que seguir transitables por ser el único paso entre dos tramos de la calle principal, y el importador no las marca sólidas sin borrar el tile, así que el dibujo no cambia. Las cancelas necesarias para no cortar rutas están en `OPEN_GATES` y se dibujan como huecos en la valla; también se retira el prop que haya justo delante de una puerta (antes solo las vallas), para no perder entradas, y `tools/audit-kanto-mapas.mjs` comprueba en cada cambio que todas las salidas de borde, puertas y enlaces sigan en la calle principal del mapa.
- **Edificios:** se libera la fila superior del tejado para quitar la colisión de más. Los tejados (tiles de edificio que tienen otro edificio debajo) se dibujan en una capa posterior a los personajes, de modo que el jugador queda oculto al pasar por detrás. El resto del edificio es sólido salvo la celda de la puerta, que es transitable y lleva el warp de entrada. Las puertas sin acceso real a la calle (patios cerrados, agua o un cartel delante) no generan warp para no dejar al jugador atrapado.
- **Hierba alta:** celdas con tile en la capa `Grass`; activan encuentros de la zona asignada al mapa.
- **Puertas:** se agrupan los tiles de edificio en componentes conexas y se elige la puerta curada de `DOOR_TYPES` o, si no existe, el centro de la fachada inferior. El warp se coloca en la propia celda de la puerta (`door: true`), que queda transitable: se activa al pisarla, sin necesidad de chocar (`bump`). Al entrar se aparece una celda por encima de la puerta interior; al salir se reaparece en la celda justo delante de la puerta exterior. Si esa celda no fuera transitable, `townSpawnNear` usa la más cercana de la calle principal, nunca un jardín cerrado.
- **Transiciones entre mapas:** declaradas a mano en `LINKS` con coordenadas verificadas contra la máscara de colisión (script de auditoría incluido en la verificación). En cada enlace de ruta/ciudad el warp no es un cuadrado suelto: se ancla al **borde del mapa** en el sentido de la marcha y cubre **todo el hueco transitable** del pasillo (2–8 casillas; `linkBand` en `kanto.js`). El ancla es la celda de borde alcanzable más cercana a la coordenada del enlace, se calcula con un BFS sobre las celdas transitables y se limita a 8 casillas para que un borde abierto (playas) no se convierta en un teleport enorme. Si dos enlaces comparten boca (las dos carreteras del norte de Carmín), el hueco se reparte en tramos contiguos para que ambos destinos sigan accesibles. Al llegar se aterriza en una celda transitable **interior y libre** junto al warp de destino, nunca sobre el propio warp; se prioriza el sentido de la marcha y el centro del mapa, y el personaje mira hacia el interior. Las últimas casillas del mapa son transitables y el cambio salta al chocar contra el borde: el warp es `edge` cuando su casilla es la del límite y su dirección de salida apunta fuera del mapa (`edgeWarpAt` en `world.js`), de modo que se puede caminar por la fila/columna del borde y solo se cambia de mapa al intentar salir. Las salidas de edificio siguen la misma regla: el interior abre una boca de 3 casillas en su borde inferior (la genera `tools/kanto-custom.mjs`, con el arte de puerta en el centro) y cualquiera de ellas saca al mismo punto delante de la puerta exterior, de modo que dentro también se pisa la última fila y se sale al chocar contra ella. Cuando el mapa no tiene borde alcanzable en ese sentido (la meseta de la Liga) se usa el corredor local de la coordenada. Las puertas de edificio conservan su entrada a una celda por encima de la puerta y su salida delante de la puerta. Las cuevas, la Liga y el Santuario usan `SPECIAL_WARPS`; las puertas se deduplican por celda.
- **Senderos de conexión:** `OPEN_PATHS` en `tools/build-kanto.mjs` retira árboles/montañas de celdas concretas para que las dos salidas de una ruta queden en la misma zona transitable. Se aplican a Rutas 2, 4, 5, 6 y 10 y a Azafrán; el mapa guarda la lista en `open` y los senderos se ven como huecos de suelo, sin atravesar edificios ni agua.
- **Eventos:** al no haber capa de objetos, los NPCs, entrenadores, carteles y escenas se colocan por datos (`SCRIPTED_NPCS`, `TRAINERS`, `SIGNS` en `src/game/story.js`) sobre coordenadas que se reajustan a la celda transitable más cercana. La colocación reserva warps, accesos a puertas, celdas `open` y su halo de 1 tile, y evita solaparse entre sí: ningún NPC puede cortar una transición ni el paso por un sendero.

### 4.3 Mapas propios e interiores importados

**Interiores:** los edificios usan los mapas reales de Rojo Fuego ([pret/pokefirered](https://github.com/pret/pokefirered)). `tools/build-firered.mjs` lee el `map.json` de cada interior (`PalletTown_ProfessorOaksLab`, `<Ciudad>_Gym`, `<Ciudad>_PokemonCenter_1F`, `<Ciudad>_Mart`, las casas de cada ciudad, `PokemonTower_1F`, `CinnabarIsland_PokemonLab_Entrance`), su layout (`data/layouts/<Layout>/map.bin`) y los tilesets GBA (`data/tilesets/primary|secondary/*`: `metatiles.bin`, `metatile_attributes.bin`, `tiles.png` y paletas JASC). Cada bloque es un metatil de 16×16 compuesto por 8 entradas de 16 bits (4 de la capa inferior y 4 de la superior, con giro y paleta); se compone, se escala ×2 y se emite una hoja PNG por mapa con los metatiles usados. La colisión sale de los bits 10-11 del bloque. El reparto puerta → mapa es por reglas (`pickFor` en el propio fichero): gimnasio → `<Ciudad>_Gym`, centro → `<Ciudad>_PokemonCenter_1F`, tienda → `<Ciudad>_Mart`, laboratorio → el del Prof. Oak o el de Canela, torre → `PokemonTower_1F`, y las casas de cada ciudad en orden, con casas de reserva para las fachadas que no tienen edificio propio. Los enlaces se guardan en `data/kanto/firered.json` y `FIRERED_DOORS` (`data/kanto/maps.js`): la puerta lleva a la celda libre delante del felpudo (no a la escalera) y **cada `warp_event` conserva su destino**. El conversor sigue el grafo de warps del decomp, así que las escaleras, ascensores y azoteas generan su propia planta (`PalletTown_PlayersHouse_2F`, `CeladonCity_DepartmentStore_2F`…`_Roof`, `PokemonTower_2F`…`7F`, `CinnabarIsland_PokemonLab_Lounge`/`_ResearchRoom`/`_ExperimentRoom`, `<Ciudad>_PokemonCenter_2F`): al pisarlas se llega al mapa enlazado en la casilla del warp de destino, y al volver a la planta baja se reutiliza la misma instancia `int:` del edificio (con sus NPC). Los teletransportes dentro del mismo mapa (las 30 placas del gimnasio de Azafrán) conservan la casilla exacta de la placa de destino en lugar de buscar una casilla “libre de warps” cercana, que deshacía el laberinto. Los salones de enlace multijugador (Union Room, Trade Center) se quedan fuera porque no tienen salida propia. La Liga entra por la sala de Nívea (`FIXED_INTERIORS` en `kanto.js`: la puerta de la Meseta Añil no cuelga de un pueblo del repo, así que se enlaza a mano), y el grafo de warps del decomp trae las otras cuatro salas y el Salón de la Fama. Cada puerta del Alto Mando es el `warp_event` real de la sala y se abre al vencer al miembro anterior (`LEAGUE_GATES`, campo `require` del warp, comprobado en `doWarp`); la salida inferior de la sala de Nívea lleva al Centro Pokémon de la Meseta, que a su vez sale a la puerta de la Liga en la Meseta Añil. El ascensor del centro comercial tampoco se convierte (el decomp no incluye el `tiles.png` de `gTileset_SilphCo`), pero su botón sí funciona: es una casilla sólida del muro que se activa al chocar con ella (`bump`), abre un selector de planta (1F-5F, sin la planta actual) y lleva a la misma casilla del ascensor en la planta elegida.

**Personajes:** los NPC fijos (enfermera, dependiente, líder del gimnasio y el profesor/ayudante del laboratorio) se colocan en las coordenadas de los `object_events` del mapa del repo (`OBJ_EVENT_GFX_NURSE`, `_CLERK`, `_BROCK`…, `_PROF_OAK`), con su orientación, así que la enfermera queda detrás del mostrador y el líder al fondo de la sala. Para hablar con quien está tras un mostrador, `world.npcInFront()` mira una casilla más allá si la de enfrente es sólida. La casilla del repo se respeta tal cual (`World.fillKantoInterior`, `exact()`) aunque el suelo sea alfombra, hierba o camino, y solo si está ocupada se usa la casilla pisable más cercana: nunca se cae al centro de la sala cuando el mapa trae el `object_event`. En el laboratorio de Pueblo Paleta el personaje del repo es Oak, así que ahí está el Prof. Tejo con su sprite (`prof_oak`) y su guion (`tejo_lab`). Solo si el mapa no trae ese personaje (casas) se usa el centro de la sala como antes. En la casa del jugador, la mamá del repo (`fr_PalletTown_PlayersHouse_1F`) pasa a llamarse Mamá, con sprite `mom` y guion `mama`, en vez de su frase en inglés; el Prof. Tejo se sienta junto a ella mientras `intro_done` no esté puesto, y al terminar el prólogo se vacía la caché de interiores para que la casa se reconstruya sin él.

El resto de `object_events` se convierte también en NPC secundarios (ayudantes de Oak, viandantes de centros y tiendas, entrenadores de gimnasio): cada uno en su celda y con su orientación. Su nombre y su diálogo salen del propio decomp: `tools/build-firered.mjs` sigue el script de cada `object_event` en `data/maps/<Mapa>/scripts.inc` (`msgbox`, `trainerbattle_single`, `call`/`goto` de sus ramas) hasta la frase en `text.inc`, la pasa a las páginas del diálogo del juego y usa el nombre del entrenador (`.trainerName` de `src/data/trainers.h`) o el que va delante de la frase («BILL:», «MR. FUJI:»); los entrenadores dicen su presentación y su frase de después del combate. Los objetos invisibles (`graphics_id` 0 / `MOVEMENT_TYPE_INVISIBLE`, chismosos del post-game) no se convierten, y solo si el repo no trae nada se usa el nombre y la frase de reserva por gráfico, con la paleta según su sprite, y los que llevan `trainer_type` distinto de `NONE` son entrenadores combatibles. Su equipo lo arma `world.gymTrainerTeam()`: dos Pokémon distintos del tipo principal del gimnasio (Kanto, sin legendarios ni crías/capullos de BST < 300, con fuerza parecida entre sí y sin superar el nivel del gimnasio), y el nivel sube con su posición en el edificio —el más flojo junto a la puerta, el más duro junto al líder— quedando siempre por debajo del Pokémon más flojo del líder, para que la tropa no desequilibre el gimnasio. Los entrenadores genéricos de antes (`gt1`/`gt2`) solo se añaden si el repo no trae ninguno para ese gimnasio. `world.addExtraNpc()` coloca a cada secundario en su celda y comprueba después que el edificio siga siendo recorrible de principio a fin (`pathsReachable`: todas las salidas, contando los teletransportes del gimnasio de Azafrán, y el líder del gimnasio —salvo en los que lo esconden tras un enigma—); si no, prueba la celda libre más cercana y, en último caso, no lo coloca. Nunca se pone un NPC sobre un warp. El filtro de «objetos que no son personas» del conversor ancla los nombres (`_ROCK_`, `_TREE_`…) para no confundir a los `ROCKER` o los `ROCKET_M` con rocas o árboles.

**Plantillas propias:** cuando una puerta no tiene interior en el repo se usa la plantilla genérica. Las plantillas, las rutas 12/21/22/23 y el Santuario se generan en formato Tiled con `tools/kanto-custom.mjs` (TMX + TSX + PNG propios, 32 px, mismo estilo). Las cuevas ya no se dibujan aquí: Monte Luna y Túnel Roca se convierten del decomp (`generateCaves` en `tools/build-firered.mjs`), con sus plantas y escaleras reales. Las cuatro bocas de superficie se anclan al arco oscuro que dibuja la capa `Mountain` (GID 1071): el warp va en la casilla de camino que queda justo debajo del arco —Ruta 4 en (29,20) y (42,20), Ruta 10 en (8,25) y (8,63)— y las salidas de `CAVE_SURFACE` aterrizan en el camino de delante, no sobre el propio warp, para que se vea por dónde se entra. Sus plantas traen también los objetos del suelo del repo: `generateCaves` lee los `object_events` con `ITEM_BALL`/`FOSSIL`, saca el objeto del `finditem` de `data/scripts/item_ball_scripts.inc` o del `giveitem_msg` del guion del mapa, lo traduce a un objeto de `data/items.json` y lo guarda en `frItems`; `src/game/kanto.js` lo convierte en una bola que se recoge al pisar la casilla, con su bandera en la partida. Los `bg_events` ocultos (las setas de Monte Luna B1F, la piedra lunar y el éter de B2F) se colocan igual, visibles, porque el juego no tiene Buscaobjetos; una bola que en el decomp cae sobre roca se mueve a la casilla pisable más cercana. Las dos MT y el Repelente se quedan fuera: el juego no tiene sistema de MT ni de repelente. El arte se dibuja en una rejilla lógica de 16×16 y se escala ×2, igual que los tiles GBA del repositorio, para que interiores y cuevas tengan la misma densidad de píxel que el exterior: suelo de tabla larga, muro con zócalo verde, mostrador, puerta, felpudo en la boca de salida, mesa, planta y ventana (ventanas en el muro del fondo de cada sala):

| Propios | Uso |
| --- | --- |
| `int_centro`, `int_tienda`, `int_casa`, `int_laboratorio`, `int_gimnasio`, `int_liga` | Plantillas de reserva para puertas sin interior en el repo |
| `fr:<Mapa>` (85) | Interiores convertidos de `pret/pokefirered`: 52 edificios con puerta a la calle y sus plantas enlazadas, más las seis salas de la Liga (`PokemonLeague_LoreleisRoom`, `_BrunosRoom`, `_AgathasRoom`, `_LancesRoom`, `_ChampionsRoom` y `_HallOfFame`), con sus personajes (principales y secundarios) en las celdas del repo |
| `route12`, `route21n`, `route21s`, `route22`, `route23` | Rutas que faltan para conectar Fucsia, Canela e Indigo con el resto. La Ruta 21 son dos tramos de 24×50 encadenados, como `Route21_North`/`Route21_South` de `pret/pokefirered`, y cada tramo serpentea con curvas de dos casillas entre lagunas y salientes de roca (opciones `waypoints`, `lakes` y `cliffs` de `route()` en `tools/kanto-custom.mjs`), con entrenadores repartidos por el camino |
| `mtmoon`, `mtmoon_b1f`, `mtmoon_b2f`, `rocktunnel`, `rocktunnel_b1f` | Cuevas convertidas de `pret/pokefirered` (`MtMoon_1F/B1F/B2F`, `RockTunnel_1F/B1F`) con sus escaleras y sus dos bocas de superficie |
| `santuario` | Altar del post-game |

Las rutas propias reutilizan el tileset `Outside1 Spring` del repositorio; las plantillas de interior usan el tileset propio creado para esta integración y los interiores y cuevas reales, los tilesets GBA del decomp.

### 4.4 Geografía y encuentros

| Zona | Mapas | Zona de encuentro |
| --- | --- | --- |
| Sur | Paleta, Ruta 1, Verde, Ruta 2 | ruta1 / bosque_verdoso |
| Oeste | Plateada, Rutas 3–4, Monte Luna, Celeste | cueva_gris / ruta_costa |
| Centro | Rutas 5–8, Carmín, Azulona, Azafrán, Lavanda | ruta_costa / ciudad_azulona / ruta_sombra |
| Este | Rutas 9–11, Túnel Roca | ruta_ceniza / central_electrica / ruta_mar |
| Sur profundo | Rutas 12 y 21, Fucsia, Canela | ruta_mar / isla_canela |
| Liga | Rutas 22–23, Indigo | ruta_anil |
| Post-game | Santuario | santuario_esmeralda |

### 4.5 Sprites de personajes (pret/pokefirered)

Los personajes del mundo salen de [pret/pokefirered](https://github.com/pret/pokefirered), descompilación de Pokémon Rojo Fuego. Antes de integrarlos se verificó la estructura real del repositorio:

- **Gráficos:** `graphics/object_events/pics/people/` contiene **96 hojas PNG indexadas de 4 bits** con su paleta `PLTE` y transparencia `tRNS` incrustadas; los `.pal` de `graphics/object_events/palettes/` son variantes de paleta para PNJ genéricos, no hacen falta para leer las hojas.
- **Tamaño:** fotogramas de **16×32 px** (los niños, 16×16), colocados en horizontal; las hojas miden entre 3 y 20 fotogramas.
- **Tablas de fotogramas:** `src/data/object_events/object_event_pic_tables.h` define cada personaje con `overworld_frame(gObjectEventPic_X, w, h, frame)`; `object_event_graphics_info.h` fija `width`/`height` (16×32 o 16×16) y la animación. El orden de animación es: **0 abajo quieto, 1 arriba quieto, 2 oeste, 3/4 caminar abajo, 5/6 arriba, 7/8 oeste**; el este se obtiene reflejando el fotograma 2/7/8.
- **Líderes de gimnasio y algunos PNJ** solo tienen 3 dibujos: su tabla repite `0,1,2` en las posiciones de caminar, así que no mueven las piernas. Se respeta ese comportamiento original.
- **Licencia:** el repositorio **no incluye archivo `LICENSE`** y su README no declara licencia; los gráficos originales pertenecen a Nintendo, Game Freak y The Pokémon Company. El uso es de fan game sin ánimo de lucro, con crédito en `CREDITS.md`.

**Pipeline propio.** `tools/build-characters.mjs` hace un único clon superficial (`git clone --depth 1 --filter=blob:none --sparse`) con checkout limitado a `graphics/object_events/pics/people/`, `graphics/object_events/palettes/`, `src/data/object_events/` y los encabezados `include/sprite.h` + `include/constants/event_objects.h` + `event_object_movement.h` (4,8 MB, sin ROM, música ni binarios); descarga el PNG, lo decodifica con `tools/png-decode.mjs` (soporta 4 bits indexado y filtros PNG), recorta los 9 fotogramas de animación según la tabla real, los compone en una hoja estándar de 9 columnas y escribe:

- `assets/characters/<personaje>.png` — **65 hojas** de 9 fotogramas (144×32 o 144×16).
- `assets/characters/characters-manifest.json` — hoja, tamaño de fotograma, escala y animaciones por dirección.
- `assets/characters/characters-data.js` — el mismo manifiesto como módulo ES para que el juego no haga `fetch` ni enlace imágenes externas.

**Escala y coherencia.** Los tiles del repositorio de Kanto son de **32 px** (arte GBA de 16 px ampliado ×2), así que los personajes se dibujan a **×2**: 32×64 px (32×32 los niños), exactamente dos tiles de alto como las puertas y edificios. El factor es entero y común a tiles y personajes; no hay remuestreo fraccional ni suavizado (`imageSmoothingEnabled = false`).

**Reparto.** El jugador usa `red`; el rival Álex, `blue`; Malvo usa una **variante recoloreada por código de Giovanni** (tinte oscuro/púrpura) y el Capataz Umbral usa `rocket_m`.

| Rol | Sprite(s) |
| --- | --- |
| Protagonista / rival | `red` / `blue` |
| Villano / campeón | `malvo` (Giovanni recoloreado) |
| Líderes | Brock `brock`, Misty `misty`, Surge `lt_surge`, Erika `erika`, Koga `koga`, Sabrina `sabrina`, Blaine `blaine`, Giovanni `giovanni` |
| Alto Mando | Nívea `lorelei`, Marcial `bruno`, Espectra `agatha`, Drakon `lance` |
| PNJ de pueblo | enfermera `nurse`, dependiente `clerk`, profesor `prof_oak`, mamá `mom`, ayudante `scientist`, vecino `man`, vecina `woman1`, niño `little_boy`, guardia `policeman`, maestro `erika` |
| Cazabichos / Bicho | `bug_catcher` |
| Joven / Colegiala / Aprendiz | `youngster` / `lass` / `camper` |
| Montañés / Excavadora / Ingeniera / Bombera | `hiker` / `worker_f` / `worker_f` / `worker_f` |
| Científico / Técnico | `scientist` / `worker_m` |
| Pescador / Marinero / Nadadora / Sirena / Bañista | `fisher` / `sailor` / `swimmer_f_land` / `swimmer_f_land` / `beauty` |
| Médium / Ladrón / Domador | `channeler` / `rocket_m` / `cooltrainer_m` |
| Veterana / Vulcanóloga / ayudantes de gimnasio | `cooltrainer_f` / `cooltrainer_f` / `cooltrainer_m` |

La asignación vive en `src/game/characters.js` (`BY_CLASS`, `BY_LEADER`, `BY_SCRIPT`, `BY_PALETTE`). Silvano y el Altar conservan su dibujo propio porque no son humanos. Si una hoja faltara o no hubiera cargado, `drawNpc`/`drawPlayer` vuelven automáticamente al sprite procedural anterior; no hay placeholders activos.

## 5. Sistemas

### 5.1 Combate

- Fórmula de daño de la 6.ª generación, STAB ×1,5, críticos ×1,5, variación aleatoria 0,85–1, tabla completa de 18 tipos con Hada.
- Estados: parálisis, sueño, congelación, quemadura, veneno, veneno grave, confusión, atracción (volátil), drenadoras, atrapamiento y bostezo.
- Etapas de estadística de −6 a +6, precisión/evasión, prioridad, movimientos de carga en dos turnos y seminvulnerables (Vuelo, Excavar…), recarga y retroceso.
- Habilidades implementadas: Espesura/Mar Llamas/Torrente/Enjambre, Sebo, Elec. Estática, Cuerpo Llama, Punto Tóxico, Ef. Espora, Piel Tosca, Hierro Espinoso, Robustez, Multiescala, Filtro/Sólido, Guardia Maravilla, Levitación, Absorbe Agua/Voltio/Fuego, Herbívoro, Colector, Imán, Ritmo Propio, Insomne, Velo Agua, Armadura Magma, Inmunidad, Flexibilidad, Niebla, Manto Frondoso, Aura Esmeralda, Aura Feérica/Siniestra/Quiebre, Megadisparo, Mandíbula Fuerte, Garra Dura, Puño Férreo, Audaz, Potencia, Adaptable, Experto, Perforador, Francotirador, Ojo Compuesto, Sin Guardia, Triunfo, Protección, Foco Interno, Entusiasmo, Veleta, y más de 40 en total.
- Escenario: el campo de 240×112 de `pret/pokefirered` (`graphics/battle_terrain`), con su tilemap y sus paletas de 16 colores (el tilemap alterna dos, una por franja). `tools/import-battle-bg.mjs` descarga de cada terreno los tiles, recorta la ventana visible de 30×14 casillas y guarda las paletas en `assets/battle/`; `src/game/battle-terrain.js` guarda el formato del `.map` (índice de tile en los bits 0-9, banco 2-4 en los 12-15, volteos `0x400`/`0x800`), lo lee con `readMap` y compone el campo con `composeField`, que recorre casillas y volteos y pide cada píxel a quien tenga los tiles: la usa el juego y también `tools/test-battle-bg.mjs`, así que la prueba no puede desincronizarse si cambia el formato. `src/game/battle-bg.js` elige el fondo por mapa y casilla —hierba, hierba alta, cueva, agua, arena, interior y gimnasio, que usa el terreno de edificio con **una paleta por gimnasio** (`building-gym-<ciudad>.pal`, generadas por `tools/build-gym-palettes.mjs`: el decomp solo trae una paleta de gimnasio, así que cada una es esa misma paleta teñida hacia el color del líder —piedra en Plateada, azul en Celeste, naranja en Carmín, verde en Azulona, rosa en Fucsia, ocre en Azafrán, rojo en Canela y oliva en Verde— con un 20 % del color mezclado también en los blancos para que la sala se note), y en la Liga el repintado de cada miembro del Alto Mando (campo `palette` de `story.js`: Nívea usa lorelei, Marcial bruno, Espectra agatha, Drakon lance y Malvo champion)— y compone el campo una sola vez por terreno al doble de tamaño (480×224), pegado al borde superior y con la caja de texto justo debajo. La plataforma del rival se retoca sin tocar los assets, encima del campo ya compuesto: el cálculo va en `decoratePlatform`, puro sobre el búfer RGBA del campo (`paintPlatform` solo lo vuelca al lienzo), así que `tools/test-battle-bg.mjs` lo ejecuta en Node y comprueba que cambia la plataforma y deja el resto del campo igual. Charco azul con ondas si el rival es acuático y, si es volador, se tapa la losa copiando el terreno de justo encima (sin dejar un manchón liso) y queda una sombra baja y oscura, como si levitara. El agua manda sobre el vuelo, así que Gyarados nada en vez de levitar. No se pinta la capa animada del decomp (`anim.png`/`anim.bin`): era una banda de 256 px que se estiraba a 512 y se mecía, y el campo se ve más limpio y quieto sin ella.
- Objetos: Restos, Bayas Sitrus/Oran/Lum, potenciadores de tipo, Garra Rápida, Cinta Focus, Megapiedras y Orbes.
- IA: puntúa poder, efectividad, STAB y precisión; usa curación con PS bajos y estados al principio; 15 % de variación.
- Captura: fórmula oficial con bonus de Ball y estado, cuatro sacudidas y animación.
- EXP y niveles con tabla de crecimiento por especie, aprendizaje de movimientos (sustituye el más antiguo si hay 4), evolución por nivel, amistad, piedra o vínculo.

### 5.2 Megaevoluciones

- 48 Megaevoluciones oficiales de la 6.ª generación + Groudon y Kyogre primigenios.
- Requiere el **Mega-Aro**, la Megapiedra equipada y, en el caso de Rayquaza, conocer **Ascenso Draco**.
- Una por combate. **No gasta el turno**: el Pokémon se transforma y elige movimiento en ese mismo turno, y ataca ya con los tipos, la habilidad y las estadísticas de la mega (el daño se calcula con `statsOf`, que aplica el override). Ajusta los PS máximos y muestra un destello; la forma se mantiene todo el combate, incluso al cambiar de Pokémon y volver, y solo se pierde al debilitarse o al terminar la batalla.
- Cada Megapiedra se puede equipar desde la mochila y se conserva entre combates.
- Al salir del campo (`switchOut`) se limpian etapas y estados volátiles, pero no la megaevolución.
- La interfaz lee la forma activa con `megaOverrideOf(poke)` (`src/game/pokemon.js`): en Equipo (pausa y combate) y en la ficha el Pokémon aparece como «Mega Charizard X», con los tipos de la mega (Fuego/Dragón), su habilidad, sus estadísticas y sus PS máximos, más un chip **MEGA**; el panel de PS del combate también escribe el nombre de la mega. Sin mega activa todo vuelve a la forma normal.

### 5.2.1 Nivel máximo (level cap)

- El tope es **dos niveles por encima del Pokémon de mayor nivel del siguiente líder de gimnasio** (`src/game/levelcap.js`, orden canónico de Kanto: Brock → Misty → Surge → Erika → Koga → Sabrina → Blaine → Giovanni). Con las ocho medallas pasa al Alto Mando y el Campeón (su mejor Pokémon, Malvo nv 57 → tope 59).
- Topes por medallas: 0 → 16 (Brock), 1 → 23 (Misty), 2 → 26 (Surge), 3 → 31 (Erika), 4 → 45 (Koga), 5 → 45 (Sabrina), 6 → 49 (Blaine), 7 → 52 (Giovanni), 8 → 59 (Liga). Al vencer al Campeón el tope desaparece y se dice en ese mismo diálogo («Con la Liga en tus manos ya no hay tope de nivel: tu equipo puede llegar hasta el Nv. 100.»), antes de la despedida de Malvo y la escena de Tejo, para no enterarse solo al abrir el Carné.
- Si el jugador responde «Ahora no» a una evolución, el juego no vuelve a preguntar tras cada combate: `p.noEvolveAt` guarda el nivel del «no» y `checkEvolutions` se salta la pregunta mientras el nivel no cambie, igual que en los originales. Al aceptar se limpia el campo y el Pokémon evoluciona.
- La ficha de cada Pokémon enseña una barra de EXP del tramo actual y «Faltan N EXP para Nv. X»; si el Pokémon está en el tope añade «· en el tope: no sube hasta la próxima medalla» y a Nv. 100 dice «EXP al tope». El Carné añade la fila «En el tope: N del equipo» para ver de un vistazo cuántos no están entrenando.
- Al vencer al Campeón (`flags.champion_win`) el tope desaparece: `levelCapInfo(badges, true)` devuelve `cap: 100` y `postgame: true`, así que el postgame puede entrenar a los legendarios del Santuario (Mewtwo nv 70, Articuno/Zapdos/Moltres). El Carné y la ficha muestran «Sin tope», el pie del Equipo en combate «Sin tope de nivel (Campeón vencido)» y el aviso de recepción cambia a «X está en el nivel máximo absoluto (Nv. 100): de ahí no se pasa.» / «Tras vencer al Campeón ya no hay tope de la aventura: solo el límite del juego.».
- `gainExp(poke, exp, cap)` corta en el tope: al llegar no se gana más experiencia (no se acumula para saltar niveles cuando el tope suba) y el nivel nunca lo supera. Los Pokémon que ya vienen por encima (capturas, regalos) no bajan.
- Al debilitar a un rival con un Pokémon en el tope, `gainExp` devuelve un evento `cap` en vez de nada: el combate lanza un aviso («X está en el nivel máximo de la partida (Nv. Y).») una vez por Pokémon y combate, y el resumen del combate añade «X ya está en el nivel máximo (Nv. Y).». Además el tope se ve en la interfaz: línea «Nivel máximo: Nv. X (líder) · EN EL TOPE» en la ficha, y el Equipo de combate lleva el tope en el pie («Nivel máximo: Nv. X (líder)»), para no tener que salir del combate a comprobarlo. Las filas del Equipo (pausa y combate) no llevan chip: la lista se queda en nivel, tipos, estado y PS. Y al **recibir** un Pokémon (captura o entrega de un guion) que ya está en el tope o lo supera, `avisoTope` en `src/main.js` lo dice con dos cajas —«X es Nv. N, por encima del nivel máximo de la partida (Nv. M). No ganará experiencia en combate hasta que suba el tope.» y cómo subirlo— antes de cualquier evolución, para que la sorpresa no llegue en el siguiente combate. Y antes del combate, si el líder está en el tope, se avisa igual: una caja en la presentación de los combates de entrenador («Tu Charizard está en el nivel máximo de la partida (Nv. 23): no ganará EXP hasta la próxima medalla.» y, debajo, quién manda ahora mismo) y un toast de tres segundos en los salvajes, con un minuto de espera para no repetirlo a cada paso por la hierba.
- Los avisos (`UI.toast`) se apilan hacia abajo en su propia capa (`.toasts`), el mismo texto no se duplica —se refresca el que ya está— y se guardan los últimos 20 en `UI.toastLog`, que se consulta en Pausa → 📜 Avisos.
- Los avisos (`UI.toast`) se apilan hacia abajo en una **única** capa `.toasts` colgada de `#ui` (si alguna vez queda anidada en un menú, se vuelve a colgar de la raíz, porque dos capas absolutas se dibujaban una encima de otra). El mismo texto no se duplica: se compara sin etiquetas HTML y con los espacios normalizados, se refresca el aviso que ya está y se le reinicia la cuenta; nunca hay más de cuatro a la vez (se cae el más viejo) y `UI.toastLog` guarda los últimos 20 sin repetidos —un aviso que vuelve se sube arriba en vez de añadir una copia—, que es lo que se ve en Pausa → 📜 Avisos.
- Al dar una piedra evolutiva desde la Mochila, el selector del Equipo marca **a quién le sirve**: las filas compatibles llevan la píldora con la evolución («→ Raichu»), borde verde (`.partyRow.canUse`) y van primeras, así se acierta a la primera en vez de probar hasta leer «X no reacciona a esa piedra». `partyScreen` acepta `mark(p)` para eso; sin él (equipar objetos, Equipo normal) el orden es el del equipo.
- El guardado automático (`autoSave` en `src/main.js`) escribe la partida sin sonido y con el mismo aviso «Partida guardada.» en tres hitos que se perderían al cerrar la pestaña: al ganar una medalla, al capturar un Pokémon (después de la evolución que pueda tocar) y al ganar un combate de gimnasio que no sea el del líder (ese ya guarda con la medalla). El guardado lleva `v` (`SAVE_VERSION`) y `migrateSave` adapta las partidas viejas al cargar: la v2 rellena la velocidad de texto, que antes no existía.
- La velocidad del texto se elige en Pausa → 💬 Texto y se cicla entre tres valores: **Normal** (2 caracteres cada 16 ms), **Rápido** (6 caracteres, el triple) e **Instantáneo** (la caja aparece entera y un toque la cierra). Se guarda con la partida (`textSpeed` en el guardado) y una partida nueva vuelve a Normal. Las mismas tres velocidades valen para el cuadro de combate, que se pinta en canvas: escribe carácter a carácter con ese ritmo (o aparece entero con Instantáneo), el primer Enter/clic completa el mensaje y el segundo lo cierra, igual que en la caja de diálogo. Los resúmenes de fin de combate (EXP, subida de nivel, premio, captura) ya pasaban por la caja de diálogo y siguen igual.
- El `Battle` recibe `levelCap` al construirse desde `startBattle`, así que el corte se aplica igual en combates salvajes, de entrenador y de Liga. Al ganar una medalla sale un aviso con el nuevo tope.

### 5.3 Silvano, el Skiddo legendario

| Campo | Valor |
| --- | --- |
| Especie base | Skiddo (#672), sin evolución |
| Nombre | Silvano |
| Tipos | Planta / Hada |
| Habilidad | Aura Esmeralda: potencia sus movimientos de Planta un 30 % y recupera 1/16 de PS al final de cada turno |
| Movimiento exclusivo | Rama Primigenia: Planta, especial, 100 de potencia, 95 % de precisión, 10 PP, drena el 50 % del daño |
| Estadísticas base | 110 / 100 / 100 / 120 / 105 / 105 (BST 640) |
| Reclutamiento | Nivel 40, en la Ruta 23, tras la escena de vínculo |
| Obediencia | Con vínculo < 120 puede desobedecer; el resto del equipo no original respeta el tope de medallas (10 + 8 por medalla) |

Su sprite oficial se tiñe y rodea con un aura dorada-verde dibujada por código.

El hilo del Skiddo sostiene la trama de punta a punta, así que los diálogos lo nombran siempre que toca: Tejo abre el juego con que, si el Ánima se apaga, Silvano se apaga con ella (la urgencia de la aventura es esa); Hiedra cuenta que el Mega-Aro se talla de una rama que el guardián deja caer, mientras las Megapiedras del Team Umbral se arrancan del Ánima (esas dos explicaciones solo salen la primera vez, con la flag `hiedra_lore`; después la visita se queda en tres cajas); el avistamiento de la Ruta 4 reconoce ese Aro y dice que los pozos le duelen «en las raíces»; Malvo confiesa en Carmín que el ciervo guarda lo único que puede despertar a Lía; el Capataz de Azafrán amenaza con que el ciervo ya no ayudará; en la Ruta 23 Silvano explica por qué arrancado no despierta a nadie y comparte su Rama Primigenia; y en la Liga Malvo admite que el Ánima no quería ser robada, sino compartida, antes de que el Altar Esmeralda reciba a los legendarios como invitados del bosque.

## 6. Progresión

- 8 medallas canónicas: Roca (Plateada), Cascada (Celeste), Trueno (Carmín), Hoja (Azulona), Alma (Fucsia), Mente (Azafrán), Llama (Canela) y Tierra (Verde).
- Kanto es abierto: el jugador puede recorrer rutas y ciudades en el orden que permita la geografía; el Gimnasio de Verde (Giovanni) es el más duro y la Liga exige las ocho medallas. Su suelo conserva la mecánica original: las flechas empujan al jugador en su dirección hasta que choca con una pared o pisa una casilla amarilla con cuadraditos, que frena el empujón; si a mitad del deslizamiento se pasa por otra flecha que apunta a otro lado, manda esa última (como en Rojo Fuego), salvo que devuelva al jugador por donde vino.
- Niveles recomendados: 5 (inicio), 12–15 (gimnasio 1), 18–24 (2–3), 24–32 (4–5), 36–44 (6–7), 45–50 (8), 48–57 (Liga).
- Dinero inicial 3.000 ₽; recompensas de entrenadores y gimnasios; derrota = mitad del dinero y regreso al último Centro Pokémon.
- Post-game: altar del Santuario con los 54 legendarios/míticos, repetible hasta capturarlos a todos.

## 7. Interfaz

- Pantalla de título, selección de nombre y estilo. La pantalla de juego no lleva HUD: el dinero, las medallas y el mapa viven en el **Carné del jugador** (menú de pausa → 🪪 Carné), que también muestra nombre, insignias ganadas, Pokédex, equipo/caja, tiempo jugado y el **nivel máximo**.
- Diálogos con retrato de nombre, efecto de escritura, elecciones y estilo diferenciado para villanos y Silvano.
- Menú: Pokédex (6 pestañas por generación), Mochila, Equipo con fichas completas, Carné, PC, Guardar, Música y Título. En Equipo, cada fila lleva el icono de 24×24 y el nombre del objeto equipado junto a los PS (18×18 para no romper la fila), y la ficha añade la línea «Objeto:» con el mismo icono o «ninguno» si no lleva nada. El PC de almacenamiento repite ese chip en sus dos listas (equipo y caja) con el mismo `heldChip()` de `main.js`, así que el objeto equipado se ve igual en las tres pantallas.
- Iconos de objeto: la mochila, la tienda y la mochila de combate pintan el sprite de 24×24 de `graphics/items/icons` de pret/pokefirered con la paleta de cada objeto (`icon_palettes`, porque varios comparten dibujo: Poción, Superpoción, Hiperpoción y Poción Máxima son el mismo frasco). `tools/import-item-sprites.mjs` sigue la tabla del propio juego (`src/data/item_icon_table.h`) y cuece la paleta en el PNG. Lo que el decomp no tiene ya no se queda con el símbolo ◆: las 47 Megapiedras, las cinco piedras inventadas y el Mega-Aro se pintan con la gema de Rubí/Zafiro (`gItemIcon_Gem`, importada como `assets/items/gema.png`) repintando su paleta en el navegador con el color del tipo primario de la mega (`TYPE_RGB` de `src/ui/item-icon.js`, con colores propios para las piedras y el Aro), conservando la luminancia de la gema para no perder brillos ni facetas; la Pokédex usa la caja de MT (`gItemIcon_TMCase`). Así los 111 objetos del juego tienen sprite, y el símbolo solo aparece mientras carga el PNG.
- Combate dibujado en canvas: plataformas, sprites, cajas de PS animadas, estados, texto y menús DOM accesibles. El menú de órdenes son iconos con su nombre (⚔️ Luchar, 🎒 Mochila, 🔄 Equipo, 🏃 Huir y ✨ Megaevolucionar) en vez de una descripción debajo, y cada movimiento enseña su tipo en una ficha de color más tres iconos: clase (⚔ físico, ✦ especial, ◌ estado), poder (◆) y precisión (◎), sin la línea de texto que antes lo explicaba.
- Controles táctiles visibles en pantallas sin ratón.

## 8. Dirección artística y sonora

- Mapas de Kanto renderizados directamente desde Tiled: capas de tiles dibujadas sobre un lienzo pre-renderizado por mapa (caché LRU de 3 mapas) y sprites de personajes de pret/pokefirered encima.
- Tilesets del repositorio para el exterior; tilesets propios de 32 px para interiores y cuevas.
- Personajes de 16×32 (16×16 los niños) escalados ×2 a 32×64/32×32 para casar con los tiles de 32 px; cuatro direcciones y animación de caminar, con respaldo procedural si falta una hoja.
- El jugador anda a 6 px por fotograma de 16 ms (**96 ms por casilla = 10,4 casillas/s**) y con **Shift** corre a 9 px (**64 ms por casilla = 15,6 casillas/s**, 1,5× más); la pose (fotogramas 3 y 4 de la hoja) cambia una vez por casilla (`(x + y) % 2` sobre los fotogramas 3/4 de la hoja), sin rebote vertical: antes el `drawPlayer` sumaba `sin(p.walking / 60) * 2` al pie del sprite y el personaje parecía ir saltando. El dibujo se redondea a píxeles enteros para que no tiemble.
- Paleta esmeralda y dorada en la interfaz; el arte del mundo respeta los colores originales del repositorio y de los sprites.
- Música chiptune y efectos generados con WebAudio, sin archivos de audio.
- Sprites de Pokémon locales (128×128) con placeholder procedural si faltara alguno.

## 9. Limitaciones conocidas

- Los repositorios de mapas y de sprites **no declaran licencia**; se usan con crédito y sin ánimo de lucro (ver `CREDITS.md`).
- Los líderes de gimnasio y algunos PNJ no tienen fotogramas de caminar en el juego original: se muestran estáticos, como en Rojo Fuego.
- Las rutas 12/21/22/23 y el Santuario son mapas propios generados en Tiled con tileset propio y se marcan en `PROGRESS.md`. Los interiores, las salas de la Liga y las cuevas (Monte Luna y Túnel Roca, con todas sus plantas) sí salen del repositorio.
- Las cuevas del decomp traen bajíos y agujeros que en Rojo Fuego se cruzan saltando o cayendo: aquí esas casillas se leen como muro, así que las zonas de una misma planta pueden quedar comunicadas solo a través de otra planta (como ya pasa en el original).
- Las puertas y transiciones son metadatos derivados (no venían en el repositorio); pueden requerir ajustes si se sustituyen los TMX originales.
- Los intercambios se sustituyen por la **Piedra Vínculo**.
- No hay clima persistente por ruta ni combates dobles; los movimientos de campo se simplifican.
- Los movimientos de carga usan dos turnos; los de contraataque (Contraataque, Mismo Destino) no tienen efecto.
- Los sprites de combate son estáticos (sin animación de combate); los del mundo caminan en cuatro direcciones.
- La historia se cuenta con diálogos y escenas automáticas, no con cinemáticas.

## 10. Futuro (no incluido en la 1.0)

- Animaciones de sprites, clima por ruta, combates dobles, más música por ciudad y misiones secundarias.
