import { $, clamp } from './util.js';
import { CIRCUITS, PREFS, savePrefs, setCalendar } from './calendar.js';
import {
  SND,
  SND_CH,
  SND_KEY,
  isAnySoundOn,
  isSoundOn,
  sndInit,
  sndPass,
  sndRadio,
} from './sound.js';
import { game, race, save } from './state.js';
import { ensureWeekendSetup } from './game.js';
import { buildStrategies } from './strategy.js';
import { SPEEDS } from './race.js';
import { SHEET, closeSheet } from './sheet.js';
import { updateRaceHeader } from './race-view.js';
import { actions, render } from './ui.js';
/* ---------- mini menú desplegable: sonido + salir ---------- */
export let MENU = null;
export const SOUND_LABELS = [
  ['imp', 'Notificaciones importantes'],
  ['radio', 'Notificaciones de radio'],
  ['track', 'Sonido ambiente'],
];
export function menuHTML() {
  const lose = game.phase === 'race' && race && race.started && !race.finished;
  return `<h4><span aria-hidden="true">${isAnySoundOn() ? '🔊' : '🔇'}</span>Sonido</h4>
    ${SOUND_LABELS.map(([ch, l]) => `<label class="chk"><input type="checkbox" data-snd="${ch}" ${isSoundOn(ch) ? 'checked' : ''}> ${l}</label>`).join('')}
    <hr>${lose ? '<button class="btn sm danger" data-act="exit">✕ Cancelar carrera</button><p class="mwarn">Se pierde la carrera.</p>' : '<button class="btn sm" data-act="exit">⌂ Ir al inicio</button>'}`;
}
export function openMenu(btn) {
  closeMenu();
  const m = document.createElement('div');
  m.className = 'mmenu';
  m.setAttribute('role', 'dialog');
  m.setAttribute('aria-label', 'Menú');
  m.innerHTML = menuHTML();
  document.body.appendChild(m);
  MENU = { el: m, btn };
  btn.setAttribute('aria-expanded', 'true');
  const r = btn.getBoundingClientRect(),
    w = m.offsetWidth;
  m.style.top = Math.round(r.bottom + 6) + 'px';
  m.style.left = Math.round(Math.max(12, Math.min(r.right - w, innerWidth - w - 12))) + 'px';
  const f = m.querySelector('input');
  if (f) f.focus({ preventScroll: true });
}
export function closeMenu() {
  if (!MENU) return;
  MENU.el.remove();
  if (MENU.btn.isConnected) MENU.btn.setAttribute('aria-expanded', 'false');
  MENU = null;
}
export function syncMenu() {
  if (MENU)
    MENU.el.querySelectorAll('[data-snd]').forEach(i => (i.checked = isSoundOn(i.dataset.snd)));
  if (MENU) MENU.el.querySelector('h4 span').textContent = isAnySoundOn() ? '🔊' : '🔇';
}
document.addEventListener('change', e => {
  const ch = e.target.dataset && e.target.dataset.snd;
  if (ch && e.target.checked !== isSoundOn(ch)) toggleSound(ch);
});
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (MENU && !MENU.el.contains(e.target) && el !== MENU.btn) closeMenu();
  if (!el || el.disabled) return;
  const f = actions[el.dataset.act];
  if (f) f(el, e);
});
['resize', 'scroll'].forEach(ev =>
  addEventListener(
    ev,
    () => {
      if (MENU && !MENU.el.contains(document.activeElement)) closeMenu();
    },
    { passive: true }
  )
);
// con canal: cambia solo ese; sin canal (tecla M): si suena algo se silencia todo, si no se activa todo
export function toggleSound(ch) {
  if (ch) PREFS[SND_KEY[ch]] = !isSoundOn(ch);
  else {
    const on = !isAnySoundOn();
    SND_CH.forEach(c => (PREFS[SND_KEY[c]] = on));
  }
  savePrefs();
  const pv = ch ? (isSoundOn(ch) ? ch : null) : isAnySoundOn() ? 'imp' : null;
  if (pv) {
    sndInit();
    setTimeout(() => {
      if (pv === 'track') {
        SND.lastPass = 0;
        sndPass(false);
      } else sndRadio(pv === 'imp');
    }, 50);
  }
  syncMenu();
}
document.addEventListener('keydown', e => {
  if (MENU && e.key === 'Escape') {
    e.preventDefault();
    const b = MENU.btn;
    closeMenu();
    if (b.isConnected) b.focus();
    return;
  }
  if (MENU && MENU.el.contains(e.target)) return;
  const mdl = document.querySelector('.modal');
  if (mdl) {
    if (e.key === 'Tab') {
      const bs = [...mdl.querySelectorAll('button')],
        i = bs.indexOf(document.activeElement);
      e.preventDefault();
      bs[(i + (e.shiftKey ? bs.length - 1 : 1) + bs.length) % bs.length].focus();
    }
    if (e.key === 'Escape') e.preventDefault(); // hay que elegir una opción
    return;
  }
  if (SHEET.open) {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeSheet();
    }
    return;
  }
  const up = e.key === '+' || e.code === 'NumpadAdd' || (e.key === '=' && !e.shiftKey),
    down = e.key === '-' || e.code === 'NumpadSubtract';
  if (up || down) {
    if (game.phase !== 'race' || !race || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target || {};
    if (
      (t.tagName === 'INPUT' && !['checkbox', 'radio', 'range', 'button'].includes(t.type)) ||
      t.tagName === 'TEXTAREA' ||
      t.isContentEditable
    )
      return;
    e.preventDefault();
    const i = SPEEDS.indexOf(race.speed);
    const j = clamp((i < 0 ? 0 : i) + (up ? 1 : -1), 0, SPEEDS.length - 1);
    if (SPEEDS[j] !== race.speed) {
      race.speed = SPEEDS[j];
      updateRaceHeader();
    }
    return;
  }
  if (
    (e.key === 'm' || e.key === 'M') &&
    game.phase === 'race' &&
    race &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey
  ) {
    const t = e.target || {};
    if (
      !(
        (t.tagName === 'INPUT' && !['checkbox', 'radio', 'range', 'button'].includes(t.type)) ||
        t.tagName === 'TEXTAREA' ||
        t.isContentEditable
      )
    ) {
      e.preventDefault();
      toggleSound();
    }
    return;
  }
  if (e.code !== 'Space' && e.key !== ' ') return;
  if (
    game.phase !== 'race' ||
    !race ||
    race.finished ||
    e.repeat ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey
  )
    return;
  const t = e.target || {};
  const tg = t.tagName;
  if (
    (tg === 'INPUT' && !['checkbox', 'radio', 'range', 'button'].includes(t.type)) ||
    tg === 'TEXTAREA' ||
    tg === 'SELECT' ||
    t.isContentEditable
  )
    return;
  e.preventDefault();
  actions.pause();
});
document.addEventListener('keyup', e => {
  if ((e.code === 'Space' || e.key === ' ') && game.phase === 'race') {
    const t = e.target || {};
    if (t.tagName === 'BUTTON' || (t.tagName === 'INPUT' && ['checkbox', 'radio'].includes(t.type)))
      e.preventDefault();
  }
});
document.addEventListener('input', e => {
  const sm = /^setup([01])$/.exec(e.target.id || '');
  if (sm && game.weekend) {
    const j = +sm[1];
    ensureWeekendSetup(game.weekend).setupD[j] = +e.target.value;
    const v = $('#setv' + j);
    if (v) v.textContent = e.target.value;
  }
});
document.addEventListener('change', e => {
  if (/^setup[01]$/.test(e.target.id || '')) {
    save();
  }
  if (e.target.id === 'realwx' && game.teams && game.phase === 'hq') {
    game.realWeather = e.target.checked;
    PREFS.realWeather = game.realWeather;
    savePrefs();
    save();
    render();
  }
  if (e.target.id === 'reallaps' && game.teams && game.phase === 'hq') {
    game.realLaps = e.target.checked;
    PREFS.realLaps = game.realLaps;
    savePrefs();
    setCalendar();
    save();
    render();
  }
  if (e.target.id === 'reallapsS' && game.phase === 'strategy' && game.weekend) {
    // cambiar las vueltas ya en el día de carrera: se reescala la lluvia prevista y se recalculan las estrategias
    const weekend = game.weekend,
      old = CIRCUITS[weekend.ci].laps;
    game.realLaps = e.target.checked;
    PREFS.realLaps = game.realLaps;
    savePrefs();
    setCalendar();
    const k = CIRCUITS[weekend.ci].laps / old,
      sc = x => Math.max(1, Math.round(x * k));
    if (weekend.rain) {
      if (weekend.rain.start > 0) weekend.rain.start = sc(weekend.rain.start);
      weekend.rain.dur = weekend.rain.dur ? sc(weekend.rain.dur) : 0;
      if (weekend.rain.warn > 0) weekend.rain.warn = Math.max(1, sc(weekend.rain.warn));
      (weekend.rain.more || []).forEach(m => {
        m.start = sc(m.start);
        m.dur = sc(m.dur);
        m.warn = Math.max(1, sc(m.warn));
      });
    }
    if (weekend.fc && weekend.fc.from) {
      weekend.fc.from = sc(weekend.fc.from);
      weekend.fc.to = Math.min(CIRCUITS[weekend.ci].laps, sc(weekend.fc.to));
    }
    weekend.strats = null;
    buildStrategies();
    save();
    render();
  }
  if (e.target.id === 'autop' && race) {
    race.autoPause = e.target.checked;
  }
});
