import { CLASSIC, GPS, SEASONS, TRACKS } from './data.js';
import { game } from './state.js';
/* ---------- calendario ---------- */
export const YEARS = Object.keys(SEASONS)
  .map(Number)
  .sort((a, b) => b - a);
// las carreras del juego duran ~62 % de las reales; la pérdida en el carril de boxes se escala igual
// real=true: se corren las vueltas reales; neumáticos, incidentes, combustible y lluvia se escalan para que la estrategia sea la misma
export function makeCircuit(gp, track, realLaps, date, real) {
  const t = TRACKS[track],
    g = GPS[gp] || { name: 'Gran Premio de ' + t.country, code: t.place.slice(0, 3).toUpperCase() };
  const short = Math.max(18, Math.round(realLaps * 0.62)),
    laps = real ? Math.max(short, realLaps) : short; // mínimo 18 vueltas (p. ej. Bélgica 2021 se suspendió tras 1)
  return {
    name: g.name,
    code: g.code,
    gp,
    track,
    place: t.place,
    country: t.country,
    date: date || null,
    laps,
    short,
    realLaps,
    real: !!real,
    lifeMul: laps / short,
    perLap: short / laps,
    base: t.base,
    w: t.w,
    wear: t.wear,
    pass: t.pass,
    drs: t.drs,
    sc: t.sc,
    rain: t.rain,
    pitLossReal: t.pit,
    pitLoss: Math.round(((t.pit * laps) / realLaps) * 10) / 10,
    setup: t.setup,
  };
}
// última vez que se corrió en un circuito (para la carrera suelta)
export function latestAt(track) {
  for (const y of YEARS) {
    const r = [...SEASONS[y]].reverse().find(x => x[2] === track);
    if (r) return { year: y, date: r[0], gp: r[1], realLaps: r[3] };
  }
  return null;
}
export function yearsAt(track) {
  return YEARS.filter(y => SEASONS[y].some(x => x[2] === track)).sort((a, b) => a - b);
}
export function calendarFor(cal, real) {
  if (cal && cal.type === 'year' && SEASONS[cal.year])
    return SEASONS[cal.year].map(([d, gp, tr, rl], i) =>
      Object.assign(makeCircuit(gp, tr, rl, d, real), { wxKey: cal.year + '-' + (i + 1) })
    );
  if (
    cal &&
    cal.type === 'single' &&
    cal.year &&
    SEASONS[cal.year] &&
    SEASONS[cal.year][cal.round - 1]
  ) {
    const [d, gp, tr, rl] = SEASONS[cal.year][cal.round - 1];
    return [Object.assign(makeCircuit(gp, tr, rl, d, real), { wxKey: cal.year + '-' + cal.round })];
  }
  if (cal && cal.type === 'single') {
    const l = latestAt(cal.track);
    return [makeCircuit(l ? l.gp : null, cal.track, l ? l.realLaps : 58, null, real)];
  }
  return CLASSIC.map(([gp, tr, rl]) => makeCircuit(gp, tr, rl, null, real));
}
export let CIRCUITS = calendarFor({ type: 'classic' });
export function setCalendar() {
  CIRCUITS = calendarFor(game.cal, !!game.realLaps);
}
// preferencias del jugador (no forman parte de la partida)
export const PREFS_KEY = 'muro-de-boxes-prefs';
export let PREFS = {};
try {
  PREFS = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') || {};
} catch (e) {
  PREFS = {};
}
delete PREFS.sound;
delete PREFS.sndAll; // interruptores de sonido de versiones anteriores
export function savePrefs() {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(PREFS));
  } catch (e) {}
}
