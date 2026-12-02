import { REAL_WX } from './data.js';
import {
  clamp,
  escapeHtml,
  formatLapTime,
  formatNumber,
  pick,
  rand,
  randInt,
  rnd,
  seededRandom,
  setRandom,
} from './util.js';
import { CIRCUITS } from './calendar.js';
import { sndRadio } from './sound.js';
import {
  MODES,
  TYRES,
  TYRE_KEYS,
  game,
  race,
  save,
  setRace,
  storeRaceRecord,
  teamDrivers,
} from './state.js';
import { ensureWeekendSetup, realWeatherText, setupDistance, trackTempWearFactor } from './game.js';
import {
  OUT_LAP_WARMUP_LOSS,
  aiPitDecision,
  boxWait,
  duelMessages,
  formatPercent,
  formatProbability,
  lapTime,
  logDecision,
  pitStopTime,
  playerPit,
  slickCrashRisk,
  twoStopAdvantage,
  tyreForConditions,
  tyreNameLower,
  usedTwoDryCompounds,
  wearPenalty,
  wearRate,
  wetnessPenalty,
} from './physics.js';
import { carState, getTrack } from './tracks.js';
import { updateRaceUI, wetLabel } from './race-view.js';
import { render } from './ui.js';
import { settleRace } from './results.js';
/* ---------- carrera ---------- */
/*
 * La carrera (race) avanza vuelta a vuelta con computeLap(), que se llama cuando el líder empieza cada vuelta.
 * Para cada coche se calcula el tiempo de la vuelta, las paradas, los incidentes y los adelantamientos, y se
 * guarda en car.lapRecords[vuelta] = { start: inicio, end: fin, pit: parada… } para animar el mapa.
 * El reloj de carrera (race.clock) y la animación van por detrás, en tracks.js.
 *
 * race.wetness = humedad de la pista (0–1); race.safetyCar = { active, left: vueltas que quedan };
 * race.playerCars = tus dos coches.
 * car.ti / car.di = índice del equipo / del piloto: se llaman igual que en la clasificación y los
 * resultados que se guardan en la partida.
 */

export const SPEEDS = [1, 4, 16, 60];
// Carril de boxes como fracción de la vuelta: span = longitud; gLine = parte del carril antes de la línea de meta
export const PIT_LANE = { span: 0.085, gLine: 0.62 };
PIT_LANE.fin = 1 - PIT_LANE.gLine * PIT_LANE.span; // punto de la vuelta donde está la entrada a boxes
PIT_LANE.fout = (1 - PIT_LANE.gLine) * PIT_LANE.span; // punto de la vuelta donde está la salida
// posición del box de cada equipo a lo largo del carril (0–1)
export const boxPosition = teamIndex => 0.2 + teamIndex * 0.036;

// Humedad de la pista (0–1)
const WETNESS_INTERS_AT_START = 0.22; // por encima, la IA sale con neumáticos de agua
const WETNESS_FULL_WETS_AT_START = 0.68; // por encima (± un poco al azar), con lluvia extrema
const WETNESS_TWO_COMPOUND_RULE = 0.15; // si se llega a esta humedad no hay que usar dos compuestos
// Incidentes por vuelta
const PUNCTURE_WEAR = 1.05; // con las gomas más gastadas que esto puede haber pinchazo
const SAFETY_CAR_FROM_CRASH = 0.75; // un accidente saca el Safety Car 3 de cada 4 veces
// Adelantamientos
const MIN_GAP_BEHIND = 0.15; // un coche que no adelanta se queda al menos a 0,15 s del de delante
const SC_GAP = 0.45; // separación entre coches detrás del Safety Car
const SC_GAP_KEPT = 0.12; // cada vuelta de Safety Car deja solo el 12 % del hueco que había

/* ---------- salida ---------- */

// neumático con el que sale cada coche
function chooseStartingTyre({ isPlayer, playerPlan, gridPosition, plannedStops }) {
  if (isPlayer) return playerPlan.start;
  if (race.wetness > WETNESS_INTERS_AT_START) {
    // mucho agua → lluvia extrema; el umbral varía un poco para que no salgan todos igual
    return race.wetness > WETNESS_FULL_WETS_AT_START + rand(-0.05, 0.05) ? 'W' : 'I';
  }
  if (plannedStops === 2) return rnd() < 0.75 ? 'S' : 'M'; // a dos paradas, casi siempre blandos
  if (gridPosition < 10) return rnd() < 0.7 ? 'M' : 'S'; // los de delante, medios
  return pick(['H', 'H', 'M', 'M', 'S']); // los de atrás prueban estrategias variadas
}

// crea el coche de cada piloto en su puesto de parrilla
function createCar(qualiEntry, gridPosition, weekend, circuit) {
  const teamIndex = qualiEntry.ti;
  const team = game.teams[teamIndex];
  const driver = game.drivers[qualiEntry.di];
  const isPlayer = teamIndex === game.player;
  const playerPlan = isPlayer ? weekend.plans[qualiEntry.di % 2] : null;
  // la IA decide antes de la salida si hará 1 o 2 paradas según lo que conviene en este circuito
  const twoStopChance = clamp(0.5 - twoStopAdvantage(circuit) / 6, 0.05, 0.9);
  const plannedStops = isPlayer ? null : rnd() < twoStopChance ? 2 : 1;
  const startTyre = chooseStartingTyre({ isPlayer, playerPlan, gridPosition, plannedStops });
  const car = {
    di: qualiEntry.di,
    ti: teamIndex,
    team,
    driver: driver,
    player: isPlayer,
    grid: gridPosition,
    total: gridPosition * 0.3, // tiempo acumulado: cada puesto de parrilla sale 0,3 s detrás
    previousTotal: gridPosition * 0.3,
    tyre: startTyre,
    wear: 0,
    age: 0, // vueltas con estas gomas
    stops: 0,
    usedTyres: [startTyre], // compuestos usados (regla de dos compuestos)
    mode: 'normal', // ritmo: push, normal o save
    plan: [], // paradas previstas del jugador
    requestedTyre: null, // parada pedida desde el muro
    dnf: false,
    retiredLap: 0,
    retireReason: '', // motivo del abandono
    last: null, // última vuelta
    best: Infinity,
    // pérdida por reglaje (s/vuelta): la de tus pilotos según su carga; la IA, según su error
    setupPenalty: isPlayer
      ? setupDistance(qualiEntry.di % 2) * 0.09
      : weekend.aiErr[teamIndex] * 0.07,
    // carácter de la IA
    pitWearThreshold: rand(0.8, 0.97), // desgaste al que para
    rainReaction: rand(0, 0.12), // margen con el que reacciona a la lluvia
    undercutAggression: rand(0.15, 1), // ganas de intentar undercuts
    overcutAggression: rand(0.15, 1), // ganas de intentar overcuts
    overcutUntilLap: 0, // vuelta hasta la que alarga la tanda en un overcut
    targetStops: plannedStops,
    twoStopChance: twoStopChance,
    radioWarnings: {}, // avisos de radio ya dados con estas gomas
    gapAhead: 99,
    pitTyre: null, // neumático al que para en esta vuelta
    lastPit: null,
    lapRecords: {}, // registro de cada vuelta (para el mapa)
    drawnLap: 1, // vuelta que se está dibujando
    gridOffset: -(0.006 + gridPosition * 0.0042), // posición en la parrilla, detrás de la línea
  };
  if (isPlayer) {
    car.plan = playerPlan.stops
      .map(stop => ({ lap: stop.lap, tyre: stop.tyre }))
      .sort((a, b) => a.lap - b.lap);
  }
  return car;
}

/**
 * Prepara la carrera del fin de semana: coches en parrilla, clima y mensajes iniciales.
 * Opciones (el juego las usa siempre; los tests de referencia, ninguna):
 * - seed: semilla del azar de la carrera; con ella se registra todo lo necesario para repetirla.
 * - record: registro de una carrera ya jugada (semilla, partida al empezar y órdenes) para volver
 *   a simularla igual; sus órdenes se aplican solas en su momento.
 * - replay: es una repetición (no se guarda nada ni se aceptan órdenes).
 * - headless: se simula sin pantalla ni avisos (para sacar los datos de una repetición guardada).
 */
export function startRace({ seed = null, record = null, replay = false, headless = false } = {}) {
  if (record) seed = record.seed;
  const start = record ? record.start : seed != null ? JSON.parse(JSON.stringify(game)) : null;
  if (seed != null) setRandom(seededRandom(seed));
  const weekend = game.weekend;
  const circuit = CIRCUITS[weekend.ci];
  const startsWet = weekend.rain && weekend.rain.start === 0;
  setRace({
    circuit: circuit,
    totalLaps: circuit.laps,
    lap: 0,
    clock: 0,
    speed: 4,
    paused: true,
    started: false,
    finished: false,
    done: false,
    cars: [],
    safetyCar: { active: false, left: 0 },
    safetyCarWindow: { from: Infinity, to: Infinity }, // cuándo se ve el Safety Car en pista (reloj de carrera)
    tempWearFactor: trackTempWearFactor(weekend.trackC),
    wetness: startsWet ? weekend.rain.wet0 : 0,
    maxWetness: startsWet ? weekend.rain.wet0 : 0,
    rain: weekend.rain,
    log: [], // mensajes de radio emitidos
    pendingRadio: [], // mensajes de radio programados para más adelante
    autoPause: true,
    fastest: { time: Infinity, car: null },
    track: getTrack(weekend.ci),
    playerCars: [],
    duels: [],
    lapMessages: [],
    decisionLog: [], // registro de decisiones
    decisionLogDirty: true,
    decisionCategoryFilter: { pit: 1, strat: 1, pass: 1, inc: 1, race: 1 },
    decisionDriverFilter: 'all',
    lastUiUpdate: 0,
    forceUiUpdate: true,
    controlsRenderKey: '',
    overlayRenderKey: '',
    logDirty: true,
    seed,
    replay,
    // lo que hace falta para repetirla: en la repetición, el registro que se está viendo
    record:
      seed == null
        ? null
        : replay
          ? record
          : { v: 1, seed, start, inputs: record ? record.inputs.map(input => ({ ...input })) : [] },
    scheduled: record ? record.inputs.map(input => ({ ...input })) : [], // órdenes por aplicar
    settled: false, // puntos ya sumados a la partida
    silent: headless, // sin avisos en pantalla ni sonidos
  });
  weekend.quali.forEach((qualiEntry, gridPosition) =>
    race.cars.push(createCar(qualiEntry, gridPosition, weekend, circuit))
  );
  race.playerCars = teamDrivers(game.player).map(driverIndex =>
    race.cars.find(car => car.di === driverIndex)
  );
  logRaceStart(weekend, circuit);
  const forecast = weekend.fc;
  if (race.wetness > 0.08)
    radio(
      `Salida en mojado: la pista está ${wetLabel(race.wetness).toLowerCase()} (${Math.round(race.wetness * 100)} %). Con slicks se pierde mucho tiempo y es fácil acabar en el muro.`,
      'warn'
    );
  radio(
    `Bienvenido al muro. ${circuit.laps} vueltas en ${circuit.place}. Probabilidad de lluvia: ${forecast.pct} %${forecast.from ? ` (ventana probable: V${forecast.from}–V${forecast.to})` : ''}.`,
    'info'
  );
  game.phase = 'race';
  save();
  persistRace();
  if (!headless) render();
}

// guarda el registro de la carrera en curso (para retomarla si se cierra la web)
export function persistRace() {
  if (!race || !race.record || race.replay || race.settled || race.silent) return;
  storeRaceRecord({
    status: 'live',
    season: game.season,
    round: game.round,
    started: race.started,
    clock: race.clock,
    record: race.record,
  });
}

// se apagan los semáforos: empieza la carrera (con las órdenes dadas en parrilla ya aplicadas)
export function beginRace() {
  race.starting = false;
  race.started = true;
  race.paused = false;
  race.clock = 0;
  applyDueInputs();
  computeLap();
  applyDueInputs();
  persistRace();
}

// registro de decisiones al empezar: clima real, circuito y plan de cada coche
function logRaceStart(weekend, circuit) {
  if (weekend.realWx) {
    const realWeather = REAL_WX[circuit.wxKey];
    logDecision(
      'race',
      null,
      `Clima real del ${circuit.name} ${circuit.date ? circuit.date.slice(0, 4) : ''}: ${realWeatherText(realWeather, circuit.laps)}${realWeather.track != null ? `; pista ${realWeather.track} °C → desgaste de los slicks ×${formatNumber(trackTempWearFactor(realWeather.track), 2)}` : ''}.`
    );
  }
  logDecision(
    'race',
    null,
    `Circuito: ${circuit.place}, ${circuit.laps} v., facilidad para adelantar ${formatNumber(circuit.pass, 2)}, desgaste ×${formatNumber(circuit.wear, 2)}, prob. de Safety Car ${formatProbability(circuit.sc)} por vuelta, pérdida en el carril de boxes ${formatNumber(circuit.pitLoss, 1)} s (${circuit.pitLossReal} s en la carrera real de ${circuit.realLaps} v., escalada a ${circuit.laps} v.) + la parada. Humedad inicial ${formatPercent(race.wetness)}.`
  );
  race.cars.forEach(car => {
    if (car.player)
      logDecision(
        'race',
        car,
        `${car.driver.code} (tú): sale P${car.grid + 1} con ${tyreNameLower(car.tyre)}; carga ${ensureWeekendSetup(weekend).setupD[car.di % 2]} y le va mejor ${weekend.idealD[car.di % 2]}: ${setupDistance(car.di % 2)} puntos fuera (+${formatNumber(car.setupPenalty, 2)} s/v); plan: ${car.plan.length ? car.plan.map(stop => 'V' + stop.lap + ' → ' + tyreNameLower(stop.tyre)).join(', ') : 'sin paradas'}.`
      );
    else
      logDecision(
        'race',
        car,
        `${car.driver.code} (${car.team.short}): sale P${car.grid + 1} con ${tyreNameLower(car.tyre)}; plan de ${car.targetStops} ${car.targetStops === 1 ? 'parada' : 'paradas'} (en este circuito 2 paradas ${twoStopAdvantage(circuit) < 0 ? 'ganan' : 'pierden'} ~${formatNumber(Math.abs(twoStopAdvantage(circuit)), 1)} s → prob. de elegir 2: ${formatPercent(car.twoStopChance)}); para cuando sus gomas llegan al ${formatPercent(car.pitWearThreshold)}; reacciona a la lluvia con +${formatPercent(car.rainReaction)} de margen; agresividad undercut ${formatPercent(car.undercutAggression)}, overcut ${formatPercent(car.overcutAggression)}; reglaje +${formatNumber(car.setupPenalty, 2)} s/v.`
      );
  });
}

/* ---------- orden y estado ---------- */

// coches en carrera, del primero al último
export function runningCars() {
  return race.cars.filter(car => !car.dnf).sort((a, b) => a.total - b.total);
}
// clasificación completa: los que siguen y, detrás, los abandonos (el que más aguantó, primero)
export function classification() {
  return runningCars().concat(
    race.cars.filter(car => car.dnf).sort((a, b) => b.retiredLap - a.retiredLap)
  );
}
// vuelta que se muestra en pantalla
export function displayedLap() {
  if (!race.started) return 0;
  if (race.finished) return race.totalLaps;
  return clamp(race.lap, 1, race.totalLaps);
}
export function isSafetyCarVisible() {
  return race.clock >= race.safetyCarWindow.from && race.clock < race.safetyCarWindow.to;
}

/* ---------- radio ---------- */

/**
 * Mensaje de radio del equipo.
 * @param {string} text
 * @param {'info'|'good'|'warn'|'bad'|'sc'} [kind]
 * @param {{at?:number, pause?:boolean, key?:string, cond?:function}} [options]
 *   at = momento del reloj de carrera en que se emite (por defecto, ya);
 *   pause = pausa la carrera si está activada la pausa en momentos clave;
 *   key = para poder anularlo (paradas canceladas); cond = solo se emite si sigue siendo cierto
 */
export function radio(text, kind, options) {
  options = options || {};
  const message = {
    text,
    kind: kind || 'info',
    at: options.at == null ? race.clock : options.at,
    pause: !!options.pause,
    key: options.key,
    cond: options.cond,
  };
  if (message.at <= race.clock) releaseMsg(message);
  else race.pendingRadio.push(message);
}
// emite un mensaje: al registro, como aviso en pantalla y con sonido
export function releaseMsg(message) {
  if (message.cond && !message.cond()) return;
  message.lap = displayedLap();
  race.log.unshift(message);
  if (race.log.length > 80) race.log.pop();
  race.logDirty = true;
  // al re-simular de golpe (retomar una carrera) no salen avisos ni suenan
  if (!race.silent) {
    toast(message);
    if (race.started) sndRadio(message.pause);
  }
  if (message.pause && race.autoPause && race.started && !race.finished) {
    race.paused = true;
    race.forceUiUpdate = true;
  }
}
// emite los mensajes programados cuyo momento ya ha llegado (se para en el primero que pausa)
export function releaseDueRadio() {
  if (!race.pendingRadio.length) return;
  race.pendingRadio.sort((a, b) => a.at - b.at);
  while (race.pendingRadio.length && race.pendingRadio[0].at <= race.clock) {
    releaseMsg(race.pendingRadio.shift());
    if (race.paused) break;
  }
}
// aviso flotante en pantalla (máximo 3 a la vez)
export function toast(message) {
  const box = document.getElementById('toasts');
  if (!box) return;
  const element = document.createElement('div');
  element.className = 'toast ' + message.kind;
  element.innerHTML = `<span class="lv">V${message.lap}</span><span>${escapeHtml(message.text)}</span>`;
  element.addEventListener('click', () => element.remove());
  box.appendChild(element);
  while (box.children.length > 3) box.firstElementChild.remove();
  setTimeout(() => {
    element.classList.add('out');
    setTimeout(() => element.remove(), 300);
  }, 4200);
}
export function clearToasts() {
  const box = document.getElementById('toasts');
  if (box) box.innerHTML = '';
}

/* ---------- abandono y clima ---------- */

// el coche abandona en algún punto de la vuelta (al azar entre el 10 y el 90 %)
export function retireCar(car, lap, reason) {
  car.dnf = true;
  car.retiredLap = lap;
  car.retireReason = reason;
  car.dnfEst = car.last || race.circuit.base;
  car.dnfF = rand(0.1, 0.9);
  car.dnfAt = car.total + car.dnfF * car.dnfEst;
  if (car.player)
    radio(`¡${car.driver.code} se retira! ${reason}.`, 'bad', { at: car.dnfAt, pause: true });
  else
    radio(`Abandono de ${car.driver.code} (${car.team.short}): ${reason.toLowerCase()}.`, 'info', {
      at: car.dnfAt,
    });
}

// la humedad se acerca vuelta a vuelta a la del chubasco en curso (o a 0 si no llueve)
export function updateWeather(lap) {
  const rain = race.rain;
  const before = race.wetness;
  if (rain && lap === rain.warn)
    radio('Radar: se acerca lluvia, debería llegar en 2–4 vueltas.', 'warn');
  let target = 0;
  if (rain && lap >= rain.start && lap < rain.start + rain.dur) target = rain.peak;
  if (rain && rain.more)
    rain.more.forEach(shower => {
      if (lap === shower.warn)
        radio('Radar: viene otro chubasco, debería llegar en 2–4 vueltas.', 'warn');
      if (lap >= shower.start && lap < shower.start + shower.dur)
        target = Math.max(target, shower.peak);
    });
  // se moja deprisa (10–20 % por vuelta) y se seca despacio (4–8 %)
  if (target > race.wetness) race.wetness = Math.min(target, race.wetness + rand(0.1, 0.2));
  else race.wetness = Math.max(target, race.wetness - rand(0.04, 0.08));
  race.maxWetness = Math.max(race.maxWetness, race.wetness);
  const wetness = race.wetness;
  if (Math.abs(wetness - before) > 0.005)
    logDecision(
      'race',
      null,
      `Clima: humedad de la pista ${formatPercent(before)} → ${formatPercent(wetness)} (objetivo ${formatPercent(target)}${target > 0 ? ', está lloviendo' : ', secándose'}).`
    );
  // avisos al cruzar cada umbral
  if (before < 0.15 && wetness >= 0.15)
    radio('Empieza a llover. Los slicks pierden agarre vuelta a vuelta.', 'warn', { pause: true });
  if (before < 0.4 && wetness >= 0.4)
    radio('Pista mojada: con intermedios se gana mucho tiempo.', 'warn');
  if (before < 0.72 && wetness >= 0.72)
    radio('Lluvia intensa: es terreno de neumáticos de lluvia extrema.', 'warn');
  if (before >= 0.6 && wetness < 0.6 && wetness > 0.25)
    radio('Remite la lluvia: los intermedios ya van mejor que los de lluvia.', 'info');
  if (before >= 0.22 && wetness < 0.22)
    radio('Se forma la línea seca: los slicks ya son más rápidos.', 'warn', { pause: true });
}

/* ---------- una vuelta ---------- */

// cuándo empieza la vuelta de cada coche, quién va delante y qué neumático lleva
function prepareLap(order, lap) {
  order.forEach((car, position) => {
    car.previousTotal = car.total;
    car.gapAhead = position ? car.total - order[position - 1].total : 99;
    car.pitTyre = null;
    car.punct = false;
    car.pitInfo = null;
    car.aheadCar = order[position - 1] || null;
    car.startIdx = position;
    car.ucIntent = false;
    car.lapRecords[lap] = { start: car.total, tyre: car.tyre, age: car.age, wear: car.wear };
  });
}

// ritmo de la IA: ataca en las 5 últimas vueltas si le quedan gomas
function updateAiPace(order, lap, isSafetyCar) {
  const lapsLeft = race.totalLaps - lap;
  order.forEach(car => {
    if (car.player) return;
    const shouldPush = !isSafetyCar && lapsLeft < 5 && car.wear < 0.85 && race.wetness < 0.3;
    const mode = shouldPush ? 'push' : 'normal';
    if (mode !== car.mode) {
      logDecision(
        'strat',
        car,
        `${car.driver.code}: cambia a ritmo ${MODES[mode].label.toLowerCase()} (${mode === 'push' ? 'quedan ' + (lapsLeft + 1) + ' v. y gomas al ' + formatPercent(car.wear) : 'deja de atacar'}).`
      );
      car.mode = mode;
    }
  });
}

// pinchazos y paradas: con qué neumático para cada coche en esta vuelta (car.pitTyre)
function decidePitStops(order, lap, isSafetyCar) {
  const lapsLeft = race.totalLaps - lap;
  order.forEach(car => {
    // con las gomas acabadas puede pinchar (más cuanto más gastadas)
    if (!isSafetyCar && car.wear > PUNCTURE_WEAR) {
      const punctureChance = (race.circuit.perLap || 1) * (car.wear - 1.0) * 0.35;
      const roll = rnd();
      if (roll < punctureChance) {
        car.punct = true;
        logDecision(
          'inc',
          car,
          `${car.driver.code}: PINCHAZO con gomas al ${formatPercent(car.wear)} (prob. ${formatProbability(punctureChance)} por vuelta, dado ${formatPercent(roll)}).`
        );
      }
    }
    let newTyre = car.player ? playerPit(car, lap) : aiPitDecision(car, lap);
    // con un pinchazo hay que parar sí o sí
    if (car.punct && !newTyre)
      newTyre =
        car.player && car.plan.length ? car.plan.shift().tyre : tyreForConditions(car, lapsLeft);
    car.pitTyre = newTyre;
  });
}

// un coche que para con otro justo delante (que no para) cuenta como undercut, aunque pare por desgaste
function registerUndercuts(order, lap) {
  order.forEach((car, position) => {
    const carAhead = car.aheadCar;
    if (
      !car.pitTyre ||
      TYRES[car.pitTyre].wet ||
      !carAhead ||
      carAhead.pitTyre ||
      carAhead.ti === car.ti ||
      car.gapAhead > 2.5 ||
      carAhead.age < car.age - 3 ||
      race.totalLaps - lap <= 5
    )
      return;
    if (race.duels.some(duel => !duel.done && (duel.att === car || duel.tgt === car))) return;
    const duel = {
      kind: 'uc',
      att: car,
      tgt: carAhead,
      lap,
      gap: car.gapAhead,
      top: position < 10 && (car.ucIntent || car.player),
      sa: car.stops,
      st: carAhead.stops,
    };
    race.duels.push(duel);
    race.newDuels.push(duel);
    logDecision(
      'strat',
      [car, carAhead],
      `Duelo: ${car.driver.code} para con ${carAhead.driver.code} a ${formatNumber(car.gapAhead)} s delante → cuenta como undercut${car.ucIntent || car.player ? '' : ' (aunque paró por desgaste, no a propósito)'}. Se resolverá cuando ambos hayan parado.`
    );
  });
}

// texto del registro sobre si un accidente saca el Safety Car
function crashSafetyCarText(causesSafetyCar, crashTime, roll) {
  if (causesSafetyCar) return 'Provoca Safety Car (prob. 75 %, dado ' + formatPercent(roll) + ').';
  if (crashTime != null && roll < SAFETY_CAR_FROM_CRASH)
    return 'Ya hay otro incidente que saca el Safety Car.';
  return 'No sale Safety Car (prob. 75 %, dado ' + formatPercent(roll) + ').';
}

/**
 * Tiempo de la vuelta de cada coche (car.lapT) y dónde la acabaría sin adelantamientos (car.newT):
 * ritmo, pinchazo, errores, accidentes, averías y parada.
 * @returns {number|null} momento del primer accidente que saca el Safety Car, o null
 */
function simulateLapTimes(order, lap, isSafetyCar) {
  let crashTime = null;
  order.forEach(car => {
    let time = lapTime(car, lap);
    const paceMode = MODES[car.mode];
    const driver = car.driver;
    const lapStart = car.total;
    if (car.punct) {
      time += rand(9, 15); // vuelta a boxes con la rueda destrozada
      radio(
        car.player
          ? `¡Pinchazo de ${car.driver.code}! Vuelve a boxes con la rueda destrozada.`
          : `Pinchazo de ${car.driver.code}.`,
        car.player ? 'bad' : 'info',
        { at: lapStart + time * 0.45, pause: car.player }
      );
    }
    // de qué depende el riesgo, para el registro
    const riskFactors = `regularidad ${driver.cons}, ritmo ${paceMode.label.toLowerCase()}${race.wetness > 0.05 ? ', pista ' + formatPercent(race.wetness) : ''}${slickCrashRisk(car) > 1 ? ', slicks en mojado ×' + formatNumber(slickCrashRisk(car), 1) : ''}${lap === 1 ? ', 1.ª vuelta ×4' : ''}`;
    if (!isSafetyCar) {
      // error de pilotaje: pierde tiempo
      const errorChance =
        (race.circuit.perLap || 1) *
        0.01 *
        (1 + (90 - driver.cons) / 15) *
        paceMode.risk *
        (1 + race.wetness * 3) *
        Math.sqrt(slickCrashRisk(car));
      if (rnd() < errorChance) {
        const loss = rand(0.8, 3.5);
        time += loss;
        logDecision(
          'inc',
          car,
          `${car.driver.code}: error, pierde ${formatNumber(loss)} s (prob. ${formatProbability(errorChance)} por vuelta: ${riskFactors}).`
        );
        if (car.player)
          radio(`${car.driver.code} se pasa de frenada y pierde ${formatNumber(loss)} s.`, 'warn', {
            at: lapStart + time * 0.5,
          });
      }
      // accidente: abandono (la 1.ª vuelta, ×4)
      const crashChance =
        (race.circuit.perLap || 1) *
        0.0006 *
        (1 + Math.max(0, 90 - driver.cons) / 10) *
        paceMode.risk *
        (1 + race.wetness * 7) *
        slickCrashRisk(car) *
        (lap === 1 ? 4 : 1);
      if (rnd() < crashChance) {
        retireCar(car, lap, 'Accidente');
        const roll = rnd();
        const causesSafetyCar = roll < SAFETY_CAR_FROM_CRASH && crashTime == null;
        if (causesSafetyCar) crashTime = car.dnfAt;
        logDecision(
          'inc',
          car,
          `${car.driver.code}: ACCIDENTE y abandono (prob. ${formatProbability(crashChance)} por vuelta: ${riskFactors}). ${crashSafetyCarText(causesSafetyCar, crashTime, roll)}`
        );
        return;
      }
    }
    // avería: depende de la fiabilidad del coche y del ritmo
    const failureChance =
      (((race.circuit.perLap || 1) * (100 - car.team.rel)) / 100) * 0.004 * paceMode.rel;
    if (rnd() < failureChance) {
      const failure = pick([
        'Motor',
        'Caja de cambios',
        'Hidráulica',
        'Frenos',
        'Electrónica',
        'Sobrecalentamiento',
      ]);
      retireCar(car, lap, failure);
      logDecision(
        'inc',
        car,
        `${car.driver.code}: AVERÍA (${failure.toLowerCase()}) y abandono (prob. ${formatProbability(failureChance)} por vuelta: fiabilidad ${Math.round(car.team.rel)}, ritmo ${paceMode.label.toLowerCase()}).`
      );
      return;
    }
    if (car.pitTyre) {
      car.pitInfo = pitStopTime(car, lapStart, time);
      car.driveT = time;
      time += car.pitInfo.total;
      const pitInfo = car.pitInfo;
      logDecision(
        'pit',
        car,
        `${car.driver.code}: parada de ${formatNumber(pitInfo.stop)} s${pitInfo.slow ? ' (lenta: error de los mecánicos)' : ''}${pitInfo.wait ? ', espera ' + formatNumber(pitInfo.wait) + ' s a que su compañero deje el box' : ''}; pierde ${formatNumber(pitInfo.total)} s en total${isSafetyCar ? ' (con Safety Car el carril cuesta ×0,55)' : ''}. Mecánicos ${Math.round(car.team.crew)}.`
      );
    }
    car.lapT = time;
    car.newT = car.total + time;
  });
  return crashTime;
}

// texto del ritmo para el registro: « [atacar]» si no va a ritmo normal
const paceTag = car =>
  car.mode === 'normal' ? '' : ' [' + MODES[car.mode].label.toLowerCase() + ']';

// texto del registro sobre el límite de la probabilidad de adelantar
function passLimitText(chance) {
  if (chance >= 0.92) return ', limitada al 92 %';
  if (chance <= 0.03) return ', mínimo 3 %';
  return '';
}

/**
 * Adelantamientos: un coche que habría terminado la vuelta por delante de otros tiene que pasarlos uno a uno.
 * Con Safety Car nadie adelanta. Ajusta car.newT de cada coche.
 * @returns {Set<string>} adelantamientos hechos en pista («di>di»)
 */
function resolveOvertakes(liveCars, lap, isSafetyCar) {
  const circuit = race.circuit;
  const overtakes = new Set();
  const alreadyPlaced = [];
  for (const car of liveCars) {
    if (car.pitTyre) continue;
    if (isSafetyCar) {
      // detrás del Safety Car, en fila: al menos 0,4 s detrás del último colocado
      const lastPlaced = alreadyPlaced.reduce(
        (latest, other) => Math.max(latest, other.newT),
        -Infinity
      );
      if (car.newT < lastPlaced + 0.4) car.newT = lastPlaced + 0.4;
    } else {
      // coches que tiene que pasar, del más cercano al más lejano
      const toPass = alreadyPlaced
        .filter(other => other.newT > car.newT)
        .sort((a, b) => b.newT - a.newT);
      let lastPassedTime = Infinity;
      for (const rival of toPass) {
        const timeGained = rival.newT - car.newT;
        const passChance = clamp(
          0.08 +
            (timeGained + 0.1) *
              circuit.pass *
              (lap === 1 ? 1.7 : 1) *
              (race.wetness > 0.3 ? 1.25 : 1),
          0.03,
          0.92
        );
        const roll = rnd();
        const passes = roll < passChance;
        logDecision(
          'pass',
          [car, rival],
          `${car.driver.code}${paceTag(car)} ataca a ${rival.driver.code}${paceTag(rival)}: le habría sacado ${formatNumber(timeGained, 2)} s en la vuelta → prob. ${formatPercent(passChance)} = 0,08 + (${formatNumber(timeGained, 2)} + 0,1) × facilidad ${formatNumber(circuit.pass, 2)}${lap === 1 ? ' × 1,7 (1.ª vuelta)' : ''}${race.wetness > 0.3 ? ' × 1,25 (mojado)' : ''}${passLimitText(passChance)}; dado ${formatPercent(roll)} → ${passes ? 'ADELANTA' : 'se queda detrás'}.`
        );
        // si falla se queda detrás de este coche, pero sigue delante de los que ya había pasado
        if (!passes) {
          car.newT = rival.newT + Math.min(rand(0.15, 0.5), (lastPassedTime - rival.newT) / 2);
          break;
        }
        overtakes.add(car.di + '>' + rival.di);
        lastPassedTime = rival.newT;
      }
      // no puede acabar pegado al coche de delante
      const carAheadTime = alreadyPlaced.reduce(
        (latest, other) => (other.newT <= car.newT && other.newT > latest ? other.newT : latest),
        -Infinity
      );
      if (car.newT < carAheadTime + MIN_GAP_BEHIND) {
        let adjusted = carAheadTime + MIN_GAP_BEHIND + rnd() * 0.1;
        if (adjusted >= lastPassedTime - 0.02)
          adjusted = (Math.max(carAheadTime, car.newT) + lastPassedTime) / 2;
        car.newT = Math.max(car.newT, adjusted);
      }
    }
    alreadyPlaced.push(car);
  }
  return overtakes;
}

// con Safety Car los coches se agrupan: cada vuelta deja solo el 12 % del hueco
function bunchUpBehindSafetyCar(liveCars) {
  const byTime = liveCars.slice().sort((a, b) => a.newT - b.newT);
  for (let i = 1; i < byTime.length; i++) {
    const closest = byTime[i - 1].newT + SC_GAP;
    byTime[i].newT =
      byTime[i].newT > closest ? closest + (byTime[i].newT - closest) * SC_GAP_KEPT : closest;
  }
}

// cierra la vuelta de cada coche: tiempo total, vuelta rápida, desgaste y cambio de neumáticos
function commitLap(liveCars, lap, isSafetyCar) {
  liveCars.forEach(car => {
    const lapRecord = car.lapRecords[lap];
    car.total = car.newT;
    car.last = car.lapT;
    lapRecord.end = car.total;
    if (car.pitTyre) {
      car.pitInfo.slot.lap = lap;
      lapRecord.pit = {
        newTyre: car.pitTyre,
        stopDur: car.pitInfo.stop + car.pitInfo.wait,
        wait: car.pitInfo.wait,
        total: car.pitInfo.total,
        slot: car.pitInfo.slot,
        prevLastPit: car.lastPit,
        replaced: car._replaced || null,
        driveT: Math.min(car.driveT, car.newT - lapRecord.start - car.pitInfo.total * 0.5),
      };
      car._replaced = null;
    }
    // vuelta rápida: solo vueltas limpias (sin parada, Safety Car ni pinchazo) a partir de la 2.ª
    if (!car.pitTyre && !isSafetyCar && !car.punct && lap > 1) {
      if (car.lapT < car.best) car.best = car.lapT;
      if (car.lapT < race.fastest.time) {
        race.fastest = { time: car.lapT, car };
        if (car.player && lap > 3)
          radio(`Vuelta rápida de ${car.driver.code}: ${formatLapTime(car.lapT)}.`, 'good', {
            at: lapRecord.end,
          });
      }
    }
    car.wear += wearRate(car);
    car.age++;
    if (car.pitTyre) {
      car.tyre = car.pitTyre;
      car.wear = 0;
      car.age = 0;
      car.stops++;
      car.radioWarnings = {};
      if (!car.usedTyres.includes(car.pitTyre)) car.usedTyres.push(car.pitTyre);
      car.lastPit = lap;
    }
  });
}

// por qué un coche ha quedado por delante de otro sin adelantarle en pista
function positionChangeReason(car, other, isSafetyCar) {
  if (other.pitInfo && !car.pitInfo)
    return `porque ${other.driver.code} entra en boxes (pierde ${formatNumber(other.pitInfo.total)} s)`;
  if (other.pitInfo && car.pitInfo)
    return `al parar los dos en la misma vuelta: ${car.driver.code} pierde ${formatNumber(car.pitInfo.total)} s y ${other.driver.code} ${formatNumber(other.pitInfo.total)} s`;
  if (other.punct) return `porque ${other.driver.code} pincha`;
  if (isSafetyCar) return 'durante el Safety Car (reagrupamiento)';
  return `por ritmo: ${car.driver.code} hace la vuelta en ${formatNumber(car.lapT, 2)} s y ${other.driver.code} en ${formatNumber(other.lapT, 2)} s`;
}

// cambios de posición que no son un adelantamiento en pista: paradas de otros, Safety Car, etc.
function logPositionChanges(newOrder, oldOrder, startPositions, overtakes, isSafetyCar) {
  const newPositions = new Map(newOrder.map((car, position) => [car, position]));
  newOrder.forEach(car => {
    oldOrder.forEach(other => {
      if (
        car === other ||
        other.dnf ||
        !startPositions.has(car) ||
        startPositions.get(other) >= startPositions.get(car) ||
        newPositions.get(other) < newPositions.get(car) ||
        overtakes.has(car.di + '>' + other.di)
      )
        return;
      logDecision(
        'pass',
        [car, other],
        `Posición: ${car.driver.code} pasa por delante de ${other.driver.code} ${positionChangeReason(car, other, isSafetyCar)}. Ahora P${newPositions.get(car) + 1} y P${newPositions.get(other) + 1}.`
      );
    });
  });
}

// tipo de mensaje según si ha ganado o perdido puestos
function positionKind(position, startPosition) {
  if (position < startPosition) return 'good';
  if (position > startPosition) return 'warn';
  return 'info';
}
// «una posición» / «3 posiciones»
const positionsText = count => (count === 1 ? 'una posición' : count + ' posiciones');

// mensajes de radio sobre tus coches: paradas, posiciones y avisos de neumáticos
function playerCarsRadio(newOrder, startPositions, lap) {
  race.playerCars.forEach(car => {
    if (car.dnf) return;
    const position = newOrder.indexOf(car) + 1;
    const startPosition = startPositions.get(car) + 1;
    const at = car.lapRecords[lap].end;
    // los avisos de neumáticos solo salen si al llegar su momento sigue con las mismas gomas
    const stopsNow = car.stops;
    const tyreNow = car.tyre;
    const sameTyres = () => !car.dnf && car.stops === stopsNow && car.tyre === tyreNow;
    if (car.pitInfo) {
      const pitInfo = car.pitInfo;
      radio(
        `${car.driver.code} para: ${formatNumber(pitInfo.stop)} s${pitWaitText(pitInfo.wait)}${pitInfo.slow ? ' — parada lenta' : ''}. Sale P${position} con ${TYRES[car.tyre].name.toLowerCase()}.`,
        pitInfo.slow ? 'bad' : 'info',
        { at, key: 'pit' + car.di + '_' + lap }
      );
    } else if (lap === 1)
      radio(
        `Salida de ${car.driver.code}: de P${startPosition} a P${position}.`,
        positionKind(position, startPosition),
        { at }
      );
    else if (position < startPosition)
      radio(
        `${car.driver.code} gana ${positionsText(startPosition - position)}: ahora P${position}.`,
        'good',
        { at }
      );
    else if (position > startPosition)
      radio(
        `${car.driver.code} pierde ${positionsText(position - startPosition)}: ahora P${position}.`,
        'warn',
        { at }
      );
    if (car.wear >= 0.8 && !car.radioWarnings.w80) {
      car.radioWarnings.w80 = true;
      radio(
        `${car.driver.code}: neumáticos al 80 %. ${car.plan.length ? 'Parada prevista en la V' + car.plan[0].lap + '.' : 'No hay parada planificada.'}`,
        'warn',
        { at, cond: sameTyres }
      );
    }
    const stopIsComing = car.requestedTyre || (car.plan.length && car.plan[0].lap <= lap + 1);
    if (car.wear >= 1.0 && !car.radioWarnings.w100 && !stopIsComing) {
      car.radioWarnings.w100 = true;
      radio(
        `${car.driver.code}: ¡las gomas están acabadas! Perdemos más de un segundo por vuelta y hay riesgo de pinchazo.`,
        'bad',
        { at, pause: true, cond: sameTyres }
      );
    }
    if (!TYRES[car.tyre].wet && race.wetness > 0.32 && !car.radioWarnings.wet) {
      car.radioWarnings.wet = true;
      radio(
        `${car.driver.code} sigue con ${TYRES[car.tyre].name.toLowerCase()}s en pista mojada: pierde unos ${formatNumber(wetnessPenalty(car.tyre, race.wetness), 0)} s por vuelta y el riesgo de accidente es ${slickCrashRisk(car) > 8 ? 'altísimo' : 'alto'}.`,
        'bad',
        { at, cond: () => sameTyres() && race.wetness > 0.25 }
      );
    }
    if (TYRES[car.tyre].wet && race.wetness < 0.15 && !car.radioWarnings.dry) {
      car.radioWarnings.dry = true;
      radio(
        `${car.driver.code} lleva neumáticos de agua en pista seca: se están destruyendo.`,
        'bad',
        {
          at,
          cond: () => sameTyres() && race.wetness < 0.2,
        }
      );
    }
    if (race.totalLaps - lap === 6 && !usedTwoDryCompounds(car) && !car.plan.length)
      radio(
        `¡Atención! ${car.driver.code} aún no ha usado dos compuestos de seco: sin parada recibirá 20 s de sanción.`,
        'bad',
        { at }
      );
  });
}

// el Safety Car en pista cuenta sus vueltas; si no hay, puede salir por un accidente o un incidente
function updateSafetyCar(lap, newOrder, leaderLapStart, crashTime) {
  const circuit = race.circuit;
  if (race.safetyCar.active) {
    race.safetyCar.left--;
    if (race.safetyCar.left <= 0) {
      logDecision(
        'race',
        null,
        `Safety Car: última vuelta en pista (V${lap}); se retira al final.`
      );
      race.safetyCar.active = false;
      const leaderLapEnd = Math.min(...newOrder.map(car => car.total));
      race.safetyCarWindow.inLap = leaderLapStart;
      race.safetyCarWindow.to = leaderLapEnd - 2;
      radio(
        'SAFETY CAR IN THIS LAP: el Safety Car entra en boxes al final de esta vuelta. Preparad la relanzada.',
        'sc',
        { at: leaderLapStart }
      );
      radio('Bandera verde: relanzada, se puede adelantar.', 'good', { at: leaderLapEnd - 2 });
    }
    return;
  }
  // no sale en las dos últimas vueltas
  if (!(lap < race.totalLaps - 1)) return;
  const incidentChance = circuit.sc * (circuit.perLap || 1) * (1 + race.wetness * 2);
  if (!(crashTime != null || rnd() < incidentChance)) return;
  race.safetyCar = { active: true, left: randInt(1, 3) };
  logDecision(
    'race',
    null,
    `Safety Car: ${crashTime != null ? 'sale por un accidente' : 'sale por un incidente en pista (prob. ' + formatProbability(circuit.sc * (1 + race.wetness * 2)) + ' por vuelta en este circuito' + (race.wetness > 0 ? ', ×' + formatNumber(1 + race.wetness * 2, 2) + ' por el mojado' : '') + ')'}; durará ${race.safetyCar.left} ${race.safetyCar.left === 1 ? 'vuelta' : 'vueltas'} (al azar entre 1 y 3).`
  );
  const leaderLapEnd = Math.min(...newOrder.map(car => car.total));
  // sale unos segundos después del accidente, o en algún punto de la vuelta del líder
  const at =
    crashTime != null
      ? crashTime + rand(3, 8)
      : leaderLapStart + rand(0.25, 0.85) * (leaderLapEnd - leaderLapStart);
  race.safetyCarWindow = { from: at, to: Infinity };
  radio(
    `¡SAFETY CAR! Parar ahora cuesta unos ${formatNumber(circuit.pitLoss * 0.55 + 2.4, 0)} s en vez de ${formatNumber(circuit.pitLoss + 2.4, 0)}.`,
    'sc',
    { at, pause: true }
  );
}

/**
 * Calcula la vuelta siguiente de toda la carrera. Se llama cuando el líder empieza la vuelta;
 * los resultados se guardan en car.lapRecords y la animación los va mostrando.
 */
export function computeLap() {
  const lap = ++race.lap;
  const order = runningCars();
  const startPositions = new Map(order.map((car, position) => [car, position]));
  const leaderLapStart = order[0].total;
  updateWeather(lap);
  const isSafetyCar = race.safetyCar.active;
  prepareLap(order, lap);
  updateAiPace(order, lap, isSafetyCar);
  decidePitStops(order, lap, isSafetyCar);
  race.newDuels = [];
  if (!isSafetyCar && race.wetness < WETNESS_TWO_COMPOUND_RULE) registerUndercuts(order, lap);
  const crashTime = simulateLapTimes(order, lap, isSafetyCar);
  const liveCars = order.filter(car => !car.dnf);
  const overtakes = resolveOvertakes(liveCars, lap, isSafetyCar);
  if (isSafetyCar) bunchUpBehindSafetyCar(liveCars);
  commitLap(liveCars, lap, isSafetyCar);
  const newOrder = runningCars();
  logPositionChanges(newOrder, order, startPositions, overtakes, isSafetyCar);
  duelMessages(lap);
  playerCarsRadio(newOrder, startPositions, lap);
  updateSafetyCar(lap, newOrder, leaderLapStart, crashTime);
}

// bandera a cuadros: sanción de 20 s a quien no haya usado dos compuestos de seco (si no ha llovido)
export function endRace() {
  race.finished = true;
  if (race.maxWetness < WETNESS_TWO_COMPOUND_RULE)
    runningCars().forEach(car => {
      if (!usedTwoDryCompounds(car)) {
        car.total += 20;
        car.pen = 20;
        radio(
          `${car.driver.code} recibe 20 s de sanción por no usar dos compuestos.`,
          car.player ? 'bad' : 'info'
        );
      }
    });
  const winner = runningCars()[0];
  if (winner)
    radio(`¡Bandera a cuadros! Gana ${winner.driver.name} (${winner.team.name}).`, 'good');
  // se cierra en cuanto se conoce el resultado: puntos sumados y partida guardada
  if (!race.replay) settleRace();
}

/* ---------- órdenes desde el muro ---------- */

// orden de equipo: tu coche de delante deja pasar al de detrás (si van seguidos); al que cede le baja la moral
export function applyTeamOrder() {
  const [firstCar, secondCar] = race.playerCars;
  if (firstCar.dnf || secondCar.dnf) return;
  const running = runningCars();
  const firstPosition = running.indexOf(firstCar);
  const secondPosition = running.indexOf(secondCar);
  if (Math.abs(firstPosition - secondPosition) !== 1) return;
  const ahead = firstPosition < secondPosition ? firstCar : secondCar;
  const behind = firstPosition < secondPosition ? secondCar : firstCar;
  const aheadTotal = ahead.total;
  ahead.total = behind.total + 0.35;
  behind.total = aheadTotal;
  if (ahead.lapRecords[race.lap]) ahead.lapRecords[race.lap].end = ahead.total;
  if (behind.lapRecords[race.lap]) behind.lapRecords[race.lap].end = behind.total;
  ahead.driver.morale = clamp(ahead.driver.morale - 5, 40, 100);
  logDecision(
    'strat',
    [ahead, behind],
    `Orden de equipo (tú): ${ahead.driver.code} cede la posición a ${behind.driver.code}; moral de ${ahead.driver.code} −5.`
  );
  radio(
    `Orden de equipo: ${ahead.driver.code} deja pasar a ${behind.driver.code}. A ${ahead.driver.code} no le ha hecho ninguna gracia.`,
    'warn'
  );
  updateRaceUI();
}

// una parada pedida desde el muro sustituye a la siguiente del plan
export function cancelNextPlanned(car) {
  if (!car.plan.length) return null;
  const planned = car.plan.shift();
  radio(
    `${car.driver.code}: parada prevista en la V${planned.lap} cancelada, la sustituye esta parada.${car.plan.length ? ' Sigue prevista la de la V' + car.plan[0].lap + '.' : ''}`,
    'info'
  );
  return planned;
}

// texto de la radio con la espera en el box
const pitWaitText = wait => (wait ? ` (+${formatNumber(wait)} s esperando al compañero)` : '');

/**
 * Vuelve a repartir el box de un equipo por orden de llegada: para primero quien llega antes y el
 * siguiente solo espera lo que se solapan. Hace falta cuando se pide una parada inmediata de un coche
 * que llega antes que un compañero cuya parada ya estaba calculada, o cuando se anula una parada.
 */
export function resolveBoxQueue(teamIndex) {
  const queue = race.boxQueue && race.boxQueue[teamIndex];
  if (!queue) return;
  queue.sort((a, b) => a.arrival - b.arrival);
  for (const slot of queue) {
    const wait = boxWait(queue, slot.arrival, slot);
    const delta = wait - slot.wait;
    if (Math.abs(delta) < 1e-9) continue;
    slot.wait = wait;
    if (slot.lap != null) shiftPitWait(slot, delta);
  }
}

// aplica a una parada ya calculada un cambio en la espera del box: retrasa (o adelanta) esa vuelta y las siguientes
function shiftPitWait(slot, delta) {
  const car = slot.car;
  const pitLap = slot.lap;
  const lapRecord = car.lapRecords[pitLap];
  if (!lapRecord || !lapRecord.pit || lapRecord.pit.slot !== slot) return;
  const pit = lapRecord.pit;
  pit.wait = slot.wait;
  pit.stopDur += delta;
  pit.total += delta;
  lapRecord.end += delta;
  for (let laterLap = pitLap + 1; laterLap <= race.lap; laterLap++) {
    const laterRecord = car.lapRecords[laterLap];
    if (!laterRecord) continue;
    laterRecord.start += delta;
    if (laterRecord.end != null) laterRecord.end += delta;
  }
  car.total += delta;
  // otras paradas del mismo coche más adelante también llegan antes o después al box
  for (const other of race.boxQueue[car.ti])
    if (other.car === car && other.lap != null && other.lap > pitLap) other.arrival += delta;
  if (car.pitInfo && car.pitInfo.slot === slot) {
    car.pitInfo.wait = slot.wait;
    car.pitInfo.total += delta;
  }
  // el aviso de radio de esa parada, con la espera nueva
  const key = 'pit' + car.di + '_' + pitLap;
  race.pendingRadio.forEach(message => {
    if (message.key !== key) return;
    message.at += delta;
    message.text = message.text.replace(
      /^(.*? para: \S+ s)(?: \(\+\S+ s esperando al compañero\))?/,
      (_, head) => head + pitWaitText(slot.wait)
    );
  });
  const teammate = race.boxQueue[car.ti].find(other => other.car !== car && other.lap === pitLap);
  logDecision(
    'pit',
    car,
    slot.wait
      ? `${car.driver.code}: ${teammate ? teammate.car.driver.code + ' llega antes al box y para primero; ' : ''}${car.driver.code} espera ${formatNumber(slot.wait)} s (pierde ${formatNumber(pit.total)} s en total).`
      : `${car.driver.code}: ya no tiene que esperar en el box (pierde ${formatNumber(pit.total)} s en total).`
  );
}

// parada ya calculada (esta vuelta o la siguiente) y si todavía se puede anular
export function pendingPit(car, drawState) {
  const drawnLap = car.drawnLap;
  const lap = race.lap;
  for (const candidateLap of [drawnLap, drawnLap + 1]) {
    const lapRecord = car.lapRecords[candidateLap];
    if (candidateLap > lap || !lapRecord || !lapRecord.pit) continue;
    // ya en el carril o en la entrada: no se puede anular (hasta ese momento, sí)
    const pastPitEntry = drawState.lane || drawState.f == null || drawState.f >= PIT_LANE.fin;
    if (candidateLap === drawnLap && pastPitEntry) return { lap: candidateLap, locked: true };
    return { lap: candidateLap, locked: false };
  }
  return null;
}

// anula una parada ya calculada: el coche sigue en pista con las gomas que llevaba
export function cancelPit(car) {
  if (car.dnf || race.finished || !race.started) return;
  const drawState = carState(car, race.clock);
  const pending = pendingPit(car, drawState);
  if (!pending) return;
  if (pending.locked) {
    // demasiado tarde: se avisa en vez de no hacer nada
    logDecision(
      'pit',
      car,
      `${car.driver.code} (tú): intenta cancelar la parada de la V${pending.lap}, pero ya está en el carril de boxes.`
    );
    radio(`${car.driver.code}: demasiado tarde, ya está en el carril de boxes.`, 'warn');
    race.forceUiUpdate = true;
    return;
  }
  const pitLap = pending.lap;
  const lap = race.lap;
  const lapRecord = car.lapRecords[pitLap];
  const pit = lapRecord.pit;
  const oldTyre = lapRecord.tyre;
  // se quita el tiempo de la parada de esa vuelta
  const pitTime =
    pit.total != null ? pit.total : Math.max(0, lapRecord.end - lapRecord.start - pit.driveT);
  lapRecord.end -= pitTime;
  delete lapRecord.pit;
  car.tyre = oldTyre;
  const wearPerLap = wearRate(car);
  if (pitLap < lap && pit.nextBefore) {
    // parada inmediata pedida con la vuelta siguiente ya calculada con las gomas viejas: se deja como era
    const nextRecord = car.lapRecords[lap];
    nextRecord.start = lapRecord.end;
    nextRecord.end = nextRecord.start + pit.nextBefore.length;
    nextRecord.tyre = pit.nextBefore.tyre;
    nextRecord.age = pit.nextBefore.age;
    nextRecord.wear = pit.nextBefore.wear;
  } else if (pitLap < lap) {
    // la vuelta siguiente ya estaba calculada con gomas nuevas: se recalcula con las viejas
    const nextRecord = car.lapRecords[lap];
    const nextLength = nextRecord.end - nextRecord.start;
    const wearThen = lapRecord.wear + wearPerLap;
    const adjustment =
      -OUT_LAP_WARMUP_LOSS[pit.newTyre] +
      wearPenalty(wearThen) -
      wearPenalty(0) +
      (TYRES[oldTyre].wet ? 0 : TYRES[oldTyre].pace) -
      (TYRES[pit.newTyre].wet ? 0 : TYRES[pit.newTyre].pace);
    nextRecord.start = lapRecord.end;
    nextRecord.end = nextRecord.start + Math.max(30, nextLength + adjustment);
    nextRecord.tyre = oldTyre;
    nextRecord.age = lapRecord.age + 1;
    nextRecord.wear = wearThen;
  }
  car.total = car.lapRecords[lap].end;
  car.age = lapRecord.age + (lap - pitLap) + 1;
  car.wear = lapRecord.wear + wearPerLap * (lap - pitLap + 1);
  car.stops--;
  car.lastPit = pit.prevLastPit != null ? pit.prevLastPit : null;
  car.radioWarnings = {};
  // el box queda libre: el compañero que esperaba a esta parada espera menos (o nada)
  if (pit.slot && race.boxQueue && race.boxQueue[car.ti]) {
    race.boxQueue[car.ti] = race.boxQueue[car.ti].filter(slot => slot !== pit.slot);
    resolveBoxQueue(car.ti);
  }
  // compuestos usados, de nuevo desde el registro
  car.usedTyres = [car.lapRecords[1].tyre];
  for (let pastLap = 1; pastLap <= lap; pastLap++) {
    const pastRecord = car.lapRecords[pastLap];
    if (pastRecord && pastRecord.pit && !car.usedTyres.includes(pastRecord.pit.newTyre))
      car.usedTyres.push(pastRecord.pit.newTyre);
  }
  // se borra el mensaje de radio de esa parada
  race.pendingRadio = race.pendingRadio.filter(
    message => message.key !== 'pit' + car.di + '_' + pitLap
  );
  if (pit.replaced && pit.replaced.lap > lap) {
    car.plan.push(pit.replaced);
    car.plan.sort((a, b) => a.lap - b.lap);
  }
  logDecision(
    'pit',
    car,
    `${car.driver.code} (tú): cancela la parada de la V${pitLap}; sigue con ${tyreNameLower(oldTyre)} (${formatPercent(car.wear)} de desgaste).`
  );
  radio(
    `${car.driver.code}: parada cancelada, seguimos en pista con ${TYRES[oldTyre].name.toLowerCase()}.${pit.replaced && pit.replaced.lap > lap ? ' Recuperamos la parada prevista en la V' + pit.replaced.lap + '.' : ''}`,
    'info'
  );
}

// se puede meter una parada en esta vuelta: ya calculada, sin parada y no es la última
function canInsertPit(car, pitLap) {
  const lapRecord = car.lapRecords[pitLap];
  return (
    !!lapRecord &&
    lapRecord.end != null &&
    !lapRecord.pit &&
    pitLap <= race.lap &&
    pitLap < race.totalLaps
  );
}

/**
 * Mete una parada pedida desde el muro en una vuelta ya calculada (pitLap): alarga esa vuelta, retrasa las
 * siguientes ya calculadas y deja el coche con las gomas nuevas. thisLap = la vuelta que va recorriendo
 * (si no, es la siguiente).
 */
function insertPit(car, pitLap, tyreKey, thisLap) {
  const lap = race.lap;
  const lapRecord = car.lapRecords[pitLap];
  const driveTime = lapRecord.end - lapRecord.start;
  const stop = pitStopTime(car, lapRecord.start, driveTime);
  // la vuelta siguiente, si ya estaba calculada, tal como era: para poder deshacerlo al cancelar
  const nextRecord = car.lapRecords[pitLap + 1];
  const nextBefore =
    pitLap + 1 <= lap && nextRecord && nextRecord.end != null
      ? {
          tyre: nextRecord.tyre,
          age: nextRecord.age,
          wear: nextRecord.wear,
          length: nextRecord.end - nextRecord.start,
        }
      : null;
  lapRecord.end += stop.total;
  lapRecord.pit = {
    newTyre: tyreKey,
    stopDur: stop.stop + stop.wait,
    wait: stop.wait,
    driveT: driveTime,
    total: stop.total,
    slot: stop.slot,
    prevLastPit: car.lastPit,
    nextBefore,
  };
  stop.slot.lap = pitLap;
  // las vueltas ya calculadas después de esta se retrasan; la siguiente, además, con gomas frías
  let delay = stop.total;
  for (let laterLap = pitLap + 1; laterLap <= lap; laterLap++) {
    const laterRecord = car.lapRecords[laterLap];
    if (!laterRecord) continue;
    laterRecord.start += delay;
    if (laterLap === pitLap + 1) {
      laterRecord.tyre = tyreKey;
      laterRecord.age = 0;
      laterRecord.wear = 0;
      laterRecord.end += delay + OUT_LAP_WARMUP_LOSS[tyreKey];
      delay += OUT_LAP_WARMUP_LOSS[tyreKey];
    } else laterRecord.end += delay;
  }
  car.total += delay;
  car.tyre = tyreKey;
  car.age = lap - pitLap;
  car.wear = 0;
  if (lap > pitLap) car.wear = wearRate(car) * (lap - pitLap);
  car.stops++;
  car.radioWarnings = {};
  car.lastPit = pitLap;
  car.requestedTyre = null;
  if (!car.usedTyres.includes(tyreKey)) car.usedTyres.push(tyreKey);
  lapRecord.pit.replaced = cancelNextPlanned(car);
  // si llega al box antes que un compañero que ya tenía la parada pedida, para primero
  // y es el compañero quien espera (solo lo que de verdad se solapan)
  resolveBoxQueue(car.ti);
  const ownWait = lapRecord.pit.wait;
  logDecision(
    'pit',
    car,
    `${car.driver.code} (tú): ${thisLap ? 'parada inmediata pedida antes de la entrada a boxes' : 'parada pedida ya pasada la entrada a boxes, para en la próxima vuelta (V' + pitLap + ')'} → ${tyreNameLower(tyreKey)}; ${formatNumber(stop.stop)} s de parada${ownWait ? ' + ' + formatNumber(ownWait) + ' s de espera' : ''}, pierde ${formatNumber(lapRecord.pit.total)} s.`
  );
  radio(
    thisLap
      ? `Box, box, ${car.driver.code}: entra en boxes en esta vuelta a por ${TYRES[tyreKey].name.toLowerCase()}.`
      : `${car.driver.code} ya ha pasado la entrada de boxes: entra en la próxima vuelta a por ${TYRES[tyreKey].name.toLowerCase()}.`,
    'info'
  );
  radio(
    `${car.driver.code} para: ${formatNumber(stop.stop)} s${pitWaitText(ownWait)}${stop.slow ? ' — parada lenta' : ''}. Vuelve a pista con ${TYRES[tyreKey].name.toLowerCase()}.`,
    stop.slow ? 'bad' : 'info',
    { at: lapRecord.end, key: 'pit' + car.di + '_' + pitLap }
  );
}

/**
 * «Box, box»: el jugador pide parar a un compuesto.
 * - Si ya hay una parada calculada, solo cambia el compuesto.
 * - Si el coche aún no ha pasado la entrada a boxes, para en esta misma vuelta.
 * - Si no, parará en la próxima vuelta: directamente si ya está calculada; si no, al calcularla.
 */
export function boxNow(car, tyreKey) {
  if (car.dnf || race.finished) return;
  const lap = race.lap;
  if (race.started) {
    const drawState = carState(car, race.clock);
    const drawnLap = car.drawnLap;
    const lapRecord = car.lapRecords[drawnLap];
    // ya hay una parada calculada en esta vuelta o en la siguiente: solo cambiamos el compuesto
    const pendingLap = [drawnLap, drawnLap + 1].find(
      candidateLap =>
        candidateLap <= lap &&
        car.lapRecords[candidateLap] &&
        car.lapRecords[candidateLap].pit &&
        !(candidateLap === drawnLap && (drawState.stopped || drawState.boxDone))
    );
    if (pendingLap != null) {
      const pendingRecord = car.lapRecords[pendingLap];
      pendingRecord.pit.newTyre = tyreKey;
      if (car.lapRecords[pendingLap + 1]) car.lapRecords[pendingLap + 1].tyre = tyreKey;
      if (car.lastPit === pendingLap) car.tyre = tyreKey;
      if (!car.usedTyres.includes(tyreKey)) car.usedTyres.push(tyreKey);
      logDecision(
        'pit',
        car,
        `${car.driver.code} (tú): cambia el compuesto de la parada de la V${pendingLap} a ${tyreNameLower(tyreKey)}.`
      );
      radio(
        `${car.driver.code} ya entra en boxes en la V${pendingLap}: cambiamos a ${TYRES[tyreKey].name.toLowerCase()}.`,
        'info'
      );
      return;
    }
    // parada en esta misma vuelta si aún no ha llegado a la entrada de boxes (vaya en la vuelta del líder
    // o una por detrás); también si aún va por la salida del carril tras su parada anterior
    const beforePitEntry =
      (!drawState.lane && drawState.f != null && drawState.f < PIT_LANE.fin - 0.02) ||
      (drawState.lane && drawState.boxDone && lapRecord && !lapRecord.pit);
    if (beforePitEntry && canInsertPit(car, drawnLap)) {
      insertPit(car, drawnLap, tyreKey, true);
      return;
    }
    // ya no llega a la entrada de esta vuelta: si la siguiente ya está calculada (el líder ya ha cruzado
    // la meta), la parada se mete en ella; si no, se pide y computeLap la aplica al calcularla
    if (!beforePitEntry && canInsertPit(car, drawnLap + 1)) {
      insertPit(car, drawnLap + 1, tyreKey, false);
      return;
    }
  }
  car.requestedTyre = tyreKey;
  logDecision(
    'pit',
    car,
    `${car.driver.code} (tú): pide parada a ${tyreNameLower(tyreKey)}, pero ya pasó la entrada de boxes → parará en la próxima vuelta.`
  );
  radio(
    `${car.driver.code} ${race.started ? 'ya ha pasado la entrada de boxes: ' : ''}parará en la próxima vuelta a por ${TYRES[tyreKey].name.toLowerCase()}.`,
    'info'
  );
}

/**
 * Neumáticos que ha llevado un coche: el de salida y uno por parada, con la vuelta en que paró.
 * [{ tyre: 'M' }, { tyre: 'H', lap: 22 }]
 */
export function tyreStints(car) {
  const firstLap = car.lapRecords[1];
  const stints = [{ tyre: firstLap ? firstLap.tyre : car.tyre }];
  for (let lap = 1; lap <= race.totalLaps; lap++) {
    const lapRecord = car.lapRecords[lap];
    if (lapRecord && lapRecord.pit) stints.push({ tyre: lapRecord.pit.newTyre, lap });
  }
  return stints;
}

/* ---------- órdenes del muro: se registran para poder repetir la carrera ---------- */

// siguiente compuesto de la lista (blando → medio → duro → intermedio → lluvia → blando)
export const nextTyre = tyreKey => TYRE_KEYS[(TYRE_KEYS.indexOf(tyreKey) + 1) % TYRE_KEYS.length];

/**
 * Una orden del muro a uno de tus coches (slot 0 o 1) o al equipo. Se apunta con el instante
 * del reloj y la vuelta calculada en el registro de la carrera y después se aplica.
 * k: 'mode' (a.v = ritmo), 'box' (a.v = compuesto), 'unbox', 'plan' (a.op, a.i) o 'swap'.
 */
export function raceCommand(k, a = {}) {
  if (!race || race.replay) return;
  if (race.record) race.record.inputs.push({ t: race.clock, lap: race.lap, k, a });
  applyRaceInput(k, a);
  persistRace();
}

/** Aplica una orden. La usan tanto la carrera en directo como la repetición y retomar. */
export function applyRaceInput(k, a = {}) {
  // dónde está cada coche ahora mismo (como al dibujar): de eso dependen las paradas inmediatas
  race.cars.forEach(car => carState(car, race.clock));
  const car = race.playerCars[a.car];
  if (k === 'mode') car.mode = a.v;
  else if (k === 'unbox') cancelPit(car);
  else if (k === 'box') {
    // pulsar otra vez el mismo compuesto cancela la parada pedida
    if (car.requestedTyre === a.v) {
      car.requestedTyre = null;
      logDecision('pit', car, `${car.driver.code} (tú): cancela la parada pedida.`);
      radio(`${car.driver.code}: cancelamos la parada.`, 'info');
    } else boxNow(car, a.v);
  } else if (k === 'plan') editPlan(car, a.op, a.i);
  else if (k === 'swap') applyTeamOrder();
}

// editar el plan de paradas en carrera: no se puede mover una parada a una vuelta ya empezada
function editPlan(car, operation, stopIndex) {
  const minLap = race.lap + 1;
  if (operation === 'add') {
    // la nueva parada va 8 vueltas después de la última (o de la vuelta actual)
    const lastStopLap = car.plan.length ? car.plan[car.plan.length - 1].lap : race.lap;
    car.plan.push({
      lap: clamp(Math.max(lastStopLap, race.lap) + 8, minLap, race.totalLaps - 1),
      tyre: 'M',
    });
  } else {
    const stop = car.plan[stopIndex];
    if (!stop) return;
    if (operation === 'minus') stop.lap = Math.max(minLap, stop.lap - 1);
    if (operation === 'plus') stop.lap = Math.min(race.totalLaps - 1, stop.lap + 1);
    if (operation === 'cycle') stop.tyre = nextTyre(stop.tyre);
    if (operation === 'del') car.plan.splice(stopIndex, 1);
  }
  car.plan.sort((a, b) => a.lap - b.lap);
}

// instante de la siguiente orden por aplicar (repetición o carrera retomada)
export const nextScheduledInput = () =>
  race.scheduled.length && race.scheduled[0].lap <= race.lap ? race.scheduled[0].t : Infinity;

// aplica las órdenes registradas que ya tocan: las de este instante y vuelta (o antes)
export function applyDueInputs() {
  while (
    race.scheduled.length &&
    race.scheduled[0].t <= race.clock &&
    race.scheduled[0].lap <= race.lap
  ) {
    const input = race.scheduled.shift();
    applyRaceInput(input.k, input.a);
    race.forceUiUpdate = true;
  }
}
