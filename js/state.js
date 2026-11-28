import { SAVE_KEY, root } from './util.js';
import { CIRCUITS } from './calendar.js';
import { trackTempWearFactor } from './game.js';
/* ---------- constantes del juego y formato ---------- */
export function calendarLabel(cal, season) {
  if (cal && cal.type === 'year') return 'Temporada ' + cal.year;
  if (cal && cal.type === 'single') return 'Carrera suelta' + (cal.year ? ' ' + cal.year : '');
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
export function fmtDate(d) {
  if (!d) return '';
  const [y, m, dd] = d.split('-').map(Number);
  return dd + ' ' + MONTH_NAMES[m - 1] + ' ' + y;
}
export const TYRES = {
  S: { name: 'Blando', s: 'B', color: '#ec3b3b', pace: -0.6, life: 16 },
  M: { name: 'Medio', s: 'M', color: '#f4c21f', pace: 0, life: 26 },
  H: { name: 'Duro', s: 'D', color: '#eef1f4', pace: 0.5, life: 38 },
  I: { name: 'Intermedio', s: 'I', color: '#33b34a', pace: 0, life: 30, wet: true },
  W: { name: 'Lluvia', s: 'LL', color: '#2f80e6', pace: 0, life: 34, wet: true },
};
export const TYRE_KEYS = ['S', 'M', 'H', 'I', 'W'];
export const POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
export const EXPECTED_POINTS = [33, 25, 17, 12, 7, 4, 2, 1, 0.5, 0.2];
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
/** @param {import('./types.js').Partida} v */
export function setGame(v) {
  game = v;
}
/** @param {import('./types.js').Carrera|null} v */
export function setRace(v) {
  race = v;
}
// solo se guarda la temporada: una carrera suelta nunca se guarda ni toca la temporada guardada,
// y una temporada terminada (fin de temporada o despedido) se borra
export const ENDED = ['season', 'singleEnd', 'fired'];
export let saved = load();
if (saved && (ENDED.includes(saved.phase) || saved.mode === 'single')) clearSave();

export function save() {
  if (game.mode === 'single') return;
  if (ENDED.includes(game.phase)) {
    clearSave();
    return;
  }
  saved = game;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(game));
  } catch (e) {}
}
export function load() {
  try {
    const s = localStorage.getItem(SAVE_KEY);
    return s ? JSON.parse(s) : null;
  } catch (e) {
    return null;
  }
}
export function clearSave() {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch (e) {}
  saved = null;
}

export const playerTeam = () => game.teams[game.player];
export const carPerformance = (t, c) => t.aero * c.w[0] + t.engine * c.w[1] + t.chassis * c.w[2];
export const averageCarLevel = t => (t.aero + t.engine + t.chassis) / 3;
export function rankOrder() {
  return game.teams
    .map((t, i) => i)
    .sort((a, b) => averageCarLevel(game.teams[b]) - averageCarLevel(game.teams[a]));
}
export function carRank(ti) {
  return rankOrder().indexOf(ti);
}
export function areaRank(area, ti) {
  const v = game.teams[ti][area];
  return game.teams.filter(t => t[area] > v).length + 1;
}
export function teamDrivers(ti) {
  return [ti * 2, ti * 2 + 1];
}
export function textColorOn(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255,
    g = (n >> 8) & 255,
    b = n & 255;
  const l = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return l > 0.6 ? '#0b1015' : '#ffffff';
}
export function setTeamColor() {
  const col = game.teams ? playerTeam().color : '#e4eaf0';
  root.style.setProperty('--team', col);
  root.style.setProperty('--on-team', textColorOn(col));
}
export function standingsTeams() {
  return game.teams
    .map((t, i) => i)
    .sort(
      (a, b) =>
        game.teams[b].points - game.teams[a].points ||
        averageCarLevel(game.teams[b]) - averageCarLevel(game.teams[a])
    );
}
export function standingsDrivers() {
  return game.drivers
    .map((d, i) => i)
    .sort(
      (a, b) =>
        game.drivers[b].points - game.drivers[a].points ||
        game.drivers[b].wins - game.drivers[a].wins ||
        game.drivers[b].pace - game.drivers[a].pace
    );
}
export function tyreLifeAt(key, c, tyreSkill) {
  const tw =
    !TYRES[key].wet && game.weekend && CIRCUITS[game.weekend.ci] === c
      ? trackTempWearFactor(game.weekend.trackC)
      : 1;
  return (
    (TYRES[key].life * (c.lifeMul || 1)) /
    (TYRES[key].wet ? 1 : c.wear * tw) /
    (1.15 - (tyreSkill / 100) * 0.3)
  );
}
