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
import { filterTracks } from './views.js';
/* ---------- mini menú desplegable: sonido + salir ---------- */

// menú abierto: { el: el menú, btn: el botón que lo abrió }, o null
export let MENU = null;
export const SOUND_LABELS = [
  ['imp', 'Notificaciones importantes'],
  ['radio', 'Notificaciones de radio'],
  ['track', 'Sonido ambiente'],
];
// separación del menú respecto al botón y a los bordes de la ventana (px)
const MENU_GAP = 6;
const MENU_MARGIN = 12;

const soundIcon = () => (isAnySoundOn() ? '🔊' : '🔇');

// en plena carrera, salir la cancela; en cualquier otro momento la partida queda guardada
function exitButton() {
  if (race && race.replay)
    return '<button class="btn sm" data-act="exit">✕ Salir de la repetición</button>';
  const losesRace = game.phase === 'race' && race && race.started && !race.finished;
  if (losesRace)
    return (
      `<button class="btn sm danger" data-act="exit">✕ Cancelar carrera</button>` +
      `<p class="mwarn">Se pierde la carrera.</p>`
    );
  return '<button class="btn sm" data-act="exit">⌂ Ir al inicio</button>';
}

export function menuHTML() {
  const soundCheckboxes = SOUND_LABELS.map(
    ([channel, label]) =>
      `<label class="chk">` +
      `<input type="checkbox" data-snd="${channel}" ${isSoundOn(channel) ? 'checked' : ''}> ` +
      `${label}</label>`
  ).join('');
  return (
    `<h4>` +
    `<span aria-hidden="true">${soundIcon()}</span>Sonido</h4>${soundCheckboxes}` +
    `<hr>${exitButton()}`
  );
}

// abre el menú debajo del botón, alineado a su derecha y sin salirse de la ventana
export function openMenu(button) {
  closeMenu();
  const menu = document.createElement('div');
  menu.className = 'mmenu';
  menu.setAttribute('role', 'dialog');
  menu.setAttribute('aria-label', 'Menú');
  menu.innerHTML = menuHTML();
  document.body.appendChild(menu);
  MENU = { el: menu, btn: button };
  button.setAttribute('aria-expanded', 'true');
  const buttonRect = button.getBoundingClientRect();
  const menuWidth = menu.offsetWidth;
  const left = Math.min(buttonRect.right - menuWidth, innerWidth - menuWidth - MENU_MARGIN);
  menu.style.top = Math.round(buttonRect.bottom + MENU_GAP) + 'px';
  menu.style.left = Math.round(Math.max(MENU_MARGIN, left)) + 'px';
  const firstCheckbox = menu.querySelector('input');
  if (firstCheckbox) firstCheckbox.focus({ preventScroll: true });
}
export function closeMenu() {
  if (!MENU) return;
  MENU.el.remove();
  if (MENU.btn.isConnected) MENU.btn.setAttribute('aria-expanded', 'false');
  MENU = null;
}
// pone las casillas y el icono del menú abierto al día (por ejemplo, tras pulsar M)
export function syncMenu() {
  if (!MENU) return;
  MENU.el
    .querySelectorAll('[data-snd]')
    .forEach(checkbox => (checkbox.checked = isSoundOn(checkbox.dataset.snd)));
  MENU.el.querySelector('h4 span').textContent = soundIcon();
}
document.addEventListener('change', event => {
  const channel = event.target.dataset && event.target.dataset.snd;
  if (channel && event.target.checked !== isSoundOn(channel)) toggleSound(channel);
});
// todos los botones con data-act pasan por aquí; un clic fuera del menú lo cierra
document.addEventListener('click', event => {
  const element = event.target.closest('[data-act]');
  if (MENU && !MENU.el.contains(event.target) && element !== MENU.btn) closeMenu();
  if (!element || element.disabled) return;
  const action = actions[element.dataset.act];
  if (action) action(element, event);
});
['resize', 'scroll'].forEach(eventName =>
  addEventListener(
    eventName,
    () => {
      if (MENU && !MENU.el.contains(document.activeElement)) closeMenu();
    },
    { passive: true }
  )
);

// sonido de muestra tras cambiar el sonido: el del canal que se acaba de activar, o nada si se ha apagado
function previewChannel(channel) {
  if (channel) return isSoundOn(channel) ? channel : null;
  return isAnySoundOn() ? 'imp' : null;
}

// con canal: cambia solo ese; sin canal (tecla M): si suena algo se silencia todo, si no se activa todo
export function toggleSound(channel) {
  if (channel) PREFS[SND_KEY[channel]] = !isSoundOn(channel);
  else {
    const turnOn = !isAnySoundOn();
    SND_CH.forEach(each => (PREFS[SND_KEY[each]] = turnOn));
  }
  savePrefs();
  const preview = previewChannel(channel);
  if (preview) {
    sndInit();
    setTimeout(() => {
      if (preview === 'track') {
        SND.lastPass = 0;
        sndPass(false);
      } else sndRadio(preview === 'imp');
    }, 50);
  }
  syncMenu();
}

/* ---------- teclado ---------- */

// el foco está en un sitio donde se escribe: las teclas rápidas no deben actuar
function isTypingIn(target, { countSelect = false } = {}) {
  const isTextInput =
    target.tagName === 'INPUT' && !['checkbox', 'radio', 'range', 'button'].includes(target.type);
  return (
    isTextInput ||
    target.tagName === 'TEXTAREA' ||
    (countSelect && target.tagName === 'SELECT') ||
    target.isContentEditable
  );
}
const hasModifier = event => event.ctrlKey || event.metaKey || event.altKey;
const isRaceScreen = () => game.phase === 'race' && race;

// Tab y Mayús+Tab dan la vuelta entre los botones del aviso, sin salir de él
function cycleModalFocus(modal, backwards) {
  const buttons = [...modal.querySelectorAll('button')];
  const current = buttons.indexOf(document.activeElement);
  const step = backwards ? buttons.length - 1 : 1;
  buttons[(current + step + buttons.length) % buttons.length].focus();
}

// + y − cambian la velocidad de la carrera
function changeSpeed(faster) {
  const current = SPEEDS.indexOf(race.speed);
  const next = clamp((current < 0 ? 0 : current) + (faster ? 1 : -1), 0, SPEEDS.length - 1);
  if (SPEEDS[next] !== race.speed) {
    race.speed = SPEEDS[next];
    updateRaceHeader();
  }
}

// Escape cierra el menú o la hoja; + y − cambian la velocidad; M, el sonido; la barra espaciadora pausa
document.addEventListener('keydown', event => {
  if (MENU && event.key === 'Escape') {
    event.preventDefault();
    const button = MENU.btn;
    closeMenu();
    if (button.isConnected) button.focus();
    return;
  }
  if (MENU && MENU.el.contains(event.target)) return;
  const modal = document.querySelector('.modal');
  if (modal) {
    if (event.key === 'Tab') {
      event.preventDefault();
      cycleModalFocus(modal, event.shiftKey);
    }
    if (event.key === 'Escape') event.preventDefault(); // hay que elegir una opción
    return;
  }
  if (SHEET.open) {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeSheet();
    }
    return;
  }
  const target = event.target || {};
  const isFaster =
    event.key === '+' || event.code === 'NumpadAdd' || (event.key === '=' && !event.shiftKey);
  const isSlower = event.key === '-' || event.code === 'NumpadSubtract';
  if (isFaster || isSlower) {
    if (game.phase !== 'race' || !race || hasModifier(event)) return;
    if (isTypingIn(target)) return;
    event.preventDefault();
    changeSpeed(isFaster);
    return;
  }
  if ((event.key === 'm' || event.key === 'M') && isRaceScreen() && !hasModifier(event)) {
    if (!isTypingIn(target)) {
      event.preventDefault();
      toggleSound();
    }
    return;
  }
  if (event.code !== 'Space' && event.key !== ' ') return;
  if (game.phase !== 'race' || !race || race.finished || event.repeat || hasModifier(event)) return;
  if (isTypingIn(target, { countSelect: true })) return;
  event.preventDefault();
  actions.pause();
});
// al soltar la barra espaciadora sobre un botón o una casilla, que no lo pulse además de pausar
document.addEventListener('keyup', event => {
  if ((event.code === 'Space' || event.key === ' ') && game.phase === 'race') {
    const target = event.target || {};
    if (
      target.tagName === 'BUTTON' ||
      (target.tagName === 'INPUT' && ['checkbox', 'radio'].includes(target.type))
    )
      event.preventDefault();
  }
});

/* ---------- casillas y reglajes ---------- */

// deslizador de carga aerodinámica de cada piloto en los libres (setup0 y setup1)
document.addEventListener('input', event => {
  // buscador de carreras sueltas en «Nueva partida»
  if (event.target.id === 'trackq') {
    filterTracks(event.target.value);
    return;
  }
  const setupMatch = /^setup([01])$/.exec(event.target.id || '');
  if (setupMatch && game.weekend) {
    const slot = Number(setupMatch[1]);
    ensureWeekendSetup(game.weekend).setupD[slot] = Number(event.target.value);
    const valueLabel = $('#setv' + slot);
    if (valueLabel) valueLabel.textContent = event.target.value;
  }
});

// al cambiar las vueltas en el día de carrera, la lluvia y la previsión se reescalan a la nueva distancia
function rescaleWeekendToLaps(weekend, previousLaps) {
  const ratio = CIRCUITS[weekend.ci].laps / previousLaps;
  const scaleLap = lap => Math.max(1, Math.round(lap * ratio));
  const rain = weekend.rain;
  if (rain) {
    if (rain.start > 0) rain.start = scaleLap(rain.start);
    rain.dur = rain.dur ? scaleLap(rain.dur) : 0;
    if (rain.warn > 0) rain.warn = Math.max(1, scaleLap(rain.warn));
    (rain.more || []).forEach(shower => {
      shower.start = scaleLap(shower.start);
      shower.dur = scaleLap(shower.dur);
      shower.warn = Math.max(1, scaleLap(shower.warn));
    });
  }
  if (weekend.fc && weekend.fc.from) {
    weekend.fc.from = scaleLap(weekend.fc.from);
    weekend.fc.to = Math.min(CIRCUITS[weekend.ci].laps, scaleLap(weekend.fc.to));
  }
}

document.addEventListener('change', event => {
  const id = event.target.id;
  if (/^setup[01]$/.test(id || '')) {
    save();
  }
  if (id === 'realwx' && game.teams && game.phase === 'hq') {
    game.realWeather = event.target.checked;
    PREFS.realWeather = game.realWeather;
    savePrefs();
    save();
    render();
  }
  if (id === 'reallaps' && game.teams && game.phase === 'hq') {
    game.realLaps = event.target.checked;
    PREFS.realLaps = game.realLaps;
    savePrefs();
    setCalendar();
    save();
    render();
  }
  if (id === 'reallapsS' && game.phase === 'strategy' && game.weekend) {
    // cambiar las vueltas ya en el día de carrera: se reescala la lluvia prevista y se recalculan las estrategias
    const weekend = game.weekend;
    const previousLaps = CIRCUITS[weekend.ci].laps;
    game.realLaps = event.target.checked;
    PREFS.realLaps = game.realLaps;
    savePrefs();
    setCalendar();
    rescaleWeekendToLaps(weekend, previousLaps);
    weekend.strats = null;
    buildStrategies();
    save();
    render();
  }
  if (id === 'autop' && race) {
    race.autoPause = event.target.checked;
  }
});
