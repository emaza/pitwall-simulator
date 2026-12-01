import { formatNumber, gauss, rand, randInt, rnd } from './util.js';
import { MODES, TYRES, carPerformance, race, tyreLifeAt } from './state.js';
import { estimateRaceTime } from './strategy.js';
import { PIT_LANE, boxPosition, cancelNextPlanned, radio } from './race.js';
/* ---------- física ---------- */
// Humedad de la pista (race.wetness): 0 = seca, 1 = encharcada.

// segundos perdidos en la vuelta de salida de boxes con las gomas frías
export const OUT_LAP_WARMUP_LOSS = { S: 0.5, M: 0.8, H: 1.3, I: 0.4, W: 0.4 };
// cuánto peor va cada compuesto de seco sobre mojado (el duro es el que peor agarra)
export const SLICK_IN_WET_FACTOR = { S: 1, M: 1.25, H: 1.55 };

// Umbrales de humedad que usa la IA para cambiar de neumático
const WETNESS_FOR_FULL_WETS = 0.7; // por encima, neumáticos de lluvia
const WETNESS_FOR_INTERS = 0.22; // por encima, intermedios
const WETNESS_TWO_COMPOUND_RULE = 0.15; // si la carrera llega a esta humedad, no hay que usar dos compuestos de seco
// habilidad media con los neumáticos que se usa para estimar la vida en un circuito
const AVERAGE_TYRE_SKILL = 84;

// riesgo de accidente con slicks en pista mojada (1 = normal)
export function slickCrashRisk(car) {
  const tyreInfo = TYRES[car.tyre];
  if (tyreInfo.wet || race.wetness < 0.12) return 1;
  return 1 + (race.wetness - 0.1) * 16 * SLICK_IN_WET_FACTOR[car.tyre];
}

// pérdida por desgaste (s/vuelta): progresiva desde la primera vuelta y con caída fuerte a partir del 90 %
export function wearPenalty(wear) {
  return 0.5 * wear + 0.9 * wear * wear + (wear > 0.9 ? (wear - 0.9) * 12 : 0);
}

// pérdida (s/vuelta) de cada neumático según la humedad de la pista
export function wetnessPenalty(tyreKey, wetness) {
  if (tyreKey === 'I') {
    // intermedio: ideal entre 0,45 y 0,6; se calienta en seco y no evacúa bastante agua con mucha lluvia
    const tooDry = wetness < 0.45 ? 3.5 * Math.pow((0.45 - wetness) / 0.45, 1.2) : 0;
    const tooWet = wetness > 0.6 ? 10 * Math.pow(wetness - 0.6, 1.2) : 0;
    return tooDry + tooWet;
  }
  if (tyreKey === 'W') {
    // lluvia extrema: ideal a partir de 0,75; siempre algo más lento (0,6 s)
    return (wetness < 0.75 ? 4 * Math.pow((0.75 - wetness) / 0.75, 1.1) : 0) + 0.6;
  }
  // slicks: en cuanto hay agua pierden mucho, y los duros más
  return wetness > 0.05
    ? 18 * Math.pow(wetness - 0.05, 1.3) * (SLICK_IN_WET_FACTOR[tyreKey] || 1)
    : 0;
}

// desgaste que gana el neumático en una vuelta (1 = gastado)
export function wearRate(car) {
  const tyreInfo = TYRES[car.tyre];
  const circuit = race.circuit;
  const circuitWear = tyreInfo.wet ? 1 : circuit.wear * (race.tempWearFactor || 1);
  let rate = (1 / (tyreInfo.life * (circuit.lifeMul || 1))) * circuitWear;
  rate *= MODES[car.mode].wear; // atacar gasta más, conservar menos
  rate *= 1.15 - (car.driver.tyre / 100) * 0.3; // pilotos finos con las gomas las gastan menos
  if (tyreInfo.wet && race.wetness < 0.25) rate *= 1 + (0.25 - race.wetness) * 7; // gomas de agua en seco se destruyen
  if (!tyreInfo.wet && race.wetness > 0.25) rate *= 0.6; // slicks en mojado apenas se gastan
  if (race.safetyCar.active) rate *= 0.3; // detrás del Safety Car casi no se gastan
  return rate;
}

/**
 * Tiempo de una vuelta (s) de un coche.
 * @param {object} car
 * @param {number} lap número de vuelta (1 = la de salida)
 */
export function lapTime(car, lap) {
  const circuit = race.circuit;
  if (race.safetyCar.active) return circuit.base * 1.4 + rand(0, 0.3);
  const tyreInfo = TYRES[car.tyre];
  const paceMode = MODES[car.mode];
  const driver = car.driver;
  // coche (95 = referencia), piloto (más lento en mojado), moral y reglaje
  let time =
    circuit.base +
    (95 - carPerformance(car.team, circuit)) * 0.065 +
    (95 - driver.pace) * 0.035 * (1 + race.wetness * 0.6) -
    (driver.morale - 70) * 0.004 +
    car.setupPenalty;
  if (!tyreInfo.wet) time += tyreInfo.pace;
  // desgaste, agua, combustible (más pesado al principio) y modo de ritmo
  time +=
    wearPenalty(car.wear) +
    wetnessPenalty(car.tyre, race.wetness) +
    race.wetness * 5 +
    (race.totalLaps - lap) * 0.03 * (race.circuit.perLap || 1) +
    paceMode.pace;
  // variación de cada vuelta: más en pilotos poco constantes
  time += gauss() * (0.16 + (100 - driver.cons) * 0.006);
  // gomas frías al salir de boxes (la segunda vuelta, un poco)
  if (car.stops > 0 && car.age <= 1)
    time += OUT_LAP_WARMUP_LOSS[car.tyre] * (car.age === 0 ? 1 : 0.3);
  if (lap === 1) {
    // salida: cuanto más atrás en la parrilla, más se pierde
    time += 2.5 + car.grid * 0.05 + gauss() * 0.5;
  } else if (lap > 2 && car.gapAhead < 1.0 && race.wetness < 0.3) {
    time -= 0.28 * circuit.drs; // DRS a menos de 1 s
  }
  if (lap > 1 && car.gapAhead < 1.6) time += 0.18; // aire sucio detrás de otro coche
  return time;
}

/**
 * Tiempo perdido en una parada.
 * @param {object} car
 * @param {number} lapStart momento en que el coche empieza la vuelta
 * @param {number} driveTime tiempo de esa vuelta sin la parada
 */
export function pitStopTime(car, lapStart, driveTime) {
  const laneLoss = race.circuit.pitLoss * (race.safetyCar.active ? 0.55 : 1); // con Safety Car se pierde mucho menos
  // trabajo de los mecánicos: mejor equipo, parada más rápida
  let stationary = 1.9 + (100 - car.team.crew) * 0.035 + Math.abs(gauss()) * 0.25;
  let isSlow = false;
  let wait = 0;
  if (rnd() < 0.05 * (1.6 - car.team.crew / 100)) {
    stationary += rand(2, 6); // parada lenta (rueda que se resiste)
    isSlow = true;
  }
  // llegada al garaje: entrada a boxes + recorrido del carril hasta su box
  const laneTravel = laneLoss + driveTime * (1 - PIT_LANE.fin);
  const arrival =
    lapStart + driveTime * PIT_LANE.fin + (laneTravel * boxPosition(car.ti)) / PIT_LANE.gLine;
  // paradas del equipo: solo hay que esperar a las que llegan al box antes que esta
  race.boxQueue = race.boxQueue || {};
  const queue = (race.boxQueue[car.ti] = race.boxQueue[car.ti] || []);
  wait = boxWait(queue, arrival);
  const slot = { car, lap: null, arrival, stationary, wait };
  queue.push(slot);
  return {
    total: laneLoss + stationary + wait,
    stop: stationary,
    slow: isSlow,
    wait,
    slot,
  };
}

// momento en que el box queda libre tras una parada
export const boxRelease = slot => slot.arrival + slot.wait + slot.stationary;

// espera en el box de un coche que llega en «arrival»: hasta que salga el compañero que llegó antes
export function boxWait(queue, arrival, except) {
  let busyUntil = -Infinity;
  for (const other of queue)
    if (other !== except && other.arrival < arrival)
      busyUntil = Math.max(busyUntil, boxRelease(other));
  return busyUntil > arrival ? busyUntil - arrival + 0.4 : 0; // el compañero sigue en el box: hay que esperar
}

export const formatPercent = x => Math.round(x * 100) + ' %';
// probabilidad con decimales: con dos si es menor que el 1 %
export const formatProbability = x =>
  (x * 100 < 1 ? (x * 100).toFixed(2) : (x * 100).toFixed(1)).replace('.', ',') + ' %';
export const tyreNameLower = tyreKey => TYRES[tyreKey].name.toLowerCase();

/**
 * Registro de decisiones del algoritmo (pestaña «Registro de decisiones»).
 * @param {string} category pit, strat, pass, inc o race
 * @param {object|object[]|null} cars coches implicados
 * @param {string} text
 */
export function logDecision(category, cars, text) {
  if (!race) return;
  const involved = (Array.isArray(cars) ? cars : [cars]).filter(Boolean);
  race.decisionLog.push({
    n: race.lap,
    cat: category,
    me: involved.some(car => car.player),
    who: involved.map(car => car.di),
    txt: text,
  });
  if (race.decisionLog.length > 5000) race.decisionLog.shift();
  race.decisionLogDirty = true;
}

// Diferencia estimada entre la mejor estrategia de 2 paradas y la mejor de 1 en este circuito
// (negativa = conviene parar 2 veces). Se calcula una vez por circuito.
export function twoStopAdvantage(circuit) {
  if (circuit._stopDelta != null) return circuit._stopDelta;
  const tyreLives = {
    S: tyreLifeAt('S', circuit, AVERAGE_TYRE_SKILL),
    M: tyreLifeAt('M', circuit, AVERAGE_TYRE_SKILL),
    H: tyreLifeAt('H', circuit, AVERAGE_TYRE_SKILL),
  };
  const totalLaps = circuit.laps;
  let bestOneStop = Infinity;
  let bestTwoStop = Infinity;
  [
    ['M', 'H'],
    ['H', 'M'],
    ['S', 'H'],
    ['S', 'M'],
    ['M', 'S'],
    ['H', 'S'],
  ].forEach(([startTyre, secondTyre]) => {
    for (let stopLap = 4; stopLap <= totalLaps - 4; stopLap++)
      bestOneStop = Math.min(
        bestOneStop,
        estimateRaceTime(
          startTyre,
          [{ lap: stopLap, tyre: secondTyre }],
          totalLaps,
          tyreLives,
          circuit
        )
      );
  });
  [
    ['S', 'M', 'S'],
    ['S', 'H', 'S'],
    ['M', 'H', 'S'],
    ['H', 'M', 'S'],
    ['S', 'S', 'M'],
    ['M', 'S', 'S'],
  ].forEach(([startTyre, secondTyre, thirdTyre]) => {
    for (let firstStop = 4; firstStop <= totalLaps - 8; firstStop++)
      for (let secondStop = firstStop + 4; secondStop <= totalLaps - 3; secondStop++)
        bestTwoStop = Math.min(
          bestTwoStop,
          estimateRaceTime(
            startTyre,
            [
              { lap: firstStop, tyre: secondTyre },
              { lap: secondStop, tyre: thirdTyre },
            ],
            totalLaps,
            tyreLives,
            circuit
          )
        );
  });
  return (circuit._stopDelta = bestTwoStop - bestOneStop);
}

// si el compuesto elegido repetiría el único seco que ha usado, otro para cumplir la regla de dos compuestos
function otherCompoundForRule(chosen, lapsLeft, lifeOf) {
  if (chosen === 'H' || chosen === 'S') return 'M';
  // venía con medios: duros si aguantan hasta el final, si no blandos
  return lifeOf('H') >= lapsLeft ? 'H' : 'S';
}

/**
 * Neumático de seco que coge un coche en una parada: el más blando que aguanta la tanda.
 * Deja la explicación en car._why para el registro de decisiones.
 */
export function chooseDryTyre(car, lapsLeft) {
  const circuit = race.circuit;
  const lifeOf = tyreKey => tyreLifeAt(tyreKey, circuit, car.driver.tyre);
  // la IA con plan de 2 paradas reparte las vueltas que quedan entre las tandas que le faltan
  const stintsLeft = !car.player && car.targetStops ? Math.max(1, car.targetStops - car.stops) : 1;
  const lapsPerStint = Math.ceil(lapsLeft / stintsLeft);
  let chosen = ['S', 'M', 'H'].find(tyreKey => lifeOf(tyreKey) * 0.95 >= lapsPerStint);
  let reason;
  if (chosen) {
    reason =
      stintsLeft > 1
        ? `plan de ${car.targetStops} paradas: el más blando que aguanta una tanda de ~${lapsPerStint} v. (quedan ${lapsLeft} v. en ${stintsLeft} tandas)`
        : `el más blando que aguanta las ${lapsLeft} v. que quedan`;
  } else {
    chosen = lapsLeft > lifeOf('M') * 1.4 ? 'H' : 'M';
    reason = `ninguno aguanta ${lapsLeft} v., coge el más duro razonable`;
  }
  const dryUsed = car.usedTyres.filter(tyreKey => !TYRES[tyreKey].wet);
  if (
    race.maxWetness < WETNESS_TWO_COMPOUND_RULE &&
    dryUsed.length === 1 &&
    dryUsed[0] === chosen
  ) {
    const original = chosen;
    chosen = otherCompoundForRule(chosen, lapsLeft, lifeOf);
    reason += `; cambia ${tyreNameLower(original)} por ${tyreNameLower(chosen)} para cumplir la regla de dos compuestos`;
  }
  car._why = `elige ${tyreNameLower(chosen)} (${reason}; vida estimada B ${Math.round(lifeOf('S'))}, M ${Math.round(lifeOf('M'))}, D ${Math.round(lifeOf('H'))} v.)`;
  return chosen;
}

// neumático adecuado al estado de la pista
export function tyreForConditions(car, lapsLeft) {
  if (race.wetness > WETNESS_FOR_FULL_WETS) return 'W';
  if (race.wetness > WETNESS_FOR_INTERS) return 'I';
  return chooseDryTyre(car, lapsLeft);
}

// regla de carrera en seco: hay que usar al menos dos compuestos de seco (o haber usado de agua)
export function usedTwoDryCompounds(car) {
  if (race.maxWetness >= WETNESS_TWO_COMPOUND_RULE) return true;
  const dryCompounds = new Set(car.usedTyres.filter(tyreKey => !TYRES[tyreKey].wet));
  return dryCompounds.size >= 2 || car.usedTyres.some(tyreKey => TYRES[tyreKey].wet);
}

/**
 * Decide si un coche de la IA para en esta vuelta y con qué neumático.
 * Cada coche tiene un carácter: react (lo que tarda en reaccionar a la lluvia), thresh (desgaste al que para),
 * ucAgg / ocAgg (lo agresivo que es con undercuts y overcuts).
 * @returns {string|null} neumático al que cambia, o null si sigue
 */
export function aiPitDecision(car, lap) {
  const lapsLeft = race.totalLaps - lap;
  const wetness = race.wetness;
  const tyreInfo = TYRES[car.tyre];
  const code = car.driver.code;
  // 1. lluvia con slicks: para a neumáticos de agua cuando la humedad pasa su umbral de reacción
  const wetReaction = 0.26 + car.rainReaction;
  if (!tyreInfo.wet && wetness > wetReaction && lapsLeft > 1) {
    const wetTyre = wetness > WETNESS_FOR_FULL_WETS ? 'W' : 'I';
    logDecision(
      'pit',
      car,
      `${code}: pista mojada ${formatPercent(wetness)} > su umbral de reacción ${formatPercent(wetReaction)} → para a ${tyreNameLower(wetTyre)}.`
    );
    return wetTyre;
  }
  // 2. de intermedios a lluvia extrema si arrecia
  if (car.tyre === 'I' && wetness > 0.78 + car.rainReaction * 0.5 && lapsLeft > 2) {
    logDecision(
      'pit',
      car,
      `${code}: lluvia intensa ${formatPercent(wetness)} > ${formatPercent(0.78 + car.rainReaction * 0.5)} → cambia intermedios por lluvia.`
    );
    return 'W';
  }
  // 3. de lluvia extrema a intermedios si remite
  if (car.tyre === 'W' && wetness < 0.55 - car.rainReaction * 0.5 && lapsLeft > 2) {
    logDecision(
      'pit',
      car,
      `${code}: la lluvia baja a ${formatPercent(wetness)} < ${formatPercent(0.55 - car.rainReaction * 0.5)} → cambia lluvia por intermedios.`
    );
    return 'I';
  }
  // 4. de agua a slicks cuando se seca
  if (tyreInfo.wet && wetness < 0.13 - car.rainReaction * 0.4 && lapsLeft > 2) {
    const dryTyre = chooseDryTyre(car, lapsLeft);
    logDecision(
      'pit',
      car,
      `${code}: pista casi seca ${formatPercent(wetness)} < ${formatPercent(0.13 - car.rainReaction * 0.4)} → vuelve a slicks: ${car._why}.`
    );
    return dryTyre;
  }
  if (tyreInfo.wet || lapsLeft <= 1) return null;
  // 5. Safety Car: parada barata si las gomas ya están gastadas (3 de cada 4 lo aprovechan)
  if (race.safetyCar.active && car.wear > 0.35 && lapsLeft > 6 && car.age > 5) {
    const roll = rnd();
    if (roll < 0.75) {
      const dryTyre = chooseDryTyre(car, lapsLeft);
      logDecision(
        'pit',
        car,
        `${code}: Safety Car con gomas al ${formatPercent(car.wear)} → aprovecha la parada barata (prob. 75 %, dado ${formatPercent(roll)}): ${car._why}.`
      );
      return dryTyre;
    }
    logDecision(
      'pit',
      car,
      `${code}: Safety Car con gomas al ${formatPercent(car.wear)} → decide no parar (prob. 75 %, dado ${formatPercent(roll)}).`
    );
  }
  // 6. undercut y overcut
  const strategicStop = aiStrategy(car, lap, lapsLeft);
  if (strategicStop !== undefined) return strategicStop;
  // 7. desgaste por encima de su umbral
  if (car.wear >= car.pitWearThreshold && lapsLeft > 3) {
    const dryTyre = chooseDryTyre(car, lapsLeft);
    logDecision(
      'pit',
      car,
      `${code}: desgaste ${formatPercent(car.wear)} ≥ su umbral de parada ${formatPercent(car.pitWearThreshold)} → para: ${car._why}.`
    );
    return dryTyre;
  }
  // 8. parada obligatoria por la regla de dos compuestos
  if (lapsLeft <= 4 && !usedTwoDryCompounds(car)) {
    const dryTyre = chooseDryTyre(car, lapsLeft);
    logDecision(
      'pit',
      car,
      `${code}: quedan ${lapsLeft} v. y solo ha usado un compuesto de seco → parada obligatoria: ${car._why}.`
    );
    return dryTyre;
  }
  return null;
}

/*
 * Duelos de undercut y overcut (race.duels). Cada duelo:
 *   kind 'uc' (undercut) u 'oc' (overcut), att = atacante, tgt = rival, lap = vuelta en que empieza,
 *   top = si es entre coches de cabeza (sale en la radio), sa / st = paradas del atacante / rival al empezar,
 *   reacted = el rival ya respondió, done = resuelto.
 */

/**
 * Undercut y overcut de la IA. Devuelve el neumático si decide parar, null si decide seguir en pista
 * y undefined si no hay nada que decidir (sigue la lógica normal de desgaste).
 */
export function aiStrategy(car, lap, lapsLeft) {
  if (race.safetyCar.active || race.wetness > 0.15 || lapsLeft <= 3) return;
  const code = car.driver.code;
  // ya está haciendo un overcut: alarga la tanda hasta la vuelta prevista
  if (car.overcutUntilLap) {
    if (lap < car.overcutUntilLap && car.wear < 0.98) {
      logDecision(
        'strat',
        car,
        `${code}: sigue alargando la tanda (overcut hasta la V${car.overcutUntilLap}, gomas al ${formatPercent(car.wear)}).`
      );
      return null;
    }
    car.overcutUntilLap = 0;
    const dryTyre = chooseDryTyre(car, lapsLeft);
    logDecision('strat', car, `${code}: termina el overcut y para: ${car._why}.`);
    return dryTyre;
  }
  // respuesta a un undercut del coche que venía detrás
  const undercut = race.duels.find(
    duel => duel.kind === 'uc' && duel.tgt === car && duel.lap === lap - 1 && !duel.reacted
  );
  if (undercut) {
    undercut.reacted = true;
    const attackerCode = undercut.att.driver.code;
    // con gomas aún buenas puede responder con un overcut
    if (lapsLeft > 6 && car.wear < 0.62) {
      const overcutChance = 0.35 + 0.45 * car.overcutAggression;
      const roll = rnd();
      if (roll < overcutChance) {
        car.overcutUntilLap = lap + randInt(2, 4);
        const duel = {
          kind: 'oc',
          att: car,
          tgt: undercut.att,
          lap,
          top: undercut.top,
          sa: car.stops,
          st: undercut.att.stops - 1,
        };
        race.duels.push(duel);
        undercut.done = true;
        logDecision(
          'strat',
          [car, undercut.att],
          `${code}: ${attackerCode} le hizo undercut. Gomas al ${formatPercent(car.wear)} (< 62 %) → responde con overcut hasta la V${car.overcutUntilLap} (prob. ${formatPercent(overcutChance)} por su carácter, dado ${formatPercent(roll)}).`
        );
        race.lapMessages.push({ car, duel: duel, type: 'ocReact' });
        return null;
      }
      logDecision(
        'strat',
        [car, undercut.att],
        `${code}: ${attackerCode} le hizo undercut. Podía intentar el overcut (prob. ${formatPercent(overcutChance)}) pero el dado sale ${formatPercent(roll)}.`
      );
    }
    // si no, cubre el undercut parando ya (salvo con gomas casi nuevas)
    if (car.wear >= 0.3) {
      const dryTyre = chooseDryTyre(car, lapsLeft);
      logDecision(
        'strat',
        [car, undercut.att],
        `${code}: cubre el undercut de ${attackerCode} y para esta vuelta: ${car._why}.`
      );
      race.lapMessages.push({ car, duel: undercut, type: 'cover' });
      return dryTyre;
    }
    logDecision(
      'strat',
      [car, undercut.att],
      `${code}: no cubre a ${attackerCode}: sus gomas están casi nuevas (${formatPercent(car.wear)}).`
    );
  }
  const carAhead = car.aheadCar;
  if (!carAhead || carAhead.ti === car.ti || lapsLeft <= 6) return;
  const aheadCode = carAhead.driver.code;
  // overcut: el rival de delante para y yo alargo la tanda con aire limpio
  if (
    carAhead.pitTyre &&
    !TYRES[carAhead.pitTyre].wet &&
    car.gapAhead < 2.5 &&
    car.wear >= car.pitWearThreshold - 0.25 &&
    car.wear < 0.82
  ) {
    const overcutChance = 0.25 + 0.45 * car.overcutAggression;
    const roll = rnd();
    if (roll < overcutChance) {
      car.overcutUntilLap = lap + randInt(2, 4);
      const duel = {
        kind: 'oc',
        att: car,
        tgt: carAhead,
        lap,
        top: car.startIdx < 10,
        sa: car.stops,
        st: carAhead.stops,
      };
      race.duels.push(duel);
      logDecision(
        'strat',
        [car, carAhead],
        `${code}: ${aheadCode} (a ${formatNumber(car.gapAhead)} s delante) para; gomas al ${formatPercent(car.wear)} → overcut hasta la V${car.overcutUntilLap} (prob. ${formatPercent(overcutChance)}, dado ${formatPercent(roll)}).`
      );
      race.lapMessages.push({ car, duel: duel, type: 'ocStart' });
      return null;
    }
    logDecision(
      'strat',
      [car, carAhead],
      `${code}: ${aheadCode} para delante; podía intentar el overcut (prob. ${formatPercent(overcutChance)}) pero el dado sale ${formatPercent(roll)}.`
    );
  }
  // undercut: paro antes que el de delante para atacarle con gomas nuevas
  if (
    !carAhead.pitTyre &&
    car.gapAhead > 0.2 &&
    car.gapAhead < 2.2 &&
    carAhead.age >= car.age - 2 &&
    lapsLeft > 8 &&
    car.wear >= Math.max(0.45, car.pitWearThreshold - 0.3)
  ) {
    const newTyre = chooseDryTyre(car, lapsLeft);
    const tyreReason = car._why;
    // lo que gano por vuelta con gomas nuevas frente a las suyas
    const gainPerLap =
      wearPenalty(carAhead.wear + 0.04) -
      wearPenalty(0.04) +
      TYRES[carAhead.tyre].pace -
      TYRES[newTyre].pace;
    const gapToBeat = car.gapAhead + 0.15;
    const summary = `${code} evalúa undercut sobre ${aheadCode}: hueco ${formatNumber(car.gapAhead)} s; ganancia estimada ${formatNumber(gainPerLap, 2)} s/v × 1,4 = ${formatNumber(gainPerLap * 1.4, 2)} s frente a ${formatNumber(gapToBeat, 2)} s necesarios`;
    if (gainPerLap * 1.4 > gapToBeat) {
      const undercutChance = 0.3 + 0.5 * car.undercutAggression;
      const roll = rnd();
      if (roll < undercutChance) {
        car.ucIntent = true;
        logDecision(
          'strat',
          [car, carAhead],
          `${summary} → compensa; lo intenta (prob. ${formatPercent(undercutChance)}, dado ${formatPercent(roll)}): ${tyreReason}.`
        );
        return newTyre;
      }
      logDecision(
        'strat',
        [car, carAhead],
        `${summary} → compensaría, pero no se arriesga (prob. ${formatPercent(undercutChance)}, dado ${formatPercent(roll)}).`
      );
    } else logDecision('strat', [car, carAhead], `${summary} → no compensa.`);
  }
}

// momento (reloj de carrera) en que el coche entra en el carril de boxes en esa vuelta
export function pitEntryTime(car, lap) {
  const lapRecord = car.lapRecords[lap];
  if (!lapRecord) return race.clock;
  let driveTime;
  if (lapRecord.pit) driveTime = lapRecord.pit.driveT;
  else if (lapRecord.end != null) driveTime = lapRecord.end - lapRecord.start;
  else driveTime = race.circuit.base;
  return lapRecord.start + driveTime * PIT_LANE.fin;
}

// mensajes de radio sobre undercuts y overcuts de la vuelta, y resultado de los duelos terminados
export function duelMessages(lap) {
  // nombre en la radio: el código, y el equipo si no es tuyo
  const tag = car => `${car.driver.code}${car.player ? '' : ' (' + car.team.short + ')'}`;
  // duelos nuevos de undercut (de cualquier coche, también los tuyos)
  race.newDuels.forEach(duel => {
    const at = pitEntryTime(duel.att, lap);
    const attacker = duel.att;
    const target = duel.tgt;
    if (target.player)
      radio(
        `¡Undercut de ${tag(attacker)} sobre ${target.driver.code}! Ha entrado a boxes a ${formatNumber(duel.gap)} s. Si no cubrimos pronto, nos adelantará en la parada.`,
        'bad',
        { at, pause: true }
      );
    else if (attacker.player)
      radio(
        `${attacker.driver.code} intenta el undercut sobre ${tag(target)}, que va ${formatNumber(duel.gap)} s delante.`,
        'info',
        { at }
      );
    else if (duel.top && attacker.ucIntent)
      radio(`Undercut: ${tag(attacker)} para antes para atacar a ${tag(target)}.`, 'info', { at });
  });
  // respuestas de esta vuelta: cubrir un undercut, no cubrirlo o empezar un overcut
  race.lapMessages.forEach(message => {
    const car = message.car;
    const duel = message.duel;
    const at = pitEntryTime(car, lap);
    if (message.type === 'cover') {
      const attacker = duel.att;
      if (attacker.player)
        radio(
          `${tag(car)} cubre el undercut de ${attacker.driver.code} y para en esta vuelta.`,
          'warn',
          {
            at,
          }
        );
      else if (duel.top)
        radio(`${tag(car)} cubre el undercut de ${tag(attacker)}.`, 'info', { at });
    } else if (message.type === 'ocReact') {
      const rival = duel.tgt;
      if (rival.player)
        radio(
          `${tag(car)} no responde a la parada de ${rival.driver.code}: alarga la tanda para intentar el overcut.`,
          'warn',
          { at }
        );
      else if (duel.top)
        radio(`Overcut: ${tag(car)} no cubre a ${tag(rival)} y se queda en pista.`, 'info', { at });
    } else if (message.type === 'ocStart') {
      const rival = duel.tgt;
      if (rival.player)
        radio(
          `${tag(car)} no para tras ${rival.driver.code}: intenta el overcut con pista libre.`,
          'warn',
          {
            at,
          }
        );
      else if (duel.top)
        radio(`Overcut: ${tag(car)} se queda en pista mientras ${tag(rival)} para.`, 'info', {
          at,
        });
    }
  });
  // sugerencia de overcut para tus pilotos
  race.playerCars.forEach(car => {
    const carAhead = car.aheadCar;
    if (
      car.dnf ||
      car.pitTyre ||
      !carAhead ||
      !carAhead.pitTyre ||
      carAhead.ti === car.ti ||
      car.gapAhead > 2.5 ||
      car.wear > 0.85 ||
      race.totalLaps - lap < 6 ||
      race.wetness > 0.15 ||
      race.safetyCar.active
    )
      return;
    radio(
      `${tag(carAhead)}, que iba ${formatNumber(car.gapAhead)} s delante de ${car.driver.code}, entra a boxes. Si alargamos la tanda con aire limpio podemos intentar el overcut.`,
      'info',
      { at: pitEntryTime(carAhead, lap) }
    );
  });
  // resultado de los duelos: cuando los dos han parado, gana el que va delante
  race.duels.forEach(duel => {
    if (duel.done) return;
    // se abandona si alguno se retira o pasan 14 vueltas sin resolverse
    if (duel.att.dnf || duel.tgt.dnf || lap - duel.lap > 14) {
      duel.done = true;
      return;
    }
    const bothStopped = duel.att.stops > duel.sa && duel.tgt.stops > duel.st;
    if (bothStopped && (duel.att.lastPit === lap || duel.tgt.lastPit === lap)) {
      duel.done = true;
      const worked = duel.att.total < duel.tgt.total;
      const lastToStop = duel.att.lastPit === lap ? duel.att : duel.tgt;
      const at = lastToStop.lapRecords[lap].end;
      logDecision(
        'strat',
        [duel.att, duel.tgt],
        `Duelo resuelto: el ${duel.kind === 'uc' ? 'undercut' : 'overcut'} de ${duel.att.driver.code} sobre ${duel.tgt.driver.code} ${worked ? 'HA FUNCIONADO' : 'ha fallado'} (tras las dos paradas, ${duel.att.driver.code} queda ${formatNumber(Math.abs(duel.att.total - duel.tgt.total))} s ${worked ? 'delante' : 'detrás'}).`
      );
      const kindName = duel.kind === 'uc' ? 'undercut' : 'overcut';
      const attacker = duel.att;
      const target = duel.tgt;
      if (attacker.player || target.player) {
        const isGoodForPlayer = attacker.player ? worked : !worked;
        radio(
          `El ${kindName} de ${tag(attacker)} sobre ${tag(target)} ${worked ? 'ha funcionado: ' + attacker.driver.code + ' queda por delante' : 'ha fallado: ' + target.driver.code + ' mantiene la posición'}.`,
          isGoodForPlayer ? 'good' : 'bad',
          { at }
        );
      } else if (duel.top)
        radio(
          `El ${kindName} de ${tag(attacker)} sobre ${tag(target)} ${worked ? 'ha funcionado' : 'no ha salido bien'}.`,
          'info',
          { at }
        );
    }
  });
  race.newDuels = [];
  race.lapMessages = [];
}

// parada de un coche del jugador: la pedida desde el muro o la siguiente de su plan
export function playerPit(car, lap) {
  if (car.requestedTyre) {
    const requestedTyre = car.requestedTyre;
    car.requestedTyre = null;
    car._replaced = cancelNextPlanned(car);
    logDecision(
      'pit',
      car,
      `${car.driver.code} (tú): parada pedida desde el muro → ${tyreNameLower(requestedTyre)}.`
    );
    return requestedTyre;
  }
  if (car.plan.length && car.plan[0].lap <= lap) {
    const plannedTyre = car.plan.shift().tyre;
    logDecision(
      'pit',
      car,
      `${car.driver.code} (tú): parada del plan en la V${lap} → ${tyreNameLower(plannedTyre)}.`
    );
    return plannedTyre;
  }
  return null;
}
