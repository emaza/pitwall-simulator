import { escapeHtml, formatLapTime, formatMoney, formatNumber } from './util.js';
import { CIRCUITS } from './calendar.js';
import { AREAS, RISKS, TYRES, TYRE_KEYS, formatDate, game, teamDrivers } from './state.js';
import { ensureWeekendSetup, trackTempWearFactor, tyreLifeEstimate } from './game.js';
import {
  buildStrategies,
  planTimeLoss,
  samePlan,
  strategyLabel,
  tyreSequenceHtml,
} from './strategy.js';
import { circuitTraits, tyreBadge } from './views.js';
import { wetLabel } from './race-view.js';
/* ---------- fin de semana: libres, clasificación y estrategia ---------- */

const WEEKEND_STEPS = ['Libres', 'Clasificación', 'Estrategia', 'Carrera'];

// pasos del fin de semana, con el actual marcado y los anteriores como hechos
export function weekendSteps(current) {
  const currentIndex = WEEKEND_STEPS.indexOf(current);
  const stepClass = index => {
    if (index === currentIndex) return 'on';
    if (index < currentIndex) return 'done';
    return '';
  };
  const steps = WEEKEND_STEPS.map(
    (step, index) => `<span class="${stepClass(index)}">${step}</span>`
  ).join('');
  return `<div class="steps">${steps}</div>`;
}

// los dos pilotos del jugador
const myDrivers = () => teamDrivers(game.player).map(driverIndex => game.drivers[driverIndex]);

/* ---------- libres ---------- */

// aviso de las mejoras que han llegado al coche para este fin de semana
function arrivedPartsNotice(weekend) {
  if (!weekend.arrived.length) return '';
  const parts = weekend.arrived
    .map(
      part =>
        `${AREAS[part.area]} <b>+${formatNumber(part.gain)}` +
        `</b>` +
        `${part.kind === 'major' && part.gain < 1.2 ? ' (el paquete no ha dado lo esperado)' : ''}`
    )
    .join(' · ');
  return `<div class="notice">Piezas nuevas en el coche: ${parts}</div>`;
}

// precisión de la estimación de vida de los neumáticos tras 0, 1, 2 o 3 tandas
const ESTIMATE_QUALITY = [
  'Estimación muy imprecisa: sin datos de pista.',
  'Primeros datos, todavía con margen de error.',
  'Datos bastante fiables.',
  'Datos muy fiables.',
];

// vida estimada de cada compuesto de seco
function tyreLifeEstimates(weekend) {
  const estimates = ['S', 'M', 'H']
    .map(
      tyreKey =>
        `<span class="row" style="gap:6px">${tyreBadge(tyreKey)}<b ` +
        `class="mono">~${Math.round(tyreLifeEstimate(tyreKey))} v.</b></span>`
    )
    .join('');
  return (
    `<div class="row" style="gap:18px">${estimates}<span ` +
    `class="muted" style="font-size:12.5px">` +
    `${ESTIMATE_QUALITY[weekend.runs.length]}</span></div>`
  );
}

// control de carga aerodinámica de un piloto
function setupSlider(weekend, driver, slot) {
  const header =
    `<div class="row" style="justify-content:space-between;align-items:baseline">` +
    `<span class="lbl">${driver.code} · ${escapeHtml(driver.name)}</span>` +
    `<span class="setv" id="setv${slot}">` +
    `${ensureWeekendSetup(weekend).setupD[slot]}</span></div>`;
  return (
    `<div class="slider">\n       ${header}\n` +
    `       <input type="range" id="setup${slot}" min="1" max="10" step="1" ` +
    `value="${weekend.setupD[slot]}" aria-label="Carga aerodinámica ` +
    `de ${escapeHtml(driver.name)}">\n` +
    `       <div class="ends">` +
    `<span>Poca carga · más punta</span>` +
    `<span>Mucha carga · más paso por curva</span></div>\n` +
    `     </div>`
  );
}

// una tanda de libres: carga, tiempo y lo que dice cada piloto
function practiceRunReport(run, runIndex, drivers) {
  const comments = drivers
    .map(
      (driver, slot) =>
        `<p class="quote">` +
        `<b>${driver.code}</b> <span class="mono ` +
        `muted" ` +
        `style="font-style:normal;font-size:12px">carga ` +
        `${run.setups ? run.setups[slot] : run.setup} · ` +
        `${formatLapTime(run.times[slot])}</span>` +
        `<br>«${escapeHtml(run.fb[slot])}»</p>`
    )
    .join('');
  return (
    `<div class="run">` +
    `<div class="row" style="justify-content:space-between">` +
    `<span class="lbl">Tanda ${runIndex + 1}</span></div>\n` +
    `       ${comments}</div>`
  );
}

export function viewPractice() {
  const weekend = game.weekend;
  const circuit = CIRCUITS[weekend.ci];
  const runsLeft = 3 - weekend.runs.length;
  const drivers = myDrivers();
  const runButtons =
    `<div class="row">` +
    `<button class="btn primary" ` +
    `data-act="run" ${runsLeft <= 0 ? 'disabled' : ''}>Salir a pista · ${runsLeft}` +
    ` ${runsLeft === 1 ? 'tanda' : 'tandas'}</button>` +
    `<button class="btn" data-act="toquali">Ir a la clasificación</button></div>`;
  // las tandas, de la más reciente a la primera
  const runReports = weekend.runs.length
    ? weekend.runs
        .map((run, runIndex) => practiceRunReport(run, runIndex, drivers))
        .reverse()
        .join('')
    : `<p class="muted">Ajusta la carga y sal a pista. ` +
      `Tus pilotos te dirán si sobra o falta. ` +
      `Un reglaje fuera de punto cuesta décimas en cada vuelta del fin de semana.</p>`;
  return (
    `${weekendSteps('Libres')}\n  <div class="wk">\n` +
    `   <section class="panel stack">\n     <div>` +
    `<div class="eyebrow">${circuit.place}, ` +
    `${escapeHtml(circuit.country)}` +
    `${circuit.date ? ' · ' + formatDate(circuit.date) : ''} · Libres</div>` +
    `<h2>${circuit.name}</h2></div>\n` +
    `     ${arrivedPartsNotice(weekend)}\n` +
    `     <canvas class="trk" data-c="${weekend.ci}"></canvas>\n` +
    `     ${circuitTraits(circuit)}\n     <div>` +
    `<h3 style="margin-bottom:8px">Vida estimada de los neumáticos</h3>\n` +
    `      ${tyreLifeEstimates(weekend)}</div>\n` +
    `   </section>\n   <section class="panel stack">\n` +
    `     <h3>Reglaje de carga aerodinámica</h3>\n` +
    `     <p class="muted" style="font-size:13px">Cada piloto tiene su estilo: ` +
    `a unos les gusta más carga que a otros. ` +
    `Ajusta el coche de cada uno por separado.</p>\n` +
    `     ${drivers.map((driver, slot) => setupSlider(weekend, driver, slot)).join('')}\n` +
    `     ${runButtons}\n     ${runReports}\n` +
    `   </section>\n  </div>`
  );
}

/* ---------- clasificación ---------- */

// parrilla de salida con los tiempos de la clasificación
function qualiTable(weekend) {
  const poleTime = weekend.quali[0].t;
  const row = (qualiEntry, position) => {
    const team = game.teams[qualiEntry.ti];
    const error = qualiEntry.err ? ' <span class="bad" style="font-size:12px">· error</span>' : '';
    const gap = position ? '+' + formatNumber(qualiEntry.t - poleTime, 3) : '';
    return (
      `<tr class="${qualiEntry.ti === game.player ? 'me' : ''}">` +
      `<td class="n">${position + 1}</td>` +
      `<td class="sw" style="--tc:${team.color}"></td>` +
      `<td>${escapeHtml(game.drivers[qualiEntry.di].name)}${error}</td>` +
      `<td class="muted">${team.short}</td>` +
      `<td class="n">${formatLapTime(qualiEntry.t)}</td>` +
      `<td class="n">${gap}</td></tr>`
    );
  };
  return (
    `<div class="scroll"><table class="tbl"><thead><tr>` +
    `<th class="n">Pos</th><th></th><th>Piloto</th>` +
    `<th>Equipo</th><th class="n">Tiempo</th>` +
    `<th class="n">Dif.</th></tr></thead><tbody>\n` +
    `    ${weekend.quali.map(row).join('')}</tbody></table></div>`
  );
}

// botones de riesgo de la vuelta de un piloto (segura, normal, al límite)
function riskSelector(weekend, driverIndex, slot) {
  const driver = game.drivers[driverIndex];
  const buttons = Object.keys(RISKS)
    .map(
      riskKey =>
        `<button class="btn ` +
        `sm ${weekend.risk[slot] === riskKey ? 'on' : ''}" data-act="risk" ` +
        `data-j="${slot}" ` +
        `data-v="${riskKey}" ${weekend.quali ? 'disabled' : ''}>` +
        `${RISKS[riskKey].label}</button>`
    )
    .join('');
  return (
    `<div class="stack" style="gap:6px">` +
    `<div class="lbl">${driver.code} · ${escapeHtml(driver.name)}</div>` +
    `<div class="seg">${buttons}</div></div>`
  );
}

export function viewQuali() {
  const weekend = game.weekend;
  const circuit = CIRCUITS[weekend.ci];
  const myDriverIndices = teamDrivers(game.player);
  const riskSelectors = myDriverIndices
    .map((driverIndex, slot) => riskSelector(weekend, driverIndex, slot))
    .join('');
  const chosenSetups = myDriverIndices
    .map(
      (driverIndex, slot) =>
        game.drivers[driverIndex].code + ' carga ' + ensureWeekendSetup(weekend).setupD[slot]
    )
    .join(' · ');
  const actionButton = weekend.quali
    ? `<button class="btn primary big" data-act="tostrat">Preparar la estrategia</button>`
    : `<button class="btn primary big" data-act="quali">Disputar la clasificación</button>`;
  const grid = weekend.quali
    ? `<div class="panel-head"><h3>Parrilla de salida</h3></div>${qualiTable(weekend)}`
    : `<div class="stack"><h3>Parrilla de salida</h3>` +
      `<p class="muted">Aún no hay tiempos. ` +
      `Los rivales también han trabajado su reglaje y algunos lo habrán clavado ` +
      `mejor que otros.</p></div>`;
  return (
    `${weekendSteps('Clasificación')}\n` +
    `  <div class="wk">\n` +
    `   <section class="panel stack">\n     <div>` +
    `<div class="eyebrow">${circuit.place} · Clasificación</div>` +
    `<h2>Vuelta lanzada</h2></div>\n` +
    `     <p class="muted">Reglaje elegido: ${chosenSetups}. ` +
    `Elige cuánto arriesga cada piloto en su vuelta rápida.</p>\n` +
    `     ` +
    `${riskSelectors}` +
    `\n` +
    `     <p class="muted" style="font-size:13px">Segura: +0,12 s y 2 % de error. ` +
    `Normal: 6 % de error. ` +
    `Al límite: −0,15 s y 16 % de error.</p>\n` +
    `     <div class="row">${actionButton}</div>\n` +
    `   </section>\n` +
    `   <section class="panel">${grid}</section>\n` +
    `  </div>`
  );
}

/* ---------- estrategia ---------- */

// previsión del tiempo: lluvia en la parrilla o probabilidad de lluvia
function weatherForecastBox(weekend, forecast) {
  if (forecast.wetStart) {
    const startWetness = weekend.rain.wet0;
    return (
      `<div class="obj" style="border-color:var(--info)">` +
      `<div>` +
      `<div class="eyebrow" style="color:var(--info)">Llueve en la parrilla</div>` +
      `<p>Pista ${wetLabel(startWetness).toLowerCase()}` +
      ` (${Math.round(startWetness * 100)} %) para la salida. ` +
      `Se espera que deje de llover hacia la V${forecast.to}` +
      ` y que la pista admita slicks hacia la V${weekend.dryLapEst}.</p>` +
      `<p class="muted" style="font-size:13px;margin-top:4px">Con slicks en mojado ` +
      `se pierden muchos segundos por vuelta y el riesgo de accidente se dispara, ` +
      `más cuanto más duro es el compuesto.</p></div></div>`
    );
  }
  let rainWindow = '';
  if (forecast.from) rainWindow = ` · ventana probable V${forecast.from}–V${forecast.to}`;
  return (
    `<div class="obj"><div>` +
    `<div class="eyebrow">Previsión meteorológica</div>` +
    `<p>Probabilidad de lluvia: <b>${forecast.pct} %</b>${rainWindow}</p></div></div>`
  );
}

// nota sobre el tiempo real de ese día y la temperatura de la pista
function realWeatherNote(weekend, circuit) {
  if (!weekend.realWx) return '';
  const year = circuit.date ? ' ' + circuit.date.slice(0, 4) : '';
  const trackTemp =
    weekend.trackC != null
      ? ` · pista ~${weekend.trackC}` +
        ` °C (desgaste de los slicks ×` +
        `${formatNumber(trackTempWearFactor(weekend.trackC), 2)})`
      : '';
  return (
    `<p class="muted" ` +
    `style="font-size:13px">Basada en el tiempo real del ` +
    `${escapeHtml(circuit.name)}${year}${trackTemp}.</p>`
  );
}

// texto de cada estrategia propuesta: para mojado, la más rápida o lo que pierde frente a ella
function strategyGapText(strategy, index) {
  if (strategy.wet) return 'Para mojado';
  if (index === 0) return 'Más rápida';
  return '+' + formatNumber(strategy.d) + ' s';
}

// botón de una estrategia propuesta para un piloto
function strategyOption(weekend, slot, strategy, index) {
  const stopLaps = strategy.stops.map(stop => 'V' + stop.lap).join(' y ');
  return (
    `<button ` +
    `class="opt ${samePlan(weekend.plans[slot], strategy) ? 'on' : ''}" ` +
    `data-act="strat" data-j="${slot}" data-i="${index}">` +
    `<span class="radio"></span>` +
    `<span class="nm">${strategyLabel(strategy)}` +
    ` ${tyreSequenceHtml(strategy.start, strategy.stops)}</span>` +
    `<span class="mono" style="font-size:13px">${strategyGapText(strategy, index)}</span>` +
    `<span class="sub">Paradas en ${stopLaps}</span></button>`
  );
}

export function viewStrategy() {
  const weekend = game.weekend;
  const circuit = CIRCUITS[weekend.ci];
  if (!weekend.strats || !weekend.plans || weekend.bestE == null) buildStrategies();
  const myDriverIndices = teamDrivers(game.player);
  const gridPosition = driverIndex =>
    weekend.quali.findIndex(qualiEntry => qualiEntry.di === driverIndex) + 1;
  const tyreLives = ['S', 'M', 'H']
    .map(
      tyreKey =>
        `<span class="row" style="gap:6px">${tyreBadge(tyreKey)}<span ` +
        `class="mono">~${Math.round(weekend.lives[tyreKey])} v.</span></span>`
    )
    .join('');
  const driverStrategies = (driverIndex, slot) => {
    const driver = game.drivers[driverIndex];
    const options = weekend.strats
      .map((strategy, index) => strategyOption(weekend, slot, strategy, index))
      .join('');
    return (
      `<div class="stack" style="gap:8px">` +
      `<div class="lbl">${driver.code} · sale P${gridPosition(driverIndex)}</div>\n` +
      `      ${options}\n      ${planEditor(slot)}</div>`
    );
  };
  return (
    `${weekendSteps('Estrategia')}\n` +
    `  <div class="wk">\n` +
    `   <section class="panel stack">\n     <div>` +
    `<div class="eyebrow">${circuit.place} · Domingo</div>` +
    `<h2>Plan de carrera</h2></div>\n` +
    `     <div class="obj">` +
    `<div class="stack" style="gap:6px">` +
    `<div class="eyebrow">Carrera</div><p>` +
    `<b class="mono" style="font-size:18px">${circuit.laps} vueltas</b></p>\n` +
    `       <label class="chk" style="color:var(--fg)">` +
    `<input type="checkbox" ` +
    `id="reallapsS" ${circuit.real ? 'checked' : ''}> Correr el número de vueltas real (` +
    `${circuit.realLaps})</label></div></div>\n` +
    `     ${weatherForecastBox(weekend, weekend.fc)}\n` +
    `     ${realWeatherNote(weekend, circuit)}\n` +
    `     <div class="row" style="gap:18px">${tyreLives}</div>\n` +
    `     <p class="muted" style="font-size:13.5px">En seco es obligatorio usar ` +
    `al menos dos compuestos distintos; si no, 20 s de sanción. ` +
    `Las estimaciones usan los datos de libres. ` +
    `Durante la carrera puedes mover las paradas, cambiar de compuesto o ` +
    `parar cuando quieras.</p>\n` +
    `     <div class="obj"><div>` +
    `<div class="eyebrow">Objetivo del patrocinador</div>` +
    `<p>${escapeHtml(game.objective.text)}</p></div>` +
    `<b class="mono good">+${formatMoney(game.objective.bonus)}</b></div>\n` +
    `     <button class="btn primary big" data-act="race">A la parrilla</button>\n` +
    `   </section>\n   <section class="panel stack">\n` +
    `     ${myDriverIndices.map(driverStrategies).join('')}\n` +
    `   </section>\n  </div>`
  );
}

// lo que pierde el plan frente a la estrategia más rápida
function planLossText(timeLoss) {
  if (timeLoss == null) return 'Estimación solo en seco';
  if (timeLoss <= 0.05) return 'Igual que la más rápida';
  return '+' + formatNumber(timeLoss) + ' s estimados';
}

// fila de una parada del plan: vuelta, neumático y botones para moverla, cambiar el compuesto o quitarla
function planStopRow(stop, stopIndex, slot) {
  return (
    `<div class="stop">` +
    `<span class="lapv">V${stop.lap}</span>→ ${tyreBadge(stop.tyre)}\n` +
    `     <button class="btn sm" data-act="splan" data-op="minus" ` +
    `data-j="${slot}" data-i="${stopIndex}" aria-label="Una ` +
    `vuelta antes">−1</button>\n` +
    `     <button class="btn sm" data-act="splan" data-op="plus" ` +
    `data-j="${slot}" data-i="${stopIndex}" aria-label="Una ` +
    `vuelta después">+1</button>\n` +
    `     <button class="btn sm" data-act="splan" data-op="cycle" ` +
    `data-j="${slot}" data-i="${stopIndex}">Compuesto</button>\n` +
    `     <button class="btn sm" data-act="splan" data-op="del" ` +
    `data-j="${slot}" data-i="${stopIndex}">Quitar</button></div>`
  );
}

// editor del plan de paradas de uno de tus pilotos (slot 0 o 1)
export function planEditor(slot) {
  const weekend = game.weekend;
  const plan = weekend.plans[slot];
  const timeLoss = planTimeLoss(plan);
  const tyres = [plan.start, ...plan.stops.map(stop => stop.tyre)];
  const dryCompounds = new Set(tyres.filter(tyreKey => !TYRES[tyreKey].wet));
  const startsWet = weekend.fc && weekend.fc.wetStart;
  // avisos: un solo compuesto de seco (sanción si es seca) o slicks en una salida en mojado
  const oneDryCompound =
    !tyres.some(tyreKey => TYRES[tyreKey].wet) && dryCompounds.size < 2 && !startsWet;
  const slicksInWet = startsWet && !TYRES[plan.start].wet;
  const stopRows = plan.stops.map((stop, stopIndex) => planStopRow(stop, stopIndex, slot)).join('');
  const startTyreButtons = TYRE_KEYS.map(
    tyreKey =>
      `<button class="btn sm ${plan.start === tyreKey ? 'on' : ''}" ` +
      `data-act="sstart" data-j="${slot}" data-v="${tyreKey}" ` +
      `title="${TYRES[tyreKey].name}">${tyreBadge(tyreKey)}</button>`
  ).join('');
  return (
    `<div class="panel stack" style="background:var(--panel-2);gap:10px;padding:12px">\n` +
    `    <div class="row" style="justify-content:space-between">` +
    `<span class="lbl">Plan personalizado</span>` +
    `<span class="mono" style="font-size:13px">${planLossText(timeLoss)}</span></div>\n` +
    `    <div>` +
    `<div class="lbl" style="margin-bottom:5px">Neumático de salida</div>` +
    `<div class="seg">${startTyreButtons}</div></div>\n` +
    `    <div>` +
    `<div class="lbl" style="margin-bottom:5px">Paradas</div>` +
    `<div class="stack" ` +
    `style="gap:6px">` +
    `${stopRows || '<span class="muted" style="font-size:13px">Sin paradas.</span>'}` +
    `\n` +
    `      ` +
    `${
      plan.stops.length < 3
        ? `<div>` +
          `<button class="btn sm" data-act="splan" data-op="add" data-j="${slot}">+ ` +
          `Añadir parada</button></div>`
        : ''
    }` +
    `</div></div>\n` +
    `    ` +
    `${
      slicksInWet
        ? `<p class="bad" ` +
          `style="font-size:13px">Salir con ${TYRES[plan.start].name.toLowerCase()}s ` +
          `en pista mojada es muy lento y peligroso.</p>`
        : ''
    }` +
    `\n` +
    `    ` +
    `${
      oneDryCompound
        ? '<p class="bad" style="font-size:13px">Con este plan solo usas un compuesto ' +
          'de seco: si la carrera es seca, recibirás 20 s de sanción.</p>'
        : ''
    }` +
    `\n` +
    `  </div>`
  );
}
