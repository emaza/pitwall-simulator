import { SEASONS } from './data.js';
import { escapeHtml, formatLapTime, formatMoney } from './util.js';
import { CIRCUITS } from './calendar.js';
import {
  AREAS,
  calendarLabel,
  game,
  playerTeam,
  standingsDrivers,
  standingsTeams,
} from './state.js';
import { positionChangeHtml } from './sheet.js';
/* ---------- resultados, fin de temporada y despido ---------- */
export function viewResults() {
  const L = game.last,
    circuit = CIRCUITS[L.ci];
  const f = L.fin;
  return `<div class="hq">
   <section class="panel" style="grid-column:1/-1">
     <div class="panel-head"><div><div class="eyebrow">${circuit.place} · Resultado final</div><h2>${circuit.name}</h2></div>${L.fl ? `<span class="muted" style="font-size:13px">Vuelta rápida: <b style="color:var(--fg)">${game.drivers[L.fl.di].code}</b> ${formatLapTime(L.fl.t)}</span>` : ''}</div>
     <div class="scroll"><table class="tbl"><thead><tr><th class="n">Pos</th><th></th><th>Piloto</th><th>Equipo</th><th class="n">Salida</th><th class="n">Paradas</th><th class="n">Tiempo</th><th class="n">Pts</th></tr></thead><tbody>
     ${L.res.map((r, i) => `<tr class="${r.ti === game.player ? 'me' : ''}"><td class="n">${r.pos || '—'}</td><td class="sw" style="--tc:${game.teams[r.ti].color}"></td><td>${escapeHtml(game.drivers[r.di].name)}</td><td class="muted">${game.teams[r.ti].short}</td><td class="n">${r.grid}${r.pos ? ' ' + positionChangeHtml(r.grid, r.pos) : ''}</td><td class="n">${r.stops}</td><td class="n ${r.dnf ? 'bad' : ''}">${escapeHtml(r.gap)}</td><td class="n">${r.pts || ''}</td></tr>`).join('')}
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
