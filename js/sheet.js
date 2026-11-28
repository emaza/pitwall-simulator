import { clamp, escapeHtml, formatLapTime, formatMoney, formatNumber } from './util.js';
import { CIRCUITS } from './calendar.js';
import {
  AREAS,
  EXPECTED_POINTS,
  TYRES,
  averageCarLevel,
  calendarLabel,
  carRank,
  formatDate,
  game,
  playerTeam,
  race,
  standingsDrivers,
  standingsTeams,
  teamDrivers,
  tyreLifeAt,
} from './state.js';
import { ensureWeekendSetup } from './game.js';
import { formatPercent, formatProbability, twoStopAdvantage } from './physics.js';
import { updateRaceUI } from './race-view.js';
/* ---------- vista de campeonato y datos ---------- */
export const gpCountry = c => c.country;
export const positionChangeHtml = (grid, pos) => {
  const d = grid - pos;
  return d > 0
    ? `<span class="up">▲${d}</span>`
    : d < 0
      ? `<span class="dn">▼${-d}</span>`
      : '<span class="muted">=</span>';
};
export let SHEET = { open: false, tab: 'stand' };
export function sheetStandings() {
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
    return `<span class="rp ${c}" title="Salió P${r.grid} · ${r.stops} paradas · ${escapeHtml(r.gap)}">${r.pos}</span>${sub(positionChangeHtml(r.grid, r.pos) + ' ' + r.stops + 'p')}`;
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
export function sheetMyTeam() {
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
export function sheetCalendar() {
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
    stand: sheetStandings,
    results: sheetResults,
    teams: sheetTeams,
    mine: sheetMyTeam,
    cal: sheetCalendar,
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
