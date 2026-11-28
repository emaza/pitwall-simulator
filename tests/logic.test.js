// Tests de la lógica del juego con el runner integrado de Node: node --test
import './helpers/fake-dom.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TRACKS, SEASONS, CLASSIC, TEAM_DEFS, DRIVER_DEFS, GPS } from '../js/data.js';
import { escapeHtml, clamp, setRandom } from '../js/util.js';
import { calendarFor } from '../js/calendar.js';
import { wearPenalty, wetnessPenalty } from '../js/physics.js';
import { seeded } from './helpers/seed.js';

test('datos: equipos, pilotos y calendarios coherentes', () => {
  assert.equal(TEAM_DEFS.length, 10);
  assert.equal(DRIVER_DEFS.length, 20, 'dos pilotos por equipo');
  assert.equal(CLASSIC.length, 10);
  for (const [y, races] of Object.entries(SEASONS))
    for (const [date, gp, tr, laps] of races) {
      assert.ok(TRACKS[tr], `${y}: el trazado ${tr} existe`);
      assert.ok(GPS[gp], `${y}: el gran premio ${gp} existe`);
      assert.match(date, /^\d{4}-\d\d-\d\d$/);
      assert.ok(laps > 0);
    }
  for (const t of Object.values(TRACKS)) {
    assert.equal(t.pts.length % 2, 0, `${t.place}: puntos en pares x,y`);
    assert.ok(Math.abs(t.w.reduce((a, b) => a + b, 0) - 1) < 1e-9, `${t.place}: los pesos suman 1`);
  }
});

test('calendario: clásica, año y carrera suelta', () => {
  assert.equal(calendarFor({ type: 'classic' }).length, 10);
  assert.equal(calendarFor({ type: 'year', year: 2024 }).length, SEASONS[2024].length);
  assert.equal(calendarFor({ type: 'single', track: 'mc-1929' }).length, 1);
  const corta = calendarFor({ type: 'classic' })[3],
    real = calendarFor({ type: 'classic' }, true)[3];
  assert.ok(real.laps > corta.laps, 'con vueltas reales la carrera es más larga');
  assert.ok(corta.laps >= 18, 'mínimo 18 vueltas');
});

test('física: el desgaste y el agua cuestan tiempo', () => {
  assert.equal(wearPenalty(0), 0);
  for (let w = 0; w < 1.2; w += 0.05)
    assert.ok(wearPenalty(w + 0.05) > wearPenalty(w), 'más desgaste, más lento');
  assert.ok(
    wearPenalty(1.0) - wearPenalty(0.9) > wearPenalty(0.5) - wearPenalty(0.4),
    'caída fuerte a partir del 90 %'
  );
  assert.equal(wetnessPenalty('M', 0), 0, 'en seco los slicks no pierden por agua');
  assert.ok(
    wetnessPenalty('S', 0.6) > wetnessPenalty('I', 0.6),
    'en mojado el intermedio va mejor que el slick'
  );
  assert.ok(
    wetnessPenalty('W', 0.9) < wetnessPenalty('I', 0.9),
    'con lluvia intensa va mejor el de lluvia'
  );
});

test('seguridad: esc neutraliza HTML', () => {
  assert.equal(
    escapeHtml('<img src=x onerror="alert(1)">&'),
    '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;&amp;'
  );
  assert.equal(escapeHtml(42), '42');
  assert.equal(clamp(5, 0, 3), 3);
});

test('azar: setRandom fija las tiradas', async () => {
  const { rand } = await import('../js/util.js');
  setRandom(seeded(7));
  const a = [rand(0, 1), rand(0, 1)];
  setRandom(seeded(7));
  const b = [rand(0, 1), rand(0, 1)];
  setRandom();
  assert.deepEqual(a, b);
});
