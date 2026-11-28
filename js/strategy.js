import { clamp } from './util.js';
import { CIRCUITS } from './calendar.js';
import { TYRES, game } from './state.js';
import { tyreLifeEstimate } from './game.js';
import { wearPenalty } from './physics.js';
import { tyreBadge } from './views.js';
/* ---------- estrategias ---------- */

// segundos que se pierden en cada parada además del carril de boxes (frenar, cambiar ruedas y arrancar)
const STOP_EXTRA_SEC = 2.4;

// Límites de la búsqueda de la mejor vuelta de parada (en vueltas)
const ONE_STOP_EARLIEST = 4; // primera vuelta en la que se puede parar
const ONE_STOP_LATEST_BEFORE_END = 4; // como muy tarde, 4 vueltas antes del final
const TWO_STOP_FIRST_EARLIEST = 4;
const TWO_STOP_FIRST_LATEST_BEFORE_END = 8;
const TWO_STOP_MIN_STINT = 4; // vueltas mínimas entre las dos paradas
const TWO_STOP_SECOND_LATEST_BEFORE_END = 3;

// Combinaciones de neumáticos que se prueban: [salida, tras la 1.ª parada, (tras la 2.ª)]
const ONE_STOP_COMBOS = [
  ['M', 'H'],
  ['H', 'M'],
  ['H', 'S'],
  ['S', 'H'],
  ['S', 'M'],
  ['M', 'S'],
];
const TWO_STOP_COMBOS = [
  ['S', 'M', 'S'],
  ['S', 'H', 'S'],
  ['M', 'H', 'S'],
  ['H', 'M', 'S'],
  ['S', 'S', 'M'],
];

// Carrera que empieza en mojado (humedad de la pista, 0–1)
const WETNESS_FOR_FULL_WETS = 0.68; // por encima, se sale con neumáticos de lluvia; por debajo, intermedios
const DRY_LINE_WETNESS = 0.22; // por debajo de esto los slicks ya son más rápidos
const INTERS_BETTER_BELOW = 0.6; // por debajo de esto los intermedios van mejor que los de lluvia
const DRYING_PER_LAP = 0.06; // cuánto se seca la pista por vuelta cuando deja de llover
// para el último tramo en seco se elige el compuesto más blando que aguante, con este margen sobre su vida
const SOFT_LIFE_MARGIN = 0.9;
const MEDIUM_LIFE_MARGIN = 0.95;

/**
 * Tiempo de carrera estimado de una estrategia, sumando vuelta a vuelta el ritmo de cada compuesto
 * y la pérdida por desgaste, más lo que cuesta cada parada.
 * @param {string} startTyre neumático de salida
 * @param {{lap:number, tyre:string}[]} stops paradas ordenadas por vuelta
 * @param {number} totalLaps
 * @param {Object<string, number>} tyreLives vueltas que dura cada compuesto en este circuito
 * @param {{pitLoss:number}} circuit
 */
export function estimateRaceTime(startTyre, stops, totalLaps, tyreLives, circuit) {
  const stintTyres = [startTyre, ...stops.map(stop => stop.tyre)];
  const stintEnds = [...stops.map(stop => stop.lap), totalLaps];
  let totalTime = 0;
  let previousEnd = 0;
  stintTyres.forEach((tyreKey, stintIndex) => {
    const stintLaps = stintEnds[stintIndex] - previousEnd;
    const wearPerLap = 1 / tyreLives[tyreKey];
    // el desgaste se mide a mitad de cada vuelta
    for (let lapInStint = 1; lapInStint <= stintLaps; lapInStint++)
      totalTime += TYRES[tyreKey].pace + wearPenalty((lapInStint - 0.5) * wearPerLap);
    previousEnd = stintEnds[stintIndex];
  });
  return totalTime + stops.length * (circuit.pitLoss + STOP_EXTRA_SEC);
}

// mejor vuelta para la única parada de una combinación de 2 compuestos
function bestOneStop([startTyre, secondTyre], totalLaps, tyreLives, circuit) {
  let best = null;
  for (
    let stopLap = ONE_STOP_EARLIEST;
    stopLap <= totalLaps - ONE_STOP_LATEST_BEFORE_END;
    stopLap++
  ) {
    const time = estimateRaceTime(
      startTyre,
      [{ lap: stopLap, tyre: secondTyre }],
      totalLaps,
      tyreLives,
      circuit
    );
    if (!best || time < best.time) best = { time, stops: [{ lap: stopLap, tyre: secondTyre }] };
  }
  return { start: startTyre, stops: best.stops, time: best.time };
}

// mejores vueltas para las dos paradas de una combinación de 3 compuestos
function bestTwoStop([startTyre, secondTyre, thirdTyre], totalLaps, tyreLives, circuit) {
  let best = null;
  for (
    let firstStop = TWO_STOP_FIRST_EARLIEST;
    firstStop <= totalLaps - TWO_STOP_FIRST_LATEST_BEFORE_END;
    firstStop++
  )
    for (
      let secondStop = firstStop + TWO_STOP_MIN_STINT;
      secondStop <= totalLaps - TWO_STOP_SECOND_LATEST_BEFORE_END;
      secondStop++
    ) {
      const stops = [
        { lap: firstStop, tyre: secondTyre },
        { lap: secondStop, tyre: thirdTyre },
      ];
      const time = estimateRaceTime(startTyre, stops, totalLaps, tyreLives, circuit);
      if (!best || time < best.time) best = { time, stops };
    }
  return { start: startTyre, stops: best.stops, time: best.time };
}

// compuesto seco para el tramo final tras la lluvia: el más blando que aguante las vueltas que quedan
function dryTyreForLastStint(lapsLeft, tyreLives) {
  if (lapsLeft <= tyreLives.S * SOFT_LIFE_MARGIN) return 'S';
  if (lapsLeft <= tyreLives.M * MEDIUM_LIFE_MARGIN) return 'M';
  return 'H';
}

// la alternativa un punto más dura (el duro tiene como alternativa el medio)
function harderAlternative(tyreKey) {
  if (tyreKey === 'S') return 'M';
  if (tyreKey === 'M') return 'H';
  return 'M';
}

// Estrategias si la carrera empieza en mojado: salir con neumáticos de agua y pasar a seco cuando se seque
function wetStartStrategies(weekend, circuit, tyreLives) {
  const totalLaps = circuit.laps;
  const rain = weekend.rain;
  const wetTyre = rain.wet0 > WETNESS_FOR_FULL_WETS ? 'W' : 'I';
  // vuelta estimada en la que la pista estará seca: fin previsto de la lluvia más lo que tarda en secarse
  const dryLap = clamp(
    Math.round((weekend.fc.to || rain.dur) + (rain.peak - DRY_LINE_WETNESS) / DRYING_PER_LAP),
    3,
    totalLaps - 3
  );
  const dryTyre = dryTyreForLastStint(totalLaps - dryLap, tyreLives);
  const strategies = [
    { start: wetTyre, stops: [{ lap: dryLap, tyre: dryTyre }], wet: true },
    { start: wetTyre, stops: [{ lap: dryLap, tyre: harderAlternative(dryTyre) }], wet: true },
  ];
  if (wetTyre === 'W') {
    // de lluvia a intermedios cuando baje el agua, y después a seco
    const intersLap = clamp(
      Math.round(dryLap - (rain.peak - INTERS_BETTER_BELOW) / DRYING_PER_LAP),
      2,
      dryLap - 2
    );
    strategies.push({
      start: 'W',
      stops: [
        { lap: intersLap, tyre: 'I' },
        { lap: dryLap, tyre: dryTyre },
      ],
      wet: true,
    });
  } else {
    // parar 3 vueltas antes, por si se seca antes de lo previsto
    strategies.push({
      start: 'I',
      stops: [{ lap: clamp(dryLap - 3, 2, totalLaps - 3), tyre: dryTyre }],
      wet: true,
    });
  }
  return { strategies, dryLap };
}

/**
 * Prepara las estrategias que se proponen al jugador en el fin de semana (weekend.strats) y los planes
 * iniciales de sus dos pilotos (weekend.plans). En seco: la mejor de cada combinación de compuestos;
 * se ofrecen la más rápida, la mejor que sale con cada compuesto y la mejor de 1 y de 2 paradas.
 */
export function buildStrategies() {
  const weekend = game.weekend;
  const circuit = CIRCUITS[weekend.ci];
  const totalLaps = circuit.laps;
  const tyreLives = {
    S: tyreLifeEstimate('S'),
    M: tyreLifeEstimate('M'),
    H: tyreLifeEstimate('H'),
  };
  const candidates = [
    ...ONE_STOP_COMBOS.map(combo => bestOneStop(combo, totalLaps, tyreLives, circuit)),
    ...TWO_STOP_COMBOS.map(combo => bestTwoStop(combo, totalLaps, tyreLives, circuit)),
  ];
  candidates.sort((a, b) => a.time - b.time);

  const selected = [candidates[0]];
  const addOnce = candidate => {
    if (candidate && !selected.includes(candidate)) selected.push(candidate);
  };
  ['S', 'M', 'H'].forEach(tyreKey => addOnce(candidates.find(c => c.start === tyreKey)));
  addOnce(candidates.find(c => c.stops.length === 1));
  addOnce(candidates.find(c => c.stops.length === 2));
  selected.sort((a, b) => a.time - b.time);

  // se guardan en la partida: d = segundos que pierde cada una frente a la más rápida
  weekend.strats = selected.map(s => ({
    start: s.start,
    stops: s.stops,
    d: s.time - selected[0].time,
  }));
  weekend.bestE = selected[0].time;
  weekend.lives = tyreLives;
  if (weekend.rain && weekend.rain.start === 0) {
    const { strategies, dryLap } = wetStartStrategies(weekend, circuit, tyreLives);
    weekend.strats = strategies;
    weekend.dryLapEst = dryLap;
  }
  // los dos pilotos empiezan con la primera estrategia propuesta
  weekend.plans = [0, 1].map(() => ({
    start: weekend.strats[0].start,
    stops: weekend.strats[0].stops.map(stop => ({ ...stop })),
  }));
}

// segundos que pierde un plan del jugador frente a la mejor estrategia (null si usa neumáticos de agua)
export function planTimeLoss(plan) {
  const weekend = game.weekend;
  const circuit = CIRCUITS[weekend.ci];
  const tyres = [plan.start, ...plan.stops.map(stop => stop.tyre)];
  if (tyres.some(tyreKey => TYRES[tyreKey].wet)) return null;
  const stopsInOrder = plan.stops.slice().sort((a, b) => a.lap - b.lap);
  return (
    estimateRaceTime(plan.start, stopsInOrder, circuit.laps, weekend.lives, circuit) - weekend.bestE
  );
}
export function samePlan(a, b) {
  return (
    a.start === b.start &&
    a.stops.length === b.stops.length &&
    a.stops.every((stop, i) => stop.lap === b.stops[i].lap && stop.tyre === b.stops[i].tyre)
  );
}
export function strategyLabel(strategy) {
  return strategy.stops.length === 1 ? '1 parada' : strategy.stops.length + ' paradas';
}
// secuencia de neumáticos en HTML: B › M › D
export function tyreSequenceHtml(startTyre, stops) {
  return (
    '<span class="tyseq">' +
    [startTyre, ...stops.map(stop => stop.tyre)]
      .map((tyreKey, i) => (i ? '<em>›</em>' : '') + tyreBadge(tyreKey))
      .join('') +
    '</span>'
  );
}
