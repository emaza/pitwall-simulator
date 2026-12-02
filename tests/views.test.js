// Pantalla «Nueva partida» en pestañas (temporadas, carreras sueltas con buscador y mis carreras)
// y consulta de los pasos ya hechos del fin de semana. Se comprueba el HTML que devuelven las vistas.
import './helpers/fake-dom.js';
import { store } from './helpers/fake-dom.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setRandom } from '../js/util.js';
import { game, setGame } from '../js/state.js';
import { newGame, runQuali, startWeekend } from '../js/game.js';
import { buildStrategies } from '../js/strategy.js';
import { normalizeSearch, setModeTab, trackMatches, viewMode } from '../js/views.js';
import { REPLAYS_KEY } from '../js/replay.js';
import {
  setWeekendPeek,
  viewPractice,
  weekendPeekView,
  weekendSteps,
} from '../js/weekend-views.js';
import { actions, render } from '../js/ui.js';
import { seeded } from './helpers/seed.js';

const positions = (html, labels) => labels.map(label => html.indexOf(label));

test('nueva partida: tres tarjetas; al elegir una solo se ve su contenido y «Volver» las devuelve', () => {
  store.clear();
  setGame({ phase: 'mode' });
  setModeTab(null);
  const html = viewMode();
  ['temporadas', 'sueltas', 'mis-carreras'].forEach(logo =>
    assert.ok(html.includes(`img/nueva-partida/${logo}.webp`))
  );
  assert.equal((html.match(/data-act="modetab"/g) || []).length, 3);
  assert.ok(html.includes('<span class="mpick-title">Temporadas<span>completas</span></span>'));
  assert.ok(html.includes('data-act="intro">Volver'));
  assert.equal(html.includes('data-kind="classic"'), false);

  actions.modetab({ dataset: { v: 'single' } });
  const chosen = viewMode();
  assert.ok(chosen.includes('id="trackq"'));
  assert.equal(chosen.includes('data-act="modetab"'), false, 'las tres opciones desaparecen');
  assert.ok(chosen.includes('<h2>Carreras sueltas</h2>'));
  assert.ok(chosen.includes('data-act="modeback">Volver'));

  actions.modeback();
  const back = viewMode();
  assert.equal((back.match(/data-act="modetab"/g) || []).length, 3);
  assert.equal(back.includes('id="trackq"'), false);
});

test('temporadas: la clásica primero y después los años del más antiguo al más reciente', () => {
  store.clear();
  setGame({ phase: 'mode' });
  setModeTab('seasons');
  const html = viewMode();
  const years = [...html.matchAll(/data-kind="year" data-v="(\d+)"/g)].map(m => Number(m[1]));
  assert.ok(years.length > 3);
  assert.deepEqual(
    years,
    years.slice().sort((a, b) => a - b)
  );
  assert.ok(html.indexOf('data-kind="classic"') < html.indexOf('data-kind="year"'));
  assert.equal(html.includes('id="trackq"'), false, 'solo se pinta la pestaña elegida');
});

test('buscador de carreras sueltas: por lugar, país sin tildes, año y varias palabras', () => {
  const text = normalizeSearch('Suzuka Japón Gran Premio de Japón 2019 2021 2023');
  assert.equal(trackMatches(text, ''), true);
  assert.equal(trackMatches(text, 'suzuka'), true);
  assert.equal(trackMatches(text, 'japon'), true);
  assert.equal(trackMatches(text, 'JAPÓN'), true);
  assert.equal(trackMatches(text, '2021'), true);
  assert.equal(trackMatches(text, 'suzuka 2023'), true);
  assert.equal(trackMatches(text, 'monza'), false);
  assert.equal(trackMatches(text, 'suzuka 1950'), false);

  setGame({ phase: 'mode' });
  setModeTab('single');
  const html = viewMode();
  assert.ok(html.includes('id="trackq"'));
  assert.ok(html.includes('data-search="monza italia'), 'cada tarjeta lleva su texto de búsqueda');
});

test('mis carreras: de la más reciente a la más antigua y estado vacío', () => {
  store.clear();
  setGame({ phase: 'mode' });
  setModeTab('mine');
  assert.ok(viewMode().includes('Aún no has guardado ninguna carrera'));
  const entry = (id, at, title) => ({ id, at, title, sub: 'Temporada 1', record: {} });
  store.set(
    REPLAYS_KEY,
    JSON.stringify([
      entry('1', '2026-01-05T10:00:00.000Z', 'Gran Premio Antiguo'),
      entry('2', '2026-03-01T10:00:00.000Z', 'Gran Premio Reciente'),
      entry('3', '2026-02-01T10:00:00.000Z', 'Gran Premio Medio'),
    ])
  );
  const html = viewMode();
  const [recent, middle, old] = positions(html, [
    'Gran Premio Reciente',
    'Gran Premio Medio',
    'Gran Premio Antiguo',
  ]);
  assert.ok(recent > 0 && recent < middle && middle < old);
  setModeTab(null);
  assert.ok(viewMode().includes('<span class="mpick-count">3</span>'));
  setModeTab('mine');
  // elegir otra opción con su tarjeta
  actions.modetab({ dataset: { v: 'seasons' } });
  assert.ok(viewMode().includes('data-kind="classic"'));
});

test('fin de semana: desde la estrategia se consultan los libres y la clasificación sin cambiar nada', () => {
  store.clear();
  setRandom(seeded(3));
  setGame({ phase: 'teams', pending: { type: 'classic' } });
  newGame(0);
  startWeekend();
  runQuali();
  buildStrategies();
  game.phase = 'strategy';
  setRandom();

  const steps = weekendSteps('Estrategia');
  assert.ok(steps.includes('data-act="peek" data-v="practice"'));
  assert.ok(steps.includes('data-act="peek" data-v="quali"'));

  const readOnly = viewPractice({ readOnly: true });
  assert.equal(readOnly.includes('data-act="run"'), false);
  assert.equal(readOnly.includes('data-act="toquali"'), false);
  assert.ok(/id="setup0"[^>]*disabled/.test(readOnly), 'deslizadores desactivados');
  assert.ok(readOnly.includes('Volver a la estrategia'));

  const before = JSON.stringify(game);
  actions.peek({ dataset: { v: 'practice' } });
  assert.equal(game.phase, 'strategy');
  assert.ok(weekendPeekView().includes('Solo consulta'));
  actions.peek({ dataset: { v: 'quali' } });
  assert.ok(weekendPeekView().includes('Parrilla de salida'));
  actions.peek({ dataset: { v: '' } });
  assert.equal(weekendPeekView(), null);
  assert.equal(JSON.stringify(game), before, 'consultar no cambia la partida');

  // en la clasificación no se puede consultar la propia clasificación ni la estrategia
  game.phase = 'quali';
  setWeekendPeek('strategy');
  assert.equal(weekendPeekView(), null);
  assert.equal(weekendSteps('Clasificación').includes('data-v="quali"'), false);
  render();
  assert.equal(game.phase, 'quali');
});

test('«Nueva partida» siempre muestra las tres opciones, aunque antes se eligiera una', () => {
  store.clear();
  actions.choose();
  actions.modetab({ dataset: { v: 'seasons' } });
  assert.ok(viewMode().includes('data-kind="classic"'));
  // al inicio desde el menú y otra vez «Nueva partida»
  actions.intro();
  actions.choose();
  const html = viewMode();
  assert.equal((html.match(/data-act="modetab"/g) || []).length, 3);
  assert.equal(html.includes('data-kind="classic"'), false);
});
