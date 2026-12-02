import { SEASONS } from './data.js';
import { escapeHtml, formatLapTime, formatMoney } from './util.js';
import { CIRCUITS } from './calendar.js';
import {
  AREAS,
  TYRES,
  calendarLabel,
  game,
  playerTeam,
  standingsDrivers,
  standingsTeams,
} from './state.js';
import { positionChangeHtml } from './sheet.js';
import { canMotivate, isMotivated } from './results.js';
import { saveReplayButtonHtml, viewReplayButtonHtml } from './replay.js';
/* ---------- resultados, fin de temporada y despido ---------- */

// neumáticos de la carrera: el de salida con su letra y, en cada parada, el nuevo con la vuelta dentro
function tyreStintsHtml(stints) {
  if (!stints || !stints.length) return '';
  const badges = stints
    .map((stint, index) => {
      const tyreInfo = TYRES[stint.tyre];
      const text = index === 0 ? tyreInfo.s : stint.lap;
      const title =
        index === 0
          ? `Sale con ${tyreInfo.name.toLowerCase()}`
          : `Parada en la V${stint.lap}: ${tyreInfo.name.toLowerCase()}`;
      return (
        `<span class="ty${index ? ' lap' : ''}" style="--tc:${tyreInfo.color}" ` +
        `title="${title}"><b>${text}</b></span>`
      );
    })
    .join('');
  return `<span class="tyseq stints">${badges}</span>`;
}

// vuelta rápida de la carrera, junto al nombre de quien la hizo
function fastestLapTag(entry, fastestLap) {
  if (!fastestLap || fastestLap.di !== entry.di) return '';
  return (
    ` <span class="fl-tag" title="Vuelta rápida de la carrera">` +
    `⏱ ${formatLapTime(fastestLap.t)}</span>`
  );
}

// fila de la clasificación final de la carrera
function resultRow(entry, fastestLap) {
  const team = game.teams[entry.ti];
  const grid = `${entry.grid}${entry.pos ? ' ' + positionChangeHtml(entry.grid, entry.pos) : ''}`;
  return (
    `<tr class="${entry.ti === game.player ? 'me' : ''}">` +
    `<td class="n">${entry.pos || '—'}</td>` +
    `<td class="sw" style="--tc:${team.color}"></td>` +
    `<td>${escapeHtml(game.drivers[entry.di].name)}${fastestLapTag(entry, fastestLap)}</td>` +
    `<td class="muted">${team.short}</td>` +
    `<td class="n">${grid}</td>` +
    // las ruedas ya dicen cuántas paradas hubo; sin ellas (partidas antiguas), el número
    `<td class="n">${entry.tyres ? tyreStintsHtml(entry.tyres) : entry.stops}</td>` +
    `<td class="n ${entry.dnf ? 'bad' : ''}">${escapeHtml(entry.gap)}</td>` +
    `<td class="n">${entry.pts || ''}</td></tr>`
  );
}

// el jefe de equipo puede motivar a alguno de los dos (o ya ha motivado a uno)
const canShowMotivation = changes =>
  [0, 1].some(index => canMotivate(changes, index) || isMotivated(changes, index));

// cambio de moral de uno de tus pilotos, con el botón para motivarlo
function moraleRow(change, index, changes) {
  const motivated = isMotivated(changes, index);
  const gaveOne = isMotivated(changes, 1 - index);
  const note = motivated
    ? ` <span class="muted">(+1)</span>`
    : gaveOne
      ? ` <span class="muted">(−1)</span>`
      : '';
  // si el motivado es el compañero, este botón quita su motivación; pulsar el propio no hace nada
  const enabled = gaveOne || canMotivate(changes, index);
  const title = motivated
    ? 'Motivado'
    : gaveOne
      ? 'Quitar la motivación del compañero'
      : 'Darle 1 punto de moral de su compañero';
  const button = canShowMotivation(changes)
    ? `<button class="btn sm${motivated ? ' on' : ''}" data-act="motivate" data-j="${index}"` +
      `${enabled ? '' : ' disabled'}` +
      ` title="${title}">` +
      `Motivar</button>`
    : '';
  return (
    `<div class="row" style="justify-content:space-between;gap:8px">` +
    `<span>` +
    `<b>${game.drivers[change.di].code}</b> <span class="muted">moral</span></span>` +
    `<span class="row" style="gap:10px">` +
    `<span class="mono">${change.before} → ` +
    `<b class="${change.after >= change.before ? 'good' : 'bad'}">` +
    `${change.after}</b>${note}</span>${button}</span></div>`
  );
}

// ayuda de la motivación, solo si se puede usar
function moraleHint(changes) {
  return canShowMotivation(changes)
    ? `<p class="muted" style="font-size:13px;margin:0">` +
        `Como jefe de equipo puedes motivar a un piloto con 1 punto de moral ` +
        `de los que ha ganado su compañero.</p>`
    : '';
}

// texto del botón para seguir tras los resultados
function nextStepLabel() {
  if (game.board <= 0) return 'Reunión con la directiva';
  if (game.round >= CIRCUITS.length) return 'Cierre de temporada';
  return 'Volver a la sede';
}

const signed = value => (value >= 0 ? '+' : '');

// resultados de la carrera: clasificación, dinero, directiva y moral
export function viewResults() {
  const last = game.last;
  const circuit = CIRCUITS[last.ci];
  const finance = last.fin;
  const objectiveMet = last.ok
    ? '<b class="good">✔ cumplido</b>'
    : '<b class="bad">✘ no cumplido</b>';
  return (
    `<div class="hq">` +
    `<section class="panel" style="grid-column:1/-1">` +
    `<div class="panel-head"><div>` +
    `<div class="eyebrow">${circuit.place} · Resultado final</div>` +
    `<h2>${circuit.name}</h2></div>` +
    `<div class="row" style="gap:12px;align-items:center;margin-left:auto">` +
    `${viewReplayButtonHtml()}${saveReplayButtonHtml()}</div></div>` +
    `<div class="scroll"><table class="tbl"><thead><tr>` +
    `<th class="n">Pos</th><th></th><th>Piloto</th>` +
    `<th>Equipo</th><th class="n">Salida</th>` +
    `<th class="n">Paradas</th>` +
    `<th class="n">Tiempo</th>` +
    `<th class="n">Pts</th></tr></thead>` +
    `<tbody>${last.res.map(entry => resultRow(entry, last.fl)).join('')}</tbody>` +
    `</table></div></section>` +
    `<section class="panel stack">` +
    `<h3>Balance económico</h3><div class="fin">` +
    `<span>Patrocinio</span>` +
    `<span class="n">${formatMoney(finance.sponsor)}</span>` +
    `<span>Premios por puntos</span>` +
    `<span class="n">${formatMoney(finance.prize)}</span>` +
    `<span>Objetivo: ${escapeHtml(last.obj.text)} ${objectiveMet}</span>` +
    `<span class="n">${formatMoney(finance.bonus)}</span>` +
    `<span>Operaciones</span>` +
    `<span class="n">${formatMoney(finance.ops)}` +
    `</span>` +
    `${
      finance.damage
        ? `<span>Reparaciones</span><span class="n bad">${formatMoney(finance.damage)}</span>`
        : ''
    }` +
    `<span class="tot">Total del fin de semana</span>` +
    `<span class="n tot ${last.total >= 0 ? 'good' : 'bad'}">` +
    `${signed(last.total)}${formatMoney(last.total)}</span></div></section>` +
    `<section class="panel stack">` +
    `<h3>Directiva y pilotos</h3>` +
    `<div class="row" style="align-items:baseline;gap:12px">` +
    `<span class="big-n ${last.bd >= 0 ? 'good' : 'bad'}">${signed(last.bd)}${last.bd}</span>` +
    `<span class="muted">de confianza · ahora ${Math.round(game.board)}` +
    ` / 100</span></div>${last.morale.map(moraleRow).join('')}${moraleHint(last.morale)}` +
    `<button class="btn primary big" data-act="next">` +
    `${nextStepLabel()}</button></section></div>`
  );
}

// valoración de la directiva al cerrar la temporada
function seasonVerdict(difference) {
  if (difference > 0)
    return 'Has superado el objetivo. La directiva amplía tu contrato y el presupuesto.';
  if (difference === 0) return 'Objetivo cumplido. La directiva confía en ti para otra temporada.';
  return 'No has llegado al objetivo, pero la directiva te da otra oportunidad.';
}

// nombre de la temporada siguiente: el año siguiente, el mismo otra vez si no hay más, o la siguiente clásica
function nextSeasonName() {
  if (game.cal && game.cal.type === 'year') {
    if (SEASONS[game.cal.year + 1]) return 'temporada ' + (game.cal.year + 1);
    return 'temporada ' + game.cal.year + ' otra vez';
  }
  return 'temporada ' + (game.season + 1);
}

// mejoras que siguen en fábrica y llegarán la temporada que viene
function projectsInFactory() {
  if (!game.projects.length) return '';
  const projects = game.projects
    .map(
      project =>
        `${AREAS[project.area]}` +
        ` (${project.kind === 'evo' ? 'evolución' : 'paquete mayor'}` +
        `), llega en la ronda ${Math.max(0, project.ready - CIRCUITS.length) + 1}`
    )
    .join(' · ');
  return `<p style="max-width:62ch">En fábrica: ${projects} de la próxima temporada.</p>`;
}

// filas de las clasificaciones finales
function finalTeamRow(teamIndex, position) {
  const team = game.teams[teamIndex];
  return (
    `<tr class="${teamIndex === game.player ? 'me' : ''}">` +
    `<td class="n">${position + 1}</td>` +
    `<td class="sw" style="--tc:${team.color}"></td>` +
    `<td>${escapeHtml(team.name)}</td>` +
    `<td class="n">${team.points}</td></tr>`
  );
}
function finalDriverRow(driverIndex, position) {
  const teamIndex = Math.floor(driverIndex / 2);
  const driver = game.drivers[driverIndex];
  return (
    `<tr class="${teamIndex === game.player ? 'me' : ''}">` +
    `<td class="n">${position + 1}</td>` +
    `<td class="sw" style="--tc:${game.teams[teamIndex].color}"></td>` +
    `<td>${escapeHtml(driver.name)}</td>` +
    `<td class="n">${driver.points}</td></tr>`
  );
}

// cierre de temporada: puesto, objetivo, campeón, premio y clasificaciones
export function viewSeason() {
  const seasonEnd = game.seasonEnd;
  const teamStandings = standingsTeams();
  const driverStandings = standingsDrivers();
  const champion = game.drivers[driverStandings[0]];
  const summary =
    `<div class="row" style="gap:28px;align-items:flex-end">` +
    `<div><div class="lbl">Tu posición</div>` +
    `<div class="big-n">P${seasonEnd.pos}</div></div>` +
    `<div><div class="lbl">Objetivo</div>` +
    `<div class="big-n muted">P${seasonEnd.target}</div></div>` +
    `<div><div class="lbl">Campeón del mundo</div>` +
    `<div style="font:800 28px/1.1 var(--display);text-transform:uppercase">` +
    `${escapeHtml(champion.name)}</div></div></div>`;
  return (
    `<div class="hq">` +
    `<section class="panel stack" style="grid-column:1/-1">` +
    `<div class="eyebrow">${calendarLabel(game.cal, game.season)}` +
    ` · Cierre</div>${summary}` +
    `<p style="max-width:62ch">${seasonVerdict(seasonEnd.diff)}` +
    ` Premio por posición: <b class="mono">${formatMoney(seasonEnd.prize)}</b>. ` +
    `La nueva normativa acerca a los equipos, pero quien más invierta ` +
    `seguirá teniendo ventaja.</p>` +
    `${projectsInFactory()}<div class="row">` +
    `<button class="btn primary big" data-act="newseason">Empezar la ` +
    `${nextSeasonName()}</button>` +
    `<button class="btn" data-act="quit">Nueva partida</button></div></section>` +
    `<section class="panel">` +
    `<h3 style="margin-bottom:8px">Constructores</h3>` +
    `<table class="tbl">` +
    `<tbody>${teamStandings.map(finalTeamRow).join('')}</tbody></table></section>` +
    `<section class="panel">` +
    `<h3 style="margin-bottom:8px">Pilotos</h3>` +
    `<table class="tbl">` +
    `<tbody>${driverStandings.map(finalDriverRow).join('')}</tbody></table></section></div>`
  );
}

// comunicado del despido
export function viewFired() {
  const constructorsPosition = standingsTeams().indexOf(game.player) + 1;
  return (
    `<section class="panel stack" style="max-width:640px;margin:8vh auto 0">` +
    `<div class="eyebrow">Comunicado oficial</div>` +
    `<h2>${escapeHtml(playerTeam().name)} prescinde de su director de equipo</h2>` +
    `<p>${escapeHtml(game.firedWhy || '')}</p>` +
    `<p class="muted">${calendarLabel(game.cal, game.season)}, tras ${game.round}` +
    ` ${game.round === 1 ? 'carrera' : 'carreras'}. ` +
    `El equipo era ${constructorsPosition}` +
    `.º en el campeonato de constructores con ${playerTeam().points} puntos.</p>` +
    `<div class="row">` +
    `<button class="btn primary big" data-act="quit">Buscar ` +
    `otro equipo</button></div></section>`
  );
}
