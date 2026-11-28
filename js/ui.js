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
import { afterResults, newSeason, processResults } from './results.js';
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
/* ---------- render ---------- */
export function render() {
  if (game.phase === 'race' && !race) {
    game.phase = 'strategy';
  }
  setTeamColor();
  const p = game.phase;
  if (p !== 'race') {
    stopLoop();
    clearToasts();
  }
  let html;
  if (p === 'intro') html = viewIntro();
  else if (p === 'teams') html = viewTeams();
  else if (p === 'mode') html = viewMode();
  else {
    const v = {
      hq: viewHQ,
      practice: viewPractice,
      quali: viewQuali,
      strategy: viewStrategy,
      race: viewRace,
      results: viewResults,
      season: viewSeason,
      fired: viewFired,
      singleEnd: viewSingleEnd,
    }[p];
    html = topBar() + `<main class="wrap gut">${v()}</main>`;
  }
  app.innerHTML = html;
  const mdl = document.querySelector('.modal');
  document.documentElement.style.overflow = mdl ? 'hidden' : '';
  if (mdl) (mdl.querySelector('[data-act=cancelpick]') || mdl.querySelector('button')).focus(); // foco en la opción segura
  document.querySelectorAll('canvas.trk').forEach(drawStatic);
  if (p === 'race') {
    updateRaceUI();
    startLoop();
  }
}
window.addEventListener('resize', () => {
  document.querySelectorAll('canvas.trk').forEach(drawStatic);
});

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
    const k = el.dataset.kind;
    setGame({
      phase: 'teams',
      pending:
        k === 'year'
          ? { type: 'year', year: +el.dataset.v }
          : k === 'single'
            ? Object.assign(
                { type: 'single', track: el.dataset.v },
                el.dataset.year ? { year: +el.dataset.year, round: +el.dataset.round } : {}
              )
            : { type: 'classic' },
    });
    render();
    window.scrollTo(0, 0);
  },
  again: () => {
    const cal = game.cal,
      ti = game.player;
    setGame({ phase: 'teams', pending: cal });
    newGame(ti);
  },
  continue: () => {
    setGame(JSON.parse(JSON.stringify(saved)));
    setCalendar();
    render();
  },
  // si hay una partida guardada, pedir confirmación antes de sustituirla
  pickteam: el => {
    const i = +el.dataset.i;
    if (hasSaved() && !(game.pending && game.pending.type === 'single') && game.confirm !== i) {
      game.confirm = i;
      render();
      window.scrollTo(0, 0);
      return;
    }
    newGame(i);
  },
  cancelpick: () => {
    game.confirm = null;
    render();
  },
  quit: el => {
    if (
      game.teams &&
      !['fired', 'season', 'singleEnd'].includes(game.phase) &&
      el.dataset.armed !== '1'
    ) {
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
    game.weekend.risk[+el.dataset.j] = el.dataset.v;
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
  strat: el => {
    const weekend = game.weekend,
      s = weekend.strats[+el.dataset.i];
    weekend.choice[+el.dataset.j] = +el.dataset.i;
    weekend.plans[+el.dataset.j] = { start: s.start, stops: s.stops.map(x => ({ ...x })) };
    save();
    render();
  },
  sstart: el => {
    game.weekend.plans[+el.dataset.j].start = el.dataset.v;
    save();
    render();
  },
  splan: el => {
    const weekend = game.weekend,
      L = CIRCUITS[weekend.ci].laps,
      pl = weekend.plans[+el.dataset.j],
      i = +el.dataset.i,
      op = el.dataset.op;
    if (op === 'add') {
      const last = pl.stops.length ? pl.stops[pl.stops.length - 1].lap : 0;
      pl.stops.push({
        lap: clamp(last + Math.max(6, Math.round(L / (pl.stops.length + 2))), 2, L - 1),
        tyre: pl.start === 'H' ? 'M' : 'H',
      });
    } else {
      const p = pl.stops[i];
      if (!p) return;
      if (op === 'minus') p.lap = Math.max(2, p.lap - 1);
      if (op === 'plus') p.lap = Math.min(L - 1, p.lap + 1);
      if (op === 'cycle') p.tyre = TYRE_KEYS[(TYRE_KEYS.indexOf(p.tyre) + 1) % TYRE_KEYS.length];
      if (op === 'del') pl.stops.splice(i, 1);
    }
    pl.stops.sort((a, b) => a.lap - b.lap);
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
    const r = race;
    r.starting = true;
    document.querySelectorAll('[data-act=go],#playbtn').forEach(b => (b.disabled = true));
    const ls = [...document.querySelectorAll('#overlay .lights i')];
    let k = 0;
    const step = () => {
      if (race !== r) return;
      if (k < ls.length) {
        const el = ls[k++];
        sndLight();
        setTimeout(() => {
          if (race === r) el.classList.remove('lit');
        }, soundLatency() * 1000);
        setTimeout(step, k < ls.length ? 550 : 350 + soundLatency() * 1000);
        return;
      }
      r.starting = false;
      r.started = true;
      r.paused = false;
      r.clock = 0;
      computeLap();
      document.querySelectorAll('#playbtn').forEach(b => (b.disabled = false));
      updateRaceUI();
    };
    setTimeout(step, 450);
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
    race.speed = +el.dataset.v;
    if (race.started && !race.done) race.paused = false;
    updateRaceUI();
  },
  mode: el => {
    const car = race.pc[+el.dataset.car];
    car.mode = el.dataset.v;
    updateRaceUI();
  },
  dcat: el => {
    race.dcats[el.dataset.v] = race.dcats[el.dataset.v] ? 0 : 1;
    renderDecisionLog();
  },
  dwho: el => {
    race.dwho = el.dataset.v;
    renderDecisionLog();
  },
  dcopy: el => {
    const txt = decisionLogRows()
      .map(e => `V${e.n}\t${DECISION_CATEGORIES[e.cat]}\t${e.txt}`)
      .join('\n');
    const ta = $('#dcopybox');
    const fallback = () => {
      ta.hidden = false;
      ta.value = txt;
      ta.focus();
      ta.select();
      el.textContent = 'Selecciona y copia';
    };
    try {
      navigator.clipboard.writeText(txt).then(() => {
        el.textContent = 'Copiado';
        setTimeout(() => {
          el.textContent = 'Copiar registro';
        }, 1500);
      }, fallback);
    } catch (e) {
      fallback();
    }
  },
  sheet: () => openSheet(),
  sheettab: el => {
    SHEET.tab = el.dataset.v;
    renderSheet();
  },
  sheetclose: () => closeSheet(),
  sheetbg: (el, e) => {
    if (e && e.target === el) closeSheet();
  },
  unbox: el => {
    cancelPit(race.pc[+el.dataset.car]);
    updateRaceUI();
  },
  box: el => {
    const car = race.pc[+el.dataset.car];
    const v = el.dataset.v;
    if (car.req === v) {
      car.req = null;
      radio(`${car.driver.code}: cancelamos la parada.`, 'info');
    } else boxNow(car, v);
    updateRaceUI();
  },
  plan: el => {
    const car = race.pc[+el.dataset.car];
    const i = +el.dataset.i;
    const op = el.dataset.op;
    const minLap = race.lap + 1;
    if (op === 'add') {
      const last = car.plan.length ? car.plan[car.plan.length - 1].lap : race.lap;
      car.plan.push({
        lap: clamp(Math.max(last, race.lap) + 8, minLap, race.totalLaps - 1),
        tyre: 'M',
      });
    } else {
      const p = car.plan[i];
      if (!p) return;
      if (op === 'minus') p.lap = Math.max(minLap, p.lap - 1);
      if (op === 'plus') p.lap = Math.min(race.totalLaps - 1, p.lap + 1);
      if (op === 'cycle') p.tyre = TYRE_KEYS[(TYRE_KEYS.indexOf(p.tyre) + 1) % TYRE_KEYS.length];
      if (op === 'del') car.plan.splice(i, 1);
    }
    car.plan.sort((a, b) => a.lap - b.lap);
    updateRaceUI();
  },
  swap: () => applyTeamOrder(),
  results: () => {
    if (race && race.finished) processResults();
  },
  next: () => afterResults(),
  newseason: () => newSeason(),
};
