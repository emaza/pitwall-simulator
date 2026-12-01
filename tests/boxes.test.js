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
import { PIT_LANE } from '../js/race.js';
import { carState } from '../js/tracks.js';
import { seeded } from './helpers/seed.js';

const LAP = 5;

// carrera en la V5 con los dos coches del jugador a 0,5 s el uno del otro, antes de la entrada a boxes
function setup(lapsAhead = 1) {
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
  while (race.lap < LAP + lapsAhead) computeLap();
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

// adelanta el reloj hasta que el coche está en la fracción «f» de su vuelta con parada
function clockAtFraction(car, f) {
  const record = car.lapRecords[LAP];
  return record.start + record.pit.driveT * f;
}

test('boxes: se puede cancelar hasta llegar a la entrada de boxes', () => {
  const { front } = setup();
  const totalBefore = front.total;
  const tyreBefore = front.tyre;
  boxNow(front, 'H');
  race.clock = clockAtFraction(front, PIT_LANE.fin - 0.005); // antes el margen de −0,01 ya lo bloqueaba
  cancelPit(front);
  assert.equal(pitOf(front), undefined, 'la parada queda anulada');
  assert.equal(front.tyre, tyreBefore);
  assert.ok(Math.abs(front.total - totalBefore) < 1e-9);
});

test('boxes: ya en el carril no se cancela y se avisa', () => {
  const { front } = setup();
  boxNow(front, 'H');
  race.clock = clockAtFraction(front, PIT_LANE.fin + 0.01);
  cancelPit(front);
  assert.ok(pitOf(front), 'sigue parando');
  assert.ok(race.log.some(message => /demasiado tarde/.test(message.text)));
});

// pone el reloj con el coche en la fracción «f» de la V5 (sin parada en esa vuelta)
function placeAt(car, f) {
  const record = car.lapRecords[LAP];
  race.clock = record.start + (record.end - record.start) * f;
  carState(car, race.clock);
}
const pitLaps = car =>
  Object.keys(car.lapRecords)
    .filter(lap => car.lapRecords[lap].pit)
    .map(Number);

test('boxes: pasada la entrada y con la vuelta siguiente ya calculada, para en la siguiente (no en la otra)', () => {
  const { front } = setup();
  assert.equal(race.lap, LAP + 1, 'la V6 ya está calculada');
  placeAt(front, 0.95);
  boxNow(front, 'H');
  assert.equal(front.requestedTyre, null);
  assert.ok(front.lapRecords[LAP + 1].pit, 'la parada va en la V6');
  while (race.lap < LAP + 4) computeLap();
  assert.deepEqual(pitLaps(front), [LAP + 1]);
  assert.equal(front.tyre, 'H');
});

test('boxes: pasada la entrada y sin la vuelta siguiente calculada, se pide y para en la siguiente', () => {
  const { front } = setup(0);
  assert.equal(race.lap, LAP);
  placeAt(front, 0.95);
  boxNow(front, 'H');
  assert.equal(front.requestedTyre, 'H');
  while (race.lap < LAP + 4) computeLap();
  assert.deepEqual(pitLaps(front), [LAP + 1]);
});

test('boxes: cancelar la parada puesta en la vuelta siguiente deja el tiempo como estaba', () => {
  const { front } = setup();
  const totalBefore = front.total;
  const tyreBefore = front.tyre;
  placeAt(front, 0.95);
  boxNow(front, 'H');
  cancelPit(front);
  assert.deepEqual(pitLaps(front), []);
  assert.equal(front.tyre, tyreBefore);
  assert.ok(Math.abs(front.total - totalBefore) < 1e-9);
});
