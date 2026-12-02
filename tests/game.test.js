// Partida completa sin navegador: temporada, guardado y una carrera con azar fijado.
import './helpers/fake-dom.js';
import { store } from './helpers/fake-dom.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setRandom } from '../js/util.js';
import { game, race, setGame, save } from '../js/state.js';
import { newGame, startWeekend, runQuali } from '../js/game.js';
import { buildStrategies } from '../js/strategy.js';
import { startRace, computeLap, endRace, classification } from '../js/race.js';
import { seeded } from './helpers/seed.js';

const saved = () => {
  for (const [k, v] of store) if (!k.includes('prefs')) return JSON.parse(v);
  return null;
};

function playRace() {
  startWeekend();
  runQuali();
  buildStrategies();
  startRace();
  race.started = true;
  race.paused = false;
  race.clock = 0;
  while (!race.finished) {
    if (race.lap < race.totalLaps) computeLap();
    else endRace();
  }
  return classification().map(c => c.driver.code + (c.dnf ? '(Ab)' : ''));
}

test('temporada: se guarda; carrera suelta: no toca el guardado', () => {
  store.clear();
  setGame({ phase: 'teams', pending: { type: 'classic' } });
  newGame(0);
  const g = saved();
  assert.equal(g.mode, 'season');
  assert.equal(g.player, 0);
  setGame({ phase: 'teams', pending: { type: 'single', track: 'mc-1929' } });
  newGame(3);
  assert.equal(game.mode, 'single');
  save();
  assert.deepEqual(saved(), g, 'la temporada guardada no cambia');
});

test('temporada terminada: se borra el guardado', () => {
  store.clear();
  setGame({ phase: 'teams', pending: { type: 'classic' } });
  newGame(0);
  assert.ok(saved());
  game.phase = 'season';
  save();
  assert.equal(saved(), null);
});

test('carrera completa con azar fijado: resultado de referencia', () => {
  store.clear();
  setRandom(seeded(12345));
  setGame({ phase: 'teams', pending: { type: 'classic' } });
  newGame(0);
  const order = playRace();
  setRandom();
  // Referencia tomada del juego antes de pasar a módulos. Si cambia la lógica a propósito, se actualiza aquí.
  assert.deepEqual(order, [
    'BRE',
    'MAR',
    'VAR',
    'MOR',
    'RIN',
    'LIN',
    'OKA',
    'HAU',
    'FIS',
    'CAL',
    'RUI',
    'TAN',
    'DUA',
    'MEH',
    'GAL',
    'KOW',
    'DUB',
    'WHI',
    'FER',
    'CAS(Ab)',
  ]);
});

// juega una carrera de campeonato y fija la moral de tus dos pilotos: ganancias [a, b] partiendo de 70
async function moraleAfterRace(gains, base = [70, 70]) {
  const { processResults } = await import('../js/results.js');
  store.clear();
  setRandom(seeded(777));
  setGame({ phase: 'teams', pending: { type: 'classic' } });
  newGame(0);
  playRace();
  processResults();
  setRandom();
  const changes = game.last.morale;
  changes.forEach((change, i) => {
    const after = base[i] + gains[i];
    Object.assign(change, { before: base[i], base: after, after });
    game.drivers[change.di].morale = after;
  });
  return changes;
}
const afters = changes => changes.map(change => change.after - change.before);

test('motivar: el jefe da 1 punto de lo que ha ganado el compañero', async () => {
  const { canMotivate, motivateDriver } = await import('../js/results.js');
  // +1 / 0: el punto puede ir al otro, pero no al revés
  let changes = await moraleAfterRace([1, 0]);
  assert.equal(game.phase, 'results');
  assert.equal(canMotivate(changes, 0), false, 'el compañero no ha ganado moral');
  motivateDriver(0);
  assert.deepEqual(afters(changes), [1, 0]);
  motivateDriver(1);
  assert.deepEqual(afters(changes), [0, 1]);
  assert.equal(game.drivers[changes[1].di].morale, 71);

  // +5 / +3: se puede en los dos sentidos, pero solo 1 punto
  changes = await moraleAfterRace([5, 3]);
  motivateDriver(1);
  assert.deepEqual(afters(changes), [4, 4]);
  motivateDriver(1); // pulsar otra vez el mismo no hace nada
  motivateDriver(1);
  assert.deepEqual(afters(changes), [4, 4], 'nunca más de 1 punto');
  motivateDriver(0); // pulsar el otro quita la motivación
  assert.deepEqual(afters(changes), [5, 3]);
  motivateDriver(0); // y pulsarlo de nuevo lo motiva a él
  assert.deepEqual(afters(changes), [6, 2]);
  motivateDriver(1); // vuelta al reparto de la carrera
  motivateDriver(1);
  assert.equal(saved().last.morale[1].after, 74, 'se guarda');

  // +3 / −2: solo hacia el que ha perdido
  changes = await moraleAfterRace([3, -2]);
  assert.equal(canMotivate(changes, 0), false);
  motivateDriver(1);
  assert.deepEqual(afters(changes), [2, -1]);

  // los dos pierden: nada que repartir
  changes = await moraleAfterRace([-1, -3]);
  assert.equal(canMotivate(changes, 0) || canMotivate(changes, 1), false);

  // fuera de la pantalla de resultados no se toca
  changes = await moraleAfterRace([2, 0]);
  game.phase = 'hq';
  motivateDriver(1);
  assert.deepEqual(afters(changes), [2, 0]);
});

test('motivar: tope de 100 y nada en carrera suelta', async () => {
  const { canMotivate } = await import('../js/results.js');
  const changes = await moraleAfterRace([5, 2], [90, 98]);
  assert.equal(canMotivate(changes, 1), false, 'el motivado no pasa de 100');
  assert.equal(canMotivate(changes, 0), true);
  game.mode = 'single';
  assert.equal(canMotivate(changes, 0), false);
});
