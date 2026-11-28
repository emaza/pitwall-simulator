// Partidas de referencia para tests/golden.test.js: se juegan sin navegador y con el azar fijado.
// De cada carrera se guarda todo lo que decide la simulación (registro de decisiones), los mensajes de radio
// y el resultado final con tiempos. Si una refactorización cambia una sola decisión o tirada, el test lo detecta.
import './fake-dom.js';
import { store } from './fake-dom.js';
import { setRandom } from '../../js/util.js';
import { SEASONS } from '../../js/data.js';
import { game, race, setGame } from '../../js/state.js';
import { newGame, startWeekend, runQuali } from '../../js/game.js';
import { buildStrategies } from '../../js/strategy.js';
import { startRace, computeLap, endRace, classification } from '../../js/race.js';
import { processResults, afterResults } from '../../js/results.js';
import { seeded } from './seed.js';

const r3 = x => Math.round(x * 1000) / 1000;

// juega el fin de semana actual completo (clasificación, estrategia y carrera) y devuelve lo que ha pasado
function playWeekend() {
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
  return {
    circuit: race.circuit.name,
    laps: race.totalLaps,
    decisions: race.decisionLog.map(e => `V${e.n} [${e.cat}] ${e.txt}`),
    // mensajes ya emitidos y los programados para más adelante (sin navegador el reloj no avanza)
    radio: [
      ...race.log.map(e => `V${e.lap} (${e.kind}) ${e.text}`).reverse(),
      ...race.pendingRadio.map(e => `(${e.kind}) ${e.text}`),
    ],
    result: classification().map(c => ({
      driver: c.driver.code,
      dnf: c.dnf ? c.retireReason : null,
      total: c.dnf ? null : r3(c.total),
      stops: c.stops,
      best: isFinite(c.best) ? r3(c.best) : null,
    })),
  };
}

function start(pending, teamIndex, seed, prefs = {}) {
  store.clear();
  setRandom(seeded(seed));
  setGame({ phase: 'teams', pending });
  newGame(teamIndex);
  Object.assign(game, prefs);
}

// [nombre, función que juega el escenario]
export const SCENARIOS = {
  'clasica-r1-semilla-101': () => {
    start({ type: 'classic' }, 0, 101);
    return playWeekend();
  },
  'clasica-r1-semilla-202': () => {
    start({ type: 'classic' }, 4, 202);
    return playWeekend();
  },
  'clasica-r1-semilla-303': () => {
    start({ type: 'classic' }, 9, 303);
    return playWeekend();
  },
  // Bélgica (ronda 7 de la clásica): con esta semilla hay Safety Car y empieza a llover en carrera
  'clasica-belgica-lluvia-safety-car': () => {
    start({ type: 'classic' }, 1, 1);
    game.round = 6;
    return playWeekend();
  },
  // Brasil 2024 con el tiempo real de ese día: llueve durante la carrera
  'suelta-tiempo-real-lluvia': () => {
    const round = SEASONS[2024].findIndex(r => r[1] === 'sao-paulo') + 1;
    const track = SEASONS[2024][round - 1][2];
    start({ type: 'single', track, year: 2024, round }, 2, 404);
    return playWeekend();
  },
  // temporada de 3 rondas: además de cada carrera, puntos, dinero y confianza de la directiva tras cada ronda
  'temporada-3-rondas': () => {
    start({ type: 'year', year: 2023 }, 5, 505);
    const rounds = [];
    for (let i = 0; i < 3; i++) {
      const raceResult = playWeekend();
      processResults();
      afterResults();
      rounds.push({
        race: raceResult,
        teamPoints: game.teams.map(t => t.points),
        driverPoints: game.drivers.map(d => d.points),
        money: r3(game.money),
        board: r3(game.board),
        round: game.round,
      });
    }
    return rounds;
  },
};

export function runScenario(name) {
  try {
    return SCENARIOS[name]();
  } finally {
    setRandom();
  }
}
