import { SEASONS } from './data.js';
import { clamp, formatLapTime, formatNumber, rand, randInt, setRandom } from './util.js';
import { CIRCUITS, setCalendar } from './calendar.js';
import {
  EXPECTED_POINTS,
  POINTS,
  carRank,
  game,
  playerTeam,
  race,
  save,
  setRace,
  standingsTeams,
  storeRaceRecord,
} from './state.js';
import { checkObjective, generateObjective } from './game.js';
import { classification, tyreStints } from './race.js';
import { render } from './ui.js';
/* ---------- resultados ---------- */

// Dinero por carrera (M€)
const PRIZE_PER_POINT = 0.2;
const RUNNING_COSTS = -2.2; // gastos fijos de cada fin de semana
const CRASH_REPAIR = 1.5; // reparar un coche tras un accidente
const FAILURE_REPAIR = 0.6; // reparar una avería
// Moral de los pilotos (0–100)
const MORALE_MIN = 40;
const MORALE_MAX = 100;
const RIVAL_MORALE_MIN = 55;
const RIVAL_MORALE_MAX = 90;

// diferencia con el ganador como se muestra en la clasificación
function gapText(car, position, leader, averageLap) {
  if (car.dnf) return 'Abandono · ' + car.retireReason;
  if (position === 0) {
    // tiempo total del ganador: 1h 32:15,123
    return formatLapTime(car.total).replace(/^(\d+):/, (match, minutes) => {
      const hours = Math.floor(minutes / 60);
      return hours + 'h ' + String(minutes % 60).padStart(2, '0') + ':';
    });
  }
  const gap = car.total - leader.total;
  if (gap > averageLap) {
    const lapsDown = Math.floor(gap / averageLap);
    return '+' + lapsDown + (lapsDown === 1 ? ' vuelta' : ' vueltas');
  }
  return '+' + formatNumber(gap, 3) + ' s';
}

// puntos de la directiva por la posición en el campeonato frente al objetivo
function standingsBoardBonus(position, target) {
  if (position <= target) return 2;
  if (position > target + 2) return -2;
  return 0;
}

// cambio de moral de un piloto del jugador según su resultado y el de su compañero
function moraleChange(entry, teammate) {
  let change;
  if (entry.dnf) {
    change = entry.why === 'Accidente' ? -4 : -3;
  } else {
    // posición esperada según lo bueno que es el coche
    const expectedPosition = carRank(game.player) * 2 + 3;
    change = clamp((expectedPosition - entry.pos) * 0.8, -5, 6);
  }
  // ganar o perder contra el compañero
  if (!entry.dnf && teammate && (teammate.dnf || entry.pos < teammate.pos)) change += 2;
  else if (teammate && !teammate.dnf && (entry.dnf || entry.pos > teammate.pos)) change -= 2;
  return change;
}

/**
 * Cierra la carrera en cuanto se conoce el resultado (lo llama endRace): puntos, dinero, confianza de la
 * directiva, moral de los pilotos y desarrollo de los rivales. Guarda el resumen en game.last y
 * game.history y guarda la partida, que ya queda en resultados aunque la pantalla siga en la carrera.
 */
export function settleRace() {
  if (!race || race.settled || race.replay) return;
  const weekend = game.weekend;
  const finishOrder = classification();
  const leader = finishOrder[0];
  const averageLap = leader.total / race.totalLaps;
  const results = finishOrder.map((car, position) => {
    const points = !car.dnf && position < 10 ? POINTS[position] : 0;
    car.driver.points += points;
    car.team.points += points;
    if (!car.dnf && position === 0) car.driver.wins++;
    if (!car.dnf && position < 3) car.driver.podiums++;
    let gap = gapText(car, position, leader, averageLap);
    if (car.pen) gap += ' (incl. 20 s)';
    return {
      di: car.di,
      ti: car.ti,
      pos: car.dnf ? null : position + 1,
      gap,
      stops: car.stops,
      pts: points,
      grid: car.grid + 1,
      dnf: car.dnf,
      why: car.retireReason,
      tyres: tyreStints(car),
    };
  });

  // dinero: patrocinio, premio por puntos, bonus del objetivo, gastos y reparaciones
  const myResults = results.filter(entry => entry.ti === game.player);
  const myPoints = myResults.reduce((sum, entry) => sum + entry.pts, 0);
  const myTeam = playerTeam();
  const objectiveMet = checkObjective(game.objective, results);
  const repairs =
    myResults.filter(entry => entry.dnf && entry.why === 'Accidente').length * CRASH_REPAIR +
    myResults.filter(entry => entry.dnf && entry.why !== 'Accidente').length * FAILURE_REPAIR;
  const finance = {
    sponsor: myTeam.sponsor,
    prize: myPoints * PRIZE_PER_POINT,
    bonus: objectiveMet ? game.objective.bonus : 0,
    ops: RUNNING_COSTS,
    damage: -repairs,
  };
  const moneyTotal = finance.sponsor + finance.prize + finance.bonus + finance.ops + finance.damage;
  game.money += moneyTotal;

  // directiva: puntos frente a los esperados, objetivo y posición en el campeonato
  const expectedPoints = EXPECTED_POINTS[clamp(game.target - 1, 0, 9)];
  const standingsPosition = standingsTeams().indexOf(game.player) + 1;
  const boardChange = Math.round(
    clamp(((myPoints - expectedPoints) / Math.max(4, expectedPoints)) * 5, -6, 8) +
      (objectiveMet ? 3 : -1) +
      standingsBoardBonus(standingsPosition, game.target)
  );
  game.board = clamp(game.board + boardChange, 0, 100);

  // moral de tus pilotos
  const moraleChanges = myResults.map(entry => {
    const driver = game.drivers[entry.di];
    const before = driver.morale;
    const teammate = myResults.find(other => other.di !== entry.di);
    driver.morale = Math.round(
      clamp(driver.morale + moraleChange(entry, teammate), MORALE_MIN, MORALE_MAX)
    );
    // base: la moral que le ha dado la carrera, antes de pasar puntos al compañero
    return { di: entry.di, before, base: driver.morale, after: driver.morale };
  });
  // la moral de los pilotos rivales varía un poco al azar
  game.drivers.forEach((driver, driverIndex) => {
    if (Math.floor(driverIndex / 2) !== game.player)
      driver.morale = Math.round(
        clamp(driver.morale + randInt(-2, 2), RIVAL_MORALE_MIN, RIVAL_MORALE_MAX)
      );
  });
  // los rivales desarrollan su coche: más si tienen dinero; por carrera, menos en calendarios largos
  game.teams.forEach((team, teamIndex) => {
    if (teamIndex === game.player) return;
    const maxGain = (0.6 + (team.money / 62) * 0.7) * Math.min(1.5, 10 / CIRCUITS.length);
    ['aero', 'engine', 'chassis', 'rel'].forEach(
      area => (team[area] = Math.min(99, team[area] + rand(0, maxGain)))
    );
  });

  const fastestLap = race.fastest.car ? { di: race.fastest.car.di, t: race.fastest.time } : null;
  game.history.push({
    round: game.round,
    ci: weekend.ci,
    winner: results[0].di,
    pts: myPoints,
    wet: race.maxWetness >= 0.15,
    fl: fastestLap,
    res: results.map(entry => ({
      di: entry.di,
      ti: entry.ti,
      pos: entry.pos,
      pts: entry.pts,
      grid: entry.grid,
      dnf: entry.dnf,
      why: entry.why,
      stops: entry.stops,
      tyres: entry.tyres,
      gap: entry.gap,
    })),
  });
  // resumen para la pantalla de resultados (se guarda con estos nombres en la partida)
  game.last = {
    ci: weekend.ci,
    res: results,
    fin: finance,
    total: moneyTotal,
    ok: objectiveMet,
    obj: game.objective,
    bd: boardChange,
    morale: moraleChanges,
    fl: fastestLap,
    seed: race.seed, // para saber si la repetición guardada es de esta carrera
  };
  game.round++;
  game.weekend = null;
  game.objective = game.round < CIRCUITS.length ? generateObjective() : null;
  race.settled = true;
  save();
  if (race.record) {
    storeRaceRecord({
      status: 'done',
      season: game.season,
      round: game.round - 1,
      started: true,
      clock: race.clock,
      record: race.record,
    });
    // la carrera tenía su propio azar; el resto del juego vuelve al de siempre
    setRandom();
  }
}

// «Ver resultados»: la carrera ya está cerrada; se pasa a la pantalla de resultados
export function processResults() {
  if (!race.settled) settleRace();
  game.phase = 'results';
  setRace(null);
  save();
  render();
  window.scrollTo(0, 0);
}

const baseMorale = change => change.base ?? change.after;

/** ¿Está motivado por el jefe de equipo el piloto `index` (0 o 1 en game.last.morale)? */
export function isMotivated(changes, index) {
  const change = changes && changes[index];
  return !!change && change.after > baseMorale(change);
}

/**
 * ¿Puede el jefe de equipo motivar al piloto `target` (0 o 1 en game.last.morale)?
 * Le da 1 punto de moral que se le quita a su compañero, y solo si el compañero ha ganado
 * moral en la carrera. No hay motivación en carrera suelta ni por encima del máximo.
 */
export function canMotivate(changes, target) {
  if (game.mode === 'single' || !changes || changes.length !== 2) return false;
  const receiver = changes[target];
  const giver = changes[1 - target];
  if (!receiver || !giver) return false;
  return baseMorale(giver) - giver.before >= 1 && baseMorale(receiver) < MORALE_MAX;
}

/**
 * Botón «Motivar» del piloto `target`: si no hay nadie motivado, lo motiva con 1 punto del compañero;
 * si el motivado es el compañero, quita esa motivación (vuelve al reparto de la carrera);
 * si ya está motivado, no hace nada.
 */
export function motivateDriver(target) {
  const changes = game.last && game.last.morale;
  if (game.phase !== 'results' || !changes || changes.length !== 2) return;
  if (isMotivated(changes, target)) return;
  const undo = isMotivated(changes, 1 - target);
  if (!undo && !canMotivate(changes, target)) return;
  changes.forEach(change => {
    change.base ??= change.after;
    change.after = change.base;
  });
  if (!undo) {
    changes[target].after++;
    changes[1 - target].after--;
  }
  changes.forEach(change => (game.drivers[change.di].morale = change.after));
  save();
  render();
}

// después de los resultados: siguiente carrera, fin de temporada o despido
export function afterResults() {
  if (game.mode === 'single') {
    game.phase = 'singleEnd';
    save();
    render();
    window.scrollTo(0, 0);
    return;
  }
  if (game.board <= 0) {
    game.phase = 'fired';
    game.firedWhy = 'La directiva ha perdido la confianza en tu proyecto.';
  } else if (game.round >= CIRCUITS.length) {
    // fin de temporada: la directiva valora el puesto final frente al objetivo
    const position = standingsTeams().indexOf(game.player) + 1;
    const diff = game.target - position;
    game.board = clamp(game.board + diff * 8, 0, 100);
    const prize = (11 - position) * 1.6;
    game.seasonEnd = { pos: position, target: game.target, prize, diff };
    game.phase = game.board < 20 ? 'fired' : 'season';
    if (game.phase === 'fired')
      game.firedWhy = `Terminar P${position} con un objetivo de P${game.target} ha sido demasiado para la directiva.`;
  } else game.phase = 'hq';
  save();
  render();
  window.scrollTo(0, 0);
}

// empieza la temporada siguiente con el mismo equipo
export function newSeason() {
  const seasonEnd = game.seasonEnd;
  // los coches se acercan a la media (78) y cambian un poco; con más dinero, mejor
  game.teams.forEach(team => {
    ['aero', 'engine', 'chassis'].forEach(
      area =>
        (team[area] = clamp(
          78 + (team[area] - 78) * 0.7 + rand(-2, 2) + (team.money - 40) / 12,
          62,
          95
        ))
    );
    team.rel = clamp(78 + (team.rel - 78) * 0.6 + rand(-2, 2), 62, 95);
    team.points = 0;
  });
  game.drivers.forEach(driver => {
    driver.points = 0;
    driver.wins = 0;
    driver.podiums = 0;
    driver.morale = Math.round((driver.morale + 72) / 2);
  });
  game.money += playerTeam().money * 0.5 + seasonEnd.prize;
  game.target = Math.max(1, Math.min(seasonEnd.pos, game.target));
  // los proyectos en marcha siguen: se descuenta la temporada que ha pasado
  game.projects = game.projects.map(project => ({
    ...project,
    ready: Math.max(0, project.ready - CIRCUITS.length),
  }));
  if (game.cal && game.cal.type === 'year' && SEASONS[game.cal.year + 1])
    game.cal = { type: 'year', year: game.cal.year + 1 };
  setCalendar();
  game.season++;
  game.round = 0;
  game.history = [];
  game.seasonEnd = null;
  game.last = null;
  game.crewTrainedRound = -1;
  game.objective = generateObjective();
  game.phase = 'hq';
  save();
  render();
  window.scrollTo(0, 0);
}
