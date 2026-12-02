import { CLASSIC, DRIVER_DEFS, GPS, REAL_WX, SEASONS, TEAM_DEFS, TRACKS } from './data.js';
import { clamp, escapeHtml, formatMoney, formatNumber } from './util.js';
import { CIRCUITS, YEARS, calendarFor, latestAt } from './calendar.js';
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
import { drawStatic } from './tracks.js';
import { replayButtonsHtml, savedReplays, savedReplaysHtml } from './replay.js';
/* ---------- vistas: inicio, nueva partida, equipos y sede ---------- */
// Cada vista devuelve el HTML de su pantalla como texto; ui.js lo pinta con render().

/**
 * Círculo de un neumático con su letra y, si se pasa lifeLeft (0–1), un aro con la vida que le queda.
 * @param {string} tyreKey S, M, H, I o W
 * @param {boolean} [large]
 * @param {number|null} [lifeLeft]
 */
export function tyreBadge(tyreKey, large, lifeLeft) {
  const tyreInfo = TYRES[tyreKey];
  const life = lifeLeft == null ? 1 : clamp(lifeLeft, 0, 1);
  const classes = `ty${large ? ' lg' : ''}${lifeLeft != null && lifeLeft <= 0 ? ' dead' : ''}`;
  const lifeText = lifeLeft != null ? ' · ' + Math.round(life * 100) + ' % de vida' : '';
  return (
    `<span class="${classes}" ` +
    `style="--tc:${tyreInfo.color};--left:${life.toFixed(3)}" title="` +
    `${tyreInfo.name}${lifeText}">` +
    `<b>${tyreInfo.s}</b></span>`
  );
}

// valoración de 1 a 5 con puntos: ●●●○○
export function ratingDots(value) {
  const filled = clamp(Math.round(value), 1, 5);
  return `<span class="dots">${'●'.repeat(filled)}<s>${'●'.repeat(5 - filled)}</s></span>`;
}

// textos de las características del circuito
function wearLevel(wear) {
  if (wear >= 1.2) return 'Alto';
  if (wear >= 0.95) return 'Medio';
  return 'Bajo';
}
function overtakingLevel(pass) {
  if (pass >= 1.1) return 'Fácil';
  if (pass >= 0.7) return 'Normal';
  if (pass >= 0.3) return 'Difícil';
  return 'Casi imposible';
}
function safetyCarLevel(chance) {
  if (chance >= 0.015) return 'Frecuente';
  if (chance >= 0.01) return 'Posible';
  return 'Raro';
}

// ficha de características del circuito (en la sede)
export function circuitTraits(circuit) {
  return (
    `<div class="traits"><div class="trait">` +
    `<span>Aerodinámica</span>${ratingDots(circuit.w[0] * 10)}</div>` +
    `<div class="trait">` +
    `<span>Motor</span>${ratingDots(circuit.w[1] * 8)}</div>` +
    `<div class="trait">` +
    `<span>Chasis</span>${ratingDots(circuit.w[2] * 8)}</div>` +
    `<div class="trait"><span>Vueltas</span>` +
    `<b>${circuit.laps}</b></div><div class="trait">` +
    `<span>Desgaste</span>` +
    `<b>${wearLevel(circuit.wear)}</b></div>` +
    `<div class="trait"><span>Adelantar</span>` +
    `<b>${overtakingLevel(circuit.pass)}</b></div>` +
    `<div class="trait"><span>Pérdida en boxes</span>` +
    `<b>${formatNumber(circuit.pitLoss + 2.4, 0)} s</b></div>` +
    `<div class="trait"><span>Safety Car</span>` +
    `<b>${safetyCarLevel(circuit.sc)}</b></div>` +
    `<div class="trait"><span>Lluvia (histórico)</span>` +
    `<b>${Math.round(circuit.rain * 100)} %</b></div></div>`
  );
}

// color de la barra de confianza de la directiva
function boardLevel(board) {
  if (board >= 60) return 'good';
  if (board >= 30) return 'warn';
  return 'bad';
}

const MENU_BUTTON =
  `<button class="btn sm" data-act="menu" ` +
  `title="Sonido y salir" aria-haspopup="true" aria-expanded="false">⌂ Menú ▾</button>`;

// barra superior: equipo, ronda, presupuesto, objetivo, campeonato, menú y confianza de la directiva
export function topBar() {
  const team = playerTeam();
  const board = game.board;
  const round =
    game.phase === 'season' || game.phase === 'fired'
      ? 'Fin'
      : `${Math.min(game.round + 1, CIRCUITS.length)}/${CIRCUITS.length}`;
  const barClass = `bar${game.phase === 'race' ? ' in-race' : ''}`;
  if (game.mode === 'single')
    return (
      `<header class="${barClass}">` +
      `<div class="bar-in gut"><div class="brand">` +
      `<span class="livery"></span>${escapeHtml(team.name)}</div>` +
      `<div class="bstat">` +
      `<span>${calendarLabel(game.cal)}</span>` +
      `<b>${escapeHtml(CIRCUITS[0].name)}</b></div>` +
      `<div class="grow"></div>` +
      `<button class="btn sm" data-act="sheet">Datos</button>${MENU_BUTTON}</div></header>`
    );
  const boardMeter =
    `<div class="conf"><div class="bstat">` +
    `<span>Confianza de la directiva</span>` +
    `<b>${Math.round(board)} / 100</b></div>` +
    `<div class="meter ${boardLevel(board)}">` +
    `<i style="width:${board}%"></i></div></div>`;
  return (
    `<header class="${barClass}">` +
    `<div class="bar-in gut"><div class="brand">` +
    `<span class="livery"></span>${escapeHtml(team.name)}</div>` +
    `<div class="bstat">` +
    `<span>${calendarLabel(game.cal, game.season)}</span>` +
    `<b>Ronda ${round}</b></div><div class="bstat">` +
    `<span>Presupuesto</span>` +
    `<b>${formatMoney(game.money)}</b></div>` +
    `<div class="bstat"><span>Objetivo</span>` +
    `<b>P${game.target} constructores</b></div>` +
    `<div class="grow"></div>` +
    `<button class="btn sm" data-act="sheet">Campeonato</button>` +
    `${MENU_BUTTON}${boardMeter}</div></header>`
  );
}

// botón «Continuar» del inicio con la partida guardada
function continueButton() {
  const roundText = saved.mode === 'single' ? '' : ' · R' + (saved.round + 1);
  return (
    `<button class="btn primary big" data-act="continue">Continuar · ` +
    `${escapeHtml(saved.teams[saved.player].name)}` +
    ` · ${calendarLabel(saved.cal, saved.season)}${roundText}</button>`
  );
}

// pantalla de inicio
export function viewIntro() {
  const canContinue = saved && saved.phase && saved.phase !== 'intro' && saved.teams;
  const intro =
    'Diriges una escudería en los calendarios reales de 2020 a 2026, o en ' +
    'una carrera suelta en cualquiera de sus 32 circuitos. ' +
    'Repartes el presupuesto entre aerodinámica, motor, chasis y ' +
    'fiabilidad, preparas cada fin de semana y, el domingo, ' +
    'decides desde el muro cuándo parar, qué neumático poner y cuándo atacar.';
  return (
    `<section class="hero"><div class="hero-in gut">` +
    `<div class="lights" aria-hidden="true">` +
    `<i class="lit"></i><i class="lit"></i>` +
    `<i class="lit"></i><i class="lit"></i>` +
    `<i class="lit"></i></div>` +
    `<div class="eyebrow">Simulador de director de equipo</div>` +
    `<h1>Muro de<span>Boxes</span></h1>` +
    `<p class="lede">${intro}</p>` +
    `<div class="row">${canContinue ? continueButton() : ''}<button ` +
    `class="btn ${canContinue ? '' : 'primary'} big" ` +
    `data-act="choose">Nueva partida</button></div></div></section>` +
    `<main class="wrap gut"><div class="howto"><div>` +
    `<b>La sede</b>` +
    `<p>Invierte en evoluciones rápidas o paquetes grandes, entrena a los ` +
    `mecánicos y cuida la confianza de la directiva. ` +
    `Si llega a cero, estás fuera.</p></div><div>` +
    `<b>Libres</b>` +
    `<p>Prueba reglajes de carga aerodinámica y escucha a tus pilotos. ` +
    `Cada tanda también afina la estimación de vida de los neumáticos.</p></div>` +
    `<div><b>Clasificación</b>` +
    `<p>Elige el riesgo de la vuelta: una vuelta al límite gana décimas, pero ` +
    `un error te manda al fondo de la parrilla.</p></div>` +
    `<div><b>Carrera</b>` +
    `<p>Safety Car, lluvia, averías y desgaste. ` +
    `Cambia el plan de paradas en directo, ajusta el ritmo y da órdenes ` +
    `de equipo.</p></div></div></main>`
  );
}

// hay una temporada guardada que se puede continuar
export function hasSaved() {
  return !!(saved && saved.teams && saved.mode !== 'single' && !ENDED.includes(saved.phase));
}
// «Equipo · Temporada 2024 · ronda 5»
export function savedLabel() {
  if (!hasSaved()) return '';
  const team = saved.teams[saved.player];
  const roundText =
    saved.mode === 'single'
      ? ''
      : ' · ronda ' + Math.min(saved.round + 1, calendarFor(saved.cal).length);
  return `${team.name} · ${calendarLabel(saved.cal, saved.season)}${roundText}`;
}

/* ---------- nueva partida ---------- */

// tarjeta de la temporada clásica de 10 carreras
function classicSeasonCard() {
  const codes = CLASSIC.map(([grandPrix]) => GPS[grandPrix].code).join(' ');
  return (
    `<button class="mcard" data-act="pickmode" data-kind="classic">` +
    `<span class="mbig">Clásica</span>` +
    `<span>10 grandes premios</span>` +
    `<span class="muted">La temporada corta original del juego</span>` +
    `<span class="mcodes">${codes}</span></button>`
  );
}

// tarjeta de una temporada real: número de carreras, fechas y códigos de los grandes premios
function yearSeasonCard(year) {
  const races = SEASONS[year];
  const firstDate = races[0][0];
  const lastDate = races[races.length - 1][0];
  const codes = races.map(([, grandPrix]) => (GPS[grandPrix] || {}).code).join(' ');
  return (
    `<button class="mcard" data-act="pickmode" data-kind="year" data-v="${year}">` +
    `<span class="mbig">${year}</span>` +
    `<span>${races.length} grandes premios</span>` +
    `<span class="muted">${formatDate(firstDate)} – ${formatDate(lastDate)}</span>` +
    `<span class="mcodes">${codes}</span></button>`
  );
}

// tarjeta de un circuito para la carrera suelta: el mapa y un botón por cada año en que se corrió
// grandes premios corridos en un circuito, del año más antiguo al más reciente
function trackRuns(trackKey) {
  const runs = [];
  YEARS.slice()
    .sort((a, b) => a - b)
    .forEach(year =>
      SEASONS[year].forEach(([, grandPrix, raceTrack], index) => {
        if (raceTrack === trackKey) runs.push({ y: year, rd: index + 1, gp: grandPrix });
      })
    );
  return runs;
}

// texto en el que busca el buscador: lugar, país, grandes premios y años
function trackSearchText(trackKey) {
  const trackInfo = TRACKS[trackKey];
  const runs = trackRuns(trackKey);
  return normalizeSearch(
    [
      trackInfo.place,
      trackInfo.country,
      ...runs.map(run => (GPS[run.gp] || {}).name || ''),
      ...runs.map(run => run.y),
    ].join(' ')
  );
}

function circuitCard(trackKey) {
  const trackInfo = TRACKS[trackKey];
  const latest = latestAt(trackKey);
  const runs = trackRuns(trackKey);
  // si un año se corrió dos veces allí, se añade el código del gran premio para distinguirlos
  const twiceThatYear = year => runs.filter(run => run.y === year).length > 1;
  const yearButton = run => {
    const grandPrixInfo = GPS[run.gp] || {};
    const label = `${run.y}${twiceThatYear(run.y) ? ' ' + (grandPrixInfo.code || '') : ''}`;
    return (
      `<button class="ychip" data-act="pickmode" data-kind="single" ` +
      `data-v="${trackKey}" data-year="${run.y}" data-round="${run.rd}" ` +
      `title="${escapeHtml(grandPrixInfo.name || '')} ${run.y}">` +
      `${label}</button>`
    );
  };
  const mainButton =
    `<button class="cmain" data-act="pickmode" data-kind="single" ` +
    `data-v="${trackKey}" title="Sin año: tiempo al azar">` +
    `<canvas class="trk" data-track="${trackKey}" aria-hidden="true"></canvas>` +
    `<b>${escapeHtml(trackInfo.place)}</b>` +
    `<span class="muted">${escapeHtml(trackInfo.country)}</span></button>`;
  const searchText = trackSearchText(trackKey);
  return (
    `<div class="ccard" data-search="${escapeHtml(searchText)}"` +
    `${trackMatches(searchText, trackQuery) ? '' : ' hidden'}>${mainButton}` +
    `<div class="cyears">${runs.map(yearButton).join('')}</div></div>`
  );
}

/* ---------- buscador de carreras sueltas ---------- */

// en minúsculas y sin tildes, para buscar «japon» y encontrar Japón
export const normalizeSearch = text =>
  String(text)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
/** ¿Tiene el texto de una tarjeta todas las palabras buscadas? (sin búsqueda, sí) */
export function trackMatches(searchText, query) {
  const words = normalizeSearch(query).split(/\s+/).filter(Boolean);
  return words.every(word => searchText.includes(word));
}
// lo que hay escrito en el buscador (se conserva al cambiar de pestaña)
let trackQuery = '';
/** Al escribir en el buscador: oculta las tarjetas que no coinciden, sin repintar la pantalla. */
export function filterTracks(query) {
  trackQuery = query;
  let visible = 0;
  document.querySelectorAll('.ccard[data-search]').forEach(card => {
    const wasHidden = card.hidden;
    card.hidden = !trackMatches(card.dataset.search, query);
    if (card.hidden) return;
    visible++;
    // un mapa pintado mientras estaba oculto no tiene tamaño: se vuelve a pintar
    if (wasHidden) card.querySelectorAll('canvas.trk').forEach(drawStatic);
  });
  const empty = document.getElementById('trackempty');
  if (empty) empty.hidden = visible > 0;
}

// aviso en «Nueva partida» si hay una temporada guardada
function savedGameNotice() {
  return (
    `<div class="obj" style="border-color:var(--amber);border-style:solid">` +
    `<div>` +
    `<div class="eyebrow" style="color:var(--amber)">Tienes una temporada guardada</div>` +
    `<p>${escapeHtml(savedLabel())}. ` +
    `Si empiezas otra temporada, se borrará. ` +
    `Una carrera suelta no la toca.</p></div>` +
    `<button class="btn" data-act="continue">Continuar la guardada</button></div>`
  );
}

/* ---------- pantalla «Nueva partida»: tres pestañas ---------- */

// [clave, primera palabra, segunda palabra, logotipo en img/nueva-partida/]
const MODE_TABS = [
  ['seasons', 'Temporadas', 'completas', 'temporadas'],
  ['single', 'Carreras', 'sueltas', 'sueltas'],
  ['mine', 'Mis', 'carreras', 'mis-carreras'],
];
// opción elegida: null muestra las tres tarjetas; con una elegida se ve solo su contenido
// (se conserva al volver, por ejemplo, de ver una repetición)
let modeTab = null;
export function setModeTab(tab) {
  modeTab = MODE_TABS.some(([key]) => key === tab) ? tab : null;
}

// temporadas: la clásica y después los años, del más antiguo al más reciente
function seasonsTab() {
  const years = YEARS.slice().sort((a, b) => a - b);
  return (
    `<p class="muted" style="font-size:13.5px">El calendario real de cada año, ` +
    `con sus fechas y circuitos. ` +
    `Al terminar puedes seguir con la temporada siguiente.</p>` +
    `<div class="mgrid">${classicSeasonCard()}${years.map(yearSeasonCard).join('')}</div>`
  );
}

// carreras sueltas: buscador y tarjetas de circuito, ordenadas por país y lugar
function singleTab() {
  const trackKeys = Object.keys(TRACKS).sort(
    (a, b) =>
      TRACKS[a].country.localeCompare(TRACKS[b].country, 'es') ||
      TRACKS[a].place.localeCompare(TRACKS[b].place, 'es')
  );
  const cards = trackKeys.map(circuitCard).join('');
  const anyVisible = trackKeys.some(key => trackMatches(trackSearchText(key), trackQuery));
  return (
    `<p class="muted" style="font-size:13.5px">Un solo fin de semana ` +
    `(libres, clasificación, estrategia y carrera) en el circuito que elijas. ` +
    `Pulsa un año para correr ese gran premio con sus datos reales (nombre, ` +
    `fecha, vueltas y el tiempo que hizo ese día); pulsando el circuito, el ` +
    `tiempo sale al azar.</p>` +
    `<input type="search" id="trackq" class="search" value="${escapeHtml(trackQuery)}" ` +
    `placeholder="Busca por circuito, país o año" aria-label="Buscar circuito">` +
    `<p class="muted" id="trackempty"${anyVisible ? ' hidden' : ''}>` +
    `Ningún circuito coincide con la búsqueda.</p>` +
    `<div class="cgrid">${cards}</div>`
  );
}

// mis carreras: las repeticiones guardadas, de la más reciente a la más antigua
function mineTab() {
  return (
    savedReplaysHtml() ||
    `<p class="muted">Aún no has guardado ninguna carrera. ` +
      `Al terminar una, pulsa «Guardar repetición».</p>`
  );
}

export function viewMode() {
  const chosen = MODE_TABS.find(([key]) => key === modeTab);
  // «Volver»: con una opción elegida vuelve a las tres tarjetas; si no, al inicio
  const header =
    `<div class="row" style="justify-content:space-between">` +
    `<div><div class="eyebrow">Nueva partida</div>` +
    `<h2>${chosen ? `${chosen[1]} ${chosen[2]}` : '¿Qué quieres correr?'}</h2></div>` +
    `<button class="btn sm" data-act="${chosen ? 'modeback' : 'intro'}">Volver</button></div>`;
  const replayCount = savedReplays().length;
  // tres tarjetas con su logotipo y el nombre con la letra de la portada (2.ª palabra en contorno)
  const cards = MODE_TABS.map(
    ([key, first, second, logo]) =>
      `<button class="mpick" data-act="modetab" data-v="${key}">` +
      `<img src="img/nueva-partida/${logo}.webp" alt="" width="240" height="240">` +
      `<span class="mpick-title">${first}<span>${second}</span></span>` +
      `${key === 'mine' && replayCount ? `<span class="mpick-count">${replayCount}</span>` : ''}` +
      `</button>`
  ).join('');
  const body = chosen
    ? `<div class="stack" id="modecontent">` +
      `${{ seasons: seasonsTab, single: singleTab, mine: mineTab }[modeTab]()}</div>`
    : `<div class="mpicks" role="group" aria-label="Qué correr">${cards}</div>`;
  return (
    `<main class="wrap gut stack">${header}` +
    `${hasSaved() ? savedGameNotice() : ''}${body}` +
    `<p class="muted" style="font-size:12px">Calendarios: F1DB (CC BY 4.0). ` +
    `Tiempo real: OpenF1 (estación del circuito) y Open-Meteo.com (CC BY 4.0). ` +
    `Trazados: f1-circuits de Tomislav Bacinger (MIT). ` +
    `Equipos y pilotos ficticios.</p></main>`
  );
}

/* ---------- fin de una carrera suelta ---------- */

// resultado de uno de tus pilotos
function singleRaceDriverResult(entry) {
  const result = entry.dnf ? 'Ab.' : 'P' + entry.pos;
  const details =
    `Salió P${entry.grid} · ${entry.stops}` +
    ` ` +
    `${entry.stops === 1 ? 'parada' : 'paradas'}` +
    `${entry.pts ? ' · ' + entry.pts + ' pts' : ''}`;
  return (
    `<div>` +
    `<div class="lbl">${game.drivers[entry.di].code}</div>` +
    `<div class="big-n ${entry.dnf ? 'bad' : ''}">${result}</div>` +
    `<div class="muted" style="font-size:13px">${details}</div></div>`
  );
}

export function viewSingleEnd() {
  const last = game.last;
  const circuit = CIRCUITS[0];
  const myResults = last.res.filter(entry => entry.ti === game.player);
  const winner = last.res[0];
  const where =
    `${calendarLabel(game.cal)} · ${escapeHtml(circuit.place)}` +
    `, ` +
    `${escapeHtml(circuit.country)}` +
    `${circuit.date ? ' · ' + formatDate(circuit.date) : ''}`;
  const buttons =
    `${replayButtonsHtml()}` +
    `<button class="btn primary big" data-act="again">Repetir esta carrera</button>` +
    `<button class="btn" data-act="choose">Elegir otra</button>` +
    `<button class="btn" data-act="intro">Menú</button>`;
  return (
    `<section class="panel stack" style="max-width:720px;margin:4vh auto 0">` +
    `<div class="eyebrow">${where}</div>` +
    `<h2>${escapeHtml(circuit.name)}</h2>` +
    `<div class="row" style="gap:28px">` +
    `${myResults.map(singleRaceDriverResult).join('')}</div>` +
    `<p>Ganador: <b>${escapeHtml(game.drivers[winner.di].name)}` +
    `</b> (${escapeHtml(game.teams[winner.ti].name)}).</p>` +
    `<div class="row">${buttons}</div></section>`
  );
}

/* ---------- elegir equipo ---------- */

// categoría de cada equipo (del 1.º al 10.º) y su color
const TEAM_TIERS = [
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
const TEAM_TIER_CLASSES = ['good', 'good', 'good', '', '', '', 'warn', 'warn', 'bad', 'bad'];

// qué se va a correr, en el encabezado de la elección de equipo
function pendingCalendarText() {
  const pending = game.pending;
  if (!pending) return '';
  if (pending.type === 'single') {
    const realWeather = pending.year
      ? ' · ' +
        escapeHtml(calendarFor(pending)[0].name) +
        ' ' +
        pending.year +
        ' con su tiempo real'
      : '';
    return 'Carrera suelta en ' + escapeHtml(TRACKS[pending.track].place) + realWeather;
  }
  return calendarLabel(pending) + ' · ' + calendarFor(pending).length + ' GP';
}

// ventana que pide confirmar antes de borrar la temporada guardada
function confirmOverwriteModal() {
  const buttons =
    `<button class="btn primary" data-act="pickteam" ` +
    `data-i="${game.confirm}" ` +
    `style="background:var(--bad);border-color:var(--bad);color:#fff">Empezar ` +
    `y borrar la anterior</button>` +
    `<button class="btn" data-act="cancelpick">Cancelar</button>` +
    `<button class="btn" data-act="continue">Continuar la guardada</button>`;
  return (
    `<div class="modal-bg">` +
    `<div class="modal" role="alertdialog" aria-modal="true" ` +
    `aria-labelledby="mdl-t" aria-describedby="mdl-d">` +
    `<div class="eyebrow" id="mdl-t" style="color:var(--bad)">Se borrará tu ` +
    `partida guardada</div>` +
    `<p id="mdl-d">Vas a empezar con <b>${escapeHtml(TEAM_DEFS[game.confirm].name)}</b>. ` +
    `La partida en curso (<b>${escapeHtml(savedLabel())}</b>) se perderá y no ` +
    `se puede recuperar.</p>` +
    `<div class="modal-acts">${buttons}</div></div></div>`
  );
}

// tarjeta de un equipo: categoría, presupuesto, pilotos, coche y objetivo
function teamCard(team, teamIndex) {
  const [firstDriver, secondDriver] = [DRIVER_DEFS[teamIndex * 2], DRIVER_DEFS[teamIndex * 2 + 1]];
  // barra de 60 a 95
  const statBar = (label, value) =>
    `<span>${label}</span><div class="meter">` +
    `<i style="width:${clamp(((value - 60) / 35) * 100, 4, 100)}%"></i></div>` +
    `<b>${value}</b>`;
  const header =
    `<div class="row" style="justify-content:space-between">` +
    `<span class="tag ${TEAM_TIER_CLASSES[teamIndex]}">${TEAM_TIERS[teamIndex]}</span>` +
    `<span class="mono muted" style="font-size:13px">${formatMoney(team.money)}</span></div>`;
  return (
    `<button class="tcard" style="--tc:${team.color}" data-act="pickteam" ` +
    `data-i="${teamIndex}">` +
    `<div class="stripe"></div>` +
    `<div class="tc-body">${header}<div class="tname">${escapeHtml(team.name)}</div>` +
    `<div class="muted" style="font-size:13.5px">${escapeHtml(firstDriver[0])}` +
    ` · ${escapeHtml(secondDriver[0])}</div>` +
    `<div class="stats">${statBar('Aero', team.aero)}` +
    `${statBar('Motor', team.engine)}` +
    `${statBar('Chasis', team.chassis)}${statBar('Fiabilidad', team.rel)}</div>` +
    `<div class="muted" style="font-size:12.5px">Objetivo de la directiva: P` +
    `${teamIndex >= 5 ? teamIndex : teamIndex + 1}</div></div></button>`
  );
}

export function viewTeams() {
  const header =
    `<div class="row" style="justify-content:space-between">` +
    `<div>` +
    `<div class="eyebrow">Nueva partida · ${pendingCalendarText()}</div>` +
    `<h2>Elige tu escudería</h2></div>` +
    `<button class="btn sm" data-act="choose">Volver</button></div>`;
  return (
    `<main class="wrap gut stack">` +
    `${header}${game.confirm != null && hasSaved() ? confirmOverwriteModal() : ''}` +
    `<p class="muted">Cuanto más modesto el equipo, menos presupuesto y peor ` +
    `coche, pero también menos exigencia de la directiva.</p>` +
    `<div class="teams">${TEAM_DEFS.map(teamCard).join('')}</div></main>`
  );
}

/* ---------- sede ---------- */

// posición de 60 a 100 en una barra (0–100 %)
const levelPercent = level => clamp(((level - 60) / 40) * 100, 0, 100);

// fila de un área del coche: nivel, comparación con el mejor, puesto y botones de mejora
function developmentArea(area, team, bestAt) {
  const project = game.projects.find(p => p.area === area);
  const level = team[area];
  const evoCost = projectCost(area, 'evo');
  const majorCost = projectCost(area, 'major');
  let actions;
  if (project) {
    const arrival =
      project.ready <= game.round
        ? 'se monta en este GP'
        : 'llega en la ronda ' + (project.ready + 1);
    actions =
      `<span class="proj">${project.kind === 'evo' ? 'Evolución' : 'Paquete mayor'}` +
      ` en fábrica · ${arrival}</span>`;
  } else {
    actions =
      `<button class="btn sm" data-act="proj" data-a="${area}" ` +
      `data-k="evo" ${game.money < evoCost ? 'disabled' : ''}>Evolución · ` +
      `${formatMoney(evoCost)}</button>` +
      `<button class="btn sm" data-act="proj" data-a="${area}" ` +
      `data-k="major" ${game.money < majorCost ? 'disabled' : ''}>Paquete mayor · ` +
      `${formatMoney(majorCost)}</button>`;
  }
  return (
    `<div class="area">` +
    `<div class="nm">${AREAS[area]}</div>` +
    `<div class="val">${Math.round(level)}</div>` +
    `<div class="cmp" title="La marca blanca es el mejor equipo en esta área">` +
    `<i style="width:${levelPercent(level)}%"></i>` +
    `<u style="left:${levelPercent(bestAt(area))}%"></u></div>` +
    `<div class="rk">${areaRank(area, game.player)}.º de 10</div>` +
    `<div class="acts">${actions}</div></div>`
  );
}

// color de la moral de un piloto
function moraleLevel(morale) {
  if (morale >= 75) return 'good';
  if (morale >= 60) return 'warn';
  return 'bad';
}

// ficha de uno de tus pilotos: puntos, puesto en el mundial y habilidades
function driverBox(driverIndex) {
  const driver = game.drivers[driverIndex];
  const championshipPosition = standingsDrivers().indexOf(driverIndex) + 1;
  // habilidades de 70 a 95
  const skillWidth = value => ((value - 70) / 25) * 100;
  const header =
    `<div class="row" style="justify-content:space-between;align-items:flex-end">` +
    `<div><div class="code">${driver.code}</div>` +
    `<div class="muted" style="font-size:13px">${escapeHtml(driver.name)}</div></div>` +
    `<div style="text-align:right">` +
    `<div class="mono" style="font-size:20px;font-weight:700">${driver.points} pts</div>` +
    `<div class="muted" style="font-size:12px">${championshipPosition}.º ` +
    `del mundial</div></div></div>`;
  return (
    `<div class="dbox">${header}<div class="stats" style="--tc:var(--team)">` +
    `<span>Ritmo</span><div class="meter">` +
    `<i style="width:${skillWidth(driver.pace)}%"></i></div>` +
    `<b>${driver.pace}</b><span>Regularidad</span>` +
    `<div class="meter">` +
    `<i style="width:${skillWidth(driver.cons)}%"></i></div>` +
    `<b>${driver.cons}</b><span>Neumáticos</span>` +
    `<div class="meter">` +
    `<i style="width:${skillWidth(driver.tyre)}%"></i></div>` +
    `<b>${driver.tyre}</b><span>Moral</span>` +
    `<div class="meter ${moraleLevel(driver.morale)}">` +
    `<i style="width:${driver.morale}%"></i></div>` +
    `<b>${driver.morale}</b></div>` +
    `<div class="muted" style="font-size:12.5px">${driver.wins}` +
    ` victorias · ${driver.podiums} podios</div></div>`
  );
}

// casilla para usar el tiempo real de ese día (solo en temporadas reales)
function realWeatherCheckbox(circuit) {
  const realWeather = circuit.wxKey && REAL_WX[circuit.wxKey];
  let source;
  if (!realWeather) source = '(sin datos reales de este GP: tiempo al azar)';
  else if (realWeather.track != null)
    source = '(datos de la estación del circuito · pista ~' + realWeather.track + ' °C)';
  else source = '(datos del tiempo de ese día)';
  return (
    `<label class="chk" style="color:var(--fg);font-size:14px">` +
    `<input type="checkbox" id="realwx" ${game.realWeather ? 'checked' : ''}> ` +
    `Tiempo real de ese día ` +
    `<span class="muted">${source}</span></label>`
  );
}

// casilla para correr el número de vueltas real
function realLapsCheckbox(circuit) {
  const minutes = Math.round((circuit.realLaps * circuit.base * 1.04) / 60);
  return (
    `<label class="chk" style="color:var(--fg);font-size:14px">` +
    `<input type="checkbox" id="reallaps" ${game.realLaps ? 'checked' : ''}> ` +
    `Correr el número de vueltas real: ` +
    `${circuit.realLaps} en vez de ${circuit.short} <span class="muted">(≈ ` +
    `${minutes} min a velocidad 1×; misma estrategia)</span></label>`
  );
}

// fila de mecánicos: nivel, mejor equipo, puesto y botón para entrenar
function crewRow(team, bestAt) {
  const trainedThisRound = game.crewTrainedRound === game.round;
  const cannotTrain = game.money < 1.5 || trainedThisRound || team.crew >= 97;
  const meter =
    `<div class="cmp">` +
    `<i style="width:${levelPercent(team.crew)}%"></i>` +
    `<u style="left:${levelPercent(bestAt('crew'))}%"></u></div>`;
  return (
    `<div class="area" style="border-top:1px solid var(--line);margin-top:8px">` +
    `<div class="nm">Mecánicos</div>` +
    `<div class="val">${team.crew}</div>${meter}` +
    `<div class="rk">${areaRank('crew', game.player)}.º de 10</div>` +
    `<div class="acts">` +
    `<button class="btn sm" data-act="crew" ${cannotTrain ? 'disabled' : ''}>` +
    `${trainedThisRound ? 'Ya han entrenado esta semana' : 'Entrenar paradas · 1,5 M€'}` +
    `</button>` +
    `<span class="muted" style="font-size:12.5px">Paradas más rápidas y ` +
    `menos errores.</span></div></div>`
  );
}

// filas de las clasificaciones de la sede
function teamStandingRow(teamIndex, position) {
  const team = game.teams[teamIndex];
  return (
    `<tr class="${teamIndex === game.player ? 'me' : ''}">` +
    `<td class="n">${position + 1}</td>` +
    `<td class="sw" style="--tc:${team.color}"></td>` +
    `<td>${escapeHtml(team.name)}</td>` +
    `<td class="n">${team.points}</td></tr>`
  );
}
function driverStandingRow(driverIndex, position) {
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

// ganadores de las carreras ya disputadas
function winnersList() {
  const winners = game.history
    .map(
      race =>
        `${CIRCUITS[race.ci].place}: ` +
        `<b style="color:var(--fg)">${game.drivers[race.winner].code}</b>`
    )
    .join(' · ');
  return (
    `<div style="margin-top:14px">` +
    `<h3 style="margin-bottom:6px">Ganadores</h3>` +
    `<div class="muted" style="font-size:13px">${winners}</div></div>`
  );
}

// la sede: próxima carrera, desarrollo del coche, pilotos y clasificaciones
export function viewHQ() {
  const team = playerTeam();
  const circuit = CIRCUITS[game.round];
  const bestAt = key => Math.max(...game.teams.map(other => other[key]));
  const areas = Object.keys(AREAS)
    .map(area => developmentArea(area, team, bestAt))
    .join('');
  const drivers = teamDrivers(game.player).map(driverBox).join('');
  const teamStandings = standingsTeams();
  const driverStandings = standingsDrivers();
  const nextRaceTitle =
    `<div>` +
    `<div class="eyebrow">Próxima carrera · Ronda ${game.round + 1}` +
    ` de ${CIRCUITS.length} · ${circuit.place}, ` +
    `${escapeHtml(circuit.country)}` +
    `${circuit.date ? ' · ' + formatDate(circuit.date) : ''}</div>` +
    `<h2>${circuit.name}</h2></div>`;
  const objective =
    `<div class="obj"><div>` +
    `<div class="eyebrow">Objetivo del patrocinador</div>` +
    `<p>${escapeHtml(game.objective.text)}</p></div>` +
    `<b class="mono good">+${formatMoney(game.objective.bonus)}</b></div>`;
  const startButton =
    `<div class="row">` +
    `<button class="btn primary big" data-act="weekend">Empezar el fin de semana</button>` +
    `<span class="muted" style="font-size:13px">Por carrera: patrocinio ` +
    `${formatMoney(team.sponsor)} · operaciones −2,2 M€ · 0,2 M€ por punto</span></div>`;
  const tableHead = name =>
    `<table class="tbl"><thead><tr><th></th><th></th>` +
    `<th>${name}</th>` +
    `<th class="n">Pts</th></tr></thead><tbody>`;
  return (
    `<div class="hq">` +
    `<section class="panel next">${nextRaceTitle}` +
    `<canvas class="trk" data-c="${game.round}" aria-label="Trazado ` +
    `de ${circuit.place}"></canvas>` +
    `${circuitTraits(circuit)}` +
    `${objective}` +
    `${game.cal && game.cal.type === 'year' ? realWeatherCheckbox(circuit) : ''}` +
    `${realLapsCheckbox(circuit)}${startButton}</section>` +
    `<section class="panel"><div class="panel-head">` +
    `<h3>Desarrollo del coche</h3>` +
    `<span class="mono" style="font-size:13px">${carRank(game.player) + 1}` +
    `.º coche más rápido de media</span></div>${areas}<p ` +
    `class="muted" style="font-size:12.5px;margin-top:8px">Evolución: +1 a ` +
    `+3 puntos, se monta en el siguiente GP. ` +
    `Paquete mayor: +3 a +7 tras dos carreras, con un 15 % de riesgo de que no funcione. ` +
    `La fiabilidad reduce las averías.</p>${crewRow(team, bestAt)}</section>` +
    `<section class="panel"><div class="panel-head">` +
    `<h3>Pilotos</h3></div>` +
    `<div class="drv">${drivers}</div></section>` +
    `<section class="panel"><div class="split"><div>` +
    `<div class="panel-head">` +
    `<h3>Constructores</h3></div>` +
    `${tableHead('Equipo')}` +
    `${teamStandings.map(teamStandingRow).join('')}</tbody></table></div>` +
    `<div><div class="panel-head">` +
    `<h3>Pilotos</h3></div>` +
    `${tableHead('Piloto')}` +
    `${driverStandings.slice(0, 10).map(driverStandingRow).join('')}` +
    `</tbody></table></div></div>${game.history.length ? winnersList() : ''}` +
    `<div class="row" style="margin-top:14px">` +
    `<button class="btn sm" data-act="quit">Abandonar partida</button></div></section></div>`
  );
}
