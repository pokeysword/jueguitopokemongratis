# Pokémon: La Senda Esmeralda

Fan game de Pokémon ambientado en Kanto, con historia original en español de España, combate por turnos con reglas de la 6.ª generación (incluido el tipo Hada), las 48 Megaevoluciones oficiales y un Skiddo legendario llamado **Silvano**.

Hecho con HTML5 + Canvas + módulos ES. **Sin dependencias, sin build y sin conexión**: todos los datos y sprites se sirven desde el propio proyecto.

## Cómo jugar

```bash
node tools/serve.mjs
```

En este ordenador abre <http://127.0.0.1:8080/> (el servidor lanza el navegador; con `NO_OPEN=1` no lo abre). Sirve siempre la carpeta del proyecto, así que da igual desde dónde se ejecute; si el 8080 está ocupado, usa `PORT=8081 node tools/serve.mjs`. Hace falta un servidor estático porque el juego carga JSON con `fetch` y usa módulos ES (no funciona abriendo `index.html` con doble clic).

Para jugar desde **otro PC, móvil o tablet** de la misma red: el servidor escucha en todas las interfaces y al arrancar imprime las direcciones `http://<IP-local>:8080/` (por ejemplo `http://192.168.2.4:8080/`). En el otro equipo escribe esa dirección, **no** `localhost` (allí `localhost` es el propio dispositivo). Si no carga, permite el puerto en el cortafuegos de Windows (Entrada → Nueva regla → Puerto TCP 8080) o ejecuta como administrador: `netsh advfirewall firewall add rule name="Senda Esmeralda 8080" dir=in action=allow protocol=TCP localport=8080`. Para que solo sea accesible en este ordenador: `node tools/serve.mjs --local` (o `npm run start:local`).

### Controles

| Acción | Teclado | Táctil |
| --- | --- | --- |
| Mover | Flechas o WASD | D-pad |
| A / confirmar / hablar | Enter o C | botón A |
| B / cancelar | Esc o Retroceso | botón B |
| Menú | X | botón ☰ |
| Correr | Z o Shift | botón Z |
| Menús de combate | Flechas para moverse, Enter o C para elegir, X/Esc para volver | tocar |
| Música on/off | desde el menú | menú |

## Contenido

- **721 Pokémon** (#1–#721) con tipos, estadísticas, habilidades, movimientos, evoluciones y datos de Pokédex oficiales.
- **595 movimientos**, **111 objetos**, **50 formas** entre Megaevoluciones (48) y Regresiones Primigenias (2).
- **124 mapas**: 22 `.tmx` de [Shipairtime/Pokemon-Kanto-Tiled-Maps](https://github.com/Shipairtime/Pokemon-Kanto-Tiled-Maps) (11 ciudades y 11 rutas), 12 propios en Tiled (rutas 12/21/22/23, Santuario y plantillas de interior), **85 interiores y 5 cuevas importados de [pret/pokefirered](https://github.com/pret/pokefirered)** (Monte Luna `MtMoon_1F/B1F/B2F` y Túnel Roca `RockTunnel_1F/B1F`, con sus plantas y escaleras): el laboratorio del Prof. Oak es `PalletTown_ProfessorOaksLab`, cada gimnasio es el del repo, los centros son `<Ciudad>_PokemonCenter_1F`, las tiendas `<Ciudad>_Mart`, las casas las del mapa correspondiente y la Torre Pokémon es `PokemonTower_1F`. Además de los 52 edificios con puerta a la calle se convierten sus plantas enlazadas (2F y 3F de las casas, las cinco plantas y la azotea del centro comercial, las siete de la Torre Pokémon, el laboratorio de Canela y el piso superior de los centros), y **cada salida lleva a su propio destino**: la puerta de la calle vuelve al frente de la puerta del pueblo y cada escalera o ascensor lleva a su planta en la casilla enlazada del repositorio. La Ruta 21 reproduce los dos tramos de 24×50 (`Route21_North`/`Route21_South`).
- **8 gimnasios canónicos** de Kanto (Brock, Misty, Surge, Erika, Koga, Sabrina, Blaine, Giovanni) con medalla y equipo; **Alto Mando de 4 miembros** y **Campeón**.
- **65 personajes del mundo** con sprites de [pret/pokefirered](https://github.com/pret/pokefirered): protagonista, rival, líderes, Alto Mando, villanos, clases de entrenador y PNJ de pueblo, con animación de caminar en cuatro direcciones.
- Captura con Poké Ball, Super Ball, Ultra Ball y Master Ball; equipo de 6, PC y Pokédex de vistos/capturados.
- Megaevolución con Mega-Aro, una por combate, con cambio de tipo, habilidad, estadísticas y destello visual.
- **Silvano**, Skiddo inmortal Planta/Hada, BST 640, habilidades y movimiento exclusivos, con sistema de vínculo y obediencia.
- Guardado en `localStorage`, música y efectos generados con WebAudio.

## Estructura

```
index.html, styles.css       Shell, menús y estilos
src/main.js                  Bucle, escenas, guion, combate, guardado
src/core/                    Entrada, azar, audio, sprites
src/data/index.js            Carga e índices de datos
src/game/                    Tipos, Pokémon, combate, mundo, historia
src/ui/                      Diálogos/menús y UI de combate
data/*.json                  Pokédex, movimientos, objetos, megas, zonas
data/kanto/                  Mapas Tiled convertidos (capas, colisiones, puertas)
assets/maps/kanto/           TMX/TSX/PNG originales del repositorio de Kanto
assets/maps/custom/          Mapas propios en Tiled y tileset de interiores
assets/maps/firered/         Interiores de Rojo Fuego convertidos (un PNG por mapa)
assets/characters/           Hojas de personajes + characters-manifest.json
assets/sprites/              Sprites locales + manifest.json
tools/                       Generadores, descarga, servidor y test
```

## Herramientas

```bash
node tools/build-data.mjs    # regenera data/*.json desde tools/pokeapi/*.csv
node tools/build-kanto.mjs   # importa los TMX de Kanto, los interiores de pret y los mapas propios
node tools/build-firered.mjs # solo: convierte los interiores de pret (lo llama build-kanto)
# Para regenerar los sprites de personajes (tools/build-characters.mjs) hace falta
# el decomp clonado en tools/pokefirered: git clone https://github.com/pret/pokefirered
node tools/build-characters.mjs # recorta y genera las hojas de pret/pokefirered
node tools/test-battle.mjs   # 40 combates automáticos sin navegador
npm run check                # mapas, objetos y puertas: test-items, test-caves, test-doors y audit-kanto-mapas de una vez
node tools/serve.mjs        # servidor estático en todas las interfaces (puerto 8080, accesible en la red local)
```

El panel de progreso está en <http://127.0.0.1:8080/progreso.html> y lee `progress.json` cada 10 segundos.

Consulta [GDD.md](GDD.md), [PROGRESS.md](PROGRESS.md) y [CREDITS.md](CREDITS.md).
