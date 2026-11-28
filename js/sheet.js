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
/* ---------- hoja de campeonato y datos ---------- */
// Se abre encima de cualquier pantalla (botón «Campeonato» / «Datos») y pausa la carrera mientras está abierta.

export const gpCountry = circuit => circuit.country;

// puestos ganados (▲) o perdidos (▼) entre la salida y la llegada
export const positionChangeHtml = (gridPosition, finishPosition) => {
  const gained = gridPosition - finishPosition;
  if (gained > 0) return `<span class="up">▲${gained}</span>`;
  if (gained < 0) return `<span class="dn">▼${-gained}</span>`;
  return '<span class="muted">=</span>';
};

// si la hoja está abierta y qué pestaña se ve
export let SHEET = { open: false, tab: 'stand' };

const meClass = teamIndex => (teamIndex === game.player ? 'me' : '');

/* ---------- pestaña «Clasificación» ---------- */

export function sheetStandings() {
  const teamStandings = standingsTeams();
  const driverStandings = standingsDrivers();
  const leaderTeamPoints = game.teams[teamStandings[0]].points;
  const leaderDriverPoints = game.drivers[driverStandings[0]].points;
  const teamWins = teamIndex =>
    game.drivers
      .filter((driver, driverIndex) => Math.floor(driverIndex / 2) === teamIndex)
      .reduce((sum, driver) => sum + driver.wins, 0);
  const teamRow = (teamIndex, position) => {
    const team = game.teams[teamIndex];
    const gap = position ? '−' + (leaderTeamPoints - team.points) : '';
    return (
      `<tr class="${meClass(teamIndex)}">` +
      `<td class="n">${position + 1}</td>` +
      `<td class="sw" style="--tc:${team.color}"></td>` +
      `<td>${escapeHtml(team.name)}</td>` +
      `<td class="n">${team.points}</td>` +
      `<td class="n">${gap}</td>` +
      `<td class="n">${teamWins(teamIndex)}</td>` +
      `<td class="n">${carRank(teamIndex) + 1}.º</td></tr>`
    );
  };
  const driverRow = (driverIndex, position) => {
    const driver = game.drivers[driverIndex];
    const teamIndex = Math.floor(driverIndex / 2);
    const gap = position ? '−' + (leaderDriverPoints - driver.points) : '';
    return (
      `<tr class="${meClass(teamIndex)}">` +
      `<td class="n">${position + 1}</td>` +
      `<td class="sw" style="--tc:${game.teams[teamIndex].color}"></td>` +
      `<td>${escapeHtml(driver.name)} <span ` +
      `class="muted">${game.teams[teamIndex].short}</span></td>` +
      `<td class="n">${driver.points}</td>` +
      `<td class="n">${gap}</td>` +
      `<td class="n">${driver.wins}</td>` +
      `<td class="n">${driver.podiums}</td></tr>`
    );
  };
  return (
    `<div class="split">\n   <section class="panel">` +
    `<h3 style="margin-bottom:8px">Constructores · tras ${game.history.length}` +
    ` de ${CIRCUITS.length} carreras</h3>` +
    `<div class="scroll"><table class="tbl"><thead><tr>` +
    `<th class="n">Pos</th><th></th><th>Equipo</th>` +
    `<th class="n">Pts</th><th class="n">Dif.</th>` +
    `<th class="n">Vict.</th>` +
    `<th class="n">Coche</th></tr></thead><tbody>\n` +
    `   ${teamStandings.map(teamRow).join('')}</tbody></table></div></section>\n` +
    `   <section class="panel">` +
    `<h3 style="margin-bottom:8px">Pilotos</h3>` +
    `<div class="scroll"><table class="tbl"><thead><tr>` +
    `<th class="n">Pos</th><th></th><th>Piloto</th>` +
    `<th class="n">Pts</th><th class="n">Dif.</th>` +
    `<th class="n">Vict.</th>` +
    `<th class="n">Podios</th></tr></thead><tbody>\n` +
    `   ${driverStandings.map(driverRow).join('')}</tbody></table></div></section></div>`
  );
}

/* ---------- pestaña «Resultados» ---------- */

// motivo de abandono abreviado para la tabla
const SHORT_RETIREMENT_REASONS = {
  'Caja de cambios': 'caja',
  Sobrecalentamiento: 'temperatura',
  Electrónica: 'electrónica',
  Hidráulica: 'hidráulica',
};

// color de la posición: podio, puntos o nada
function positionClass(entry) {
  if (entry.pos === 1) return 'p1';
  if (entry.pos === 2) return 'p2';
  if (entry.pos === 3) return 'p3';
  return entry.pts ? 'pts' : '';
}

// celda de un piloto en una carrera: posición o abandono, puestos ganados y paradas
function resultCell(raceResult, driverIndex) {
  // las carreras de versiones antiguas solo guardaban el ganador
  if (!raceResult.res) return '<span class="rp no">·</span>';
  const entry = raceResult.res.find(other => other.di === driverIndex);
  if (!entry) return '<span class="rp no">·</span>';
  const below = text => `<small class="rsub">${text}</small>`;
  if (entry.dnf) {
    const reason = SHORT_RETIREMENT_REASONS[entry.why] || entry.why.toLowerCase();
    return (
      `<span class="rp out" ` +
      `title="${escapeHtml(entry.why)}">Ab.</span>` +
      `${below(escapeHtml(reason) + ' · ' + entry.stops + 'p')}`
    );
  }
  return (
    `<span class="rp ${positionClass(entry)}" title="Salió P${entry.grid} ` +
    `· ${entry.stops} paradas · ${escapeHtml(entry.gap)}">${entry.pos}` +
    `</span>` +
    `${below(positionChangeHtml(entry.grid, entry.pos) + ' ' + entry.stops + 'p')}`
  );
}

// fila del resumen de un gran premio: ganador, podio, vuelta rápida y tus puntos
function grandPrixSummaryRow(raceResult) {
  const circuit = CIRCUITS[raceResult.ci];
  const podium = raceResult.res
    ? raceResult.res
        .slice(0, 3)
        .map(entry => game.drivers[entry.di].code)
        .join(' · ')
    : '—';
  const fastestLap = raceResult.fl
    ? game.drivers[raceResult.fl.di].code + ' ' + formatLapTime(raceResult.fl.t)
    : '—';
  return (
    `<tr><td>${raceResult.round + 1}</td>` +
    `<td>${escapeHtml(circuit.place)} · <span ` +
    `class="muted">${escapeHtml(gpCountry(circuit))}` +
    `</span>${raceResult.wet ? ' · lluvia' : ''}</td>` +
    `<td>${escapeHtml(game.drivers[raceResult.winner].name)}</td>` +
    `<td>${podium}</td><td>${fastestLap}</td>` +
    `<td class="n">${raceResult.pts}</td></tr>`
  );
}

export function sheetResults() {
  const history = game.history;
  const driverStandings = standingsDrivers();
  if (!history.length)
    return (
      `<section class="panel">` +
      `<p class="muted">Todavía no se ha disputado ninguna carrera ` +
      `esta temporada.</p></section>`
    );
  const hasOldRaces = history.some(raceResult => !raceResult.res);
  const raceHeaders = history
    .map(
      raceResult =>
        `<th ` +
        `title="${escapeHtml(CIRCUITS[raceResult.ci].name)}">` +
        `${CIRCUITS[raceResult.ci].code}${raceResult.wet ? ' ☂' : ''}</th>`
    )
    .join('');
  const driverRow = driverIndex => {
    const teamIndex = Math.floor(driverIndex / 2);
    const cells = history
      .map(raceResult => `<td>${resultCell(raceResult, driverIndex)}</td>`)
      .join('');
    return (
      `<tr class="${meClass(teamIndex)}">` +
      `<td>${game.drivers[driverIndex].code}</td>` +
      `<td class="sw" style="--tc:${game.teams[teamIndex].color}"></td>${cells}` +
      `<td class="n">${game.drivers[driverIndex].points}</td></tr>`
    );
  };
  const oldRacesNote = hasOldRaces
    ? ' Las carreras disputadas antes de esta versión solo guardaron el ganador (·).'
    : '';
  return (
    `<section class="panel">` +
    `<h3 style="margin-bottom:8px">Resultados carrera a carrera</h3>\n` +
    `   <p class="muted" style="font-size:12.5px;margin-bottom:8px">Posición ` +
    `final de cada piloto. ` +
    `Debajo: puestos ganados (<span ` +
    `class="up">▲</span>) o perdidos (<span class="dn">▼</span>) respecto a ` +
    `la salida y número de paradas (1p, 2p…). ` +
    `«Ab.» = abandono, con el motivo.` +
    `${oldRacesNote}` +
    `</p>\n` +
    `   <div class="scroll"><table class="tbl rmat">` +
    `<thead><tr><th>Piloto</th>` +
    `<th></th>${raceHeaders}<th class="n">Pts</th></tr></thead>` +
    `<tbody>\n` +
    `   ${driverStandings.map(driverRow).join('')}\n` +
    `   </tbody></table></div></section>\n` +
    `   <section class="panel">` +
    `<h3 style="margin-bottom:8px">Resumen de cada gran premio</h3>` +
    `<div class="scroll"><table class="tbl"><thead><tr>` +
    `<th>Ronda</th><th>Gran premio</th><th>Ganador</th>` +
    `<th>Podio</th><th>Vuelta rápida</th>` +
    `<th class="n">Tus puntos</th></tr></thead>` +
    `<tbody>\n` +
    `   ${history.map(grandPrixSummaryRow).join('')}</tbody></table></div></section>`
  );
}

/* ---------- pestaña «Equipos y pilotos» ---------- */

// barra de 60 a 100 (mínimo 2 % para que se vea)
const statWidth = level => clamp(((level - 60) / 40) * 100, 2, 100);

// ficha de un equipo: áreas del coche, mecánicos, dinero y pilotos
function teamBox(teamIndex, position) {
  const team = game.teams[teamIndex];
  const areaBars = ['aero', 'engine', 'chassis', 'rel']
    .map(
      area =>
        `<span>${AREAS[area]}</span><div class="meter">` +
        `<i style="width:${statWidth(team[area])}%"></i></div>` +
        `<b>${formatNumber(team[area], 1)}</b>`
    )
    .join('');
  const crewBar =
    `<span>Mecánicos</span><div class="meter">` +
    `<i style="width:${statWidth(team.crew)}%"></i></div>` +
    `<b>${Math.round(team.crew)}</b>`;
  const myMoney =
    teamIndex === game.player
      ? `<span>Tu presupuesto ahora</span><b>${formatMoney(game.money)}</b>`
      : '';
  const driverRows = teamDrivers(teamIndex)
    .map(driverIndex => {
      const driver = game.drivers[driverIndex];
      return (
        `<tr><td>${escapeHtml(driver.name)}</td>` +
        `<td class="n">${driver.pace}</td>` +
        `<td class="n">${driver.cons}</td>` +
        `<td class="n">${driver.tyre}</td>` +
        `<td class="n">${driver.morale}</td>` +
        `<td class="n">${driver.points}</td></tr>`
      );
    })
    .join('');
  return (
    `<div class="tbox" style="--tc:${team.color}">` +
    `<div class="row" style="justify-content:space-between">` +
    `<b style="font:800 20px/1 ` +
    `var(--display);text-transform:uppercase">${escapeHtml(team.name)}</b>` +
    `<span class="mono">${position + 1}.º · ${team.points} pts</span></div>\n` +
    `     <div class="stats" style="--tc:${team.color}">${areaBars}${crewBar}</div>\n` +
    `     <div class="kv"><span>Media del coche</span>` +
    `<b>${formatNumber(averageCarLevel(team), 1)} (${carRank(teamIndex) + 1}.º)</b>` +
    `<span>Patrocinio por carrera</span>` +
    `<b>${formatMoney(team.sponsor)}</b>` +
    `<span>Presupuesto base</span>` +
    `<b>${formatMoney(team.money)}</b>${myMoney}</div>\n` +
    `     <table class="tbl"><thead><tr><th>Piloto</th>` +
    `<th class="n">Ritmo</th><th class="n">Regul.</th>` +
    `<th class="n">Neum.</th><th class="n">Moral</th>` +
    `<th class="n">Pts</th></tr></thead><tbody>\n` +
    `     ${driverRows}</tbody></table></div>`
  );
}

export function sheetTeams() {
  const teamBoxes = standingsTeams().map(teamBox).join('');
  return (
    `<p class="muted" style="font-size:13px">Valores actuales de cada coche ` +
    `(sobre 100) y de sus pilotos. ` +
    `Los rivales también desarrollan su coche después de cada carrera.</p>` +
    `<div class="tgrid">${teamBoxes}</div>`
  );
}

/* ---------- pestaña «Tu equipo» ---------- */

// resumen de la última carrera (dinero, objetivo, directiva y moral)
function lastRaceSummary(last) {
  if (!last) return '<p class="muted">Aún no hay carreras.</p>';
  const morale = last.morale
    .map(change => game.drivers[change.di].code + ' ' + change.before + '→' + change.after)
    .join(' · ');
  return (
    `<div class="kv">\n     <span>Gran premio</span>` +
    `<b>${escapeHtml(CIRCUITS[last.ci].name)}</b>\n` +
    `     <span>Patrocinio</span>` +
    `<b>${formatMoney(last.fin.sponsor)}</b>` +
    `<span>Premios por puntos</span>` +
    `<b>${formatMoney(last.fin.prize)}</b>\n` +
    `     <span>Objetivo</span>` +
    `<b>${escapeHtml(last.obj.text)} · ${last.ok ? 'cumplido' : 'no cumplido'}` +
    ` (${formatMoney(last.fin.bonus)})</b>\n` +
    `     <span>Operaciones y daños</span>` +
    `<b>${formatMoney(last.fin.ops + last.fin.damage)}</b>` +
    `<span>Balance</span>` +
    `<b>${formatMoney(last.total)}</b>\n` +
    `     <span>Confianza</span>` +
    `<b>${last.bd >= 0 ? '+' : ''}${last.bd}</b>\n` +
    `     <span>Moral</span><b>${morale}</b></div>`
  );
}

export function sheetMyTeam() {
  const team = playerTeam();
  const expectedPoints = formatNumber(EXPECTED_POINTS[clamp(game.target - 1, 0, 9)], 1);
  const sponsorObjective = game.objective
    ? escapeHtml(game.objective.text) + ' (+' + formatMoney(game.objective.bonus) + ')'
    : '—';
  const projects = game.projects.length
    ? game.projects
        .map(
          project =>
            `${AREAS[project.area]}` +
            ` (${project.kind === 'evo' ? 'evolución' : 'paquete mayor'}` +
            `, ronda ${project.ready + 1})`
        )
        .join(' · ')
    : 'ninguno';
  const pointsPerRace = game.history.length
    ? game.history
        .map(
          raceResult => `<span class="tag">${CIRCUITS[raceResult.ci].code} ${raceResult.pts}</span>`
        )
        .join('')
    : '<span class="muted">—</span>';
  return (
    `<div class="split">\n` +
    `   <section class="panel stack"><h3>Tu equipo</h3>` +
    `<div class="kv">\n` +
    `     <span>Temporada / ronda</span>` +
    `<b>T${game.season} · ${Math.min(game.round + 1, CIRCUITS.length)}` +
    ` de ${CIRCUITS.length}</b>\n` +
    `     <span>Presupuesto</span>` +
    `<b>${formatMoney(game.money)}</b>\n` +
    `     <span>Confianza de la directiva</span>` +
    `<b>${Math.round(game.board)} / 100</b>\n` +
    `     <span>Objetivo de la directiva</span>` +
    `<b>P${game.target} constructores (puntos esperados por carrera: ${expectedPoints})</b>\n` +
    `     <span>Objetivo del patrocinador</span>` +
    `<b>${sponsorObjective}</b>\n` +
    `     <span>Mecánicos</span>` +
    `<b>` +
    `${Math.round(team.crew)}` +
    `${game.crewTrainedRound === game.round ? ' (ya entrenados esta ronda)' : ''}` +
    `</b>\n` +
    `     <span>Proyectos en fábrica</span>` +
    `<b>${projects}</b>\n   </div></section>\n` +
    `   <section class="panel stack">` +
    `<h3>Última carrera</h3>${lastRaceSummary(game.last)}</section></div>\n` +
    `   <section class="panel">` +
    `<h3 style="margin-bottom:8px">Tus puntos por carrera</h3>` +
    `<div class="row">${pointsPerRace}</div></section>`
  );
}

/* ---------- pestaña «Calendario» ---------- */

function wearLabel(wear) {
  if (wear >= 1.2) return 'Alto';
  if (wear >= 0.95) return 'Medio';
  return 'Bajo';
}

// estado de una ronda: quién ganó, la siguiente o pendiente
function roundStatus(raceResult, roundIndex) {
  if (raceResult) return 'Ganó ' + game.drivers[raceResult.winner].code;
  if (roundIndex === game.round) return 'Siguiente';
  return '—';
}

// fila del calendario con las características de cada circuito
function calendarRow(circuit, roundIndex, raceByRound) {
  const raceResult = raceByRound.get(roundIndex);
  const advantage = twoStopAdvantage(circuit);
  return (
    `<tr class="${roundIndex === game.round && !raceResult ? 'me' : ''}">` +
    `<td>${roundIndex + 1}</td>` +
    `<td class="mono" ` +
    `style="font-size:12px;white-space:nowrap">` +
    `${circuit.date ? formatDate(circuit.date) : '—'}</td>` +
    `<td>${escapeHtml(circuit.name)}<br>` +
    `<span class="muted" style="font-size:12.5px">${escapeHtml(circuit.place)}` +
    ` · ${escapeHtml(gpCountry(circuit))}</span></td>` +
    `<td class="n">${circuit.laps} <span class="muted">(${circuit.realLaps})</span></td>` +
    `<td>${wearLabel(circuit.wear)} (×${formatNumber(circuit.wear, 2)})</td>` +
    `<td>${formatNumber(circuit.pass, 2)}</td>` +
    `<td class="n">${formatProbability(circuit.sc)}/v</td>` +
    `<td class="n">${Math.round(circuit.rain * 100)} %</td>` +
    `<td class="n">${formatNumber(circuit.pitLoss + 2.4, 1)} s</td>` +
    `<td class="n">${(advantage >= 0 ? '+' : '') + formatNumber(advantage, 1)} s</td>` +
    `<td>${roundStatus(raceResult, roundIndex)}</td></tr>`
  );
}

export function sheetCalendar() {
  const raceByRound = new Map(game.history.map(raceResult => [raceResult.ci, raceResult]));
  const calendarRows = CIRCUITS.map((circuit, roundIndex) =>
    calendarRow(circuit, roundIndex, raceByRound)
  ).join('');
  return (
    `<section class="panel"><div class="scroll">` +
    `<table class="tbl"><thead><tr><th>Ronda</th>` +
    `<th>Fecha</th><th>Gran premio</th>` +
    `<th class="n">Vueltas</th><th>Desgaste</th>` +
    `<th>Adelantar</th><th class="n">Safety Car</th>` +
    `<th class="n">Lluvia</th><th class="n">Boxes</th>` +
    `<th class="n">2 paradas vs 1</th>` +
    `<th>Estado</th></tr></thead><tbody>\n` +
    `   ` +
    `${calendarRows}` +
    `</tbody></table></div>\n` +
    `   <p class="muted" style="font-size:12.5px;margin-top:8px">«2 paradas vs ` +
    `1»: diferencia estimada entre la mejor estrategia de 2 paradas y la mejor de ` +
    `1 (negativo = conviene parar dos veces). ` +
    `Es la que usan los rivales para decidir su plan.</p></section>`
  );
}

/* ---------- datos ocultos (al final de cada pestaña, plegados) ---------- */

// lluvia que de verdad va a caer este fin de semana
function realRainText(rain) {
  if (!rain) return 'no lloverá';
  const start = rain.start === 0 ? 'llueve desde la salida' : 'desde la V' + rain.start;
  return start + `, ${rain.dur} v., intensidad ${formatPercent(rain.peak)}`;
}

// lo que el jugador no ve: cargas ideales, lluvia real, vida real de las gomas y errores de los rivales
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
          .map((driverIndex, slot) => game.drivers[driverIndex].code + ' ' + weekend.idealD[slot])
          .join(' · '),
      ],
      ['Lluvia prevista (real)', realRainText(weekend.rain)],
      [
        'Vida real de los neumáticos',
        ['S', 'M', 'H']
          .map(
            tyreKey =>
              TYRES[tyreKey].name + ' ' + formatNumber(tyreLifeAt(tyreKey, circuit, 84), 1) + ' v.'
          )
          .join(' · '),
      ],
      [
        'Error de reglaje de los rivales',
        game.teams
          .map((team, teamIndex) =>
            teamIndex === game.player ? '' : team.short + ' ' + weekend.aiErr[teamIndex]
          )
          .filter(Boolean)
          .join(' · '),
      ]
    );
  }
  const preference = driver => {
    if (driver.pref == null) return '?';
    return (driver.pref > 0 ? '+' : '') + driver.pref;
  };
  rows.push([
    'Preferencia de carga de cada piloto',
    game.drivers.map(driver => driver.code + ' ' + preference(driver)).join(' · '),
  ]);
  const rowsHtml = rows.map(([label, value]) => `<span>${label}</span><b>${value}</b>`).join('');
  return (
    `<details class="spoil panel">` +
    `<summary>Datos ocultos (destripan parte del juego)</summary>` +
    `<div class="kv" style="margin-top:10px">${rowsHtml}</div></details>`
  );
}

/* ---------- abrir, cerrar y pintar la hoja ---------- */

const SHEET_TABS = {
  stand: { label: 'Clasificación', render: sheetStandings },
  results: { label: 'Resultados', render: sheetResults },
  teams: { label: 'Equipos y pilotos', render: sheetTeams },
  mine: { label: 'Tu equipo', render: sheetMyTeam },
  cal: { label: 'Calendario', render: sheetCalendar },
};

export function renderSheet() {
  const element = document.getElementById('sheet');
  if (!element) return;
  if (!SHEET.open || !game.teams) {
    element.innerHTML = '';
    return;
  }
  const body = SHEET_TABS[SHEET.tab].render();
  const tabButtons = Object.keys(SHEET_TABS)
    .map(
      tab =>
        `<button class="btn sm ${SHEET.tab === tab ? 'on' : ''}" ` +
        `data-act="sheettab" data-v="${tab}">${SHEET_TABS[tab].label}</button>`
    )
    .join('');
  element.innerHTML =
    `<div class="sheet-bg" data-act="sheetbg">` +
    `<div class="sheet-in" role="dialog" aria-modal="true" aria-label="Campeonato">\n` +
    `    <div class="sheet-head">` +
    `<b style="font:800 20px/1 ` +
    `var(--display);text-transform:uppercase">` +
    `${calendarLabel(game.cal, game.season)}</b>` +
    `<div class="tabs">${tabButtons}</div>` +
    `<button class="btn sm" data-act="sheetclose">Cerrar</button></div>\n` +
    `    <div class="sheet-body">${body}${sheetHidden()}</div></div></div>`;
}

// abre la hoja; si la carrera estaba en marcha, la pausa hasta cerrarla
export function openSheet() {
  SHEET.open = true;
  if (race && race.started && !race.paused && !race.finished) {
    race.paused = true;
    race.pausedBySheet = true;
    updateRaceUI();
  }
  renderSheet();
}
export function closeSheet() {
  SHEET.open = false;
  renderSheet();
  if (race && race.pausedBySheet) {
    race.pausedBySheet = false;
    race.paused = false;
    updateRaceUI();
  }
}
