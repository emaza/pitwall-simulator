import { $, app, clamp, newSeed } from './util.js';
import { CIRCUITS, setCalendar } from './calendar.js';
import { sndLight, soundLatency } from './sound.js';
import {
  ENDED,
  clearRaceRecord,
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
import { beginRace, clearToasts, nextTyre, persistRace, raceCommand, startRace } from './race.js';
import {
  deleteReplay,
  downloadReplayJson,
  exitReplay,
  findReplay,
  lastRaceRecord,
  restartReplay,
  resumeRace,
  saveReplay,
  startReplay,
} from './replay.js';
import { afterResults, motivateDriver, newSeason, processResults } from './results.js';
import { drawStatic, startLoop, stopLoop } from './tracks.js';
import {
  hasSaved,
  setModeTab,
  topBar,
  viewHQ,
  viewIntro,
  viewMode,
  viewSingleEnd,
  viewTeams,
} from './views.js';
import { SHEET, closeSheet, openSheet, renderSheet } from './sheet.js';
import {
  setWeekendPeek,
  viewPractice,
  viewQuali,
  viewStrategy,
  weekendPeekView,
} from './weekend-views.js';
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
  else {
    // consultando un paso ya hecho del fin de semana (libres o clasificación)
    const screen = weekendPeekView() || GAME_SCREENS[phase]();
    app.innerHTML = topBar() + `<main class="wrap gut">${screen}</main>`;
  }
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
/**
 * ¿Se perdería algo al recargar o cerrar la página? En plena carrera (se puede retomar, pero lo
 * último puede no estar guardado) y en una carrera suelta antes de los resultados (no se guarda nunca).
 */
export function shouldWarnBeforeLeaving() {
  if (!game.teams || ENDED.includes(game.phase)) return false;
  if (race && race.replay) return false;
  if (game.phase === 'race' && race) return !race.settled && (race.started || !!race.starting);
  return game.mode === 'single' && ['practice', 'quali', 'strategy'].includes(game.phase);
}
window.addEventListener('beforeunload', event => {
  if (!shouldWarnBeforeLeaving()) return;
  event.preventDefault();
  event.returnValue = '';
});
// al ocultar o cerrar la página se apunta por dónde va la carrera, para retomarla en ese punto
window.addEventListener('pagehide', () => race && persistRace());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && race) persistRace();
});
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
    SHEET.open = false;
    renderSheet();
    if (race && race.replay) {
      clearToasts();
      exitReplay();
      return;
    }
    // salir en plena carrera la cancela: ya no se podrá retomar
    if (race && !race.settled) clearRaceRecord();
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
  // «Nueva partida»: siempre empieza en las tres opciones (temporadas, carreras sueltas, mis carreras)
  choose: () => {
    stopLoop();
    setRace(null);
    setModeTab(null);
    setGame({ phase: 'mode' });
    render();
    window.scrollTo(0, 0);
  },
  // ver un paso ya hecho del fin de semana; sin paso, volver al actual
  peek: el => {
    setWeekendPeek(el.dataset.v);
    render();
    window.scrollTo(0, 0);
  },
  // «Nueva partida»: al elegir una de las tres tarjetas se ve solo su contenido
  modetab: el => {
    setModeTab(el.dataset.v);
    render();
    window.scrollTo(0, 0);
  },
  // «Volver» con una opción elegida: de nuevo las tres tarjetas
  modeback: () => {
    setModeTab(null);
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
    // guardada en plena carrera: se retoma donde se quedó (si no se puede, vuelve a la estrategia)
    if (game.phase === 'race' && resumeRace()) return;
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
    startRace({ seed: newSeed() });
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
      beginRace();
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
      actions.results();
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
    raceCommand('mode', { car: Number(el.dataset.car), v: el.dataset.v });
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
    raceCommand('unbox', { car: Number(el.dataset.car) });
    updateRaceUI();
  },
  // pedir parada a un compuesto (pulsar otra vez el mismo la cancela)
  box: el => {
    raceCommand('box', { car: Number(el.dataset.car), v: el.dataset.v });
    updateRaceUI();
  },
  // editar el plan de paradas en carrera
  plan: el => {
    raceCommand('plan', {
      car: Number(el.dataset.car),
      op: el.dataset.op,
      i: el.dataset.i == null ? null : Number(el.dataset.i),
    });
    updateRaceUI();
  },
  swap: () => raceCommand('swap'),
  results: () => {
    if (race && race.replay) exitReplay();
    else if (race && race.finished) processResults();
  },
  // repetición de la última carrera (desde resultados) y de las guardadas (desde «Nueva partida»)
  replay: () => startReplay(lastRaceRecord()),
  viewreplay: el => {
    const entry = findReplay(el.dataset.id);
    if (entry) startReplay(entry.record);
  },
  endreplay: () => exitReplay(),
  restartreplay: () => {
    clearToasts();
    restartReplay();
  },
  // guardar la repetición de la carrera recién terminada (desde los resultados)
  savereplay: el => {
    const winner = game.last && game.drivers[game.last.res[0].di].code;
    const ok = saveReplay(lastRaceRecord(), winner || null);
    el.textContent = ok ? 'Guardada' : 'No cabe: borra alguna en «Mis carreras»';
    el.disabled = ok;
  },
  // borrar una repetición guardada: hay que pulsar dos veces
  delreplay: el => {
    if (el.dataset.armed !== '1') {
      el.dataset.armed = '1';
      el.textContent = '¿Borrar? Pulsa otra vez';
      return;
    }
    deleteReplay(el.dataset.id);
    render();
  },
  replayjson: el => downloadReplayJson(el.dataset.id),
  next: () => afterResults(),
  // tras la carrera, el jefe de equipo motiva a un piloto con 1 punto de moral de su compañero
  motivate: el => motivateDriver(Number(el.dataset.j)),
  newseason: () => newSeason(),
};
