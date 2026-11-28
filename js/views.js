import { CLASSIC, DRIVER_DEFS, GPS, REAL_WX, SEASONS, TEAM_DEFS, TRACKS } from './data.js';
import { clamp, esc, fmtM, num } from './util.js';
import { CIRCUITS, YEARS, calendarFor, latestAt, makeCircuit } from './calendar.js';
import {
  AREAS,
  ENDED,
  PT,
  S,
  TYRES,
  areaRank,
  calLabel,
  carRank,
  fmtDate,
  saved,
  standingsDrivers,
  standingsTeams,
  teamDrivers,
} from './state.js';
import { projCost } from './game.js';
/* ---------- vistas ---------- */
export function tyre(k, lg, left) {
  const T = TYRES[k];
  const l = left == null ? 1 : clamp(left, 0, 1);
  return `<span class="ty${lg ? ' lg' : ''}${left != null && left <= 0 ? ' dead' : ''}" style="--tc:${T.color};--left:${l.toFixed(3)}" title="${T.name}${left != null ? ' · ' + Math.round(l * 100) + ' % de vida' : ''}"><b>${T.s}</b></span>`;
}
export function dots(v) {
  const n = clamp(Math.round(v), 1, 5);
  return `<span class="dots">${'●'.repeat(n)}<s>${'●'.repeat(5 - n)}</s></span>`;
}
export function traits(c) {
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
   <div class="trait"><span>Aerodinámica</span>${dots(c.w[0] * 10)}</div>
   <div class="trait"><span>Motor</span>${dots(c.w[1] * 8)}</div>
   <div class="trait"><span>Chasis</span>${dots(c.w[2] * 8)}</div>
   <div class="trait"><span>Vueltas</span><b>${c.laps}</b></div>
   <div class="trait"><span>Desgaste</span><b>${wearTxt}</b></div>
   <div class="trait"><span>Adelantar</span><b>${passTxt}</b></div>
   <div class="trait"><span>Pérdida en boxes</span><b>${num(c.pitLoss + 2.4, 0)} s</b></div>
   <div class="trait"><span>Safety Car</span><b>${c.sc >= 0.015 ? 'Frecuente' : c.sc >= 0.01 ? 'Posible' : 'Raro'}</b></div>
   <div class="trait"><span>Lluvia (histórico)</span><b>${Math.round(c.rain * 100)} %</b></div>
  </div>`;
}
export function topBar() {
  const t = PT();
  const b = S.board;
  const bc = b >= 60 ? 'good' : b >= 30 ? 'warn' : 'bad';
  const rd =
    S.phase === 'season' || S.phase === 'fired'
      ? 'Fin'
      : `${Math.min(S.round + 1, CIRCUITS.length)}/${CIRCUITS.length}`;
  if (S.mode === 'single')
    return `<header class="bar${S.phase === 'race' ? ' in-race' : ''}"><div class="bar-in gut">
    <div class="brand"><span class="livery"></span>${esc(t.name)}</div>
    <div class="bstat"><span>${calLabel(S.cal)}</span><b>${esc(CIRCUITS[0].name)}</b></div>
    <div class="grow"></div><button class="btn sm" data-act="sheet">Datos</button><button class="btn sm" data-act="menu" title="Sonido y salir" aria-haspopup="true" aria-expanded="false">⌂ Menú ▾</button></div></header>`;
  return `<header class="bar${S.phase === 'race' ? ' in-race' : ''}"><div class="bar-in gut">
    <div class="brand"><span class="livery"></span>${esc(t.name)}</div>
    <div class="bstat"><span>${calLabel(S.cal, S.season)}</span><b>Ronda ${rd}</b></div>
    <div class="bstat"><span>Presupuesto</span><b>${fmtM(S.money)}</b></div>
    <div class="bstat"><span>Objetivo</span><b>P${S.target} constructores</b></div>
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
      ${cont ? `<button class="btn primary big" data-act="continue">Continuar · ${esc(saved.teams[saved.player].name)} · ${calLabel(saved.cal, saved.season)}${saved.mode === 'single' ? '' : ' · R' + (saved.round + 1)}</button>` : ''}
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
  return `${t.name} · ${calLabel(saved.cal, saved.season)}${saved.mode === 'single' ? '' : ' · ronda ' + Math.min(saved.round + 1, calendarFor(saved.cal).length)}`;
}
export function viewMode() {
  const yc =
    `<button class="mcard" data-act="pickmode" data-kind="classic"><span class="mbig">Clásica</span><span>10 grandes premios</span><span class="muted">La temporada corta original del juego</span><span class="mcodes">${CLASSIC.map(r => GPS[r[0]].code).join(' ')}</span></button>` +
    YEARS.map(y => {
      const L = SEASONS[y];
      return `<button class="mcard" data-act="pickmode" data-kind="year" data-v="${y}"><span class="mbig">${y}</span><span>${L.length} grandes premios</span><span class="muted">${fmtDate(L[0][0])} – ${fmtDate(L[L.length - 1][0])}</span><span class="mcodes">${L.map(r => (GPS[r[1]] || {}).code).join(' ')}</span></button>`;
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
      return `<div class="ccard"><button class="cmain" data-act="pickmode" data-kind="single" data-v="${k}" title="Sin año: tiempo al azar"><canvas class="trk" data-track="${k}" aria-hidden="true"></canvas><b>${esc(t.place)}</b><span class="muted">${esc(t.country)}</span></button>
      <div class="cyears">${runs.map(x => `<button class="ychip" data-act="pickmode" data-kind="single" data-v="${k}" data-year="${x.y}" data-round="${x.rd}" title="${esc((GPS[x.gp] || {}).name || '')} ${x.y}">${x.y}${dup(x.y) ? ' ' + ((GPS[x.gp] || {}).code || '') : ''}</button>`).join('')}</div></div>`;
    })
    .join('');
  return `<main class="wrap gut stack">
   <div class="row" style="justify-content:space-between"><div><div class="eyebrow">Nueva partida</div><h2>¿Qué quieres correr?</h2></div><button class="btn sm" data-act="intro">Volver</button></div>
   ${hasSaved() ? `<div class="obj" style="border-color:var(--amber);border-style:solid"><div><div class="eyebrow" style="color:var(--amber)">Tienes una temporada guardada</div><p>${esc(savedLabel())}. Si empiezas otra temporada, se borrará. Una carrera suelta no la toca.</p></div><button class="btn" data-act="continue">Continuar la guardada</button></div>` : ''}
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
  const L = S.last,
    c = CIRCUITS[0];
  const mine = L.res.filter(r => r.ti === S.player);
  return `<section class="panel stack" style="max-width:720px;margin:4vh auto 0">
    <div class="eyebrow">${calLabel(S.cal)} · ${esc(c.place)}, ${esc(c.country)}${c.date ? ' · ' + fmtDate(c.date) : ''}</div><h2>${esc(c.name)}</h2>
    <div class="row" style="gap:28px">${mine.map(r => `<div><div class="lbl">${S.drivers[r.di].code}</div><div class="big-n ${r.dnf ? 'bad' : ''}">${r.dnf ? 'Ab.' : 'P' + r.pos}</div><div class="muted" style="font-size:13px">Salió P${r.grid} · ${r.stops} ${r.stops === 1 ? 'parada' : 'paradas'}${r.pts ? ' · ' + r.pts + ' pts' : ''}</div></div>`).join('')}</div>
    <p>Ganador: <b>${esc(S.drivers[L.res[0].di].name)}</b> (${esc(S.teams[L.res[0].ti].name)}).</p>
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
   <div class="row" style="justify-content:space-between"><div><div class="eyebrow">Nueva partida · ${S.pending ? (S.pending.type === 'single' ? 'Carrera suelta en ' + esc(TRACKS[S.pending.track].place) + (S.pending.year ? ' · ' + esc(calendarFor(S.pending)[0].name) + ' ' + S.pending.year + ' con su tiempo real' : '') : calLabel(S.pending) + ' · ' + calendarFor(S.pending).length + ' GP') : ''}</div><h2>Elige tu escudería</h2></div><button class="btn sm" data-act="choose">Volver</button></div>
   ${
     S.confirm != null && hasSaved()
       ? `<div class="modal-bg"><div class="modal" role="alertdialog" aria-modal="true" aria-labelledby="mdl-t" aria-describedby="mdl-d">
     <div class="eyebrow" id="mdl-t" style="color:var(--bad)">Se borrará tu partida guardada</div>
     <p id="mdl-d">Vas a empezar con <b>${esc(TEAM_DEFS[S.confirm].name)}</b>. La partida en curso (<b>${esc(savedLabel())}</b>) se perderá y no se puede recuperar.</p>
     <div class="modal-acts"><button class="btn primary" data-act="pickteam" data-i="${S.confirm}" style="background:var(--bad);border-color:var(--bad);color:#fff">Empezar y borrar la anterior</button><button class="btn" data-act="cancelpick">Cancelar</button><button class="btn" data-act="continue">Continuar la guardada</button></div>
   </div></div>`
       : ''
   }
   <p class="muted">Cuanto más modesto el equipo, menos presupuesto y peor coche, pero también menos exigencia de la directiva.</p>
   <div class="teams">${TEAM_DEFS.map((t, i) => {
     const ds = [DRIVER_DEFS[i * 2], DRIVER_DEFS[i * 2 + 1]];
     const bar = (l, v) =>
       `<span>${l}</span><div class="meter"><i style="width:${clamp(((v - 60) / 35) * 100, 4, 100)}%"></i></div><b>${v}</b>`;
     return `<button class="tcard" style="--tc:${t.color}" data-act="pickteam" data-i="${i}"><div class="stripe"></div><div class="tc-body">
      <div class="row" style="justify-content:space-between"><span class="tag ${tierC[i]}">${tiers[i]}</span><span class="mono muted" style="font-size:13px">${fmtM(t.money)}</span></div>
      <div class="tname">${esc(t.name)}</div>
      <div class="muted" style="font-size:13.5px">${esc(ds[0][0])} · ${esc(ds[1][0])}</div>
      <div class="stats">${bar('Aero', t.aero)}${bar('Motor', t.engine)}${bar('Chasis', t.chassis)}${bar('Fiabilidad', t.rel)}</div>
      <div class="muted" style="font-size:12.5px">Objetivo de la directiva: P${i >= 5 ? i : i + 1}</div>
    </div></button>`;
   }).join('')}</div>
  </main>`;
}
export function viewHQ() {
  const t = PT(),
    c = CIRCUITS[S.round];
  const best = k => Math.max(...S.teams.map(x => x[k]));
  const areas = Object.keys(AREAS)
    .map(k => {
      const p = S.projects.find(x => x.area === k);
      const v = t[k];
      const rk = areaRank(k, S.player);
      const ce = projCost(k, 'evo'),
        cm = projCost(k, 'major');
      const pct = v2 => clamp(((v2 - 60) / 40) * 100, 0, 100);
      return `<div class="area">
      <div class="nm">${AREAS[k]}</div><div class="val">${Math.round(v)}</div>
      <div class="cmp" title="La marca blanca es el mejor equipo en esta área"><i style="width:${pct(v)}%"></i><u style="left:${pct(best(k))}%"></u></div>
      <div class="rk">${rk}.º de 10</div>
      <div class="acts">${
        p
          ? `<span class="proj">${p.kind === 'evo' ? 'Evolución' : 'Paquete mayor'} en fábrica · ${p.ready <= S.round ? 'se monta en este GP' : 'llega en la ronda ' + (p.ready + 1)}</span>`
          : `<button class="btn sm" data-act="proj" data-a="${k}" data-k="evo" ${S.money < ce ? 'disabled' : ''}>Evolución · ${fmtM(ce)}</button>
         <button class="btn sm" data-act="proj" data-a="${k}" data-k="major" ${S.money < cm ? 'disabled' : ''}>Paquete mayor · ${fmtM(cm)}</button>`
      }</div>
    </div>`;
    })
    .join('');
  const crewDone = S.crewTrainedRound === S.round;
  const drivers = teamDrivers(S.player)
    .map(di => {
      const d = S.drivers[di];
      const pos = standingsDrivers().indexOf(di) + 1;
      const mc = d.morale >= 75 ? 'good' : d.morale >= 60 ? 'warn' : 'bad';
      return `<div class="dbox"><div class="row" style="justify-content:space-between;align-items:flex-end"><div><div class="code">${d.code}</div><div class="muted" style="font-size:13px">${esc(d.name)}</div></div><div style="text-align:right"><div class="mono" style="font-size:20px;font-weight:700">${d.points} pts</div><div class="muted" style="font-size:12px">${pos}.º del mundial</div></div></div>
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
     <div><div class="eyebrow">Próxima carrera · Ronda ${S.round + 1} de ${CIRCUITS.length} · ${c.place}, ${esc(c.country)}${c.date ? ' · ' + fmtDate(c.date) : ''}</div><h2>${c.name}</h2></div>
     <canvas class="trk" data-c="${S.round}" aria-label="Trazado de ${c.place}"></canvas>
     ${traits(c)}
     <div class="obj"><div><div class="eyebrow">Objetivo del patrocinador</div><p>${esc(S.objective.text)}</p></div><b class="mono good">+${fmtM(S.objective.bonus)}</b></div>
     ${S.cal && S.cal.type === 'year' ? `<label class="chk" style="color:var(--fg);font-size:14px"><input type="checkbox" id="realwx" ${S.realWeather ? 'checked' : ''}> Tiempo real de ese día <span class="muted">${c.wxKey && REAL_WX[c.wxKey] ? (REAL_WX[c.wxKey].track != null ? '(datos de la estación del circuito · pista ~' + REAL_WX[c.wxKey].track + ' °C)' : '(datos del tiempo de ese día)') : '(sin datos reales de este GP: tiempo al azar)'}</span></label>` : ''}
     <label class="chk" style="color:var(--fg);font-size:14px"><input type="checkbox" id="reallaps" ${S.realLaps ? 'checked' : ''}> Correr el número de vueltas real: ${c.realLaps} en vez de ${c.short} <span class="muted">(≈ ${Math.round((c.realLaps * c.base * 1.04) / 60)} min a velocidad 1×; misma estrategia)</span></label>
     <div class="row"><button class="btn primary big" data-act="weekend">Empezar el fin de semana</button><span class="muted" style="font-size:13px">Por carrera: patrocinio ${fmtM(t.sponsor)} · operaciones −2,2 M€ · 0,2 M€ por punto</span></div>
   </section>
   <section class="panel">
     <div class="panel-head"><h3>Desarrollo del coche</h3><span class="mono" style="font-size:13px">${carRank(S.player) + 1}.º coche más rápido de media</span></div>
     ${areas}
     <p class="muted" style="font-size:12.5px;margin-top:8px">Evolución: +1 a +3 puntos, se monta en el siguiente GP. Paquete mayor: +3 a +7 tras dos carreras, con un 15 % de riesgo de que no funcione. La fiabilidad reduce las averías.</p>
     <div class="area" style="border-top:1px solid var(--line);margin-top:8px"><div class="nm">Mecánicos</div><div class="val">${t.crew}</div><div class="cmp"><i style="width:${clamp(((t.crew - 60) / 40) * 100, 0, 100)}%"></i><u style="left:${clamp(((best('crew') - 60) / 40) * 100, 0, 100)}%"></u></div><div class="rk">${areaRank('crew', S.player)}.º de 10</div>
       <div class="acts"><button class="btn sm" data-act="crew" ${S.money < 1.5 || crewDone || t.crew >= 97 ? 'disabled' : ''}>${crewDone ? 'Ya han entrenado esta semana' : 'Entrenar paradas · 1,5 M€'}</button><span class="muted" style="font-size:12.5px">Paradas más rápidas y menos errores.</span></div></div>
   </section>
   <section class="panel"><div class="panel-head"><h3>Pilotos</h3></div><div class="drv">${drivers}</div></section>
   <section class="panel"><div class="split">
     <div><div class="panel-head"><h3>Constructores</h3></div><table class="tbl"><thead><tr><th></th><th></th><th>Equipo</th><th class="n">Pts</th></tr></thead><tbody>
      ${st.map((ti, i) => `<tr class="${ti === S.player ? 'me' : ''}"><td class="n">${i + 1}</td><td class="sw" style="--tc:${S.teams[ti].color}"></td><td>${esc(S.teams[ti].name)}</td><td class="n">${S.teams[ti].points}</td></tr>`).join('')}</tbody></table></div>
     <div><div class="panel-head"><h3>Pilotos</h3></div><table class="tbl"><thead><tr><th></th><th></th><th>Piloto</th><th class="n">Pts</th></tr></thead><tbody>
      ${sd
        .slice(0, 10)
        .map(
          (di, i) =>
            `<tr class="${Math.floor(di / 2) === S.player ? 'me' : ''}"><td class="n">${i + 1}</td><td class="sw" style="--tc:${S.teams[Math.floor(di / 2)].color}"></td><td>${esc(S.drivers[di].name)}</td><td class="n">${S.drivers[di].points}</td></tr>`
        )
        .join('')}</tbody></table></div>
   </div>
   ${S.history.length ? `<div style="margin-top:14px"><h3 style="margin-bottom:6px">Ganadores</h3><div class="muted" style="font-size:13px">${S.history.map(h => `${CIRCUITS[h.ci].place}: <b style="color:var(--fg)">${S.drivers[h.winner].code}</b>`).join(' · ')}</div></div>` : ''}
   <div class="row" style="margin-top:14px"><button class="btn sm" data-act="quit">Abandonar partida</button></div>
   </section>
  </div>`;
}
