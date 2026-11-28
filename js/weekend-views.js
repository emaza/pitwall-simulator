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
export function weekendSteps(cur) {
  const L = ['Libres', 'Clasificación', 'Estrategia', 'Carrera'];
  const i = L.indexOf(cur);
  return `<div class="steps">${L.map((x, j) => `<span class="${j === i ? 'on' : j < i ? 'done' : ''}">${x}</span>`).join('')}</div>`;
}
export function viewPractice() {
  const weekend = game.weekend,
    circuit = CIRCUITS[weekend.ci];
  const left = 3 - weekend.runs.length;
  const arr = weekend.arrived.length
    ? `<div class="notice">Piezas nuevas en el coche: ${weekend.arrived.map(a => `${AREAS[a.area]} <b>+${formatNumber(a.gain)}</b>${a.kind === 'major' && a.gain < 1.2 ? ' (el paquete no ha dado lo esperado)' : ''}`).join(' · ')}</div>`
    : '';
  const ds = teamDrivers(game.player).map(i => game.drivers[i]);
  return `${weekendSteps('Libres')}
  <div class="wk">
   <section class="panel stack">
     <div><div class="eyebrow">${circuit.place}, ${escapeHtml(circuit.country)}${circuit.date ? ' · ' + formatDate(circuit.date) : ''} · Libres</div><h2>${circuit.name}</h2></div>
     ${arr}
     <canvas class="trk" data-c="${weekend.ci}"></canvas>
     ${circuitTraits(circuit)}
     <div><h3 style="margin-bottom:8px">Vida estimada de los neumáticos</h3>
      <div class="row" style="gap:18px">${['S', 'M', 'H'].map(k => `<span class="row" style="gap:6px">${tyreBadge(k)}<b class="mono">~${Math.round(tyreLifeEstimate(k))} v.</b></span>`).join('')}<span class="muted" style="font-size:12.5px">${['Estimación muy imprecisa: sin datos de pista.', 'Primeros datos, todavía con margen de error.', 'Datos bastante fiables.', 'Datos muy fiables.'][weekend.runs.length]}</span></div></div>
   </section>
   <section class="panel stack">
     <h3>Reglaje de carga aerodinámica</h3>
     <p class="muted" style="font-size:13px">Cada piloto tiene su estilo: a unos les gusta más carga que a otros. Ajusta el coche de cada uno por separado.</p>
     ${ds
       .map(
         (d, j) => `<div class="slider">
       <div class="row" style="justify-content:space-between;align-items:baseline"><span class="lbl">${d.code} · ${escapeHtml(d.name)}</span><span class="setv" id="setv${j}">${ensureWeekendSetup(weekend).setupD[j]}</span></div>
       <input type="range" id="setup${j}" min="1" max="10" step="1" value="${weekend.setupD[j]}" aria-label="Carga aerodinámica de ${escapeHtml(d.name)}">
       <div class="ends"><span>Poca carga · más punta</span><span>Mucha carga · más paso por curva</span></div>
     </div>`
       )
       .join('')}
     <div class="row"><button class="btn primary" data-act="run" ${left <= 0 ? 'disabled' : ''}>Salir a pista · ${left} ${left === 1 ? 'tanda' : 'tandas'}</button><button class="btn" data-act="toquali">Ir a la clasificación</button></div>
     ${
       weekend.runs.length
         ? weekend.runs
             .map(
               (
                 r,
                 i
               ) => `<div class="run"><div class="row" style="justify-content:space-between"><span class="lbl">Tanda ${i + 1}</span></div>
       ${ds.map((d, j) => `<p class="quote"><b>${d.code}</b> <span class="mono muted" style="font-style:normal;font-size:12px">carga ${r.setups ? r.setups[j] : r.setup} · ${formatLapTime(r.times[j])}</span><br>«${escapeHtml(r.fb[j])}»</p>`).join('')}</div>`
             )
             .reverse()
             .join('')
         : `<p class="muted">Ajusta la carga y sal a pista. Tus pilotos te dirán si sobra o falta. Un reglaje fuera de punto cuesta décimas en cada vuelta del fin de semana.</p>`
     }
   </section>
  </div>`;
}
export function viewQuali() {
  const weekend = game.weekend,
    circuit = CIRCUITS[weekend.ci];
  const mine = teamDrivers(game.player);
  let table = '';
  if (weekend.quali) {
    const p = weekend.quali[0].t;
    table = `<div class="scroll"><table class="tbl"><thead><tr><th class="n">Pos</th><th></th><th>Piloto</th><th>Equipo</th><th class="n">Tiempo</th><th class="n">Dif.</th></tr></thead><tbody>
    ${weekend.quali.map((qualiEntry, i) => `<tr class="${qualiEntry.ti === game.player ? 'me' : ''}"><td class="n">${i + 1}</td><td class="sw" style="--tc:${game.teams[qualiEntry.ti].color}"></td><td>${escapeHtml(game.drivers[qualiEntry.di].name)}${qualiEntry.err ? ' <span class="bad" style="font-size:12px">· error</span>' : ''}</td><td class="muted">${game.teams[qualiEntry.ti].short}</td><td class="n">${formatLapTime(qualiEntry.t)}</td><td class="n">${i ? '+' + formatNumber(qualiEntry.t - p, 3) : ''}</td></tr>`).join('')}</tbody></table></div>`;
  }
  return `${weekendSteps('Clasificación')}
  <div class="wk">
   <section class="panel stack">
     <div><div class="eyebrow">${circuit.place} · Clasificación</div><h2>Vuelta lanzada</h2></div>
     <p class="muted">Reglaje elegido: ${teamDrivers(game.player)
       .map((di, j) => game.drivers[di].code + ' carga ' + ensureWeekendSetup(weekend).setupD[j])
       .join(' · ')}. Elige cuánto arriesga cada piloto en su vuelta rápida.</p>
     ${mine
       .map((di, j) => {
         const d = game.drivers[di];
         return `<div class="stack" style="gap:6px"><div class="lbl">${d.code} · ${escapeHtml(d.name)}</div><div class="seg">${Object.keys(
           RISKS
         )
           .map(
             k =>
               `<button class="btn sm ${weekend.risk[j] === k ? 'on' : ''}" data-act="risk" data-j="${j}" data-v="${k}" ${weekend.quali ? 'disabled' : ''}>${RISKS[k].label}</button>`
           )
           .join('')}</div></div>`;
       })
       .join('')}
     <p class="muted" style="font-size:13px">Segura: +0,12 s y 2 % de error. Normal: 6 % de error. Al límite: −0,15 s y 16 % de error.</p>
     <div class="row">${weekend.quali ? `<button class="btn primary big" data-act="tostrat">Preparar la estrategia</button>` : `<button class="btn primary big" data-act="quali">Disputar la clasificación</button>`}</div>
   </section>
   <section class="panel">${weekend.quali ? `<div class="panel-head"><h3>Parrilla de salida</h3></div>${table}` : `<div class="stack"><h3>Parrilla de salida</h3><p class="muted">Aún no hay tiempos. Los rivales también han trabajado su reglaje y algunos lo habrán clavado mejor que otros.</p></div>`}</section>
  </div>`;
}
export function viewStrategy() {
  const weekend = game.weekend,
    circuit = CIRCUITS[weekend.ci];
  if (!weekend.strats || !weekend.plans || weekend.bestE == null) buildStrategies();
  const mine = teamDrivers(game.player);
  const fc = weekend.fc;
  const gridPos = di => weekend.quali.findIndex(qualiEntry => qualiEntry.di === di) + 1;
  return `${weekendSteps('Estrategia')}
  <div class="wk">
   <section class="panel stack">
     <div><div class="eyebrow">${circuit.place} · Domingo</div><h2>Plan de carrera</h2></div>
     <div class="obj"><div class="stack" style="gap:6px"><div class="eyebrow">Carrera</div><p><b class="mono" style="font-size:18px">${circuit.laps} vueltas</b></p>
       <label class="chk" style="color:var(--fg)"><input type="checkbox" id="reallapsS" ${circuit.real ? 'checked' : ''}> Correr el número de vueltas real (${circuit.realLaps})</label></div></div>
     ${
       fc.wetStart
         ? `<div class="obj" style="border-color:var(--info)"><div><div class="eyebrow" style="color:var(--info)">Llueve en la parrilla</div><p>Pista ${wetLabel(weekend.rain.wet0).toLowerCase()} (${Math.round(weekend.rain.wet0 * 100)} %) para la salida. Se espera que deje de llover hacia la V${fc.to} y que la pista admita slicks hacia la V${weekend.dryLapEst}.</p><p class="muted" style="font-size:13px;margin-top:4px">Con slicks en mojado se pierden muchos segundos por vuelta y el riesgo de accidente se dispara, más cuanto más duro es el compuesto.</p></div></div>`
         : `<div class="obj"><div><div class="eyebrow">Previsión meteorológica</div><p>Probabilidad de lluvia: <b>${fc.pct} %</b>${fc.from ? ` · ventana probable V${fc.from}–V${fc.to}` : ''}</p></div></div>`
     }
     ${weekend.realWx ? `<p class="muted" style="font-size:13px">Basada en el tiempo real del ${escapeHtml(circuit.name)}${circuit.date ? ' ' + circuit.date.slice(0, 4) : ''}${weekend.trackC != null ? ` · pista ~${weekend.trackC} °C (desgaste de los slicks ×${formatNumber(trackTempWearFactor(weekend.trackC), 2)})` : ''}.</p>` : ''}
     <div class="row" style="gap:18px">${['S', 'M', 'H'].map(k => `<span class="row" style="gap:6px">${tyreBadge(k)}<span class="mono">~${Math.round(weekend.lives[k])} v.</span></span>`).join('')}</div>
     <p class="muted" style="font-size:13.5px">En seco es obligatorio usar al menos dos compuestos distintos; si no, 20 s de sanción. Las estimaciones usan los datos de libres. Durante la carrera puedes mover las paradas, cambiar de compuesto o parar cuando quieras.</p>
     <div class="obj"><div><div class="eyebrow">Objetivo del patrocinador</div><p>${escapeHtml(game.objective.text)}</p></div><b class="mono good">+${formatMoney(game.objective.bonus)}</b></div>
     <button class="btn primary big" data-act="race">A la parrilla</button>
   </section>
   <section class="panel stack">
     ${mine
       .map((di, j) => {
         const d = game.drivers[di];
         return `<div class="stack" style="gap:8px"><div class="lbl">${d.code} · sale P${gridPos(di)}</div>
      ${weekend.strats.map((s, i) => `<button class="opt ${samePlan(weekend.plans[j], s) ? 'on' : ''}" data-act="strat" data-j="${j}" data-i="${i}"><span class="radio"></span><span class="nm">${strategyLabel(s)} ${tyreSequenceHtml(s.start, s.stops)}</span><span class="mono" style="font-size:13px">${s.wet ? 'Para mojado' : i === 0 ? 'Más rápida' : '+' + formatNumber(s.d) + ' s'}</span><span class="sub">Paradas en ${s.stops.map(x => 'V' + x.lap).join(' y ')}</span></button>`).join('')}
      ${planEditor(j)}</div>`;
       })
       .join('')}
   </section>
  </div>`;
}
export function planEditor(j) {
  const weekend = game.weekend,
    circuit = CIRCUITS[weekend.ci],
    pl = weekend.plans[j];
  const e = planTimeLoss(pl);
  const ks = [pl.start, ...pl.stops.map(x => x.tyre)];
  const dry = new Set(ks.filter(k => !TYRES[k].wet));
  const warn = !ks.some(k => TYRES[k].wet) && dry.size < 2 && !(weekend.fc && weekend.fc.wetStart);
  const slickWet = weekend.fc && weekend.fc.wetStart && !TYRES[pl.start].wet;
  const rows = pl.stops
    .map(
      (p, i) => `<div class="stop"><span class="lapv">V${p.lap}</span>→ ${tyreBadge(p.tyre)}
     <button class="btn sm" data-act="splan" data-op="minus" data-j="${j}" data-i="${i}" aria-label="Una vuelta antes">−1</button>
     <button class="btn sm" data-act="splan" data-op="plus" data-j="${j}" data-i="${i}" aria-label="Una vuelta después">+1</button>
     <button class="btn sm" data-act="splan" data-op="cycle" data-j="${j}" data-i="${i}">Compuesto</button>
     <button class="btn sm" data-act="splan" data-op="del" data-j="${j}" data-i="${i}">Quitar</button></div>`
    )
    .join('');
  return `<div class="panel stack" style="background:var(--panel-2);gap:10px;padding:12px">
    <div class="row" style="justify-content:space-between"><span class="lbl">Plan personalizado</span><span class="mono" style="font-size:13px">${e == null ? 'Estimación solo en seco' : e <= 0.05 ? 'Igual que la más rápida' : '+' + formatNumber(e) + ' s estimados'}</span></div>
    <div><div class="lbl" style="margin-bottom:5px">Neumático de salida</div><div class="seg">${TYRE_KEYS.map(k => `<button class="btn sm ${pl.start === k ? 'on' : ''}" data-act="sstart" data-j="${j}" data-v="${k}" title="${TYRES[k].name}">${tyreBadge(k)}</button>`).join('')}</div></div>
    <div><div class="lbl" style="margin-bottom:5px">Paradas</div><div class="stack" style="gap:6px">${rows || '<span class="muted" style="font-size:13px">Sin paradas.</span>'}
      ${pl.stops.length < 3 ? `<div><button class="btn sm" data-act="splan" data-op="add" data-j="${j}">+ Añadir parada</button></div>` : ''}</div></div>
    ${slickWet ? `<p class="bad" style="font-size:13px">Salir con ${TYRES[pl.start].name.toLowerCase()}s en pista mojada es muy lento y peligroso.</p>` : ''}
    ${warn ? '<p class="bad" style="font-size:13px">Con este plan solo usas un compuesto de seco: si la carrera es seca, recibirás 20 s de sanción.</p>' : ''}
  </div>`;
}
