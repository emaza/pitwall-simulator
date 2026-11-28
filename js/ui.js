import { $, app, clamp } from './util.js';
import { CIRCUITS, setCalendar } from './calendar.js';
import { sndLead, sndLight } from './sound.js';
import { R, S, TYRE_KEYS, clearSave, save, saved, setR, setS, setTeamColor } from './state.js';
import { newGame, practiceRun, runQuali, startProject, startWeekend, trainCrew } from './game.js';
import { buildStrategies } from './strategy.js';
import { boxNow, cancelPit, clearToasts, computeLap, radio, startRace, teamOrder } from './race.js';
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
import {
  DCATS,
  SHEET,
  closeSheet,
  dlogRows,
  openSheet,
  renderDlog,
  renderSheet,
  updateRaceUI,
  viewFired,
  viewPractice,
  viewQuali,
  viewRace,
  viewResults,
  viewSeason,
  viewStrategy,
} from './sheet.js';
import { MENU, closeMenu, openMenu } from './menu.js';
/* ---------- render ---------- */
export function render() {
  if (S.phase === 'race' && !R) {
    S.phase = 'strategy';
  }
  setTeamColor();
  const p = S.phase;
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
    setS({ phase: 'intro' });
    render();
  },
  // volver al inicio: la partida queda guardada y se puede continuar; en plena carrera pide confirmación
  menu: el => {
    if (MENU) closeMenu();
    else openMenu(el);
  },
  exit: () => {
    closeMenu();
    if (S.teams && S.phase !== 'race') save();
    stopLoop();
    setR(null);
    SHEET.open = false;
    renderSheet();
    clearToasts();
    setS({ phase: 'intro' });
    render();
    window.scrollTo(0, 0);
  },
  choose: () => {
    stopLoop();
    setR(null);
    setS({ phase: 'mode' });
    render();
    window.scrollTo(0, 0);
  },
  pickmode: el => {
    const k = el.dataset.kind;
    setS({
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
    const cal = S.cal,
      ti = S.player;
    setS({ phase: 'teams', pending: cal });
    newGame(ti);
  },
  continue: () => {
    setS(JSON.parse(JSON.stringify(saved)));
    setCalendar();
    render();
  },
  // si hay una partida guardada, pedir confirmación antes de sustituirla
  pickteam: el => {
    const i = +el.dataset.i;
    if (hasSaved() && !(S.pending && S.pending.type === 'single') && S.confirm !== i) {
      S.confirm = i;
      render();
      window.scrollTo(0, 0);
      return;
    }
    newGame(i);
  },
  cancelpick: () => {
    S.confirm = null;
    render();
  },
  quit: el => {
    if (
      S.teams &&
      !['fired', 'season', 'singleEnd'].includes(S.phase) &&
      el.dataset.armed !== '1'
    ) {
      el.dataset.armed = '1';
      el.textContent = 'Pulsa otra vez para borrar la partida';
      return;
    }
    stopLoop();
    setR(null);
    if (S.mode !== 'single') clearSave();
    setS({ phase: 'teams' });
    render();
    window.scrollTo(0, 0);
  },
  proj: el => startProject(el.dataset.a, el.dataset.k),
  crew: () => trainCrew(),
  weekend: () => startWeekend(),
  run: () => practiceRun(),
  toquali: () => {
    S.phase = 'quali';
    save();
    render();
    window.scrollTo(0, 0);
  },
  risk: el => {
    S.weekend.risk[+el.dataset.j] = el.dataset.v;
    save();
    render();
  },
  quali: () => runQuali(),
  tostrat: () => {
    S.phase = 'strategy';
    buildStrategies();
    save();
    render();
    window.scrollTo(0, 0);
  },
  strat: el => {
    const w = S.weekend,
      s = w.strats[+el.dataset.i];
    w.choice[+el.dataset.j] = +el.dataset.i;
    w.plans[+el.dataset.j] = { start: s.start, stops: s.stops.map(x => ({ ...x })) };
    save();
    render();
  },
  sstart: el => {
    S.weekend.plans[+el.dataset.j].start = el.dataset.v;
    save();
    render();
  },
  splan: el => {
    const w = S.weekend,
      L = CIRCUITS[w.ci].laps,
      pl = w.plans[+el.dataset.j],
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
    if (!R || R.started || R.starting) return;
    const r = R;
    r.starting = true;
    document.querySelectorAll('[data-act=go],#playbtn').forEach(b => (b.disabled = true));
    const ls = [...document.querySelectorAll('#overlay .lights i')];
    let k = 0;
    const step = () => {
      if (R !== r) return;
      if (k < ls.length) {
        const el = ls[k++];
        sndLight();
        setTimeout(() => {
          if (R === r) el.classList.remove('lit');
        }, sndLead() * 1000);
        setTimeout(step, k < ls.length ? 550 : 350 + sndLead() * 1000);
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
    if (!R) return;
    if (!R.started) {
      actions.go();
      return;
    }
    if (R.finished) {
      processResults();
      return;
    }
    R.paused = !R.paused;
    updateRaceUI();
  },
  speed: el => {
    R.speed = +el.dataset.v;
    if (R.started && !R.done) R.paused = false;
    updateRaceUI();
  },
  mode: el => {
    const car = R.pc[+el.dataset.car];
    car.mode = el.dataset.v;
    updateRaceUI();
  },
  dcat: el => {
    R.dcats[el.dataset.v] = R.dcats[el.dataset.v] ? 0 : 1;
    renderDlog();
  },
  dwho: el => {
    R.dwho = el.dataset.v;
    renderDlog();
  },
  dcopy: el => {
    const txt = dlogRows()
      .map(e => `V${e.n}\t${DCATS[e.cat]}\t${e.txt}`)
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
    cancelPit(R.pc[+el.dataset.car]);
    updateRaceUI();
  },
  box: el => {
    const car = R.pc[+el.dataset.car];
    const v = el.dataset.v;
    if (car.req === v) {
      car.req = null;
      radio(`${car.d.code}: cancelamos la parada.`, 'info');
    } else boxNow(car, v);
    updateRaceUI();
  },
  plan: el => {
    const car = R.pc[+el.dataset.car];
    const i = +el.dataset.i;
    const op = el.dataset.op;
    const minLap = R.lap + 1;
    if (op === 'add') {
      const last = car.plan.length ? car.plan[car.plan.length - 1].lap : R.lap;
      car.plan.push({ lap: clamp(Math.max(last, R.lap) + 8, minLap, R.L - 1), tyre: 'M' });
    } else {
      const p = car.plan[i];
      if (!p) return;
      if (op === 'minus') p.lap = Math.max(minLap, p.lap - 1);
      if (op === 'plus') p.lap = Math.min(R.L - 1, p.lap + 1);
      if (op === 'cycle') p.tyre = TYRE_KEYS[(TYRE_KEYS.indexOf(p.tyre) + 1) % TYRE_KEYS.length];
      if (op === 'del') car.plan.splice(i, 1);
    }
    car.plan.sort((a, b) => a.lap - b.lap);
    updateRaceUI();
  },
  swap: () => teamOrder(),
  results: () => {
    if (R && R.finished) processResults();
  },
  next: () => afterResults(),
  newseason: () => newSeason(),
};
