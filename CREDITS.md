# Créditos y avisos legales

## Pokémon

Pokémon y todos los nombres de especies, personajes, movimientos, objetos y marcas asociadas son propiedad de **Nintendo / Creatures Inc. / GAME FREAK inc.** Este es un **fan game gratuito, educativo y sin ánimo de lucro**, sin afiliación, patrocinio ni aprobación de Nintendo, Creatures, GAME FREAK ni The Pokémon Company. No se vende ni se distribuye con fines comerciales.

La historia, los personajes originales (Silvano, Malvo, Lía, Prof. Tejo, Maestra Hiedra, líderes de gimnasio y Alto Mando) y los textos de este juego son obra de este proyecto.

## Datos

- **PokéAPI** (<https://pokeapi.co/>) — especies, estadísticas, tipos, habilidades, movimientos, evoluciones, objetos y nombres en español. Los CSV originales se conservan en `tools/pokeapi/` y la base de datos jugable se genera con `tools/build-data.mjs`.
- **pokemondb.net** (<https://pokemondb.net/>) — sprites de los Pokémon en el set *Pokémon Bank* de la 6.ª generación (128×128), descargados una sola vez a un máximo de una petición cada 1,2 segundos, con User-Agent identificable y reanudación.
  - Sprites en `assets/sprites/`, con manifiesto en `assets/sprites/manifest.json`.
  - Si algún archivo faltara, el juego dibuja un placeholder procedural con el nombre y el tipo del Pokémon.
  - **Pyroar**: el slug `pyroar-male` devolvía 404; se descargó `pyroar.png` y se guardó como `668.png`. El resto de los 771 archivos se verificaron como PNG válidos.

## Mapas de Kanto

- **Mapas y tilesets exteriores:** [Shipairtime/Pokemon-Kanto-Tiled-Maps](https://github.com/Shipairtime/Pokemon-Kanto-Tiled-Maps), autor del repositorio **Shipairtime**. Se importan los 22 `.tmx` (11 ciudades y 11 rutas) y sus tilesets a `assets/maps/kanto/`, conservando rutas relativas. El repositorio **no incluye README, autores de tilesets ni licencia** (la API de GitHub devuelve `license: null`); se usa con crédito y sin ánimo de lucro, y si el autor publica una licencia se aplicará la suya.
- **Interiores de Rojo Fuego:** [pret/pokefirered](https://github.com/pret/pokefirered). Los interiores de los edificios (laboratorio del Prof. Oak, gimnasios, centros Pokémon, tiendas, casas, Torre Pokémon y laboratorio de Canela) se convierten desde los layouts del decomp (`data/layouts/*/map.bin`) y sus tilesets GBA (`data/tilesets/**`) con `tools/build-firered.mjs`, que compone cada metatil de 16×16 y lo escala ×2. Los gráficos son de Nintendo/Creatures/GAME FREAK; uso no comercial con crédito, igual que el resto del material extraído de pret.
- **Mapas propios:** plantillas genéricas de interior (centro, tienda, casa, laboratorio, gimnasio y Liga, que quedan como reserva), rutas 12/21/22/23 y Santuario Esmeralda, creados en formato Tiled (`tools/kanto-custom.mjs`). Las rutas propias reutilizan el tileset exterior del repositorio y las plantillas usan un tileset propio dibujado para este proyecto. Las cuevas de Monte Luna y Túnel Roca también se convierten del decomp (`MtMoon_1F/B1F/B2F` y `RockTunnel_1F/B1F`), con el mismo crédito a pret y a Nintendo / GAME FREAK.
- El catálogo completo (repo vs. propios) está en `PROGRESS.md` y la integración técnica en `GDD.md` §4.

## Sprites de personajes

- **pret/pokefirered** (<https://github.com/pret/pokefirered>) — descompilación de Pokémon Rojo Fuego mantenida por **pret** y sus colaboradores. Se usan las hojas de `graphics/object_events/pics/people/` y las tablas de `src/data/object_events/object_event_pic_tables.h`; el juego **no enlaza GitHub en tiempo de ejecución**, sino que sirve copias locales transformadas en `assets/characters/`.
- Los gráficos originales de Pokémon son propiedad de **Nintendo, GAME FREAK inc. y The Pokémon Company**. El repositorio de pret **no incluye archivo de licencia** y su README no declara una; por tanto este proyecto los usa únicamente con crédito, sin ánimo de lucro y sin redistribución comercial. Si pret o los titulares publican condiciones, se aplicarán.
- **Transformación:** recorte de los 9 fotogramas de animación indicados por las tablas, composición en hojas de 9 columnas y recoloreado por código de Giovanni para la variante de Malvo (`tools/build-characters.mjs`). No se alteran ni se venden los originales.
- El listado completo de personajes y su asignación está en `assets/characters/characters-manifest.json` y en `GDD.md` §4.5.

## Código y arte

- Código, retratos de personajes, tiles propios, aura de Silvano y efectos: escritos para este proyecto.
- Música y efectos: sintetizados en tiempo real con WebAudio; no se usan archivos de audio de terceros.
- Sin dependencias de ejecución: el juego funciona con módulos ES nativos y un servidor estático propio (`tools/serve.mjs`).

## Herramientas de desarrollo

Node.js, Git, curl y un navegador moderno. Las pruebas automáticas de combate viven en `tools/test-battle.mjs`.

## Agradecimientos

A la comunidad de fans de Pokémon, a PokéAPI y a pokemondb.net por mantener sus datos y sprites accesibles para proyectos educativos, al equipo de **pret** y a quienes colaboran en la descompilación de Rojo Fuego, y a todas las personas que jugaron y reportaron fallos.
