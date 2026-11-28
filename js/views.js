import { CLASSIC, DRIVER_DEFS, GPS, REAL_WX, SEASONS, TEAM_DEFS, TRACKS } from './data.js';
import { clamp, escapeHtml, formatMoney, formatNumber } from './util.js';
import { CIRCUITS, YEARS, calendarFor, latestAt, makeCircuit } from './calendar.js';
import {
  AREAS,
  ENDED,
  TYRES,
  areaRank,
  calendarLabel,
  carRank,
  formatDate,
  game,
  playerTeam,
  saved,
  standingsDrivers,
  standingsTeams,
  teamDrivers,
} from './state.js';
import { projectCost } from './game.js';
/* ---------- vistas ---------- */
export function tyreBadge(k, lg, left) {
  const T = TYRES[k];
  const l = left == null ? 1 : clamp(left, 0, 1);
  return `<span class="ty${lg ? ' lg' : ''}${left != null && left <= 0 ? ' dead' : ''}" style="--tc:${T.color};--left:${l.toFixed(3)}" title="${T.name}${left != null ? ' · ' + Math.round(l * 100) + ' % de vida' : ''}"><b>${T.s}</b></span>`;
}
export function ratingDots(v) {
  const n = clamp(Math.round(v), 1, 5);
  return `<span class="dots">${'●'.repeat(n)}<s>${'●'.repeat(5 - n)}</s></span>`;
}
export function circuitTraits(c) {
  const lvl = (v, a) => a[v];
  const wearTxt = c.wear >= 1.2 ? 'Alto' : c.wear >= 0.95 ? 'Medio' : 'Bajo';
  const passTxt =
    c.pass >= 1.1
      ? 'Fácil'
      : c.pass >= 0.7
        ? 'Normal'
        : c.pass >= 0.3
          ? 'Difícil'
          : 'Casi imposible';
  return `<div class="traits">
   <div class="trait"><span>Aerodinámica</span>${ratingDots(c.w[0] * 10)}</div>
   <div class="trait"><span>Motor</span>${ratingDots(c.w[1] * 8)}</div>
   <div class="trait"><span>Chasis</span>${ratingDots(c.w[2] * 8)}</div>
   <div class="trait"><span>Vueltas</span><b>${c.laps}</b></div>
   <div class="trait"><span>Desgaste</span><b>${wearTxt}</b></div>
   <div class="trait"><span>Adelantar</span><b>${passTxt}</b></div>
   <div class="trait"><span>Pérdida en boxes</span><b>${formatNumber(c.pitLoss + 2.4, 0)} s</b></div>
   <div class="trait"><span>Safety Car</span><b>${c.sc >= 0.015 ? 'Frecuente' : c.sc >= 0.01 ? 'Posible' : 'Raro'}</b></div>
   <div class="trait"><span>Lluvia (histórico)</span><b>${Math.round(c.rain * 100)} %</b></div>
  </div>`;
}
export function topBar() {
  const t = playerTeam();
  const b = game.board;
  const bc = b >= 60 ? 'good' : b >= 30 ? 'warn' : 'bad';
  const rd =
    game.phase === 'season' || game.phase === 'fired'
      ? 'Fin'
      : `${Math.min(game.round + 1, CIRCUITS.length)}/${CIRCUITS.length}`;
  if (game.mode === 'single')
    return `<header class="bar${game.phase === 'race' ? ' in-race' : ''}"><div class="bar-in gut">
    <div class="brand"><span class="livery"></span>${escapeHtml(t.name)}</div>
    <div class="bstat"><span>${calendarLabel(game.cal)}</span><b>${escapeHtml(CIRCUITS[0].name)}</b></div>
    <div class="grow"></div><button class="btn sm" data-act="sheet">Datos</button><button class="btn sm" data-act="menu" title="Sonido y salir" aria-haspopup="true" aria-expanded="false">⌂ Menú ▾</button></div></header>`;
  return `<header class="bar${game.phase === 'race' ? ' in-race' : ''}"><div class="bar-in gut">
    <div class="brand"><span class="livery"></span>${escapeHtml(t.name)}</div>
    <div class="bstat"><span>${calendarLabel(game.cal, game.season)}</span><b>Ronda ${rd}</b></div>
    <div class="bstat"><span>Presupuesto</span><b>${formatMoney(game.money)}</b></div>
    <div class="bstat"><span>Objetivo</span><b>P${game.target} constructores</b></div>
    <div class="grow"></div>
    <button class="btn sm" data-act="sheet">Campeonato</button>
    <button class="btn sm" data-act="menu" title="Sonido y salir" aria-haspopup="true" aria-expanded="false">⌂ Menú ▾</button>
    <div class="conf"><div class="bstat"><span>Confianza de la directiva</span><b>${Math.round(b)} / 100</b></div><div class="meter ${bc}"><i style="width:${b}%"></i></div></div>
  </div></header>`;
}
export function viewIntro() {
  const cont = saved && saved.phase && saved.phase !== 'intro' && saved.teams;
  return `<section class="hero"><div class="hero-in gut">
    <div class="lights" aria-hidden="true"><i class="lit"></i><i class="lit"></i><i class="lit"></i><i class="lit"></i><i class="lit"></i></div>
    <div class="eyebrow">Simulador de director de equipo</div>
    <h1>Muro de<span>Boxes</span></h1>
    <p class="lede">Diriges una escudería en los calendarios reales de 2020 a 2026, o en una carrera suelta en cualquiera de sus 32 circuitos. Repartes el presupuesto entre aerodinámica, motor, chasis y fiabilidad, preparas cada fin de semana y, el domingo, decides desde el muro cuándo parar, qué neumático poner y cuándo atacar.</p>
    <div class="row">
      ${cont ? `<button class="btn primary big" data-act="continue">Continuar · ${escapeHtml(saved.teams[saved.player].name)} · ${calendarLabel(saved.cal, saved.season)}${saved.mode === 'single' ? '' : ' · R' + (saved.round + 1)}</button>` : ''}
      <button class="btn ${cont ? '' : 'primary'} big" data-act="choose">Nueva partida</button>
    </div>
  </div></section>
  <main class="wrap gut"><div class="howto">
    <div><b>La sede</b><p>Invierte en evoluciones rápidas o paquetes grandes, entrena a los mecánicos y cuida la confianza de la directiva. Si llega a cero, estás fuera.</p></div>
    <div><b>Libres</b><p>Prueba reglajes de carga aerodinámica y escucha a tus pilotos. Cada tanda también afina la estimación de vida de los neumáticos.</p></div>
    <div><b>Clasificación</b><p>Elige el riesgo de la vuelta: una vuelta al límite gana décimas, pero un error te manda al fondo de la parrilla.</p></div>
    <div><b>Carrera</b><p>Safety Car, lluvia, averías y desgaste. Cambia el plan de paradas en directo, ajusta el ritmo y da órdenes de equipo.</p></div>
  </div></main>`;
}
export function hasSaved() {
  return !!(saved && saved.teams && saved.mode !== 'single' && !ENDED.includes(saved.phase));
}
export function savedLabel() {
  if (!hasSaved()) return '';
  const t = saved.teams[saved.player];
  return `${t.name} · ${calendarLabel(saved.cal, saved.season)}${saved.mode === 'single' ? '' : ' · ronda ' + Math.min(saved.round + 1, calendarFor(saved.cal).length)}`;
}
export function viewMode() {
  const yc =
    `<button class="mcard" data-act="pickmode" data-kind="classic"><span class="mbig">Clásica</span><span>10 grandes premios</span><span class="muted">La temporada corta original del juego</span><span class="mcodes">${CLASSIC.map(r => GPS[r[0]].code).join(' ')}</span></button>` +
    YEARS.map(y => {
      const L = SEASONS[y];
      return `<button class="mcard" data-act="pickmode" data-kind="year" data-v="${y}"><span class="mbig">${y}</span><span>${L.length} grandes premios</span><span class="muted">${formatDate(L[0][0])} – ${formatDate(L[L.length - 1][0])}</span><span class="mcodes">${L.map(r => (GPS[r[1]] || {}).code).join(' ')}</span></button>`;
    }).join('');
  const tr = Object.keys(TRACKS).sort(
    (a, b) =>
      TRACKS[a].country.localeCompare(TRACKS[b].country, 'es') ||
      TRACKS[a].place.localeCompare(TRACKS[b].place, 'es')
  );
  const tc = tr
    .map(k => {
      const t = TRACKS[k],
        l = latestAt(k),
        c = makeCircuit(l && l.gp, k, l ? l.realLaps : 58, null);
      const runs = [];
      YEARS.slice()
        .sort((a, b) => a - b)
        .forEach(y =>
          SEASONS[y].forEach((r, i) => {
            if (r[2] === k) runs.push({ y, rd: i + 1, gp: r[1] });
          })
        );
      const dup = y => runs.filter(x => x.y === y).length > 1;
      return `<div class="ccard"><button class="cmain" data-act="pickmode" data-kind="single" data-v="${k}" title="Sin año: tiempo al azar"><canvas class="trk" data-track="${k}" aria-hidden="true"></canvas><b>${escapeHtml(t.place)}</b><span class="muted">${escapeHtml(t.country)}</span></button>
      <div class="cyears">${runs.map(x => `<button class="ychip" data-act="pickmode" data-kind="single" data-v="${k}" data-year="${x.y}" data-round="${x.rd}" title="${escapeHtml((GPS[x.gp] || {}).name || '')} ${x.y}">${x.y}${dup(x.y) ? ' ' + ((GPS[x.gp] || {}).code || '') : ''}</button>`).join('')}</div></div>`;
    })
    .join('');
  return `<main class="wrap gut stack">
   <div class="row" style="justify-content:space-between"><div><div class="eyebrow">Nueva partida</div><h2>¿Qué quieres correr?</h2></div><button class="btn sm" data-act="intro">Volver</button></div>
   ${hasSaved() ? `<div class="obj" style="border-color:var(--amber);border-style:solid"><div><div class="eyebrow" style="color:var(--amber)">Tienes una temporada guardada</div><p>${escapeHtml(savedLabel())}. Si empiezas otra temporada, se borrará. Una carrera suelta no la toca.</p></div><button class="btn" data-act="continue">Continuar la guardada</button></div>` : ''}
   <h3>Temporada completa</h3>
   <p class="muted" style="font-size:13.5px">El calendario real de cada año, con sus fechas y circuitos. Al terminar puedes seguir con la temporada siguiente.</p>
   <div class="mgrid">${yc}</div>
   <h3 style="margin-top:12px">Carrera suelta</h3>
   <p class="muted" style="font-size:13.5px">Un solo fin de semana (libres, clasificación, estrategia y carrera) en el circuito que elijas. Pulsa un año para correr ese gran premio con sus datos reales (nombre, fecha, vueltas y el tiempo que hizo ese día); pulsando el circuito, el tiempo sale al azar.</p>
   <div class="cgrid">${tc}</div>
   <p class="muted" style="font-size:12px">Calendarios: F1DB (CC BY 4.0). Tiempo real: OpenF1 (estación del circuito) y Open-Meteo.com (CC BY 4.0). Trazados: f1-circuits de Tomislav Bacinger (MIT). Equipos y pilotos ficticios.</p>
  </main>`;
}
export function viewSingleEnd() {
  const L = game.last,
    circuit = CIRCUITS[0];
  const mine = L.res.filter(r => r.ti === game.player);
  return `<section class="panel stack" style="max-width:720px;margin:4vh auto 0">
    <div class="eyebrow">${calendarLabel(game.cal)} · ${escapeHtml(circuit.place)}, ${escapeHtml(circuit.country)}${circuit.date ? ' · ' + formatDate(circuit.date) : ''}</div><h2>${escapeHtml(circuit.name)}</h2>
    <div class="row" style="gap:28px">${mine.map(r => `<div><div class="lbl">${game.drivers[r.di].code}</div><div class="big-n ${r.dnf ? 'bad' : ''}">${r.dnf ? 'Ab.' : 'P' + r.pos}</div><div class="muted" style="font-size:13px">Salió P${r.grid} · ${r.stops} ${r.stops === 1 ? 'parada' : 'paradas'}${r.pts ? ' · ' + r.pts + ' pts' : ''}</div></div>`).join('')}</div>
    <p>Ganador: <b>${escapeHtml(game.drivers[L.res[0].di].name)}</b> (${escapeHtml(game.teams[L.res[0].ti].name)}).</p>
    <div class="row"><button class="btn primary big" data-act="again">Repetir esta carrera</button><button class="btn" data-act="choose">Elegir otra</button><button class="btn" data-act="intro">Menú</button></div>
  </section>`;
}
export function viewTeams() {
  const tiers = [
    'Favorito',
    'Favorito',
    'Favorito',
    'Aspirante',
    'Aspirante',
    'Aspirante',
    'Zona media',
    'Zona media',
    'Supervivencia',
    'Supervivencia',
  ];
  const tierC = ['good', 'good', 'good', '', '', '', 'warn', 'warn', 'bad', 'bad'];
  return `<main class="wrap gut stack">
   <div class="row" style="justify-content:space-between"><div><div class="eyebrow">Nueva partida · ${game.pending ? (game.pending.type === 'single' ? 'Carrera suelta en ' + escapeHtml(TRACKS[game.pending.track].place) + (game.pending.year ? ' · ' + escapeHtml(calendarFor(game.pending)[0].name) + ' ' + game.pending.year + ' con su tiempo real' : '') : calendarLabel(game.pending) + ' · ' + calendarFor(game.pending).length + ' GP') : ''}</div><h2>Elige tu escudería</h2></div><button class="btn sm" data-act="choose">Volver</button></div>
   ${
     game.confirm != null && hasSaved()
       ? `<div class="modal-bg"><div class="modal" role="alertdialog" aria-modal="true" aria-labelledby="mdl-t" aria-describedby="mdl-d">
     <div class="eyebrow" id="mdl-t" style="color:var(--bad)">Se borrará tu partida guardada</div>
     <p id="mdl-d">Vas a empezar con <b>${escapeHtml(TEAM_DEFS[game.confirm].name)}</b>. La partida en curso (<b>${escapeHtml(savedLabel())}</b>) se perderá y no se puede recuperar.</p>
     <div class="modal-acts"><button class="btn primary" data-act="pickteam" data-i="${game.confirm}" style="background:var(--bad);border-color:var(--bad);color:#fff">Empezar y borrar la anterior</button><button class="btn" data-act="cancelpick">Cancelar</button><button class="btn" data-act="continue">Continuar la guardada</button></div>
   </div></div>`
       : ''
   }
   <p class="muted">Cuanto más modesto el equipo, menos presupuesto y peor coche, pero también menos exigencia de la directiva.</p>
   <div class="teams">${TEAM_DEFS.map((t, i) => {
     const ds = [DRIVER_DEFS[i * 2], DRIVER_DEFS[i * 2 + 1]];
     const bar = (l, v) =>
       `<span>${l}</span><div class="meter"><i style="width:${clamp(((v - 60) / 35) * 100, 4, 100)}%"></i></div><b>${v}</b>`;
     return `<button class="tcard" style="--tc:${t.color}" data-act="pickteam" data-i="${i}"><div class="stripe"></div><div class="tc-body">
      <div class="row" style="justify-content:space-between"><span class="tag ${tierC[i]}">${tiers[i]}</span><span class="mono muted" style="font-size:13px">${formatMoney(t.money)}</span></div>
      <div class="tname">${escapeHtml(t.name)}</div>
      <div class="muted" style="font-size:13.5px">${escapeHtml(ds[0][0])} · ${escapeHtml(ds[1][0])}</div>
      <div class="stats">${bar('Aero', t.aero)}${bar('Motor', t.engine)}${bar('Chasis', t.chassis)}${bar('Fiabilidad', t.rel)}</div>
      <div class="muted" style="font-size:12.5px">Objetivo de la directiva: P${i >= 5 ? i : i + 1}</div>
    </div></button>`;
   }).join('')}</div>
  </main>`;
}
export function viewHQ() {
  const t = playerTeam(),
    circuit = CIRCUITS[game.round];
  const best = k => Math.max(...game.teams.map(x => x[k]));
  const areas = Object.keys(AREAS)
    .map(k => {
      const p = game.projects.find(x => x.area === k);
      const v = t[k];
      const rk = areaRank(k, game.player);
      const ce = projectCost(k, 'evo'),
        cm = projectCost(k, 'major');
      const pct = v2 => clamp(((v2 - 60) / 40) * 100, 0, 100);
      return `<div class="area">
      <div class="nm">${AREAS[k]}</div><div class="val">${Math.round(v)}</div>
      <div class="cmp" title="La marca blanca es el mejor equipo en esta área"><i style="width:${pct(v)}%"></i><u style="left:${pct(best(k))}%"></u></div>
      <div class="rk">${rk}.º de 10</div>
      <div class="acts">${
        p
          ? `<span class="proj">${p.kind === 'evo' ? 'Evolución' : 'Paquete mayor'} en fábrica · ${p.ready <= game.round ? 'se monta en este GP' : 'llega en la ronda ' + (p.ready + 1)}</span>`
          : `<button class="btn sm" data-act="proj" data-a="${k}" data-k="evo" ${game.money < ce ? 'disabled' : ''}>Evolución · ${formatMoney(ce)}</button>
         <button class="btn sm" data-act="proj" data-a="${k}" data-k="major" ${game.money < cm ? 'disabled' : ''}>Paquete mayor · ${formatMoney(cm)}</button>`
      }</div>
    </div>`;
    })
    .join('');
  const crewDone = game.crewTrainedRound === game.round;
  const drivers = teamDrivers(game.player)
    .map(di => {
      const d = game.drivers[di];
      const pos = standingsDrivers().indexOf(di) + 1;
      const mc = d.morale >= 75 ? 'good' : d.morale >= 60 ? 'warn' : 'bad';
      return `<div class="dbox"><div class="row" style="justify-content:space-between;align-items:flex-end"><div><div class="code">${d.code}</div><div class="muted" style="font-size:13px">${escapeHtml(d.name)}</div></div><div style="text-align:right"><div class="mono" style="font-size:20px;font-weight:700">${d.points} pts</div><div class="muted" style="font-size:12px">${pos}.º del mundial</div></div></div>
     <div class="stats" style="--tc:var(--team)"><span>Ritmo</span><div class="meter"><i style="width:${((d.pace - 70) / 25) * 100}%"></i></div><b>${d.pace}</b>
     <span>Regularidad</span><div class="meter"><i style="width:${((d.cons - 70) / 25) * 100}%"></i></div><b>${d.cons}</b>
     <span>Neumáticos</span><div class="meter"><i style="width:${((d.tyre - 70) / 25) * 100}%"></i></div><b>${d.tyre}</b>
     <span>Moral</span><div class="meter ${mc}"><i style="width:${d.morale}%"></i></div><b>${d.morale}</b></div>
     <div class="muted" style="font-size:12.5px">${d.wins} victorias · ${d.podiums} podios</div></div>`;
    })
    .join('');
  const st = standingsTeams();
  const sd = standingsDrivers();
  return `<div class="hq">
   <section class="panel next">
     <div><div class="eyebrow">Próxima carrera · Ronda ${game.round + 1} de ${CIRCUITS.length} · ${circuit.place}, ${escapeHtml(circuit.country)}${circuit.date ? ' · ' + formatDate(circuit.date) : ''}</div><h2>${circuit.name}</h2></div>
     <canvas class="trk" data-c="${game.round}" aria-label="Trazado de ${circuit.place}"></canvas>
     ${circuitTraits(circuit)}
     <div class="obj"><div><div class="eyebrow">Objetivo del patrocinador</div><p>${escapeHtml(game.objective.text)}</p></div><b class="mono good">+${formatMoney(game.objective.bonus)}</b></div>
     ${game.cal && game.cal.type === 'year' ? `<label class="chk" style="color:var(--fg);font-size:14px"><input type="checkbox" id="realwx" ${game.realWeather ? 'checked' : ''}> Tiempo real de ese día <span class="muted">${circuit.wxKey && REAL_WX[circuit.wxKey] ? (REAL_WX[circuit.wxKey].track != null ? '(datos de la estación del circuito · pista ~' + REAL_WX[circuit.wxKey].track + ' °C)' : '(datos del tiempo de ese día)') : '(sin datos reales de este GP: tiempo al azar)'}</span></label>` : ''}
     <label class="chk" style="color:var(--fg);font-size:14px"><input type="checkbox" id="reallaps" ${game.realLaps ? 'checked' : ''}> Correr el número de vueltas real: ${circuit.realLaps} en vez de ${circuit.short} <span class="muted">(≈ ${Math.round((circuit.realLaps * circuit.base * 1.04) / 60)} min a velocidad 1×; misma estrategia)</span></label>
     <div class="row"><button class="btn primary big" data-act="weekend">Empezar el fin de semana</button><span class="muted" style="font-size:13px">Por carrera: patrocinio ${formatMoney(t.sponsor)} · operaciones −2,2 M€ · 0,2 M€ por punto</span></div>
   </section>
   <section class="panel">
     <div class="panel-head"><h3>Desarrollo del coche</h3><span class="mono" style="font-size:13px">${carRank(game.player) + 1}.º coche más rápido de media</span></div>
     ${areas}
     <p class="muted" style="font-size:12.5px;margin-top:8px">Evolución: +1 a +3 puntos, se monta en el siguiente GP. Paquete mayor: +3 a +7 tras dos carreras, con un 15 % de riesgo de que no funcione. La fiabilidad reduce las averías.</p>
     <div class="area" style="border-top:1px solid var(--line);margin-top:8px"><div class="nm">Mecánicos</div><div class="val">${t.crew}</div><div class="cmp"><i style="width:${clamp(((t.crew - 60) / 40) * 100, 0, 100)}%"></i><u style="left:${clamp(((best('crew') - 60) / 40) * 100, 0, 100)}%"></u></div><div class="rk">${areaRank('crew', game.player)}.º de 10</div>
       <div class="acts"><button class="btn sm" data-act="crew" ${game.money < 1.5 || crewDone || t.crew >= 97 ? 'disabled' : ''}>${crewDone ? 'Ya han entrenado esta semana' : 'Entrenar paradas · 1,5 M€'}</button><span class="muted" style="font-size:12.5px">Paradas más rápidas y menos errores.</span></div></div>
   </section>
   <section class="panel"><div class="panel-head"><h3>Pilotos</h3></div><div class="drv">${drivers}</div></section>
   <section class="panel"><div class="split">
     <div><div class="panel-head"><h3>Constructores</h3></div><table class="tbl"><thead><tr><th></th><th></th><th>Equipo</th><th class="n">Pts</th></tr></thead><tbody>
      ${st.map((ti, i) => `<tr class="${ti === game.player ? 'me' : ''}"><td class="n">${i + 1}</td><td class="sw" style="--tc:${game.teams[ti].color}"></td><td>${escapeHtml(game.teams[ti].name)}</td><td class="n">${game.teams[ti].points}</td></tr>`).join('')}</tbody></table></div>
     <div><div class="panel-head"><h3>Pilotos</h3></div><table class="tbl"><thead><tr><th></th><th></th><th>Piloto</th><th class="n">Pts</th></tr></thead><tbody>
      ${sd
        .slice(0, 10)
        .map(
          (di, i) =>
            `<tr class="${Math.floor(di / 2) === game.player ? 'me' : ''}"><td class="n">${i + 1}</td><td class="sw" style="--tc:${game.teams[Math.floor(di / 2)].color}"></td><td>${escapeHtml(game.drivers[di].name)}</td><td class="n">${game.drivers[di].points}</td></tr>`
        )
        .join('')}</tbody></table></div>
   </div>
   ${game.history.length ? `<div style="margin-top:14px"><h3 style="margin-bottom:6px">Ganadores</h3><div class="muted" style="font-size:13px">${game.history.map(h => `${CIRCUITS[h.ci].place}: <b style="color:var(--fg)">${game.drivers[h.winner].code}</b>`).join(' · ')}</div></div>` : ''}
   <div class="row" style="margin-top:14px"><button class="btn sm" data-act="quit">Abandonar partida</button></div>
   </section>
  </div>`;
}
