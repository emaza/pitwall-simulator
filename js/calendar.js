import { CLASSIC, GPS, SEASONS, TRACKS } from './data.js';
import { game } from './state.js';
/* ---------- calendario ---------- */

// años con calendario real, del más reciente al más antiguo
export const YEARS = Object.keys(SEASONS)
  .map(Number)
  .sort((a, b) => b - a);

// las carreras del juego duran ~62 % de las reales, con un mínimo de 18 vueltas
// (p. ej. Bélgica 2021 se suspendió tras 1)
const SHORT_RACE_FRACTION = 0.62;
const MIN_LAPS = 18;

/**
 * Una carrera del calendario de la partida, con las características de su circuito.
 * La pérdida en el carril de boxes se escala con la duración.
 * Con real=true se corren las vueltas reales; neumáticos, incidentes, combustible y lluvia
 * se escalan (lifeMul, perLap) para que la estrategia sea la misma.
 *
 * Campos del circuito: base = vuelta base (s); w = peso de [aerodinámica, motor, chasis];
 * wear = desgaste; pass = facilidad para adelantar; drs; sc = prob. de Safety Car por vuelta;
 * rain = prob. de lluvia; setup = carga ideal (1–10).
 */
export function makeCircuit(grandPrix, track, realLaps, date, useRealLaps) {
  const trackInfo = TRACKS[track];
  const grandPrixInfo = GPS[grandPrix] || {
    name: 'Gran Premio de ' + trackInfo.country,
    code: trackInfo.place.slice(0, 3).toUpperCase(),
  };
  const shortLaps = Math.max(MIN_LAPS, Math.round(realLaps * SHORT_RACE_FRACTION));
  const laps = useRealLaps ? Math.max(shortLaps, realLaps) : shortLaps;
  return {
    name: grandPrixInfo.name,
    code: grandPrixInfo.code,
    gp: grandPrix,
    track,
    place: trackInfo.place,
    country: trackInfo.country,
    date: date || null,
    laps,
    short: shortLaps,
    realLaps,
    real: !!useRealLaps,
    lifeMul: laps / shortLaps, // los neumáticos duran más vueltas en una carrera más larga
    perLap: shortLaps / laps, // y los incidentes por vuelta son menos probables
    base: trackInfo.base,
    w: trackInfo.w,
    wear: trackInfo.wear,
    pass: trackInfo.pass,
    drs: trackInfo.drs,
    sc: trackInfo.sc,
    rain: trackInfo.rain,
    pitLossReal: trackInfo.pit,
    pitLoss: Math.round(((trackInfo.pit * laps) / realLaps) * 10) / 10,
    setup: trackInfo.setup,
  };
}

// última vez que se corrió en un circuito (para la carrera suelta)
export function latestAt(track) {
  for (const year of YEARS) {
    const race = [...SEASONS[year]].reverse().find(([, , raceTrack]) => raceTrack === track);
    if (race) {
      const [date, grandPrix, , realLaps] = race;
      return { year, date, gp: grandPrix, realLaps };
    }
  }
  return null;
}

// años en los que se corrió en un circuito, de más antiguo a más reciente
export function yearsAt(track) {
  return YEARS.filter(year => SEASONS[year].some(([, , raceTrack]) => raceTrack === track)).sort(
    (a, b) => a - b
  );
}

/**
 * Lista de carreras de un calendario. Cada entrada de data/seasons.json es
 * [fecha, gran premio, trazado, vueltas reales]; las del clásico, [gran premio, trazado, vueltas reales].
 * wxKey = «año-ronda» para buscar el tiempo real de ese día.
 */
export function calendarFor(calendar, useRealLaps) {
  if (calendar && calendar.type === 'year' && SEASONS[calendar.year])
    return SEASONS[calendar.year].map(([date, grandPrix, track, realLaps], index) =>
      Object.assign(makeCircuit(grandPrix, track, realLaps, date, useRealLaps), {
        wxKey: calendar.year + '-' + (index + 1),
      })
    );
  // carrera suelta de un año concreto: ese gran premio, con su tiempo real
  if (
    calendar &&
    calendar.type === 'single' &&
    calendar.year &&
    SEASONS[calendar.year] &&
    SEASONS[calendar.year][calendar.round - 1]
  ) {
    const [date, grandPrix, track, realLaps] = SEASONS[calendar.year][calendar.round - 1];
    return [
      Object.assign(makeCircuit(grandPrix, track, realLaps, date, useRealLaps), {
        wxKey: calendar.year + '-' + calendar.round,
      }),
    ];
  }
  // carrera suelta sin año: la última vez que se corrió allí (58 vueltas si no hay datos)
  if (calendar && calendar.type === 'single') {
    const latest = latestAt(calendar.track);
    return [
      makeCircuit(
        latest ? latest.gp : null,
        calendar.track,
        latest ? latest.realLaps : 58,
        null,
        useRealLaps
      ),
    ];
  }
  return CLASSIC.map(([grandPrix, track, realLaps]) =>
    makeCircuit(grandPrix, track, realLaps, null, useRealLaps)
  );
}

// carreras de la partida actual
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
