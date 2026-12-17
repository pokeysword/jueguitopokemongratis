// Versión de los datos de Kanto. `tools/build-kanto.mjs` la escribe en
// data/kanto/maps.json y `tools/check-kanto-data.mjs` la compara: si no
// coinciden, los datos son de una versión anterior del conversor (o de un
// clon viejo) y se regeneran antes de auditar. Sube este número cada vez que
// cambie el conversor y los datos tengan que rehacerse.
export const BUILD_ID = "2026-12-14.7";
