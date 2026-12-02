import { SAVE_KEY, root } from './util.js';
import { CIRCUITS } from './calendar.js';
import { trackTempWearFactor } from './game.js';
/* ---------- constantes del juego y formato ---------- */
// nombre del calendario: «Temporada 2024», «Carrera suelta 2021» o «Temporada 3» (la clásica)
export function calendarLabel(calendar, season) {
  if (calendar && calendar.type === 'year') return 'Temporada ' + calendar.year;
  if (calendar && calendar.type === 'single')
    return 'Carrera suelta' + (calendar.year ? ' ' + calendar.year : '');
  return 'Temporada ' + (season || 1);
}
export const MONTH_NAMES = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];
// «2024-03-02» → «2 mar 2024»
export function formatDate(isoDate) {
  if (!isoDate) return '';
  const [year, month, day] = isoDate.split('-').map(Number);
  return day + ' ' + MONTH_NAMES[month - 1] + ' ' + year;
}
// Neumáticos: s = letra en pantalla, pace = s/vuelta frente al medio, life = vueltas de vida de referencia
export const TYRES = {
  S: { name: 'Blando', s: 'B', color: '#ec3b3b', pace: -0.6, life: 16 },
  M: { name: 'Medio', s: 'M', color: '#f4c21f', pace: 0, life: 26 },
  H: { name: 'Duro', s: 'D', color: '#eef1f4', pace: 0.5, life: 38 },
  I: { name: 'Intermedio', s: 'I', color: '#33b34a', pace: 0, life: 30, wet: true },
  W: { name: 'Lluvia', s: 'LL', color: '#2f80e6', pace: 0, life: 34, wet: true },
};
export const TYRE_KEYS = ['S', 'M', 'H', 'I', 'W'];
export const POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1]; // puntos del 1.º al 10.º
// puntos por carrera que espera la directiva según el puesto objetivo en constructores (1.º, 2.º…)
export const EXPECTED_POINTS = [33, 25, 17, 12, 7, 4, 2, 1, 0.5, 0.2];
// Ritmo de carrera: pace = s/vuelta; wear, risk y rel multiplican el desgaste, los errores y las averías
export const MODES = {
  push: { label: 'Atacar', pace: -0.32, wear: 1.35, risk: 1.7, rel: 1.8 },
  normal: { label: 'Normal', pace: 0, wear: 1, risk: 1, rel: 1 },
  save: { label: 'Conservar', pace: 0.38, wear: 0.68, risk: 0.6, rel: 0.6 },
};
export const AREAS = {
  aero: 'Aerodinámica',
  engine: 'Motor',
  chassis: 'Chasis',
  rel: 'Fiabilidad',
};
// Riesgo de la vuelta de clasificación: mean = s/vuelta (negativo = más rápido); err = probabilidad de error
export const RISKS = {
  safe: { label: 'Segura', mean: 0.12, err: 0.02 },
  normal: { label: 'Normal', mean: 0, err: 0.06 },
  max: { label: 'Al límite', mean: -0.15, err: 0.16 },
};
/* ---------- estado ---------- */
/** @type {import('./types.js').Partida} */
export let game = { phase: 'intro' };
/** @type {import('./types.js').Carrera|null} */
export let race = null; // carrera en curso (no se guarda)
// game (la partida) y race (la carrera en curso) solo se reasignan aquí; desde otros archivos se usa setGame / setRace
/** @param {import('./types.js').Partida} newGame */
export function setGame(newGame) {
  game = newGame;
}
/** @param {import('./types.js').Carrera|null} newRace */
export function setRace(newRace) {
  race = newRace;
}
// solo se guarda la temporada: una carrera suelta nunca se guarda ni toca la temporada guardada,
// y una temporada terminada (fin de temporada o despedido) se borra
export const ENDED = ['season', 'singleEnd', 'fired'];

export function save() {
  // la repetición juega con una copia de la partida: nunca se guarda
  if (race && race.replay) return;
  if (game.mode === 'single') return;
  if (ENDED.includes(game.phase)) {
    clearSave();
    return;
  }
  // con la carrera ya cerrada (puntos sumados) la pantalla sigue en carrera hasta pulsar
  // «Ver resultados», pero lo guardado ya es la pantalla de resultados: recargar no la repite
  saved = game.phase === 'race' && race && race.settled ? { ...game, phase: 'results' } : game;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(saved));
  } catch (e) {}
}
export function load() {
  try {
    const stored = localStorage.getItem(SAVE_KEY);
    return stored ? JSON.parse(stored) : null;
  } catch (e) {
    return null;
  }
}
export function clearSave() {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch (e) {}
  saved = null;
  clearRaceRecord();
}

/*
 * Registro de la última carrera: { status: 'live' (en curso) | 'done' (terminada), season, round,
 * started, clock, record }, con record = { v, seed, start (partida al empezar), inputs (órdenes del muro) }.
 * Con él la carrera se vuelve a simular igual: para retomarla al volver a abrir la web o para verla
 * repetida. En temporada se guarda aparte de la partida; en carrera suelta solo vive en memoria.
 */
export const RACE_KEY = SAVE_KEY + '-race';
let raceRecordEntry = null;
export function storeRaceRecord(entry) {
  raceRecordEntry = entry;
  if (game.mode === 'single') return;
  try {
    localStorage.setItem(RACE_KEY, JSON.stringify(entry));
  } catch (e) {}
}
export function loadRaceRecord() {
  if (raceRecordEntry) return raceRecordEntry;
  try {
    const stored = localStorage.getItem(RACE_KEY);
    raceRecordEntry = stored ? JSON.parse(stored) : null;
  } catch (e) {
    raceRecordEntry = null;
  }
  return raceRecordEntry;
}
export function clearRaceRecord() {
  raceRecordEntry = null;
  try {
    localStorage.removeItem(RACE_KEY);
  } catch (e) {}
}

// partida guardada al abrir la web (una terminada o una carrera suelta no se continúan)
export let saved = load();
if (saved && (ENDED.includes(saved.phase) || saved.mode === 'single')) clearSave();

export const playerTeam = () => game.teams[game.player];
// rendimiento de un coche en un circuito: sus áreas ponderadas por lo que pesa cada una allí
export const carPerformance = (team, circuit) =>
  team.aero * circuit.w[0] + team.engine * circuit.w[1] + team.chassis * circuit.w[2];
export const averageCarLevel = team => (team.aero + team.engine + team.chassis) / 3;
// índices de los equipos, del mejor coche al peor
export function rankOrder() {
  return game.teams
    .map((team, teamIndex) => teamIndex)
    .sort((a, b) => averageCarLevel(game.teams[b]) - averageCarLevel(game.teams[a]));
}
// puesto del coche de un equipo en el ranking (0 = el mejor)
export function carRank(teamIndex) {
  return rankOrder().indexOf(teamIndex);
}
// puesto (1 = el mejor) de un equipo en un área (aero, engine, chassis o rel)
export function areaRank(area, teamIndex) {
  const level = game.teams[teamIndex][area];
  return game.teams.filter(team => team[area] > level).length + 1;
}
// cada equipo tiene dos pilotos, seguidos en la lista
export function teamDrivers(teamIndex) {
  return [teamIndex * 2, teamIndex * 2 + 1];
}
// color de texto legible sobre un color de fondo (oscuro o blanco según su luminosidad)
export function textColorOn(hexColor) {
  const rgb = parseInt(hexColor.slice(1), 16);
  const red = (rgb >> 16) & 255;
  const green = (rgb >> 8) & 255;
  const blue = rgb & 255;
  const luminance = (0.299 * red + 0.587 * green + 0.114 * blue) / 255;
  return luminance > 0.6 ? '#0b1015' : '#ffffff';
}
// la interfaz usa el color de tu equipo
export function setTeamColor() {
  const color = game.teams ? playerTeam().color : '#e4eaf0';
  root.style.setProperty('--team', color);
  root.style.setProperty('--on-team', textColorOn(color));
}
// clasificación de constructores: por puntos y, a igualdad, por coche
export function standingsTeams() {
  return game.teams
    .map((team, teamIndex) => teamIndex)
    .sort(
      (a, b) =>
        game.teams[b].points - game.teams[a].points ||
        averageCarLevel(game.teams[b]) - averageCarLevel(game.teams[a])
    );
}
// clasificación de pilotos: por puntos, victorias y ritmo
export function standingsDrivers() {
  return game.drivers
    .map((driver, driverIndex) => driverIndex)
    .sort(
      (a, b) =>
        game.drivers[b].points - game.drivers[a].points ||
        game.drivers[b].wins - game.drivers[a].wins ||
        game.drivers[b].pace - game.drivers[a].pace
    );
}
/**
 * Vida (vueltas) de un compuesto en un circuito para un piloto: menos en circuitos de mucho desgaste
 * y con la pista caliente (solo slicks y con dato real), más con pilotos finos con las gomas.
 */
export function tyreLifeAt(tyreKey, circuit, tyreSkill) {
  const tyreInfo = TYRES[tyreKey];
  const temperatureFactor =
    !tyreInfo.wet && game.weekend && CIRCUITS[game.weekend.ci] === circuit
      ? trackTempWearFactor(game.weekend.trackC)
      : 1;
  return (
    (tyreInfo.life * (circuit.lifeMul || 1)) /
    (tyreInfo.wet ? 1 : circuit.wear * temperatureFactor) /
    (1.15 - (tyreSkill / 100) * 0.3)
  );
}
