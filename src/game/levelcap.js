// Nivel máximo de la partida: dos niveles por encima del Pokémon de mayor nivel
// del siguiente líder de gimnasio (después de las ocho medallas, del Alto Mando
// y el Campeón). Se usa para cortar la experiencia y para el carné del jugador.
import { GYMS, E4, CHAMPION } from "./story.js";

// Orden canónico de Kanto: fija cuál es el "siguiente" gimnasio.
export const GYM_ORDER = ["pewter", "cerulean", "vermilion", "celadon", "fuchsia", "saffron", "cinnabar", "viridian"];

export function levelCapInfo(badges = []) {
  const nextId = GYM_ORDER.find(id => !badges.includes(GYMS[id].badge));
  const gym = nextId ? GYMS[nextId] : null;
  const team = gym ? gym.team : [...E4.flatMap(e => e.team), ...CHAMPION.team];
  const top = Math.max(...team.map(t => t[1]));
  return {
    cap: top + 2,
    top,
    leader: gym ? gym.leader : CHAMPION.name,
    badgeName: gym ? gym.badgeName : "la Liga",
    isLeague: !gym
  };
}

// Texto corto para la interfaz: «Nv. 17 · Brock».
export function levelCapLabel(badges = []) {
  const info = levelCapInfo(badges);
  return `Nv. ${info.cap} · ${info.leader}`;
}
