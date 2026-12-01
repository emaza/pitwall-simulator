// Parada inmediata de los dos coches del jugador en la misma vuelta: para primero el que llega antes
// al box y el otro solo espera lo que de verdad se solapan, se pidan en el orden que se pidan.
import './helpers/fake-dom.js';
import { store } from './helpers/fake-dom.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setRandom } from '../js/util.js';
import { race, setGame } from '../js/state.js';
import { newGame, startWeekend, runQuali } from '../js/game.js';
import { buildStrategies } from '../js/strategy.js';
import { startRace, computeLap, boxNow, cancelPit } from '../js/race.js';
import { OUT_LAP_WARMUP_LOSS, boxRelease } from '../js/physics.js';
import { carState } from '../js/tracks.js';
import { seeded } from './helpers/seed.js';

const LAP = 5;

// carrera en la V5 con los dos coches del jugador a 0,5 s el uno del otro, antes de la entrada a boxes
function setup() {
  store.clear();
  setRandom(seeded(4242));
  setGame({ phase: 'teams', pending: { type: 'classic' } });
  newGame(0);
  startWeekend();
  runQuali();
  buildStrategies();
  startRace();
  race.started = true;
  race.paused = false;
  race.clock = 0;
  race.playerCars.forEach(car => (car.plan = []));
  while (race.lap < LAP + 1) computeLap();
  const [front, back] = [...race.playerCars].sort(
    (a, b) => a.lapRecords[LAP].start - b.lapRecords[LAP].start
  );
  // se acerca el de detrás a 0,5 s para que las paradas se solapen
  const shift = front.lapRecords[LAP].start + 0.5 - back.lapRecords[LAP].start;
  for (let lap = LAP; lap <= race.lap; lap++) {
    back.lapRecords[lap].start += shift;
    back.lapRecords[lap].end += shift;
  }
  back.lapRecords[LAP - 1].end += shift;
  back.total += shift;
  race.clock = back.lapRecords[LAP].start + 1;
  race.playerCars.forEach(car => {
    for (let i = 0; i <= LAP; i++) carState(car, race.clock); // avanza la vuelta dibujada hasta la actual
    assert.equal(car.drawnLap, LAP);
  });
  return { front, back };
}

const pitOf = car => car.lapRecords[LAP].pit;

function check(order) {
  const { front, back } = setup();
  const before = { front: front.total, back: back.total };
  for (const which of order) boxNow(which === 'front' ? front : back, 'H');
  const frontPit = pitOf(front);
  const backPit = pitOf(back);
  assert.ok(frontPit && backPit, 'paran los dos');
  assert.ok(frontPit.slot.arrival < backPit.slot.arrival, 'el de delante llega antes al box');
  assert.equal(frontPit.wait, 0, 'el de delante no espera');
  const expected = Math.max(0, boxRelease(frontPit.slot) - backPit.slot.arrival + 0.4);
  assert.ok(expected > 0, 'en esta prueba las paradas se solapan');
  assert.ok(Math.abs(backPit.wait - expected) < 1e-9, 'el de detrás espera solo el solape');
  // lo que pierde cada uno en tiempo total es su parada (+ la espera real) + gomas frías
  const frontLoss = front.total - before.front;
  const backLoss = back.total - before.back;
  assert.ok(Math.abs(frontLoss - frontPit.total - OUT_LAP_WARMUP_LOSS.H) < 1e-9);
  assert.ok(Math.abs(backLoss - backPit.total - OUT_LAP_WARMUP_LOSS.H) < 1e-9);
  return { front, back, frontPit, backPit, before };
}

test('boxes: delante y luego detrás → el de detrás espera el solape', () => {
  check(['front', 'back']);
});

test('boxes: detrás y luego delante → mismo resultado, el de delante no espera', () => {
  check(['back', 'front']);
});

test('boxes: anular la parada del de delante quita la espera al de detrás', () => {
  const { front, back, backPit } = check(['back', 'front']);
  const waited = backPit.wait;
  const totalBefore = back.total;
  cancelPit(front);
  assert.equal(pitOf(front), undefined);
  assert.equal(pitOf(back).wait, 0);
  assert.ok(Math.abs(totalBefore - back.total - waited) < 1e-9);
});
