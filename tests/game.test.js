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
