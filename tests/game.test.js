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

test('moral: tras la carrera se pueden pasar al compañero puntos ganados, no perdidos', async () => {
  const { canGiveMorale, giveMorale, processResults } = await import('../js/results.js');
  store.clear();
  setRandom(seeded(777));
  setGame({ phase: 'teams', pending: { type: 'classic' } });
  newGame(0);
  playRace();
  processResults();
  setRandom();
  assert.equal(game.phase, 'results');
  const changes = game.last.morale;
  assert.equal(changes.length, 2);
  for (const change of changes) assert.equal(change.base, change.after);
  // se fija un reparto conocido: uno gana 4 y el otro pierde 2
  const [a, b] = changes.map(change => change.di);
  Object.assign(changes[0], { before: 70, base: 74, after: 74 });
  Object.assign(changes[1], { before: 70, base: 68, after: 68 });
  game.drivers[a].morale = 74;
  game.drivers[b].morale = 68;
  assert.equal(canGiveMorale(changes, 1), false, 'quien ha perdido moral no puede dar');
  giveMorale(1);
  assert.equal(changes[1].after, 68);

  giveMorale(0);
  giveMorale(0);
  assert.deepEqual(
    [changes[0].after, changes[1].after, game.drivers[a].morale, game.drivers[b].morale],
    [72, 70, 72, 70]
  );
  assert.equal(changes[0].after + changes[1].after, 74 + 68, 'el total no cambia');
  // devolver lo recibido sí se puede
  assert.equal(canGiveMorale(changes, 1), true);
  giveMorale(1);
  assert.equal(changes[0].after, 73);
  // como mucho lo ganado (4)
  for (let i = 0; i < 10; i++) giveMorale(0);
  assert.deepEqual([changes[0].after, changes[1].after], [70, 72]);
  assert.equal(canGiveMorale(changes, 0), false);

  // fuera de la pantalla de resultados no se reparte nada
  game.phase = 'hq';
  giveMorale(1);
  assert.equal(changes[1].after, 72);
  assert.equal(saved().last.morale[1].after, 72, 'el reparto se guarda');
});

test('moral: el compañero no puede pasar del máximo', async () => {
  const { canGiveMorale } = await import('../js/results.js');
  const changes = [
    { di: 0, before: 90, base: 95, after: 95 },
    { di: 1, before: 100, base: 100, after: 100 },
  ];
  assert.equal(canGiveMorale(changes, 0), false);
  assert.equal(canGiveMorale([changes[0]], 0), false, 'hace falta un compañero');
});
