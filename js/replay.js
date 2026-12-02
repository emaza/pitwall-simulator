import { SAVE_KEY, escapeHtml, setRandom } from './util.js';
import { calendarFor, setCalendar } from './calendar.js';
import {
  calendarLabel,
  formatDate,
  game,
  loadRaceRecord,
  race,
  setGame,
  setRace,
} from './state.js';
import { beginRace, classification, clearToasts, persistRace, startRace, toast } from './race.js';
import { advanceTo, stopLoop } from './tracks.js';
import { render } from './ui.js';
/* ---------- retomar una carrera, repetirla, guardar repeticiones y descargar sus datos ---------- */

const clone = value => JSON.parse(JSON.stringify(value));

/**
 * Al continuar una partida guardada en plena carrera: la vuelve a simular igual (misma semilla y
 * mismas órdenes) hasta donde se quedó y la deja en pausa. Devuelve false si no hay con qué.
 */
export function resumeRace() {
  const entry = loadRaceRecord();
  if (
    !entry ||
    entry.status !== 'live' ||
    !entry.record ||
    entry.season !== game.season ||
    entry.round !== game.round
  )
    return false;
  setGame(clone(entry.record.start));
  setCalendar();
  startRace({ record: entry.record });
  if (entry.started) {
    const autoPause = race.autoPause;
    race.autoPause = false;
    race.silent = true;
    beginRace();
    advanceTo(entry.clock, Infinity);
    race.autoPause = autoPause;
    race.silent = false;
    race.paused = true;
    persistRace();
    race.forceUiUpdate = race.logDirty = race.decisionLogDirty = true;
    toast({ text: `Carrera retomada en la vuelta ${race.lap}. Pulsa Seguir.`, kind: 'info' });
    render();
  }
  return true;
}

// registro de la última carrera disputada, si es la de los resultados que se ven
export function lastRaceRecord() {
  const entry = loadRaceRecord();
  if (!entry || entry.status !== 'done' || !entry.record || !game.last) return null;
  return entry.record.seed === game.last.seed ? entry.record : null;
}

/* ---------- repetición ---------- */

// partida de verdad (y su pantalla) mientras se ve una repetición con una copia
let replayReturn = null;

/** Ver una carrera ya jugada: se juega otra vez con una copia de la partida de entonces. */
export function startReplay(record) {
  if (!record) return;
  replayReturn = { game };
  stopLoop();
  setRace(null);
  setGame(clone(record.start));
  setCalendar();
  startRace({ record, replay: true });
  window.scrollTo(0, 0);
}

/** Volver a empezar la repetición que se está viendo, desde la parrilla. */
export function restartReplay() {
  if (!replayReturn || !race || !race.replay) return;
  const record = race.record;
  stopLoop();
  setRace(null);
  setGame(clone(record.start));
  setCalendar();
  startRace({ record, replay: true });
}

/** Salir de la repetición: vuelve la partida de verdad, en la pantalla en que estaba. */
export function exitReplay() {
  if (!replayReturn) return;
  stopLoop();
  setRace(null);
  setGame(replayReturn.game);
  replayReturn = null;
  setCalendar();
  render();
  window.scrollTo(0, 0);
}

/* ---------- repeticiones guardadas (a petición del jugador; no se borran con la partida) ---------- */

export const REPLAYS_KEY = SAVE_KEY + '-replays';

export function savedReplays() {
  try {
    const list = JSON.parse(localStorage.getItem(REPLAYS_KEY) || '[]');
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}
export const isReplaySaved = record =>
  !!record && savedReplays().some(entry => entry.id === String(record.seed));

// circuito de una carrera a partir de la partida al empezarla
function recordCircuit(record) {
  const start = record.start;
  return calendarFor(start.cal, !!start.realLaps)[start.weekend.ci];
}

/** Guarda una repetición. Devuelve false si no cabe en el almacenamiento del navegador. */
export function saveReplay(record, winnerCode = null) {
  if (!record) return false;
  if (isReplaySaved(record)) return true;
  const start = record.start;
  const circuit = recordCircuit(record);
  const entry = {
    id: String(record.seed),
    at: new Date().toISOString(),
    title: circuit.name,
    sub:
      calendarLabel(start.cal, start.season) +
      (start.mode === 'single' ? '' : ' · R' + (start.round + 1)) +
      ' · ' +
      start.teams[start.player].name,
    winner: winnerCode,
    record,
  };
  try {
    localStorage.setItem(REPLAYS_KEY, JSON.stringify([...savedReplays(), entry]));
    return true;
  } catch (e) {
    return false;
  }
}
export function deleteReplay(id) {
  try {
    localStorage.setItem(
      REPLAYS_KEY,
      JSON.stringify(savedReplays().filter(entry => entry.id !== id))
    );
  } catch (e) {}
}
export const findReplay = id => savedReplays().find(entry => entry.id === id) || null;

/* ---------- datos de la carrera para descargar ---------- */

/**
 * Todo lo de la carrera en un objeto que se puede pasar a JSON: el registro para repetirla
 * (semilla, partida al empezar y órdenes) y lo ya simulado (clasificación, vueltas, decisiones y radio).
 * Si aún no ha terminado, lleva complete: false y lo calculado hasta ahora.
 */
export function raceExport(currentRace = race) {
  const record = currentRace.record;
  const codeOf = car => car.driver.code;
  return {
    format: 'muro-de-boxes-carrera',
    version: 1,
    complete: !!currentRace.finished,
    circuit: {
      name: currentRace.circuit.name,
      place: currentRace.circuit.place,
      country: currentRace.circuit.country,
      date: currentRace.circuit.date || null,
      laps: currentRace.totalLaps,
    },
    team: game.teams[game.player].name,
    lap: currentRace.lap,
    clock: currentRace.clock,
    result: classification().map((car, position) => ({
      pos: car.dnf ? null : position + 1,
      driver: codeOf(car),
      name: car.driver.name,
      team: car.team.name,
      player: !!car.player,
      grid: car.grid + 1,
      dnf: car.dnf ? car.retireReason : null,
      total: car.dnf ? null : car.total,
      penalty: car.pen || 0,
      stops: car.stops,
      best: isFinite(car.best) ? car.best : null,
    })),
    fastestLap: currentRace.fastest.car
      ? { driver: codeOf(currentRace.fastest.car), time: currentRace.fastest.time }
      : null,
    laps: currentRace.cars.map(car => ({
      driver: codeOf(car),
      laps: Array.from({ length: currentRace.lap }, (_, index) => index + 1)
        .filter(lap => car.lapRecords[lap])
        .map(lap => {
          const lapRecord = car.lapRecords[lap];
          return {
            lap,
            start: lapRecord.start,
            end: lapRecord.end ?? null,
            tyre: lapRecord.tyre,
            age: lapRecord.age,
            wear: lapRecord.wear,
            pit: lapRecord.pit
              ? { tyre: lapRecord.pit.newTyre, total: lapRecord.pit.total ?? null }
              : null,
          };
        }),
    })),
    decisions: currentRace.decisionLog.map(entry => ({
      lap: entry.n,
      cat: entry.cat,
      text: entry.txt,
    })),
    radio: currentRace.log
      .slice()
      .reverse()
      .map(message => ({ lap: message.lap, kind: message.kind, text: message.text })),
    replay: record ? { seed: record.seed, inputs: record.inputs, start: record.start } : null,
  };
}

const slug = text =>
  String(text)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/**
 * Datos de una repetición guardada: se simula entera sin pantalla, con una copia de la partida de
 * entonces, y después se deja todo como estaba.
 */
export function replayExport(record) {
  const realGame = game;
  const realRace = race;
  setGame(clone(record.start));
  setCalendar();
  try {
    startRace({ record, replay: true, headless: true });
    race.autoPause = false;
    beginRace();
    while (!race.finished) {
      race.paused = false;
      advanceTo(race.clock + 600, Infinity);
    }
    return raceExport();
  } finally {
    setRace(realRace);
    setGame(realGame);
    setCalendar();
    setRandom();
  }
}

// descarga unos datos como archivo JSON
function downloadJson(data, fileName) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** «Descargar datos (JSON)» en «Mis carreras»: carrera-<circuito>-<fecha>.json */
export function downloadReplayJson(id) {
  const entry = findReplay(id);
  if (!entry) return;
  const data = replayExport(entry.record);
  const date = data.circuit.date || entry.at.slice(0, 10);
  downloadJson(data, `carrera-${slug(data.circuit.name)}-${date}.json`);
}

/* ---------- botones ---------- */

// botón para ver la repetición de la última carrera (si la hay)
export function viewReplayButtonHtml() {
  return lastRaceRecord()
    ? `<button class="btn sm" data-act="replay">▶ Ver repetición</button>`
    : '';
}

// botón para guardar la repetición de la última carrera (o aviso de que ya está guardada)
export function saveReplayButtonHtml() {
  const record = lastRaceRecord();
  if (!record) return '';
  return isReplaySaved(record)
    ? `<button class="btn sm" disabled title="Repetición guardada en «Mis carreras»">Guardada</button>`
    : `<button class="btn sm" data-act="savereplay" title="Guardar la repetición en «Mis carreras»">` +
        `Guardar</button>`;
}

// en el fin de la carrera suelta: ver y guardar la repetición de la carrera
export function replayButtonsHtml() {
  if (!lastRaceRecord()) return '';
  return (
    `<div class="row" style="gap:8px;flex-wrap:wrap">` +
    `${viewReplayButtonHtml()}${saveReplayButtonHtml()}</div>`
  );
}

// repeticiones guardadas, de la más reciente a la más antigua
export const savedReplaysByDate = () =>
  savedReplays()
    .slice()
    .sort((a, b) => (b.at || '').localeCompare(a.at || ''));

// en «Nueva partida», pestaña «Mis carreras»: las repeticiones guardadas
export function savedReplaysHtml() {
  const list = savedReplaysByDate();
  if (!list.length) return '';
  const rows = list
    .map(
      entry =>
        `<div class="panel row" style="justify-content:space-between;gap:10px;flex-wrap:wrap">` +
        `<span><b>${escapeHtml(entry.title)}</b>` +
        `<br><span class="muted" style="font-size:13px">${escapeHtml(entry.sub)}` +
        `${entry.winner ? ' · gana ' + escapeHtml(entry.winner) : ''}` +
        ` · guardada el ${formatDate(entry.at.slice(0, 10))}</span></span>` +
        `<span class="row" style="gap:8px;flex-wrap:wrap">` +
        `<button class="btn sm" data-act="viewreplay" data-id="${escapeHtml(entry.id)}">▶ Ver</button>` +
        `<button class="btn sm" data-act="replayjson" data-id="${escapeHtml(entry.id)}">` +
        `Descargar datos (JSON)</button>` +
        `<button class="btn sm danger" data-act="delreplay" data-id="${escapeHtml(entry.id)}">` +
        `Borrar</button></span></div>`
    )
    .join('');
  return `<div class="stack" style="gap:8px">${rows}</div>`;
}
