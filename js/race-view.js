import { $, clamp, escapeHtml, formatLapTime, formatNumber } from './util.js';
import { MODES, TYRES, TYRE_KEYS, race } from './state.js';
import { wearRate } from './physics.js';
import {
  SPEEDS,
  classification,
  displayedLap,
  isSafetyCarVisible,
  pendingPit,
  runningCars,
} from './race.js';
import { carState } from './tracks.js';
import { tyreBadge } from './views.js';
/* ---------- interfaz de carrera: torre, tarjetas de tus pilotos, controles y registro ---------- */

// el registro de decisiones solo pinta las más recientes (copiar las copia todas)
const DECISION_LOG_VISIBLE = 300;
// detrás del Safety Car las gomas se gastan a este ritmo (igual que en wearRate)
const SAFETY_CAR_WEAR_FACTOR = 0.3;
// a partir de esta humedad la pista deja de estar seca
const DAMP_TRACK = 0.08;
// dos tiempos de vuelta se consideran iguales si difieren menos que esto
const SAME_LAP_TIME = 1e-6;

function speedButtons() {
  return SPEEDS.map(
    speed =>
      `<button class="btn sm ${speed === race.speed ? 'on' : ''}" ` +
      `data-act="speed" data-v="${speed}">` +
      `${speed}×</button>`
  ).join('');
}

// esqueleto de la pantalla de carrera; refreshUI rellena la torre, los controles y los registros
export function viewRace() {
  const title =
    `<div class="rtitle">` +
    `<div class="eyebrow">${escapeHtml(race.circuit.place)} · ${race.totalLaps} vueltas</div>` +
    `<h2>${escapeHtml(race.circuit.name)}</h2></div>`;
  const chips =
    `<div class="chips">` +
    `<span class="chip" id="wx">Seco</span>` +
    `<span class="chip sc" id="scchip" hidden>Safety Car</span>` +
    `<span class="chip flag" id="flag" hidden>Bandera a cuadros</span></div>`;
  // en la repetición: volver a empezarla o terminarla
  // (el campeonato no va aquí: ya está en la barra de arriba)
  const replayControls = race.replay
    ? `<span class="lbl replay-lbl">Repetición</span>` +
      `<button class="btn sm" data-act="restartreplay">↺ Reiniciar</button>` +
      `<button class="btn sm exit-replay" data-act="endreplay">Finalizar</button>`
    : '';
  const controls =
    `<div class="ctl">${replayControls}` +
    `<button class="btn playbtn primary" id="playbtn" data-act="pause" ` +
    `title="Barra espaciadora" aria-keyshortcuts="Space">▶ Salida</button>`;
  const speeds =
    `<div class="seg speeds" role="group" aria-label="Velocidad" title="Teclas + y ` +
    `− para cambiar la velocidad">` +
    `${speedButtons()}</div></div>`;
  const tower =
    `<div class="panel tower-wrap" style="padding:8px">` +
    `<div class="scroll">` +
    `<table class="tower" id="tower"></table></div>` +
    `<p class="muted" style="font-size:12px;padding:8px 4px 2px">Última vuelta: ` +
    `<span style="color:#c084ff;font-weight:700">morado</span> = vuelta rápida de ` +
    `la carrera, ` +
    `<span class="good">verde</span> = mejor vuelta del piloto. ` +
    `El aro de color del neumático es la vida que le queda.</p></div>`;
  const autoPause =
    `<label class="chk">` +
    `<input type="checkbox" ` +
    `id="autop" ${race && race.autoPause ? 'checked' : ''}> Pausar en ` +
    `momentos clave</label>`;
  return (
    `<section class="race">${title}<div class="rhead" id="rhead">` +
    `<div class="lapc"><span>Vuelta</span>` +
    `<b id="lapn">0${lapTotal()}</b></div>${chips}${controls}${speeds}</div>` +
    `<div class="race-grid">${tower}<div class="race-main" style="min-width:0">` +
    `<div class="panel track-panel">` +
    `<canvas id="rc"></canvas>` +
    `<div id="overlay"></div></div>` +
    `<div class="ctrls" id="ctrls"></div>` +
    `<div class="panel radio-panel">` +
    `<div class="panel-head">` +
    `<h3>Radio del equipo</h3>${autoPause}</div>` +
    `<ol class="log" id="log"></ol></div>` +
    `<div class="panel dlog-panel">` +
    `<div class="panel-head">` +
    `<h3>Registro de decisiones</h3>` +
    `<button class="btn sm" data-act="dcopy">Copiar registro</button></div>` +
    `<p class="muted" style="font-size:12.5px;margin-bottom:10px">Cada decisión ` +
    `de la simulación con sus números: por qué para cada coche, qué neumático ` +
    `elige, undercuts y overcuts, cada intento de adelantamiento con su ` +
    `probabilidad y el dado, incidentes, clima y Safety Car. ` +
    `Se calcula cuando el líder empieza cada vuelta, así que puede ir un poco ` +
    `por delante de lo que ves en pista.</p>` +
    `<div class="row" style="margin-bottom:10px" id="dfil"></div>` +
    `<textarea id="dcopybox" class="dcopy" hidden readonly aria-label="Registro ` +
    `para copiar"></textarea>` +
    `<div class="dlog" id="dlog"></div></div></div></div></section>`
  );
}

// nombre del estado de la pista según la humedad (0 = seca, 1 = encharcada)
export function wetLabel(wetness) {
  if (wetness < DAMP_TRACK) return 'Seco';
  if (wetness < 0.22) return 'Húmedo';
  if (wetness < 0.45) return 'Mojado';
  if (wetness < 0.72) return 'Lluvia';
  return 'Lluvia intensa';
}

/**
 * Orden en pista ahora mismo, del primero al último.
 * Cada entrada es { car, st, prog }: st es el estado del dibujo (carState) y prog las vueltas recorridas.
 * Con la carrera terminada se usa la clasificación final.
 */
export function liveOrder() {
  if (race.done)
    return classification().map(car => ({
      car,
      st: { finished: !car.dnf, parked: car.dnf },
      prog: 0,
    }));
  const order = race.cars.map(car => {
    const st = carState(car, race.clock);
    return { car, st, prog: st.prog };
  });
  order.sort((a, b) => b.prog - a.prog);
  return order;
}

export function lastCompletedLap(car) {
  return Math.min(car.drawnLap - 1, race.totalLaps);
}

// duración de la 1.ª vuelta del coche, o la vuelta base del circuito si aún no la ha terminado
function firstLapDuration(car) {
  const firstLap = car.lapRecords[1];
  if (firstLap && firstLap.end != null) return firstLap.end - firstLap.start;
  return race.circuit.base;
}

/**
 * Diferencia de un coche (entry) con el de delante (ahead), en el formato de la torre: «+1,3» o «+1 V».
 * Al terminar se usa el tiempo total; en carrera, el paso por meta de la última vuelta completada.
 */
export function formatGap(entry, leader, ahead) {
  if (race.done) {
    const averageLap = leader.car.total / race.totalLaps;
    const gapToLeader = entry.car.total - leader.car.total;
    if (gapToLeader > averageLap) return '+' + Math.floor(gapToLeader / averageLap) + ' V';
    return '+' + formatNumber(entry.car.total - ahead.car.total, 1);
  }
  const lapsBehindLeader = leader.prog - entry.prog;
  if (lapsBehindLeader >= 1) return '+' + Math.floor(lapsBehindLeader) + ' V';
  if (!race.started) return '';
  const lap = lastCompletedLap(entry.car);
  // 1.ª vuelta: estimación por posición en pista
  if (lap < 1)
    return (
      '+' + formatNumber(Math.max(0.1, (ahead.prog - entry.prog) * firstLapDuration(entry.car)), 1)
    );
  const aheadLap = ahead.car.lapRecords[lap];
  const ownLap = entry.car.lapRecords[lap];
  const estimate = Math.max(0.1, (ahead.prog - entry.prog) * race.circuit.base);
  const hasBothTimes = aheadLap && aheadLap.end != null && ownLap && ownLap.end != null;
  // si los tiempos no sirven (falta alguno, casi iguales o alguien está en boxes), se estima por posición
  if (!hasBothTimes || ownLap.end - aheadLap.end <= 0.05 || ahead.st.lane || entry.st.lane)
    return '+' + formatNumber(estimate, 1);
  return '+' + formatNumber(ownLap.end - aheadLap.end, 1);
}

/**
 * Neumático que se ve en el coche: { k: compuesto, age: vueltas, wear: desgaste 0–1 }.
 * Cambia en cuanto el coche sale de su box y el desgaste avanza a lo largo de la vuelta.
 */
export function visibleTyre(car, st) {
  const lapRecord = car.lapRecords[car.drawnLap];
  const isStopped = st && (st.parked || st.finished);
  if (!race.started || !lapRecord || car.drawnLap > race.totalLaps || isStopped)
    return { k: car.tyre, age: car.age, wear: car.wear };
  if (lapRecord.pit && st && st.lane && st.boxDone)
    return { k: lapRecord.pit.newTyre, age: 0, wear: 0 };
  // desgaste en directo: se interpola entre el inicio y el final de la vuelta en curso
  let wear = lapRecord.wear;
  if (!lapRecord.pit && lapRecord.end != null && lapRecord.end > lapRecord.start) {
    const wearAtLapEnd = lapEndWear(car, lapRecord);
    const lapFraction = clamp(
      (race.clock - lapRecord.start) / (lapRecord.end - lapRecord.start),
      0,
      1
    );
    wear = lapRecord.wear + (wearAtLapEnd - lapRecord.wear) * lapFraction;
  }
  return { k: lapRecord.tyre, age: lapRecord.age, wear };
}

// desgaste al acabar la vuelta en curso: el del inicio de la siguiente o, si aún no existe, el actual del coche
function lapEndWear(car, lapRecord) {
  const nextLap = car.lapRecords[car.drawnLap + 1];
  if (nextLap && nextLap.wear != null) return nextLap.wear;
  if (car.drawnLap === race.lap) return car.wear;
  return lapRecord.wear;
}

function playButtonLabel() {
  if (!race.started) return '▶ Salida';
  if (race.finished) return race.replay ? 'Salir de la repetición' : 'Ver resultados';
  if (race.paused) return '▶ Seguir';
  return '❚❚ Pausa';
}

// «/35» del contador de vueltas: solo la vuelta actual va en negrita
const lapTotal = () => `<span class="lap-total">/${race.totalLaps}</span>`;

// cabecera: vuelta, clima, Safety Car, bandera, botón de pausa y velocidad
export function updateRaceHeader() {
  const lapCounter = $('#lapn');
  if (!lapCounter) return;
  lapCounter.innerHTML = `${displayedLap()}${lapTotal()}`;
  const weatherChip = $('#wx');
  const isWet = race.wetness >= DAMP_TRACK;
  weatherChip.textContent =
    wetLabel(race.wetness) + (isWet ? ' · ' + Math.round(race.wetness * 100) + ' %' : '');
  weatherChip.classList.toggle('wet', isWet);
  const safetyCarChip = $('#scchip');
  safetyCarChip.hidden = !isSafetyCarVisible() || race.finished;
  const isSafetyCarEnding = race.clock >= race.safetyCarWindow.inLap;
  safetyCarChip.classList.toggle('ending', isSafetyCarEnding);
  safetyCarChip.textContent = isSafetyCarEnding ? 'SC in this lap' : 'Safety Car';
  $('#flag').hidden = !race.finished;
  const playButton = $('#playbtn');
  playButton.textContent = playButtonLabel();
  playButton.classList.toggle('primary', !race.started || race.paused || race.finished);
  document
    .querySelectorAll('[data-act=speed]')
    .forEach(button => button.classList.toggle('on', Number(button.dataset.v) === race.speed));
}

// mejor vuelta visible de cada coche (sin vueltas de parada ni de salida de boxes) y la mejor de todas
export function lapBests() {
  const bests = new Map();
  let bestAll = Infinity;
  if (race.started)
    race.cars.forEach(car => {
      let best = Infinity;
      const lastLap = lastCompletedLap(car);
      for (let lap = 2; lap <= lastLap; lap++) {
        const lapRecord = car.lapRecords[lap];
        const previousLap = car.lapRecords[lap - 1];
        if (
          !lapRecord ||
          lapRecord.end == null ||
          lapRecord.pit ||
          (previousLap && previousLap.pit)
        )
          continue;
        best = Math.min(best, lapRecord.end - lapRecord.start);
      }
      if (best < Infinity) {
        bests.set(car, best);
        bestAll = Math.min(bestAll, best);
      }
    });
  return { bests, bestAll };
}

// última vuelta completada y su color: 'fl' morado (la más rápida), 'pb' verde (mejor personal), '' gris
export function lastLapInfo(car, lapBestTimes) {
  const lap = race.started ? lastCompletedLap(car) : 0;
  const lapRecord = lap >= 1 ? car.lapRecords[lap] : null;
  const lt = lapRecord && lapRecord.end != null ? lapRecord.end - lapRecord.start : null;
  let cls = '';
  if (lt != null && !lapRecord.pit) {
    if (Math.abs(lt - lapBestTimes.bestAll) < SAME_LAP_TIME) cls = 'fl';
    else if (Math.abs(lt - (lapBestTimes.bests.get(car) || 0)) < SAME_LAP_TIME) cls = 'pb';
  }
  return { lt, cls };
}

// puestos ganados (▲) o perdidos (▼) respecto a la parrilla; nada si sigue igual
function positionsGainedHtml(gained) {
  if (gained > 0) return `<span class="up">▲${gained}</span>`;
  if (gained < 0) return `<span class="dn">▼${-gained}</span>`;
  return '';
}

// columna de diferencia de la torre: BOX, OUT, Líder, Meta o el tiempo
function towerGap(entry, position, live, isOut) {
  const st = entry.st || {};
  if (st.lane && !isOut) return '<span class="pit">BOX</span>';
  if (isOut) return '<span class="muted">OUT</span>';
  if (!race.started) return '';
  if (position === 0) return race.finished ? '<span class="good">Meta</span>' : 'Líder';
  return formatGap(entry, live[0], live[position - 1]);
}

function towerRow(entry, position, live, lapBestTimes) {
  const car = entry.car;
  const st = entry.st || {};
  const isOut = car.dnf && (race.done || st.parked);
  const tyre = visibleTyre(car, st);
  const { lt, cls: lapTimeClass } = lastLapInfo(car, lapBestTimes);
  const movement = race.started && !isOut ? positionsGainedHtml(car.grid - position) : '';
  const lapTime = lt == null || isOut ? '' : formatLapTime(lt);
  return (
    `<tr class="${car.player ? 'me' : ''} ${isOut ? 'dnf' : ''}">` +
    `<td class="p">${position + 1}</td>` +
    `<td class="sw" style="--tc:${car.team.color}"></td>` +
    `<td class="cd">${car.driver.code}</td>` +
    `<td class="st">${movement}</td>` +
    `<td class="gp">${towerGap(entry, position, live, isOut)}</td>` +
    `<td class="lt ${lapTimeClass}">${lapTime}</td>` +
    `<td>${tyreBadge(tyre.k, false, 1 - tyre.wear)}</td>` +
    `<td class="ag">${tyre.age}</td></tr>`
  );
}

// torre de tiempos: posición, puestos ganados, diferencia, última vuelta y neumático
export function renderTower(live) {
  const lapBestTimes = lapBests();
  const rows = live
    .map((entry, position) => towerRow(entry, position, live, lapBestTimes))
    .join('');
  $('#tower').innerHTML = `<tbody>${rows}</tbody>`;
}

/**
 * Huella de todo lo que pintan las tarjetas de tus pilotos.
 * Las tarjetas solo se vuelven a pintar cuando cambia, para no perder el foco de los botones en cada fotograma.
 */
export function controlsKey(live) {
  const carKeys = race.playerCars.map(car => {
    const position = live.findIndex(entry => entry.car === car);
    const st = (live[position] && live[position].st) || {};
    const lapRecord = car.lapRecords[car.drawnLap];
    return [
      position,
      car.drawnLap,
      car.dnf && (st.parked || race.done),
      car.requestedTyre,
      car.mode,
      JSON.stringify(car.plan),
      st.lane ? 1 : 0,
      st.boxDone ? 1 : 0,
      st.stopped ? 1 : 0,
      lapRecord && lapRecord.pit ? 1 : 0,
      JSON.stringify(race.started && !car.dnf ? pendingPit(car, st) : null),
    ].join(',');
  });
  const lapBestTimes = lapBests();
  const lapColors = race.playerCars.map(car => lastLapInfo(car, lapBestTimes).cls).join(',');
  return (
    carKeys.join('|') + '|' + race.finished + '|' + race.started + '|' + race.done + '|' + lapColors
  );
}

/**
 * Orden de equipo posible: tus dos coches van seguidos en pista y en carrera.
 * Devuelve { ahead, behind } o null.
 */
export function teamOrderCars(live) {
  const [firstCar, secondCar] = race.playerCars;
  const firstPosition = live.findIndex(entry => entry.car === firstCar);
  const secondPosition = live.findIndex(entry => entry.car === secondCar);
  const areTogether = Math.abs(firstPosition - secondPosition) === 1;
  const canOrder = race.started && !race.finished && !race.replay;
  if (firstCar.dnf || secondCar.dnf || !areTogether || !canOrder) return null;
  const ahead = firstPosition < secondPosition ? firstCar : secondCar;
  return { ahead, behind: ahead === firstCar ? secondCar : firstCar };
}

// tarjetas de tus dos pilotos; la orden de equipo va en la del que va delante
export function renderCtrls(live) {
  const teamOrder = teamOrderCars(live);
  $('#ctrls').innerHTML = race.playerCars
    .map((car, slot) => driverCard(car, slot, live, teamOrder))
    .join('');
}

// en la tarjeta del coche de delante, si su compañero va justo detrás: dejarle pasar
// (a la derecha de «+ Añadir parada»)
function teamOrderButton(car, teamOrder) {
  if (!teamOrder || teamOrder.ahead !== car) return '';
  const behind = teamOrder.behind.driver.code;
  return (
    `<button class="btn sm team-order" data-act="swap" ` +
    `title="Orden de equipo: ${behind} va justo detrás">Dejar pasar a ${behind}</button>`
  );
}

// panel encima del circuito: parrilla antes de la salida y podio al terminar
export function renderOverlay() {
  let overlay = '';
  if (!race.started) {
    const lights = '<i class="lit"></i>'.repeat(5);
    overlay =
      `<div class="overlay"><div class="box">` +
      `<div class="lights" aria-hidden="true">${lights}</div>` +
      `<h2>${race.replay ? 'Repetición: coches en parrilla' : 'Coches en parrilla'}</h2>` +
      `<p class="muted">A velocidad 1× cada vuelta dura lo mismo que en la realidad. ` +
      `Usa 4×, 16× o 60× para acelerar.</p>` +
      `<button class="btn primary big" data-act="go">Salida</button></div></div>`;
  } else if (race.done) {
    const podium = runningCars()
      .slice(0, 3)
      .map(
        (car, position) =>
          `<div style="--tc:${car.team.color}">` +
          `<span class="lbl">P${position + 1}</span>` +
          `<b>${car.driver.code}</b>` +
          `<span class="muted" style="font-size:12px">${car.team.short}</span></div>`
      )
      .join('');
    overlay =
      `<div class="overlay"><div class="box">` +
      `<div class="eyebrow">Bandera a cuadros</div>` +
      `<div class="podium">${podium}</div>` +
      `<button class="btn big ${race.replay ? 'exit-replay' : 'primary'}" data-act="results">` +
      `${race.replay ? 'Salir de la repetición' : 'Ver resultados'}</button></div></div>`;
  }
  $('#overlay').innerHTML = overlay;
}

// se llama en cada fotograma: pinta lo que cambia y deja quieto lo demás
export function refreshUI() {
  if (!race || !$('#rhead')) return;
  const live = liveOrder();
  updateRaceHeader();
  renderTower(live);
  const key = controlsKey(live);
  if (key !== race.controlsRenderKey) {
    race.controlsRenderKey = key;
    renderCtrls(live);
  }
  if (race.decisionLogDirty) {
    race.decisionLogDirty = false;
    renderDecisionLog();
  }
  if (race.logDirty) {
    race.logDirty = false;
    $('#log').innerHTML = race.log
      .map(
        message =>
          `<li class="${message.kind}">` +
          `<span class="lv">V${message.lap}</span>` +
          `<span>${escapeHtml(message.text)}</span></li>`
      )
      .join('');
  }
  const overlayKey = (race.started ? 1 : 0) + '|' + (race.done ? 1 : 0);
  if (overlayKey !== race.overlayRenderKey) {
    race.overlayRenderKey = overlayKey;
    renderOverlay();
  }
}

export const DECISION_CATEGORIES = {
  pit: 'Paradas',
  strat: 'Estrategia',
  pass: 'Adelantamientos',
  inc: 'Incidentes',
  race: 'Carrera y clima',
};

// filtro por piloto: 'all', 'mine' o el índice de un piloto (como texto)
function matchesDriverFilter(entry, filter) {
  if (filter === 'all') return true;
  if (filter === 'mine') return entry.me;
  return (entry.who || []).includes(Number(filter));
}

// decisiones que pasan los filtros de categoría y de piloto
export function decisionLogRows() {
  return race.decisionLog.filter(
    entry =>
      race.decisionCategoryFilter[entry.cat] &&
      matchesDriverFilter(entry, race.decisionDriverFilter)
  );
}

function categoryButton(category) {
  const count = race.decisionLog.filter(entry => entry.cat === category).length;
  return (
    `<button ` +
    `class="btn sm ${race.decisionCategoryFilter[category] ? 'on' : ''}" ` +
    `data-act="dcat" data-v="${category}">` +
    `${DECISION_CATEGORIES[category]} <span class="mono">${count}</span></button>`
  );
}

function driverFilterButtons() {
  const options = [
    ['all', 'Todos'],
    ['mine', 'Mis pilotos'],
    ...race.playerCars.map(car => [String(car.di), car.driver.code]),
  ];
  const buttons = options
    .map(
      ([value, label]) =>
        `<button ` +
        `class="btn sm ${String(race.decisionDriverFilter) === value ? 'on' : ''}" ` +
        `data-act="dwho" data-v="${value}">` +
        `${label}</button>`
    )
    .join('');
  return (
    `<span class="seg" role="group" aria-label="Filtrar por piloto" style="margin-left:auto">` +
    `${buttons}</span>`
  );
}

function decisionRow(entry) {
  return (
    `<div class="dl ${entry.cat}${entry.me ? ' me' : ''}">` +
    `<span class="lv">V${entry.n}</span>` +
    `<span class="dc">${DECISION_CATEGORIES[entry.cat]}</span>` +
    `<span class="tx">${escapeHtml(entry.txt)}</span></div>`
  );
}

// registro de decisiones: filtros arriba y las más recientes primero
export function renderDecisionLog() {
  const filters = $('#dfil');
  const box = $('#dlog');
  if (!filters || !box) return;
  filters.innerHTML =
    Object.keys(DECISION_CATEGORIES).map(categoryButton).join('') + driverFilterButtons();
  const rows = decisionLogRows();
  const shown = rows.slice(-DECISION_LOG_VISIBLE).reverse();
  if (!shown.length) {
    box.innerHTML =
      '<p class="muted" style="font-size:13px">Todavía no hay decisiones con estos filtros.</p>';
    return;
  }
  const truncatedNote =
    rows.length > DECISION_LOG_VISIBLE
      ? `<p class="muted" style="font-size:12px;padding:6px">Se muestran las ` +
        `${DECISION_LOG_VISIBLE} más recientes de ${rows.length}. ` +
        `«Copiar registro» copia todas.</p>`
      : '';
  box.innerHTML = shown.map(decisionRow).join('') + truncatedNote;
}

// fuerza a repintar toda la interfaz de carrera
export function updateRaceUI() {
  if (!race) return;
  race.controlsRenderKey = '';
  race.overlayRenderKey = '';
  race.logDirty = true;
  refreshUI();
}

/* ---------- tarjeta de cada uno de tus pilotos ---------- */

function wearClass(wearPercent) {
  if (wearPercent < 60) return 'good';
  if (wearPercent < 85) return 'warn';
  return 'bad';
}

// hasta qué vuelta aguantan las gomas al ritmo elegido (sin contar el Safety Car)
function tyreLifeText(car, tyre) {
  const safetyCarCorrection = race.safetyCar.active ? SAFETY_CAR_WEAR_FACTOR : 1;
  const rate = wearRate({ tyre: tyre.k, mode: car.mode, driver: car.driver }) / safetyCarCorrection;
  const lapsLeft = Math.max(0, (1 - tyre.wear) / rate);
  const currentLap = Math.min(car.drawnLap, race.totalLaps);
  const untilLap = Math.floor(currentLap - 1 + lapsLeft);
  if (untilLap >= race.totalLaps) return 'llega a meta';
  if (untilLap < currentLap) return 'al límite';
  return 'aguanta hasta la V' + untilLap;
}

// una parada del plan: vuelta, neumático y botones para moverla, cambiar el compuesto o quitarla
function plannedStopRow(stop, stopIndex, slot, isLocked) {
  const disabled = isLocked ? 'disabled' : '';
  const data = `data-car="${slot}" data-i="${stopIndex}"`;
  return (
    `<div class="stop">` +
    `<span class="lapv">V${stop.lap}</span>→ ${tyreBadge(stop.tyre)}` +
    `<button class="btn sm" data-act="plan" data-op="minus" ${data} ` +
    `aria-label="Una vuelta antes" ${disabled}>−1</button>` +
    `<button class="btn sm" data-act="plan" data-op="plus" ${data} ` +
    `aria-label="Una vuelta después" ${disabled}>+1</button>` +
    `<button class="btn sm" data-act="plan" data-op="cycle" ${data} ` +
    `${disabled}>Compuesto</button>` +
    `<button class="btn sm" data-act="plan" data-op="del" ${data} ` +
    `${disabled}>Quitar</button></div>`
  );
}

// dónde está la parada pendiente: en el box, en el carril, esta vuelta o la próxima
function pendingPitText(pending, car, st) {
  if (st.stopped) return 'Parado en el box';
  if (st.lane && pending.lap === car.drawnLap) return 'En el carril de boxes';
  if (pending.lap === car.drawnLap) return 'Entra en boxes esta vuelta';
  return 'Entra en boxes la próxima vuelta';
}

// zona de boxes de la tarjeta: parada en curso, parada pedida o botones para pedirla
function boxControls(car, slot, st) {
  if (race.finished || race.replay) return '';
  const pending = race.started && !car.dnf ? pendingPit(car, st) : null;
  if (pending && car.drawnLap <= race.totalLaps && !(st.lane && st.boxDone)) {
    const cancel = pending.locked
      ? ''
      : `<button class="btn sm" data-act="unbox" data-car="${slot}">Cancelar</button>`;
    return (
      `<div class="boxed">` +
      `<span>${pendingPitText(pending, car, st)}` +
      ` · ${TYRES[car.lapRecords[pending.lap].pit.newTyre].name}</span>${cancel}</div>`
    );
  }
  if (car.requestedTyre)
    return (
      `<div class="boxed">` +
      `<span>Box en la próxima vuelta · ${TYRES[car.requestedTyre].name}</span>` +
      `<button class="btn sm" data-act="box" data-car="${slot}" ` +
      `data-v="${car.requestedTyre}">Cancelar</button></div>`
    );
  const tyreButtons = TYRE_KEYS.map(
    tyreKey =>
      `<button class="btn sm" data-act="box" data-car="${slot}" ` +
      `data-v="${tyreKey}" title="${TYRES[tyreKey].name}">` +
      `${tyreBadge(tyreKey)}</button>`
  ).join('');
  return (
    `<div>` +
    `<div class="lbl" style="margin-bottom:5px">Parar en boxes</div>` +
    `<div class="seg">${tyreButtons}</div></div>`
  );
}

// tiempo de la última vuelta o, si aún no hay, el puesto de salida
function lastLapLabel(car) {
  const info = lastLapInfo(car, lapBests());
  if (info.lt == null)
    return `<span class="muted" style="font-size:13px">Sale P${car.grid + 1}</span>`;
  return (
    `<span class="muted" style="font-size:13px">Última: ` +
    `<span class="lapt ${info.cls}">${formatLapTime(info.lt)}</span></span>`
  );
}

function modeButtons(car, slot, isLocked) {
  return Object.keys(MODES)
    .map(
      mode =>
        `<button class="btn sm ${car.mode === mode ? 'on' : ''}" ` +
        `data-act="mode" data-car="${slot}" data-v="${mode}" ${isLocked ? 'disabled' : ''}>` +
        `${MODES[mode].label}</button>`
    )
    .join('');
}

// tarjeta de uno de tus pilotos (slot 0 o 1): posición, diferencias, neumático, ritmo, plan de paradas y boxes
export function driverCard(car, slot, live, teamOrder = null) {
  const driver = car.driver;
  const index = live.findIndex(entry => entry.car === car);
  const entry = live[index];
  const st = entry.st || {};
  if (car.dnf && (st.parked || race.done))
    return (
      `<div class="panel dcard" style="--tc:${car.team.color}">` +
      `<div class="dc-top"><span class="pos">—</span>` +
      `<span class="code">${driver.code}</span>` +
      `<span class="muted">${escapeHtml(driver.name)}</span></div>` +
      `<p class="bad">Retirado en la vuelta ${car.retiredLap}` +
      `: ${escapeHtml(car.retireReason.toLowerCase())}.</p></div>`
    );
  const ahead = live[index - 1];
  const behind = live[index + 1];
  const gapAhead = ahead ? formatGap(entry, live[0], ahead).replace('+', '') : '';
  const isBehindParked = behind && behind.car.dnf && behind.st && behind.st.parked;
  const gapBehind =
    behind && !isBehindParked ? formatGap(behind, live[0], entry).replace('+', '') : '';
  const gaps =
    `${ahead ? '↑ ' + (gapAhead || '—') : 'Líder'}` +
    `<br>${behind ? '↓ ' + (gapBehind || '—') : '—'}`;
  const tyre = visibleTyre(car, st);
  const wearPercent = Math.round(tyre.wear * 100);
  const isLocked = race.finished || race.replay;
  const plan = car.plan
    .map((stop, stopIndex) => plannedStopRow(stop, stopIndex, slot, isLocked))
    .join('');
  const tyreInfo =
    `<div class="row" style="justify-content:space-between;font-size:12.5px">` +
    `<span>${TYRES[tyre.k].name} · ${tyre.age} v.</span>` +
    `<span class="mono" title="Estimación con el ritmo elegido">${wearPercent}` +
    ` % · ${tyreLifeText(car, tyre)}</span></div>`;
  const wearMeter =
    `<div class="meter ${wearClass(wearPercent)}">` +
    `<i style="width:${clamp(wearPercent, 0, 100)}%"></i></div>`;
  const addStopButton =
    car.plan.length < 3 && !isLocked
      ? `<button class="btn sm" data-act="plan" data-op="add" ` +
        `data-car="${slot}">+ Añadir parada</button>`
      : '';
  const swapButton = teamOrderButton(car, teamOrder);
  // «+ Añadir parada» a la izquierda y, si toca, «Dejar pasar a…» a la derecha
  const addStop =
    addStopButton || swapButton
      ? `<div class="row plan-actions">${addStopButton || '<span></span>'}${swapButton}</div>`
      : '';
  return (
    `<div class="panel dcard" style="--tc:${car.team.color}">` +
    `<div class="dc-top">` +
    `<span class="pos">P${index + 1}</span>` +
    `<span class="code">${driver.code}</span>${lastLapLabel(car)}` +
    `<span class="gaps">${gaps}</span></div>` +
    `<div class="dc-ty">${tyreBadge(tyre.k, true, 1 - tyre.wear)}` +
    `<div style="flex:1;display:grid;gap:4px">${tyreInfo}${wearMeter}</div></div>` +
    `<div>` +
    `<div class="lbl" style="margin-bottom:5px">Ritmo</div>` +
    `<div class="seg">${modeButtons(car, slot, isLocked)}</div></div>` +
    `<div>` +
    `<div class="lbl" style="margin-bottom:5px">Paradas planificadas</div>` +
    `<div class="stack" style="gap:6px">` +
    `${plan || '<span class="muted" style="font-size:13px">Sin paradas previstas.</span>'}` +
    `${addStop}</div></div>${boxControls(car, slot, st)}</div>`
  );
}
