import { $, app, clamp } from './util.js';
import { CIRCUITS, setCalendar } from './calendar.js';
import { sndLight, soundLatency } from './sound.js';
import {
  TYRE_KEYS,
  clearSave,
  game,
  race,
  save,
  saved,
  setGame,
  setRace,
  setTeamColor,
} from './state.js';
import { newGame, practiceRun, runQuali, startProject, startWeekend, trainCrew } from './game.js';
import { buildStrategies } from './strategy.js';
import {
  applyTeamOrder,
  boxNow,
  cancelPit,
  clearToasts,
  computeLap,
  radio,
  startRace,
} from './race.js';
import { afterResults, motivateDriver, newSeason, processResults } from './results.js';
import { drawStatic, startLoop, stopLoop } from './tracks.js';
import {
  hasSaved,
  topBar,
  viewHQ,
  viewIntro,
  viewMode,
  viewSingleEnd,
  viewTeams,
} from './views.js';
import { logDecision } from './physics.js';
import { SHEET, closeSheet, openSheet, renderSheet } from './sheet.js';
import { viewPractice, viewQuali, viewStrategy } from './weekend-views.js';
import {
  DECISION_CATEGORIES,
  decisionLogRows,
  renderDecisionLog,
  updateRaceUI,
  viewRace,
} from './race-view.js';
import { viewFired, viewResults, viewSeason } from './results-views.js';
import { MENU, closeMenu, openMenu } from './menu.js';
/* ---------- pintar la pantalla de la fase actual ---------- */

// pantallas de inicio: sin barra superior
const START_SCREENS = { intro: viewIntro, teams: viewTeams, mode: viewMode };
// pantallas de la partida: con la barra superior encima
const GAME_SCREENS = {
  hq: viewHQ,
  practice: viewPractice,
  quali: viewQuali,
  strategy: viewStrategy,
  race: viewRace,
  results: viewResults,
  season: viewSeason,
  fired: viewFired,
  singleEnd: viewSingleEnd,
};

export function render() {
  // una partida guardada en plena carrera vuelve a la estrategia (la carrera no se guarda)
  if (game.phase === 'race' && !race) {
    game.phase = 'strategy';
  }
  setTeamColor();
  const phase = game.phase;
  if (phase !== 'race') {
    stopLoop();
    clearToasts();
  }
  if (START_SCREENS[phase]) app.innerHTML = START_SCREENS[phase]();
  else app.innerHTML = topBar() + `<main class="wrap gut">${GAME_SCREENS[phase]()}</main>`;
  const modal = document.querySelector('.modal');
  document.documentElement.style.overflow = modal ? 'hidden' : '';
  // foco en la opción segura
  if (modal)
    (modal.querySelector('[data-act=cancelpick]') || modal.querySelector('button')).focus();
  document.querySelectorAll('canvas.trk').forEach(drawStatic);
  if (phase === 'race') {
    updateRaceUI();
    startLoop();
  }
}
window.addEventListener('resize', () => {
  document.querySelectorAll('canvas.trk').forEach(drawStatic);
});

// partida que se va a crear según el botón pulsado en «Nueva partida»
function pendingGameFor(button) {
  const kind = button.dataset.kind;
  if (kind === 'year') return { type: 'year', year: Number(button.dataset.v) };
  if (kind === 'single') {
    const pending = { type: 'single', track: button.dataset.v };
    // carrera suelta de un gran premio real: se guarda de qué temporada y ronda es
    if (button.dataset.year)
      Object.assign(pending, {
        year: Number(button.dataset.year),
        round: Number(button.dataset.round),
      });
    return pending;
  }
  return { type: 'classic' };
}

// siguiente compuesto de la lista (blando → medio → duro → intermedio → lluvia → blando)
const nextTyre = tyreKey => TYRE_KEYS[(TYRE_KEYS.indexOf(tyreKey) + 1) % TYRE_KEYS.length];

// semáforo de salida (en milisegundos)
const LIGHTS_FIRST_DELAY = 450; // desde que se pulsa «Salida» hasta la primera luz
const LIGHTS_INTERVAL = 550; // entre una luz y la siguiente
const LIGHTS_OUT_DELAY = 350; // desde la última luz hasta que se apagan todas

/**
 * Lo que hace cada botón de la interfaz, por su data-act.
 * Cada acción recibe el elemento pulsado (y el evento, si lo necesita).
 */
export const actions = {
  intro: () => {
    setGame({ phase: 'intro' });
    render();
  },
  // volver al inicio: la partida queda guardada y se puede continuar; en plena carrera pide confirmación
  menu: el => {
    if (MENU) closeMenu();
    else openMenu(el);
  },
  exit: () => {
    closeMenu();
    if (game.teams && game.phase !== 'race') save();
    stopLoop();
    setRace(null);
    SHEET.open = false;
    renderSheet();
    clearToasts();
    setGame({ phase: 'intro' });
    render();
    window.scrollTo(0, 0);
  },
  choose: () => {
    stopLoop();
    setRace(null);
    setGame({ phase: 'mode' });
    render();
    window.scrollTo(0, 0);
  },
  pickmode: el => {
    setGame({ phase: 'teams', pending: pendingGameFor(el) });
    render();
    window.scrollTo(0, 0);
  },
  again: () => {
    const calendar = game.cal;
    const teamIndex = game.player;
    setGame({ phase: 'teams', pending: calendar });
    newGame(teamIndex);
  },
  continue: () => {
    setGame(JSON.parse(JSON.stringify(saved)));
    setCalendar();
    render();
  },
  // si hay una partida guardada, pedir confirmación antes de sustituirla
  pickteam: el => {
    const teamIndex = Number(el.dataset.i);
    const isSingleRace = game.pending && game.pending.type === 'single';
    if (hasSaved() && !isSingleRace && game.confirm !== teamIndex) {
      game.confirm = teamIndex;
      render();
      window.scrollTo(0, 0);
      return;
    }
    newGame(teamIndex);
  },
  cancelpick: () => {
    game.confirm = null;
    render();
  },
  // borrar la partida: en mitad de la temporada hay que pulsar dos veces
  quit: el => {
    const isGameInProgress = game.teams && !['fired', 'season', 'singleEnd'].includes(game.phase);
    if (isGameInProgress && el.dataset.armed !== '1') {
      el.dataset.armed = '1';
      el.textContent = 'Pulsa otra vez para borrar la partida';
      return;
    }
    stopLoop();
    setRace(null);
    if (game.mode !== 'single') clearSave();
    setGame({ phase: 'teams' });
    render();
    window.scrollTo(0, 0);
  },
  proj: el => startProject(el.dataset.a, el.dataset.k),
  crew: () => trainCrew(),
  weekend: () => startWeekend(),
  run: () => practiceRun(),
  toquali: () => {
    game.phase = 'quali';
    save();
    render();
    window.scrollTo(0, 0);
  },
  risk: el => {
    game.weekend.risk[Number(el.dataset.j)] = el.dataset.v;
    save();
    render();
  },
  quali: () => runQuali(),
  tostrat: () => {
    game.phase = 'strategy';
    buildStrategies();
    save();
    render();
    window.scrollTo(0, 0);
  },
  // elegir una de las estrategias propuestas para uno de tus pilotos (j = 0 o 1)
  strat: el => {
    const weekend = game.weekend;
    const strategy = weekend.strats[Number(el.dataset.i)];
    weekend.choice[Number(el.dataset.j)] = Number(el.dataset.i);
    weekend.plans[Number(el.dataset.j)] = {
      start: strategy.start,
      stops: strategy.stops.map(stop => ({ ...stop })),
    };
    save();
    render();
  },
  sstart: el => {
    game.weekend.plans[Number(el.dataset.j)].start = el.dataset.v;
    save();
    render();
  },
  // editar el plan de paradas antes de la carrera: añadir, mover una vuelta, cambiar compuesto o quitar
  splan: el => {
    const weekend = game.weekend;
    const totalLaps = CIRCUITS[weekend.ci].laps;
    const plan = weekend.plans[Number(el.dataset.j)];
    const stopIndex = Number(el.dataset.i);
    const operation = el.dataset.op;
    if (operation === 'add') {
      // la nueva parada va tras la última, repartiendo las vueltas que quedan (al menos 6)
      const lastStopLap = plan.stops.length ? plan.stops[plan.stops.length - 1].lap : 0;
      const stintLength = Math.max(6, Math.round(totalLaps / (plan.stops.length + 2)));
      plan.stops.push({
        lap: clamp(lastStopLap + stintLength, 2, totalLaps - 1),
        tyre: plan.start === 'H' ? 'M' : 'H',
      });
    } else {
      const stop = plan.stops[stopIndex];
      if (!stop) return;
      if (operation === 'minus') stop.lap = Math.max(2, stop.lap - 1);
      if (operation === 'plus') stop.lap = Math.min(totalLaps - 1, stop.lap + 1);
      if (operation === 'cycle') stop.tyre = nextTyre(stop.tyre);
      if (operation === 'del') plan.stops.splice(stopIndex, 1);
    }
    plan.stops.sort((a, b) => a.lap - b.lap);
    save();
    render();
  },
  race: () => {
    startRace();
    window.scrollTo(0, 0);
  },
  // salida: los cinco semáforos se apagan uno a uno y, al apagarse el último, empieza la carrera
  go: () => {
    if (!race || race.started || race.starting) return;
    // si se sale de la carrera a mitad del semáforo, los pasos pendientes no hacen nada
    const startingRace = race;
    startingRace.starting = true;
    document.querySelectorAll('[data-act=go],#playbtn').forEach(button => (button.disabled = true));
    const lights = [...document.querySelectorAll('#overlay .lights i')];
    let lightIndex = 0;
    const step = () => {
      if (race !== startingRace) return;
      if (lightIndex < lights.length) {
        const light = lights[lightIndex++];
        sndLight();
        // la luz se apaga cuando el sonido de verdad empieza a oírse
        const latencyMs = soundLatency() * 1000;
        setTimeout(() => {
          if (race === startingRace) light.classList.remove('lit');
        }, latencyMs);
        setTimeout(
          step,
          lightIndex < lights.length ? LIGHTS_INTERVAL : LIGHTS_OUT_DELAY + latencyMs
        );
        return;
      }
      startingRace.starting = false;
      startingRace.started = true;
      startingRace.paused = false;
      startingRace.clock = 0;
      computeLap();
      document.querySelectorAll('#playbtn').forEach(button => (button.disabled = false));
      updateRaceUI();
    };
    setTimeout(step, LIGHTS_FIRST_DELAY);
  },
  pause: () => {
    if (!race) return;
    if (!race.started) {
      actions.go();
      return;
    }
    if (race.finished) {
      processResults();
      return;
    }
    race.paused = !race.paused;
    updateRaceUI();
  },
  speed: el => {
    race.speed = Number(el.dataset.v);
    if (race.started && !race.done) race.paused = false;
    updateRaceUI();
  },
  mode: el => {
    const car = race.playerCars[Number(el.dataset.car)];
    car.mode = el.dataset.v;
    updateRaceUI();
  },
  dcat: el => {
    race.decisionCategoryFilter[el.dataset.v] = race.decisionCategoryFilter[el.dataset.v] ? 0 : 1;
    renderDecisionLog();
  },
  dwho: el => {
    race.decisionDriverFilter = el.dataset.v;
    renderDecisionLog();
  },
  dcopy: el => {
    const text = decisionLogRows()
      .map(entry => `V${entry.n}\t${DECISION_CATEGORIES[entry.cat]}\t${entry.txt}`)
      .join('\n');
    const textArea = $('#dcopybox');
    // sin acceso al portapapeles: se muestra el texto seleccionado para copiarlo a mano
    const fallback = () => {
      textArea.hidden = false;
      textArea.value = text;
      textArea.focus();
      textArea.select();
      el.textContent = 'Selecciona y copia';
    };
    try {
      navigator.clipboard.writeText(text).then(() => {
        el.textContent = 'Copiado';
        setTimeout(() => {
          el.textContent = 'Copiar registro';
        }, 1500);
      }, fallback);
    } catch (error) {
      fallback();
    }
  },
  sheet: () => openSheet(),
  sheettab: el => {
    SHEET.tab = el.dataset.v;
    renderSheet();
  },
  sheetclose: () => closeSheet(),
  // clic en el fondo oscuro (no dentro de la hoja)
  sheetbg: (el, event) => {
    if (event && event.target === el) closeSheet();
  },
  unbox: el => {
    cancelPit(race.playerCars[Number(el.dataset.car)]);
    updateRaceUI();
  },
  box: el => {
    const car = race.playerCars[Number(el.dataset.car)];
    const tyreKey = el.dataset.v;
    // pulsar otra vez el mismo compuesto cancela la parada pedida
    if (car.requestedTyre === tyreKey) {
      car.requestedTyre = null;
      logDecision('pit', car, `${car.driver.code} (tú): cancela la parada pedida.`);
      radio(`${car.driver.code}: cancelamos la parada.`, 'info');
    } else boxNow(car, tyreKey);
    updateRaceUI();
  },
  // editar el plan de paradas en carrera: no se puede mover una parada a una vuelta ya empezada
  plan: el => {
    const car = race.playerCars[Number(el.dataset.car)];
    const stopIndex = Number(el.dataset.i);
    const operation = el.dataset.op;
    const minLap = race.lap + 1;
    if (operation === 'add') {
      // la nueva parada va 8 vueltas después de la última (o de la vuelta actual)
      const lastStopLap = car.plan.length ? car.plan[car.plan.length - 1].lap : race.lap;
      car.plan.push({
        lap: clamp(Math.max(lastStopLap, race.lap) + 8, minLap, race.totalLaps - 1),
        tyre: 'M',
      });
    } else {
      const stop = car.plan[stopIndex];
      if (!stop) return;
      if (operation === 'minus') stop.lap = Math.max(minLap, stop.lap - 1);
      if (operation === 'plus') stop.lap = Math.min(race.totalLaps - 1, stop.lap + 1);
      if (operation === 'cycle') stop.tyre = nextTyre(stop.tyre);
      if (operation === 'del') car.plan.splice(stopIndex, 1);
    }
    car.plan.sort((a, b) => a.lap - b.lap);
    updateRaceUI();
  },
  swap: () => applyTeamOrder(),
  results: () => {
    if (race && race.finished) processResults();
  },
  next: () => afterResults(),
  // tras la carrera, el jefe de equipo motiva a un piloto con 1 punto de moral de su compañero
  motivate: el => motivateDriver(Number(el.dataset.j)),
  newseason: () => newSeason(),
};
