import { SEASONS } from './data.js';
import { $, clamp, escapeHtml, formatLapTime, formatMoney, formatNumber } from './util.js';
import { CIRCUITS } from './calendar.js';
import {
  AREAS,
  EXPECTED_POINTS,
  MODES,
  playerTeam,
  race,
  RISKS,
  game,
  TYRES,
  TYRE_KEYS,
  averageCarLevel,
  calendarLabel,
  carRank,
  tyreLifeAt,
  formatDate,
  standingsDrivers,
  standingsTeams,
  teamDrivers,
} from './state.js';
import { tyreLifeEstimate, trackTempWearFactor, ensureWeekendSetup } from './game.js';
import {
  buildStrategies,
  planTimeLoss,
  samePlan,
  strategyLabel,
  tyreSequenceHtml,
} from './strategy.js';
import { formatPercent, formatProbability, twoStopAdvantage, wearRate } from './physics.js';
import {
  SPEEDS,
  classification,
  pendingPit,
  runningCars,
  isSafetyCarVisible,
  displayedLap,
} from './race.js';
import { carState } from './tracks.js';
import { traits, tyre } from './views.js';
/* ---------- vista de campeonato y datos ---------- */
export const gpCountry = c => c.country;
export const posMove = (grid, pos) => {
  const d = grid - pos;
  return d > 0
    ? `<span class="up">▲${d}</span>`
    : d < 0
      ? `<span class="dn">▼${-d}</span>`
      : '<span class="muted">=</span>';
};
export let SHEET = { open: false, tab: 'stand' };
export function sheetStand() {
  const st = standingsTeams(),
    sd = standingsDrivers(),
    lt = game.teams[st[0]].points,
    ld = game.drivers[sd[0]].points;
  const wins = ti =>
    game.drivers.filter((d, i) => Math.floor(i / 2) === ti).reduce((a, d) => a + d.wins, 0);
  return `<div class="split">
   <section class="panel"><h3 style="margin-bottom:8px">Constructores · tras ${game.history.length} de ${CIRCUITS.length} carreras</h3><div class="scroll"><table class="tbl"><thead><tr><th class="n">Pos</th><th></th><th>Equipo</th><th class="n">Pts</th><th class="n">Dif.</th><th class="n">Vict.</th><th class="n">Coche</th></tr></thead><tbody>
   ${st.map((ti, i) => `<tr class="${ti === game.player ? 'me' : ''}"><td class="n">${i + 1}</td><td class="sw" style="--tc:${game.teams[ti].color}"></td><td>${escapeHtml(game.teams[ti].name)}</td><td class="n">${game.teams[ti].points}</td><td class="n">${i ? '−' + (lt - game.teams[ti].points) : ''}</td><td class="n">${wins(ti)}</td><td class="n">${carRank(ti) + 1}.º</td></tr>`).join('')}</tbody></table></div></section>
   <section class="panel"><h3 style="margin-bottom:8px">Pilotos</h3><div class="scroll"><table class="tbl"><thead><tr><th class="n">Pos</th><th></th><th>Piloto</th><th class="n">Pts</th><th class="n">Dif.</th><th class="n">Vict.</th><th class="n">Podios</th></tr></thead><tbody>
   ${sd
     .map((di, i) => {
       const d = game.drivers[di],
         ti = Math.floor(di / 2);
       return `<tr class="${ti === game.player ? 'me' : ''}"><td class="n">${i + 1}</td><td class="sw" style="--tc:${game.teams[ti].color}"></td><td>${escapeHtml(d.name)} <span class="muted">${game.teams[ti].short}</span></td><td class="n">${d.points}</td><td class="n">${i ? '−' + (ld - d.points) : ''}</td><td class="n">${d.wins}</td><td class="n">${d.podiums}</td></tr>`;
     })
     .join('')}</tbody></table></div></section></div>`;
}
export function sheetResults() {
  const H = game.history;
  const sd = standingsDrivers();
  if (!H.length)
    return `<section class="panel"><p class="muted">Todavía no se ha disputado ninguna carrera esta temporada.</p></section>`;
  const cell = (h, di) => {
    if (!h.res) return '<span class="rp no">·</span>';
    const r = h.res.find(x => x.di === di);
    if (!r) return '<span class="rp no">·</span>';
    const sub = txt => `<small class="rsub">${txt}</small>`;
    const shortWhy =
      {
        'Caja de cambios': 'caja',
        Sobrecalentamiento: 'temperatura',
        Electrónica: 'electrónica',
        Hidráulica: 'hidráulica',
      }[r.why] || r.why.toLowerCase();
    if (r.dnf)
      return `<span class="rp out" title="${escapeHtml(r.why)}">Ab.</span>${sub(escapeHtml(shortWhy) + ' · ' + r.stops + 'p')}`;
    const c = r.pos === 1 ? 'p1' : r.pos === 2 ? 'p2' : r.pos === 3 ? 'p3' : r.pts ? 'pts' : '';
    return `<span class="rp ${c}" title="Salió P${r.grid} · ${r.stops} paradas · ${escapeHtml(r.gap)}">${r.pos}</span>${sub(posMove(r.grid, r.pos) + ' ' + r.stops + 'p')}`;
  };
  const old = H.some(h => !h.res);
  return `<section class="panel"><h3 style="margin-bottom:8px">Resultados carrera a carrera</h3>
   <p class="muted" style="font-size:12.5px;margin-bottom:8px">Posición final de cada piloto. Debajo: puestos ganados (<span class="up">▲</span>) o perdidos (<span class="dn">▼</span>) respecto a la salida y número de paradas (1p, 2p…). «Ab.» = abandono, con el motivo.${old ? ' Las carreras disputadas antes de esta versión solo guardaron el ganador (·).' : ''}</p>
   <div class="scroll"><table class="tbl rmat"><thead><tr><th>Piloto</th><th></th>${H.map(h => `<th title="${escapeHtml(CIRCUITS[h.ci].name)}">${CIRCUITS[h.ci].code}${h.wet ? ' ☂' : ''}</th>`).join('')}<th class="n">Pts</th></tr></thead><tbody>
   ${sd
     .map(di => {
       const ti = Math.floor(di / 2);
       return `<tr class="${ti === game.player ? 'me' : ''}"><td>${game.drivers[di].code}</td><td class="sw" style="--tc:${game.teams[ti].color}"></td>${H.map(h => `<td>${cell(h, di)}</td>`).join('')}<td class="n">${game.drivers[di].points}</td></tr>`;
     })
     .join('')}
   </tbody></table></div></section>
   <section class="panel"><h3 style="margin-bottom:8px">Resumen de cada gran premio</h3><div class="scroll"><table class="tbl"><thead><tr><th>Ronda</th><th>Gran premio</th><th>Ganador</th><th>Podio</th><th>Vuelta rápida</th><th class="n">Tus puntos</th></tr></thead><tbody>
   ${H.map(
     h =>
       `<tr><td>${h.round + 1}</td><td>${escapeHtml(CIRCUITS[h.ci].place)} · <span class="muted">${escapeHtml(gpCountry(CIRCUITS[h.ci]))}</span>${h.wet ? ' · lluvia' : ''}</td><td>${escapeHtml(game.drivers[h.winner].name)}</td><td>${
         h.res
           ? h.res
               .slice(0, 3)
               .map(r => game.drivers[r.di].code)
               .join(' · ')
           : '—'
       }</td><td>${h.fl ? game.drivers[h.fl.di].code + ' ' + formatLapTime(h.fl.t) : '—'}</td><td class="n">${h.pts}</td></tr>`
   ).join('')}</tbody></table></div></section>`;
}
export function sheetTeams() {
  const st = standingsTeams();
  return `<p class="muted" style="font-size:13px">Valores actuales de cada coche (sobre 100) y de sus pilotos. Los rivales también desarrollan su coche después de cada carrera.</p><div class="tgrid">${st
    .map((ti, i) => {
      const t = game.teams[ti];
      return `<div class="tbox" style="--tc:${t.color}"><div class="row" style="justify-content:space-between"><b style="font:800 20px/1 var(--display);text-transform:uppercase">${escapeHtml(t.name)}</b><span class="mono">${i + 1}.º · ${t.points} pts</span></div>
     <div class="stats" style="--tc:${t.color}">${['aero', 'engine', 'chassis', 'rel'].map(k => `<span>${AREAS[k]}</span><div class="meter"><i style="width:${clamp(((t[k] - 60) / 40) * 100, 2, 100)}%"></i></div><b>${formatNumber(t[k], 1)}</b>`).join('')}<span>Mecánicos</span><div class="meter"><i style="width:${clamp(((t.crew - 60) / 40) * 100, 2, 100)}%"></i></div><b>${Math.round(t.crew)}</b></div>
     <div class="kv"><span>Media del coche</span><b>${formatNumber(averageCarLevel(t), 1)} (${carRank(ti) + 1}.º)</b><span>Patrocinio por carrera</span><b>${formatMoney(t.sponsor)}</b><span>Presupuesto base</span><b>${formatMoney(t.money)}</b>${ti === game.player ? `<span>Tu presupuesto ahora</span><b>${formatMoney(game.money)}</b>` : ''}</div>
     <table class="tbl"><thead><tr><th>Piloto</th><th class="n">Ritmo</th><th class="n">Regul.</th><th class="n">Neum.</th><th class="n">Moral</th><th class="n">Pts</th></tr></thead><tbody>
     ${teamDrivers(ti)
       .map(di => {
         const d = game.drivers[di];
         return `<tr><td>${escapeHtml(d.name)}</td><td class="n">${d.pace}</td><td class="n">${d.cons}</td><td class="n">${d.tyre}</td><td class="n">${d.morale}</td><td class="n">${d.points}</td></tr>`;
       })
       .join('')}</tbody></table></div>`;
    })
    .join('')}</div>`;
}
export function sheetMine() {
  const t = playerTeam(),
    L = game.last;
  return `<div class="split">
   <section class="panel stack"><h3>Tu equipo</h3><div class="kv">
     <span>Temporada / ronda</span><b>T${game.season} · ${Math.min(game.round + 1, CIRCUITS.length)} de ${CIRCUITS.length}</b>
     <span>Presupuesto</span><b>${formatMoney(game.money)}</b>
     <span>Confianza de la directiva</span><b>${Math.round(game.board)} / 100</b>
     <span>Objetivo de la directiva</span><b>P${game.target} constructores (puntos esperados por carrera: ${formatNumber(EXPECTED_POINTS[clamp(game.target - 1, 0, 9)], 1)})</b>
     <span>Objetivo del patrocinador</span><b>${game.objective ? escapeHtml(game.objective.text) + ' (+' + formatMoney(game.objective.bonus) + ')' : '—'}</b>
     <span>Mecánicos</span><b>${Math.round(t.crew)}${game.crewTrainedRound === game.round ? ' (ya entrenados esta ronda)' : ''}</b>
     <span>Proyectos en fábrica</span><b>${game.projects.length ? game.projects.map(p => `${AREAS[p.area]} (${p.kind === 'evo' ? 'evolución' : 'paquete mayor'}, ronda ${p.ready + 1})`).join(' · ') : 'ninguno'}</b>
   </div></section>
   <section class="panel stack"><h3>Última carrera</h3>${
     L
       ? `<div class="kv">
     <span>Gran premio</span><b>${escapeHtml(CIRCUITS[L.ci].name)}</b>
     <span>Patrocinio</span><b>${formatMoney(L.fin.sponsor)}</b><span>Premios por puntos</span><b>${formatMoney(L.fin.prize)}</b>
     <span>Objetivo</span><b>${escapeHtml(L.obj.text)} · ${L.ok ? 'cumplido' : 'no cumplido'} (${formatMoney(L.fin.bonus)})</b>
     <span>Operaciones y daños</span><b>${formatMoney(L.fin.ops + L.fin.damage)}</b><span>Balance</span><b>${formatMoney(L.total)}</b>
     <span>Confianza</span><b>${L.bd >= 0 ? '+' : ''}${L.bd}</b>
     <span>Moral</span><b>${L.morale.map(m => game.drivers[m.di].code + ' ' + m.before + '→' + m.after).join(' · ')}</b></div>`
       : '<p class="muted">Aún no hay carreras.</p>'
   }</section></div>
   <section class="panel"><h3 style="margin-bottom:8px">Tus puntos por carrera</h3><div class="row">${game.history.length ? game.history.map(h => `<span class="tag">${CIRCUITS[h.ci].code} ${h.pts}</span>`).join('') : '<span class="muted">—</span>'}</div></section>`;
}
export function sheetCal() {
  const done = new Map(game.history.map(h => [h.ci, h]));
  return `<section class="panel"><div class="scroll"><table class="tbl"><thead><tr><th>Ronda</th><th>Fecha</th><th>Gran premio</th><th class="n">Vueltas</th><th>Desgaste</th><th>Adelantar</th><th class="n">Safety Car</th><th class="n">Lluvia</th><th class="n">Boxes</th><th class="n">2 paradas vs 1</th><th>Estado</th></tr></thead><tbody>
   ${CIRCUITS.map((c, i) => {
     const h = done.get(i);
     return `<tr class="${i === game.round && !h ? 'me' : ''}"><td>${i + 1}</td><td class="mono" style="font-size:12px;white-space:nowrap">${c.date ? formatDate(c.date) : '—'}</td><td>${escapeHtml(c.name)}<br><span class="muted" style="font-size:12.5px">${escapeHtml(c.place)} · ${escapeHtml(gpCountry(c))}</span></td><td class="n">${c.laps} <span class="muted">(${c.realLaps})</span></td><td>${c.wear >= 1.2 ? 'Alto' : c.wear >= 0.95 ? 'Medio' : 'Bajo'} (×${formatNumber(c.wear, 2)})</td><td>${formatNumber(c.pass, 2)}</td><td class="n">${formatProbability(c.sc)}/v</td><td class="n">${Math.round(c.rain * 100)} %</td><td class="n">${formatNumber(c.pitLoss + 2.4, 1)} s</td><td class="n">${(twoStopAdvantage(c) >= 0 ? '+' : '') + formatNumber(twoStopAdvantage(c), 1)} s</td><td>${h ? 'Ganó ' + game.drivers[h.winner].code : i === game.round ? 'Siguiente' : '—'}</td></tr>`;
   }).join('')}</tbody></table></div>
   <p class="muted" style="font-size:12.5px;margin-top:8px">«2 paradas vs 1»: diferencia estimada entre la mejor estrategia de 2 paradas y la mejor de 1 (negativo = conviene parar dos veces). Es la que usan los rivales para decidir su plan.</p></section>`;
}
export function sheetHidden() {
  const weekend = game.weekend;
  const rows = [];
  if (weekend) {
    const circuit = CIRCUITS[weekend.ci];
    ensureWeekendSetup(weekend);
    rows.push(
      ['Fin de semana', escapeHtml(circuit.name)],
      ['Carga ideal del circuito', weekend.ideal],
      [
        'Carga ideal de tus pilotos',
        teamDrivers(game.player)
          .map((di, j) => game.drivers[di].code + ' ' + weekend.idealD[j])
          .join(' · '),
      ],
      [
        'Lluvia prevista (real)',
        weekend.rain
          ? (weekend.rain.start === 0
              ? 'llueve desde la salida'
              : 'desde la V' + weekend.rain.start) +
            `, ${weekend.rain.dur} v., intensidad ${formatPercent(weekend.rain.peak)}`
          : 'no lloverá',
      ],
      [
        'Vida real de los neumáticos',
        ['S', 'M', 'H']
          .map(k => TYRES[k].name + ' ' + formatNumber(tyreLifeAt(k, circuit, 84), 1) + ' v.')
          .join(' · '),
      ],
      [
        'Error de reglaje de los rivales',
        game.teams
          .map((t, i) => (i === game.player ? '' : t.short + ' ' + weekend.aiErr[i]))
          .filter(Boolean)
          .join(' · '),
      ]
    );
  }
  rows.push([
    'Preferencia de carga de cada piloto',
    game.drivers
      .map(d => d.code + ' ' + (d.pref == null ? '?' : (d.pref > 0 ? '+' : '') + d.pref))
      .join(' · '),
  ]);
  return `<details class="spoil panel"><summary>Datos ocultos (destripan parte del juego)</summary><div class="kv" style="margin-top:10px">${rows.map(r => `<span>${r[0]}</span><b>${r[1]}</b>`).join('')}</div></details>`;
}
export function renderSheet() {
  const el = document.getElementById('sheet');
  if (!el) return;
  if (!SHEET.open || !game.teams) {
    el.innerHTML = '';
    return;
  }
  const tabs = {
    stand: 'Clasificación',
    results: 'Resultados',
    teams: 'Equipos y pilotos',
    mine: 'Tu equipo',
    cal: 'Calendario',
  };
  const body = {
    stand: sheetStand,
    results: sheetResults,
    teams: sheetTeams,
    mine: sheetMine,
    cal: sheetCal,
  }[SHEET.tab]();
  el.innerHTML = `<div class="sheet-bg" data-act="sheetbg"><div class="sheet-in" role="dialog" aria-modal="true" aria-label="Campeonato">
    <div class="sheet-head"><b style="font:800 20px/1 var(--display);text-transform:uppercase">${calendarLabel(game.cal, game.season)}</b><div class="tabs">${Object.keys(
      tabs
    )
      .map(
        k =>
          `<button class="btn sm ${SHEET.tab === k ? 'on' : ''}" data-act="sheettab" data-v="${k}">${tabs[k]}</button>`
      )
      .join('')}</div><button class="btn sm" data-act="sheetclose">Cerrar</button></div>
    <div class="sheet-body">${body}${sheetHidden()}</div></div></div>`;
}
export function openSheet() {
  SHEET.open = true;
  if (race && race.started && !race.paused && !race.finished) {
    race.paused = true;
    race._sheetPaused = true;
    updateRaceUI();
  }
  renderSheet();
}
export function closeSheet() {
  SHEET.open = false;
  renderSheet();
  if (race && race._sheetPaused) {
    race._sheetPaused = false;
    race.paused = false;
    updateRaceUI();
  }
}
export function steps(cur) {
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
  return `${steps('Libres')}
  <div class="wk">
   <section class="panel stack">
     <div><div class="eyebrow">${circuit.place}, ${escapeHtml(circuit.country)}${circuit.date ? ' · ' + formatDate(circuit.date) : ''} · Libres</div><h2>${circuit.name}</h2></div>
     ${arr}
     <canvas class="trk" data-c="${weekend.ci}"></canvas>
     ${traits(circuit)}
     <div><h3 style="margin-bottom:8px">Vida estimada de los neumáticos</h3>
      <div class="row" style="gap:18px">${['S', 'M', 'H'].map(k => `<span class="row" style="gap:6px">${tyre(k)}<b class="mono">~${Math.round(tyreLifeEstimate(k))} v.</b></span>`).join('')}<span class="muted" style="font-size:12.5px">${['Estimación muy imprecisa: sin datos de pista.', 'Primeros datos, todavía con margen de error.', 'Datos bastante fiables.', 'Datos muy fiables.'][weekend.runs.length]}</span></div></div>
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
  return `${steps('Clasificación')}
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
  return `${steps('Estrategia')}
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
     <div class="row" style="gap:18px">${['S', 'M', 'H'].map(k => `<span class="row" style="gap:6px">${tyre(k)}<span class="mono">~${Math.round(weekend.lives[k])} v.</span></span>`).join('')}</div>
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
      (p, i) => `<div class="stop"><span class="lapv">V${p.lap}</span>→ ${tyre(p.tyre)}
     <button class="btn sm" data-act="splan" data-op="minus" data-j="${j}" data-i="${i}" aria-label="Una vuelta antes">−1</button>
     <button class="btn sm" data-act="splan" data-op="plus" data-j="${j}" data-i="${i}" aria-label="Una vuelta después">+1</button>
     <button class="btn sm" data-act="splan" data-op="cycle" data-j="${j}" data-i="${i}">Compuesto</button>
     <button class="btn sm" data-act="splan" data-op="del" data-j="${j}" data-i="${i}">Quitar</button></div>`
    )
    .join('');
  return `<div class="panel stack" style="background:var(--panel-2);gap:10px;padding:12px">
    <div class="row" style="justify-content:space-between"><span class="lbl">Plan personalizado</span><span class="mono" style="font-size:13px">${e == null ? 'Estimación solo en seco' : e <= 0.05 ? 'Igual que la más rápida' : '+' + formatNumber(e) + ' s estimados'}</span></div>
    <div><div class="lbl" style="margin-bottom:5px">Neumático de salida</div><div class="seg">${TYRE_KEYS.map(k => `<button class="btn sm ${pl.start === k ? 'on' : ''}" data-act="sstart" data-j="${j}" data-v="${k}" title="${TYRES[k].name}">${tyre(k)}</button>`).join('')}</div></div>
    <div><div class="lbl" style="margin-bottom:5px">Paradas</div><div class="stack" style="gap:6px">${rows || '<span class="muted" style="font-size:13px">Sin paradas.</span>'}
      ${pl.stops.length < 3 ? `<div><button class="btn sm" data-act="splan" data-op="add" data-j="${j}">+ Añadir parada</button></div>` : ''}</div></div>
    ${slickWet ? `<p class="bad" style="font-size:13px">Salir con ${TYRES[pl.start].name.toLowerCase()}s en pista mojada es muy lento y peligroso.</p>` : ''}
    ${warn ? '<p class="bad" style="font-size:13px">Con este plan solo usas un compuesto de seco: si la carrera es seca, recibirás 20 s de sanción.</p>' : ''}
  </div>`;
}
export function viewRace() {
  return `<section class="race"><div class="rtitle"><div class="eyebrow">${escapeHtml(race.circuit.place)} · ${race.totalLaps} vueltas</div><h2>${escapeHtml(race.circuit.name)}</h2></div>
   <div class="rhead" id="rhead">
     <div class="lapc"><span>Vuelta</span><b id="lapn">0/${race.totalLaps}</b></div>
     <div class="chips"><span class="chip" id="wx">Seco</span><span class="chip sc" id="scchip" hidden>Safety Car</span><span class="chip flag" id="flag" hidden>Bandera a cuadros</span></div>
     <div class="ctl"><button class="btn sm" data-act="sheet" title="Campeonato y datos">Campeonato</button><button class="btn playbtn primary" id="playbtn" data-act="pause" title="Barra espaciadora" aria-keyshortcuts="Space">▶ Salida</button>
       <div class="seg speeds" role="group" aria-label="Velocidad" title="Teclas + y − para cambiar la velocidad">${SPEEDS.map(v => `<button class="btn sm ${v === race.speed ? 'on' : ''}" data-act="speed" data-v="${v}">${v}×</button>`).join('')}</div></div>
   </div>
   <div class="race-grid">
    <div class="panel tower-wrap" style="padding:8px"><div class="scroll"><table class="tower" id="tower"></table></div><p class="muted" style="font-size:12px;padding:8px 4px 2px">Última vuelta: <span style="color:#c084ff;font-weight:700">morado</span> = vuelta rápida de la carrera, <span class="good">verde</span> = mejor vuelta del piloto. El aro de color del neumático es la vida que le queda.</p></div>
    <div class="race-main" style="min-width:0">
      <div class="panel track-panel"><canvas id="rc"></canvas><div id="overlay"></div></div>
      <div class="ctrls" id="ctrls"></div>
      <div class="panel radio-panel"><div class="panel-head"><h3>Radio del equipo</h3><label class="chk"><input type="checkbox" id="autop" ${race && race.autoPause ? 'checked' : ''}> Pausar en momentos clave</label></div><ol class="log" id="log"></ol></div>
      <div class="panel dlog-panel"><div class="panel-head"><h3>Registro de decisiones</h3><button class="btn sm" data-act="dcopy">Copiar registro</button></div>
        <p class="muted" style="font-size:12.5px;margin-bottom:10px">Cada decisión de la simulación con sus números: por qué para cada coche, qué neumático elige, undercuts y overcuts, cada intento de adelantamiento con su probabilidad y el dado, incidentes, clima y Safety Car. Se calcula cuando el líder empieza cada vuelta, así que puede ir un poco por delante de lo que ves en pista.</p>
        <div class="row" style="margin-bottom:10px" id="dfil"></div>
        <textarea id="dcopybox" class="dcopy" hidden readonly aria-label="Registro para copiar"></textarea>
        <div class="dlog" id="dlog"></div></div>
    </div>
   </div></section>`;
}
export function wetLabel(w) {
  if (w < 0.08) return 'Seco';
  if (w < 0.22) return 'Húmedo';
  if (w < 0.45) return 'Mojado';
  if (w < 0.72) return 'Lluvia';
  return 'Lluvia intensa';
}
export function liveOrder() {
  if (race.done)
    return classification().map(car => ({
      car,
      st: { finished: !car.dnf, parked: car.dnf },
      prog: 0,
    }));
  const arr = race.cars.map(car => {
    const st = carState(car, race.clock);
    return { car, st, prog: st.prog };
  });
  arr.sort((a, b) => b.prog - a.prog);
  return arr;
}
export function lastK(car) {
  return Math.min(car.cur - 1, race.totalLaps);
}
export function gapTxt(x, lead, ahead) {
  if (race.done) {
    const avg = lead.car.total / race.totalLaps,
      g = x.car.total - lead.car.total;
    if (g > avg) return '+' + Math.floor(g / avg) + ' V';
    return '+' + formatNumber(x.car.total - ahead.car.total, 1);
  }
  const d = lead.prog - x.prog;
  if (d >= 1) return '+' + Math.floor(d) + ' V';
  if (!race.started) return '';
  const k = lastK(x.car);
  if (k < 1)
    return (
      '+' +
      formatNumber(
        Math.max(
          0.1,
          (ahead.prog - x.prog) *
            (x.car.rec[1] && x.car.rec[1].e != null
              ? x.car.rec[1].e - x.car.rec[1].s
              : race.circuit.base)
        ),
        1
      )
    ); // 1.ª vuelta: estimación por posición en pista
  const a = ahead.car.rec[k],
    m = x.car.rec[k];
  const est = Math.max(0.1, (ahead.prog - x.prog) * race.circuit.base);
  if (!a || a.e == null || !m || m.e == null || m.e - a.e <= 0.05 || ahead.st.lane || x.st.lane)
    return '+' + formatNumber(est, 1);
  return '+' + formatNumber(m.e - a.e, 1);
}
export function visTyre(car, st) {
  const r = car.rec[car.cur];
  if (!race.started || !r || car.cur > race.totalLaps || (st && (st.parked || st.finished)))
    return { k: car.tyre, age: car.age, wear: car.wear };
  if (r.pit && st && st.lane && st.boxDone) return { k: r.pit.newTyre, age: 0, wear: 0 };
  // desgaste en directo: se interpola entre el inicio y el final de la vuelta en curso
  let w = r.wear;
  if (!r.pit && r.e != null && r.e > r.s) {
    const nx = car.rec[car.cur + 1];
    const end = nx && nx.wear != null ? nx.wear : car.cur === race.lap ? car.wear : r.wear;
    w = r.wear + (end - r.wear) * clamp((race.clock - r.s) / (r.e - r.s), 0, 1);
  }
  return { k: r.tyre, age: r.age, wear: w };
}
export function updateHead() {
  const lapn = $('#lapn');
  if (!lapn) return;
  lapn.textContent = `${displayedLap()}/${race.totalLaps}`;
  const wx = $('#wx');
  wx.textContent =
    wetLabel(race.wet) + (race.wet >= 0.08 ? ' · ' + Math.round(race.wet * 100) + ' %' : '');
  wx.classList.toggle('wet', race.wet >= 0.08);
  const scc = $('#scchip');
  scc.hidden = !isSafetyCarVisible() || race.finished;
  const scEnd = race.clock >= race.scWin.inLap;
  scc.classList.toggle('ending', scEnd);
  scc.textContent = scEnd ? 'SC in this lap' : 'Safety Car';
  $('#flag').hidden = !race.finished;
  const pb = $('#playbtn');
  pb.textContent = !race.started
    ? '▶ Salida'
    : race.finished
      ? 'Ver resultados'
      : race.paused
        ? '▶ Seguir'
        : '❚❚ Pausa';
  pb.classList.toggle('primary', !race.started || race.paused || race.finished);
  document
    .querySelectorAll('[data-act=speed]')
    .forEach(b => b.classList.toggle('on', +b.dataset.v === race.speed));
}
// mejor vuelta visible de cada coche (sin vueltas de parada ni de salida de boxes) y la mejor de todas
export function lapBests() {
  const bests = new Map();
  let bestAll = Infinity;
  if (race.started)
    race.cars.forEach(c => {
      let b = Infinity;
      const K = lastK(c);
      for (let x = 2; x <= K; x++) {
        const q = c.rec[x];
        if (!q || q.e == null || q.pit || (c.rec[x - 1] && c.rec[x - 1].pit)) continue;
        b = Math.min(b, q.e - q.s);
      }
      if (b < Infinity) {
        bests.set(c, b);
        bestAll = Math.min(bestAll, b);
      }
    });
  return { bests, bestAll };
}
// última vuelta completada y su color: 'fl' morado (la más rápida), 'pb' verde (mejor personal), '' gris
export function lastLapInfo(car, lb) {
  const k = race.started ? lastK(car) : 0,
    lr = k >= 1 ? car.rec[k] : null,
    lt = lr && lr.e != null ? lr.e - lr.s : null;
  const cls =
    lt == null || lr.pit
      ? ''
      : Math.abs(lt - lb.bestAll) < 1e-6
        ? 'fl'
        : Math.abs(lt - (lb.bests.get(car) || 0)) < 1e-6
          ? 'pb'
          : '';
  return { lt, cls };
}
export function renderTower(live) {
  const lead = live[0];
  const lb = lapBests();
  $('#tower').innerHTML = `<tbody>${live
    .map((x, i) => {
      const car = x.car,
        st = x.st || {};
      const out = car.dnf && (race.done || st.parked);
      let gap;
      if (out) gap = '<span class="muted">OUT</span>';
      else if (!race.started) gap = '';
      else if (i === 0) gap = race.finished ? '<span class="good">Meta</span>' : 'Líder';
      else gap = gapTxt(x, lead, live[i - 1]);
      if (st.lane && !out) gap = '<span class="pit">BOX</span>';
      const vt = visTyre(car, st);
      const { lt, cls: ltc } = lastLapInfo(car, lb);
      const d0 = car.grid - i;
      const mv =
        race.started && !out
          ? d0 > 0
            ? `<span class="up">▲${d0}</span>`
            : d0 < 0
              ? `<span class="dn">▼${-d0}</span>`
              : ''
          : '';
      return `<tr class="${car.player ? 'me' : ''} ${out ? 'dnf' : ''}"><td class="p">${i + 1}</td><td class="sw" style="--tc:${car.team.color}"></td><td class="cd">${car.driver.code}</td><td class="st">${mv}</td><td class="gp">${gap}</td><td class="lt ${ltc}">${lt == null || out ? '' : formatLapTime(lt)}</td><td>${tyre(vt.k, false, 1 - vt.wear)}</td><td class="ag">${vt.age}</td></tr>`;
    })
    .join('')}</tbody>`;
}
export function ctrlKeyOf(live) {
  return (
    race.pc
      .map(car => {
        const i = live.findIndex(x => x.car === car);
        const st = (live[i] && live[i].st) || {};
        const r = car.rec[car.cur];
        return [
          i,
          car.cur,
          car.dnf && (st.parked || race.done),
          car.req,
          car.mode,
          JSON.stringify(car.plan),
          st.lane ? 1 : 0,
          st.boxDone ? 1 : 0,
          st.stopped ? 1 : 0,
          r && r.pit ? 1 : 0,
          JSON.stringify(race.started && !car.dnf ? pendingPit(car, st) : null),
        ].join(',');
      })
      .join('|') +
    '|' +
    race.finished +
    '|' +
    race.started +
    '|' +
    race.done +
    '|' +
    (() => {
      const lb = lapBests();
      return race.pc.map(c => lastLapInfo(c, lb).cls).join(',');
    })()
  );
}
export function renderCtrls(live) {
  let h = race.pc.map((car, k) => dcard(car, k, live)).join('');
  const [a, b] = race.pc;
  const ia = live.findIndex(x => x.car === a),
    ib = live.findIndex(x => x.car === b);
  if (!a.dnf && !b.dnf && Math.abs(ia - ib) === 1 && race.started && !race.finished) {
    const ah = ia < ib ? a : b,
      bh = ah === a ? b : a;
    h += `<div class="panel row" style="grid-column:1/-1;justify-content:space-between"><span><span class="lbl">Orden de equipo</span><br><span style="font-size:14px">${ah.driver.code} va justo delante de ${bh.driver.code}.</span></span><button class="btn" data-act="swap">${ah.driver.code}, deja pasar a ${bh.driver.code}</button></div>`;
  }
  $('#ctrls').innerHTML = h;
}
export function renderOverlay() {
  let ov = '';
  if (!race.started)
    ov = `<div class="overlay"><div class="box"><div class="lights" aria-hidden="true"><i class="lit"></i><i class="lit"></i><i class="lit"></i><i class="lit"></i><i class="lit"></i></div><h2>Coches en parrilla</h2><p class="muted">A velocidad 1× cada vuelta dura lo mismo que en la realidad. Usa 4×, 16× o 60× para acelerar.</p><button class="btn primary big" data-act="go">Salida</button></div></div>`;
  else if (race.done) {
    const top = runningCars().slice(0, 3);
    ov = `<div class="overlay"><div class="box"><div class="eyebrow">Bandera a cuadros</div><div class="podium">${top.map((car, i) => `<div style="--tc:${car.team.color}"><span class="lbl">P${i + 1}</span><b>${car.driver.code}</b><span class="muted" style="font-size:12px">${car.team.short}</span></div>`).join('')}</div><button class="btn primary big" data-act="results">Ver resultados</button></div></div>`;
  }
  $('#overlay').innerHTML = ov;
}
export function refreshUI() {
  if (!race || !$('#rhead')) return;
  const live = liveOrder();
  updateHead();
  renderTower(live);
  const key = ctrlKeyOf(live);
  if (key !== race.ctrlKey) {
    race.ctrlKey = key;
    renderCtrls(live);
  }
  if (race.dlogDirty) {
    race.dlogDirty = false;
    renderDlog();
  }
  if (race.logDirty) {
    race.logDirty = false;
    $('#log').innerHTML = race.log
      .map(
        l =>
          `<li class="${l.kind}"><span class="lv">V${l.lap}</span><span>${escapeHtml(l.text)}</span></li>`
      )
      .join('');
  }
  const ok = (race.started ? 1 : 0) + '|' + (race.done ? 1 : 0);
  if (ok !== race.ovKey) {
    race.ovKey = ok;
    renderOverlay();
  }
}
export const DCATS = {
  pit: 'Paradas',
  strat: 'Estrategia',
  pass: 'Adelantamientos',
  inc: 'Incidentes',
  race: 'Carrera y clima',
};
export function dlogRows() {
  const w = race.dwho;
  return race.dlog.filter(
    e => race.dcats[e.cat] && (w === 'all' || (w === 'mine' ? e.me : (e.who || []).includes(+w)))
  );
}
export function renderDlog() {
  const f = $('#dfil'),
    box = $('#dlog');
  if (!f || !box) return;
  f.innerHTML =
    Object.keys(DCATS)
      .map(
        k =>
          `<button class="btn sm ${race.dcats[k] ? 'on' : ''}" data-act="dcat" data-v="${k}">${DCATS[k]} <span class="mono">${race.dlog.filter(e => e.cat === k).length}</span></button>`
      )
      .join('') +
    `<span class="seg" role="group" aria-label="Filtrar por piloto" style="margin-left:auto">${[['all', 'Todos'], ['mine', 'Mis pilotos'], ...race.pc.map(c => [String(c.di), c.driver.code])].map(([v, l]) => `<button class="btn sm ${String(race.dwho) === v ? 'on' : ''}" data-act="dwho" data-v="${v}">${l}</button>`).join('')}</span>`;
  const rows = dlogRows();
  const show = rows.slice(-300).reverse();
  box.innerHTML = show.length
    ? show
        .map(
          e =>
            `<div class="dl ${e.cat}${e.me ? ' me' : ''}"><span class="lv">V${e.n}</span><span class="dc">${DCATS[e.cat]}</span><span class="tx">${escapeHtml(e.txt)}</span></div>`
        )
        .join('') +
      (rows.length > 300
        ? `<p class="muted" style="font-size:12px;padding:6px">Se muestran las 300 más recientes de ${rows.length}. «Copiar registro» copia todas.</p>`
        : '')
    : '<p class="muted" style="font-size:13px">Todavía no hay decisiones con estos filtros.</p>';
}
export function updateRaceUI() {
  if (!race) return;
  race.ctrlKey = '';
  race.ovKey = '';
  race.logDirty = true;
  refreshUI();
}
export function dcard(car, k, live) {
  const d = car.driver;
  const i = live.findIndex(x => x.car === car);
  const x = live[i];
  const st = x.st || {};
  if (car.dnf && (st.parked || race.done))
    return `<div class="panel dcard" style="--tc:${car.team.color}"><div class="dc-top"><span class="pos">—</span><span class="code">${d.code}</span><span class="muted">${escapeHtml(d.name)}</span></div><p class="bad">Retirado en la vuelta ${car.dnfLap}: ${escapeHtml(car.why.toLowerCase())}.</p></div>`;
  const pos = i + 1,
    ah = live[i - 1],
    bh = live[i + 1];
  const gA = ah ? gapTxt(x, live[0], ah).replace('+', '') : '',
    gB =
      bh && !(bh.car.dnf && bh.st && bh.st.parked) ? gapTxt(bh, live[0], x).replace('+', '') : '';
  const vt = visTyre(car, st);
  const wear = Math.round(vt.wear * 100);
  const wc = wear < 60 ? 'good' : wear < 85 ? 'warn' : 'bad';
  const rate = wearRate({ tyre: vt.k, mode: car.mode, driver: d }) / (race.sc.active ? 0.3 : 1);
  const lapsLeft = Math.max(0, (1 - vt.wear) / rate);
  const curLap = Math.min(car.cur, race.totalLaps),
    untilLap = Math.floor(curLap - 1 + lapsLeft);
  const lifeTxt =
    untilLap >= race.totalLaps
      ? 'llega a meta'
      : untilLap < curLap
        ? 'al límite'
        : 'aguanta hasta la V' + untilLap;
  const lock = race.finished;
  const r = car.rec[car.cur];
  const plan = car.plan
    .map(
      (p, j) => `<div class="stop"><span class="lapv">V${p.lap}</span>→ ${tyre(p.tyre)}
     <button class="btn sm" data-act="plan" data-op="minus" data-car="${k}" data-i="${j}" aria-label="Una vuelta antes" ${lock ? 'disabled' : ''}>−1</button>
     <button class="btn sm" data-act="plan" data-op="plus" data-car="${k}" data-i="${j}" aria-label="Una vuelta después" ${lock ? 'disabled' : ''}>+1</button>
     <button class="btn sm" data-act="plan" data-op="cycle" data-car="${k}" data-i="${j}" ${lock ? 'disabled' : ''}>Compuesto</button>
     <button class="btn sm" data-act="plan" data-op="del" data-car="${k}" data-i="${j}" ${lock ? 'disabled' : ''}>Quitar</button></div>`
    )
    .join('');
  let boxUI = '';
  const pp = race.started && !car.dnf ? pendingPit(car, st) : null;
  if (lock) boxUI = '';
  else if (pp && car.cur <= race.totalLaps && !(st.lane && st.boxDone))
    boxUI = `<div class="boxed"><span>${st.stopped ? 'Parado en el box' : st.lane && pp.lap === car.cur ? 'En el carril de boxes' : pp.lap === car.cur ? 'Entra en boxes esta vuelta' : 'Entra en boxes la próxima vuelta'} · ${TYRES[car.rec[pp.lap].pit.newTyre].name}</span>${pp.locked ? '' : `<button class="btn sm" data-act="unbox" data-car="${k}">Cancelar</button>`}</div>`;
  else if (car.req)
    boxUI = `<div class="boxed"><span>Box en la próxima vuelta · ${TYRES[car.req].name}</span><button class="btn sm" data-act="box" data-car="${k}" data-v="${car.req}">Cancelar</button></div>`;
  else
    boxUI = `<div><div class="lbl" style="margin-bottom:5px">Parar en boxes</div><div class="seg">${TYRE_KEYS.map(t => `<button class="btn sm" data-act="box" data-car="${k}" data-v="${t}" title="${TYRES[t].name}">${tyre(t)}</button>`).join('')}</div></div>`;
  return `<div class="panel dcard" style="--tc:${car.team.color}">
   <div class="dc-top"><span class="pos">P${pos}</span><span class="code">${d.code}</span>${(() => {
     const li = lastLapInfo(car, lapBests());
     return li.lt == null
       ? `<span class="muted" style="font-size:13px">Sale P${car.grid + 1}</span>`
       : `<span class="muted" style="font-size:13px">Última: <span class="lapt ${li.cls}">${formatLapTime(li.lt)}</span></span>`;
   })()}
     <span class="gaps">${ah ? '↑ ' + (gA || '—') : 'Líder'}<br>${bh ? '↓ ' + (gB || '—') : '—'}</span></div>
   <div class="dc-ty">${tyre(vt.k, true, 1 - vt.wear)}<div style="flex:1;display:grid;gap:4px"><div class="row" style="justify-content:space-between;font-size:12.5px"><span>${TYRES[vt.k].name} · ${vt.age} v.</span><span class="mono" title="Estimación con el ritmo elegido">${wear} % · ${lifeTxt}</span></div><div class="meter ${wc}"><i style="width:${clamp(wear, 0, 100)}%"></i></div></div></div>
   <div><div class="lbl" style="margin-bottom:5px">Ritmo</div><div class="seg">${Object.keys(MODES)
     .map(
       m =>
         `<button class="btn sm ${car.mode === m ? 'on' : ''}" data-act="mode" data-car="${k}" data-v="${m}" ${lock ? 'disabled' : ''}>${MODES[m].label}</button>`
     )
     .join('')}</div></div>
   <div><div class="lbl" style="margin-bottom:5px">Paradas planificadas</div><div class="stack" style="gap:6px">${plan || '<span class="muted" style="font-size:13px">Sin paradas previstas.</span>'}
     ${car.plan.length < 3 && !lock ? `<div><button class="btn sm" data-act="plan" data-op="add" data-car="${k}">+ Añadir parada</button></div>` : ''}</div></div>
   ${boxUI}
  </div>`;
}
export function viewResults() {
  const L = game.last,
    circuit = CIRCUITS[L.ci];
  const f = L.fin;
  return `<div class="hq">
   <section class="panel" style="grid-column:1/-1">
     <div class="panel-head"><div><div class="eyebrow">${circuit.place} · Resultado final</div><h2>${circuit.name}</h2></div>${L.fl ? `<span class="muted" style="font-size:13px">Vuelta rápida: <b style="color:var(--fg)">${game.drivers[L.fl.di].code}</b> ${formatLapTime(L.fl.t)}</span>` : ''}</div>
     <div class="scroll"><table class="tbl"><thead><tr><th class="n">Pos</th><th></th><th>Piloto</th><th>Equipo</th><th class="n">Salida</th><th class="n">Paradas</th><th class="n">Tiempo</th><th class="n">Pts</th></tr></thead><tbody>
     ${L.res.map((r, i) => `<tr class="${r.ti === game.player ? 'me' : ''}"><td class="n">${r.pos || '—'}</td><td class="sw" style="--tc:${game.teams[r.ti].color}"></td><td>${escapeHtml(game.drivers[r.di].name)}</td><td class="muted">${game.teams[r.ti].short}</td><td class="n">${r.grid}${r.pos ? ' ' + posMove(r.grid, r.pos) : ''}</td><td class="n">${r.stops}</td><td class="n ${r.dnf ? 'bad' : ''}">${escapeHtml(r.gap)}</td><td class="n">${r.pts || ''}</td></tr>`).join('')}
     </tbody></table></div>
   </section>
   <section class="panel stack">
     <h3>Balance económico</h3>
     <div class="fin">
       <span>Patrocinio</span><span class="n">${formatMoney(f.sponsor)}</span>
       <span>Premios por puntos</span><span class="n">${formatMoney(f.prize)}</span>
       <span>Objetivo: ${escapeHtml(L.obj.text)} ${L.ok ? '<b class="good">✔ cumplido</b>' : '<b class="bad">✘ no cumplido</b>'}</span><span class="n">${formatMoney(f.bonus)}</span>
       <span>Operaciones</span><span class="n">${formatMoney(f.ops)}</span>
       ${f.damage ? `<span>Reparaciones</span><span class="n bad">${formatMoney(f.damage)}</span>` : ''}
       <span class="tot">Total del fin de semana</span><span class="n tot ${L.total >= 0 ? 'good' : 'bad'}">${L.total >= 0 ? '+' : ''}${formatMoney(L.total)}</span>
     </div>
   </section>
   <section class="panel stack">
     <h3>Directiva y pilotos</h3>
     <div class="row" style="align-items:baseline;gap:12px"><span class="big-n ${L.bd >= 0 ? 'good' : 'bad'}">${L.bd >= 0 ? '+' : ''}${L.bd}</span><span class="muted">de confianza · ahora ${Math.round(game.board)} / 100</span></div>
     ${L.morale.map(m => `<div class="row" style="justify-content:space-between"><span><b>${game.drivers[m.di].code}</b> <span class="muted">moral</span></span><span class="mono">${m.before} → <b class="${m.after >= m.before ? 'good' : 'bad'}">${m.after}</b></span></div>`).join('')}
     <button class="btn primary big" data-act="next">${game.board <= 0 ? 'Reunión con la directiva' : game.round >= CIRCUITS.length ? 'Cierre de temporada' : 'Volver a la sede'}</button>
   </section>
  </div>`;
}
export function viewSeason() {
  const se = game.seasonEnd;
  const st = standingsTeams();
  const sd = standingsDrivers();
  const champ = game.drivers[sd[0]];
  const verdict =
    se.diff > 0
      ? 'Has superado el objetivo. La directiva amplía tu contrato y el presupuesto.'
      : se.diff === 0
        ? 'Objetivo cumplido. La directiva confía en ti para otra temporada.'
        : 'No has llegado al objetivo, pero la directiva te da otra oportunidad.';
  return `<div class="hq">
   <section class="panel stack" style="grid-column:1/-1">
     <div class="eyebrow">${calendarLabel(game.cal, game.season)} · Cierre</div>
     <div class="row" style="gap:28px;align-items:flex-end"><div><div class="lbl">Tu posición</div><div class="big-n">P${se.pos}</div></div><div><div class="lbl">Objetivo</div><div class="big-n muted">P${se.target}</div></div><div><div class="lbl">Campeón del mundo</div><div style="font:800 28px/1.1 var(--display);text-transform:uppercase">${escapeHtml(champ.name)}</div></div></div>
     <p style="max-width:62ch">${verdict} Premio por posición: <b class="mono">${formatMoney(se.prize)}</b>. La nueva normativa acerca a los equipos, pero quien más invierta seguirá teniendo ventaja.</p>
     ${game.projects.length ? `<p style="max-width:62ch">En fábrica: ${game.projects.map(p => `${AREAS[p.area]} (${p.kind === 'evo' ? 'evolución' : 'paquete mayor'}), llega en la ronda ${Math.max(0, p.ready - CIRCUITS.length) + 1}`).join(' · ')} de la próxima temporada.</p>` : ''}
     <div class="row"><button class="btn primary big" data-act="newseason">Empezar la ${game.cal && game.cal.type === 'year' ? (SEASONS[game.cal.year + 1] ? 'temporada ' + (game.cal.year + 1) : 'temporada ' + game.cal.year + ' otra vez') : 'temporada ' + (game.season + 1)}</button><button class="btn" data-act="quit">Nueva partida</button></div>
   </section>
   <section class="panel"><h3 style="margin-bottom:8px">Constructores</h3><table class="tbl"><tbody>${st.map((ti, i) => `<tr class="${ti === game.player ? 'me' : ''}"><td class="n">${i + 1}</td><td class="sw" style="--tc:${game.teams[ti].color}"></td><td>${escapeHtml(game.teams[ti].name)}</td><td class="n">${game.teams[ti].points}</td></tr>`).join('')}</tbody></table></section>
   <section class="panel"><h3 style="margin-bottom:8px">Pilotos</h3><table class="tbl"><tbody>${sd.map((di, i) => `<tr class="${Math.floor(di / 2) === game.player ? 'me' : ''}"><td class="n">${i + 1}</td><td class="sw" style="--tc:${game.teams[Math.floor(di / 2)].color}"></td><td>${escapeHtml(game.drivers[di].name)}</td><td class="n">${game.drivers[di].points}</td></tr>`).join('')}</tbody></table></section>
  </div>`;
}
export function viewFired() {
  const pos = standingsTeams().indexOf(game.player) + 1;
  return `<section class="panel stack" style="max-width:640px;margin:8vh auto 0">
    <div class="eyebrow">Comunicado oficial</div><h2>${escapeHtml(playerTeam().name)} prescinde de su director de equipo</h2>
    <p>${escapeHtml(game.firedWhy || '')}</p>
    <p class="muted">${calendarLabel(game.cal, game.season)}, tras ${game.round} ${game.round === 1 ? 'carrera' : 'carreras'}. El equipo era ${pos}.º en el campeonato de constructores con ${playerTeam().points} puntos.</p>
    <div class="row"><button class="btn primary big" data-act="quit">Buscar otro equipo</button></div>
  </section>`;
}
