// Marcas de movimiento que no vienen en los CSV de PokéAPI.
// Se usan al generar `data/moves.json` y en el motor de combate.
// Solo movimientos de la 6.ª generación: Magic Powder es de la 8.ª.
export const POWDER_MOVES = new Set([
  "poison-powder", "stun-spore", "sleep-powder", "spore", "cotton-spore",
  "rage-powder", "powder"
]);

// Movimientos físicos que no hacen contacto: proyectiles, golpes a distancia,
// terremotos, explosiones y golpes que no tocan al rival.
export const NON_CONTACT_PHYSICAL = new Set([
  "razor-leaf", "seed-bomb", "bullet-seed", "petal-blizzard",
  "earthquake", "bulldoze", "magnitude", "fissure", "sand-tomb",
  "rock-throw", "rock-slide", "rock-tomb", "rock-blast", "rock-wrecker",
  "stone-edge", "smack-down",
  "pin-missile", "spike-cannon", "icicle-spear", "icicle-crash", "ice-shard",
  "magnet-bomb", "gunk-shot",
  "pay-day", "natural-gift", "fling", "present", "barrage", "egg-bomb",
  "bonemerang", "psycho-cut", "sacred-fire",
  "self-destruct", "explosion", "metal-burst",
  "attack-order", "precipice-blades", "lands-wrath", "diamond-storm",
  "fusion-bolt", "secret-power", "poison-sting", "twineedle", "feint",
  "bone-club", "bone-rush", "sky-attack", "beat-up"
]);

// Movimientos especiales que sí hacen contacto.
export const SPECIAL_CONTACT_MOVES = new Set([
  "petal-dance", "wring-out", "draining-kiss", "trump-card", "grass-knot", "infestation"
]);

export function moveFlags(key, category) {
  return {
    makesContact: SPECIAL_CONTACT_MOVES.has(key) || (category === "physical" && !NON_CONTACT_PHYSICAL.has(key)),
    powder: POWDER_MOVES.has(key)
  };
}
