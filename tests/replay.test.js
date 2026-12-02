// Guardado al terminar la carrera, retomar una carrera a medias, repetición fiel, repeticiones
// guardadas, datos descargables y aviso antes de salir. Sin navegador y con el azar fijado.
import './helpers/fake-dom.js';
import { store } from './helpers/fake-dom.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SAVE_KEY, setRandom } from '../js/util.js';
import {
  RACE_KEY,
  clearRaceRecord,
  clearSave,
  game,
  loadRaceRecord,
  race,
  setGame,
  setRace,
} from '../js/state.js';
import { setCalendar } from '../js/calendar.js';
import { newGame, startWeekend, runQuali } from '../js/game.js';
import { buildStrategies } from '../js/strategy.js';
import { beginRace, classification, persistRace, raceCommand, startRace } from '../js/race.js';
import { advanceTo } from '../js/tracks.js';
import { processResults } from '../js/results.js';
import {
  deleteReplay,
  exitReplay,
  lastRaceRecord,
  raceExport,
  replayExport,
  resumeRace,
  saveReplay,
  savedReplays,
  startReplay,
} from '../js/replay.js';
import { actions, shouldWarnBeforeLeaving } from '../js/ui.js';
import { viewResults } from '../js/results-views.js';
import { driverCard, liveOrder, teamOrderCars, viewRace } from '../js/race-view.js';
import { seeded } from './helpers/seed.js';

const RACE_SEED = 424242;
const stored = key => (store.has(key) ? JSON.parse(store.get(key)) : null);
const clone = value => JSON.parse(JSON.stringify(value));

// partida nueva con el fin de semana jugado hasta la estrategia (el azar de antes de la carrera, fijo)
function weekendReady(pending = { type: 'classic' }, teamIndex = 2) {
  store.clear();
  clearSave();
  setRace(null);
  setRandom(seeded(99));
  setGame({ phase: 'teams', pending });
  newGame(teamIndex);
  startWeekend();
  runQuali();
  buildStrategies();
  game.phase = 'strategy';
  setRandom();
}

// lo que cuenta de una carrera para comparar dos simulaciones
const snapshot = () => ({
  lap: race.lap,
  result: classification().map(car => [
    car.driver.code,
    car.dnf ? car.retireReason : null,
    car.total,
    car.stops,
  ]),
  decisions: race.decisionLog.map(entry => `V${entry.n} ${entry.txt}`),
  radio: race.log.map(message => message.text),
});

// como el bucle de animación: avanza a saltos y, si la radio pausa, se sigue
function runUntil(clock, stepFn) {
  while (!race.finished && race.clock < clock) {
    race.paused = false;
    advanceTo(Math.min(clock, race.clock + stepFn()));
  }
}

/**
 * Carrera «en directo»: el jugador da órdenes desde el muro en momentos al azar y el reloj avanza
 * a saltos irregulares, como con los fotogramas. Se para en `stopClock` (o al terminar).
 */
function playLive(stopClock = Infinity) {
  const steps = seeded(7);
  const orders = seeded(8);
  startRace({ seed: RACE_SEED });
  raceCommand('mode', { car: 0, v: 'push' }); // en parrilla, antes de la salida
  beginRace();
  let boxes = 0;
  while (!race.finished && race.clock < stopClock) {
    runUntil(Math.min(stopClock, race.clock + 5 + steps() * 60), () => 0.5 + steps() * 20);
    if (race.finished || race.clock >= stopClock) break;
    const roll = orders();
    const car = orders() < 0.5 ? 0 : 1;
    if (roll < 0.15)
      raceCommand('mode', { car, v: ['push', 'normal', 'save'][Math.floor(orders() * 3)] });
    else if (roll < 0.2 && boxes < 3 && race.lap > 8) {
      boxes++;
      raceCommand('box', { car, v: race.wetness > 0.3 ? 'I' : 'H' });
    } else if (roll < 0.23) raceCommand('unbox', { car });
    else if (roll < 0.26) raceCommand('plan', { car, op: 'plus', i: 0 });
  }
}

test('al terminar la carrera ya queda guardada: recargar lleva a los resultados', () => {
  weekendReady();
  const roundBefore = game.round;
  playLive();
  assert.ok(race.finished && race.settled);
  assert.ok(race.record.inputs.length > 3, 'se han registrado órdenes');
  const savedGame = stored(SAVE_KEY);
  assert.equal(
    savedGame.phase,
    'results',
    'guardado ya en resultados, sin pulsar «Ver resultados»'
  );
  assert.equal(savedGame.round, roundBefore + 1);
  assert.equal(savedGame.history.length, 1);
  assert.equal(savedGame.weekend, null, 'no queda fin de semana para volver a correrla');
  assert.equal(savedGame.last.seed, RACE_SEED);
  assert.equal(stored(RACE_KEY).status, 'done');
  const points = game.teams.map(team => team.points);
  assert.ok(points.some(p => p > 0));

  // «Ver resultados» no suma otra vez
  processResults();
  assert.equal(game.phase, 'results');
  assert.deepEqual(
    game.teams.map(team => team.points),
    points
  );

  // recargar y continuar: resultados de esa carrera, no la estrategia
  setRace(null);
  setGame({ phase: 'intro' });
  actions.continue();
  assert.equal(game.phase, 'results');
  assert.equal(race, null);
  assert.deepEqual(
    game.teams.map(team => team.points),
    points
  );
  assert.ok(lastRaceRecord(), 'la repetición de esa carrera está disponible');
});

test('recargar con la carrera terminada pero sin pulsar «Ver resultados» no la repite', () => {
  weekendReady();
  playLive();
  const points = game.teams.map(team => team.points);
  // la pantalla sigue en la carrera; recarga
  setRace(null);
  setGame({ phase: 'intro' });
  actions.continue();
  assert.equal(game.phase, 'results');
  assert.deepEqual(
    game.teams.map(team => team.points),
    points
  );
});

test('carrera suelta: al terminar no se guarda nada', () => {
  weekendReady({ type: 'single', track: 'mc-1929' });
  playLive();
  assert.ok(race.settled);
  assert.equal(store.has(SAVE_KEY), false);
  assert.equal(store.has(RACE_KEY), false);
  assert.equal(loadRaceRecord().status, 'done', 'el registro queda en memoria para la repetición');
});

test('repetición: la carrera se vuelve a simular exactamente igual', () => {
  weekendReady();
  playLive();
  const live = snapshot();
  const record = clone(race.record);
  processResults();
  const realGame = game;

  startReplay(lastRaceRecord());
  assert.ok(race.replay);
  assert.notEqual(game, realGame, 'la repetición usa una copia de la partida');
  beginRace();
  const steps = seeded(31); // otros saltos de reloj que en directo
  runUntil(Infinity, () => 0.1 + steps() * 45);
  assert.deepEqual(snapshot(), live);
  assert.equal(race.settled, false, 'la repetición no cierra la carrera otra vez');
  assert.equal(stored(SAVE_KEY).round, 1, 'ni guarda nada');

  // datos para descargar
  const data = clone(raceExport());
  assert.equal(data.complete, true);
  assert.equal(data.replay.seed, RACE_SEED);
  assert.deepEqual(data.replay.inputs, record.inputs);
  assert.equal(data.result.length, 20);
  assert.equal(data.result[0].driver, live.result[0][0]);
  assert.equal(data.laps[0].laps.length > 10, true);
  assert.equal(data.decisions.length, live.decisions.length);

  exitReplay();
  assert.equal(game, realGame);
  assert.equal(game.phase, 'results');
  assert.equal(race, null);
});

test('retomar: se vuelve a simular hasta donde se quedó y termina igual', () => {
  weekendReady();
  playLive(2400);
  assert.ok(!race.finished);
  persistRace(); // como al cerrar la página
  const atStop = snapshot();
  const clockAtStop = race.clock;
  const savedAtStop = store.get(SAVE_KEY);
  const recordAtStop = store.get(RACE_KEY);
  assert.equal(stored(SAVE_KEY).phase, 'race');
  assert.equal(stored(RACE_KEY).status, 'live');

  // sin recargar: la carrera sigue y termina
  const steps = seeded(5);
  runUntil(Infinity, () => 1 + steps() * 30);
  const finished = snapshot();

  // recarga a mitad de carrera: se continúa la partida guardada
  setRace(null);
  clearRaceRecord(); // la página nueva no tiene nada en memoria
  store.set(SAVE_KEY, savedAtStop);
  store.set(RACE_KEY, recordAtStop);
  setGame(JSON.parse(savedAtStop));
  setCalendar();
  assert.equal(resumeRace(), true);
  assert.equal(race.clock, clockAtStop);
  assert.ok(race.paused, 'queda en pausa');
  assert.deepEqual(snapshot().result, atStop.result);
  assert.deepEqual(snapshot().decisions, atStop.decisions);
  const steps2 = seeded(6);
  runUntil(Infinity, () => 2 + steps2() * 50);
  assert.deepEqual(snapshot().result, finished.result);
  assert.deepEqual(snapshot().decisions, finished.decisions);
  assert.equal(stored(SAVE_KEY).phase, 'results');
});

test('repeticiones guardadas: se listan, sobreviven a borrar la partida y se pueden quitar', () => {
  weekendReady();
  playLive();
  processResults();
  const record = lastRaceRecord();
  assert.equal(saveReplay(record, 'XXX'), true);
  assert.equal(saveReplay(record, 'XXX'), true, 'guardarla otra vez no la duplica');
  assert.equal(savedReplays().length, 1);
  assert.equal(savedReplays()[0].winner, 'XXX');
  clearSave();
  assert.equal(savedReplays().length, 1, 'no se borra con la partida');
  // se puede ver desde «Nueva partida»
  setGame({ phase: 'mode' });
  actions.viewreplay({ dataset: { id: savedReplays()[0].id } });
  assert.ok(race && race.replay);
  exitReplay();
  assert.equal(game.phase, 'mode');
  deleteReplay(savedReplays()[0].id);
  assert.equal(savedReplays().length, 0);
});

test('aviso antes de salir: solo si se perdería algo', () => {
  weekendReady();
  assert.equal(shouldWarnBeforeLeaving(), false, 'estrategia de temporada: está guardada');
  startRace({ seed: RACE_SEED });
  assert.equal(shouldWarnBeforeLeaving(), false, 'en parrilla aún no ha empezado');
  beginRace();
  assert.equal(shouldWarnBeforeLeaving(), true, 'en plena carrera');
  runUntil(Infinity, () => 60);
  assert.equal(shouldWarnBeforeLeaving(), false, 'carrera terminada: ya está guardada');
  processResults();
  startReplay(lastRaceRecord());
  beginRace();
  assert.equal(shouldWarnBeforeLeaving(), false, 'en la repetición');
  exitReplay();
  weekendReady({ type: 'single', track: 'mc-1929' });
  assert.equal(shouldWarnBeforeLeaving(), true, 'carrera suelta: no se guarda');
});

test('mis carreras: los datos de una repetición guardada salen sin verla y sin tocar la partida', () => {
  weekendReady();
  playLive();
  const live = snapshot();
  processResults();
  const record = lastRaceRecord();
  saveReplay(record, null);
  const realGame = game;
  const before = JSON.stringify(game);
  const data = clone(replayExport(savedReplays()[0].record));
  assert.equal(game, realGame);
  assert.equal(JSON.stringify(game), before, 'la partida no cambia');
  assert.equal(race, null);
  assert.equal(data.complete, true);
  assert.deepEqual(
    data.result.map(entry => entry.driver),
    live.result.map(entry => entry[0])
  );
  assert.equal(data.decisions.length, live.decisions.length);
});

test('repetición: reiniciar vuelve a la parrilla y finalizar vuelve a los resultados', () => {
  weekendReady();
  playLive();
  processResults();
  const results = viewResults();
  assert.ok(
    results.indexOf('data-act="replay"') < results.indexOf('<table'),
    '«Ver repetición» en la cabecera del resultado final'
  );
  assert.ok(
    results.indexOf('data-act="savereplay"') < results.indexOf('<table'),
    '«Guardar» junto a «Ver repetición»'
  );
  actions.savereplay({ textContent: '', disabled: false });
  assert.ok(viewResults().includes('>Guardada</button>'));
  assert.equal(results.includes('replayjson'), false, 'la descarga solo está en «Mis carreras»');
  startReplay(lastRaceRecord());
  const screen = viewRace();
  assert.ok(screen.includes('data-act="restartreplay"') && screen.includes('data-act="endreplay"'));
  assert.equal(screen.includes('data-act="sheet"'), false, 'sin el Campeonato duplicado');
  assert.equal(screen.includes('savereplay') || screen.includes('replayjson'), false);
  beginRace();
  runUntil(1500, () => 30);
  assert.ok(race.lap > 3);
  actions.restartreplay();
  assert.ok(race.replay);
  assert.equal(race.started, false);
  assert.equal(race.lap, 0);
  actions.endreplay();
  assert.equal(game.phase, 'results');
  assert.equal(race, null);
});

test('orden de equipo: el botón va en la tarjeta del piloto de delante', () => {
  weekendReady();
  startRace({ seed: RACE_SEED });
  beginRace();
  runUntil(600, () => 20);
  const [first, second] = race.playerCars;
  // tus dos coches seguidos: el segundo justo detrás del primero
  const others = liveOrder().filter(entry => entry.car !== first && entry.car !== second);
  const firstEntry = liveOrder().find(entry => entry.car === first);
  const secondEntry = liveOrder().find(entry => entry.car === second);
  const live = [...others.slice(0, 3), firstEntry, secondEntry, ...others.slice(3)];
  assert.deepEqual(teamOrderCars(live), { ahead: first, behind: second });
  const order = teamOrderCars(live);
  const aheadCard = driverCard(first, 0, live, order);
  const behindCard = driverCard(second, 1, live, order);
  assert.ok(aheadCard.includes('data-act="swap"'));
  assert.ok(aheadCard.includes(`Dejar pasar a ${second.driver.code}`));
  // en la misma fila que «+ Añadir parada», a su derecha
  const actionsRow = aheadCard.slice(aheadCard.indexOf('plan-actions'));
  assert.ok(actionsRow.indexOf('data-op="add"') < actionsRow.indexOf('data-act="swap"'));
  assert.equal(behindCard.includes('data-act="swap"'), false);
  // separados: no hay orden de equipo
  const apart = [firstEntry, ...others.slice(0, 2), secondEntry, ...others.slice(2)];
  assert.equal(teamOrderCars(apart), null);
});

test('resultados: neumáticos de cada piloto con la vuelta de cada parada', () => {
  weekendReady();
  playLive();
  processResults();
  const res = game.last.res;
  res.forEach(entry => {
    assert.equal(entry.tyres.length, entry.stops + 1, 'uno de salida y uno por parada');
    assert.equal(entry.tyres[0].lap, undefined);
    const laps = entry.tyres.slice(1).map(stint => stint.lap);
    assert.deepEqual(
      laps,
      laps.slice().sort((a, b) => a - b)
    );
    laps.forEach(lap => assert.ok(lap >= 1 && lap < 80));
  });
  assert.deepEqual(game.history[0].res[0].tyres, res[0].tyres, 'también en el historial');
  const withStop = res.find(entry => entry.stops > 0);
  const html = viewResults();
  assert.ok(html.includes(`title="Parada en la V${withStop.tyres[1].lap}`));
  assert.ok(html.includes('class="ty lap"'));
  // sin el número de paradas: ya lo dicen las ruedas
  assert.ok(html.includes('<td class="n"><span class="tyseq stints">'));
  // vuelta rápida junto al nombre de quien la hizo, en su fila
  const row = html.split('<tr').find(tr => tr.includes('fl-tag'));
  assert.ok(row && row.includes(game.drivers[game.last.fl.di].name));
  assert.equal(html.split('fl-tag').length, 2, 'solo en una fila');
});
