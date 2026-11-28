// carga todos los módulos en el orden original: algunos registran eventos de la página al cargarse
import './util.js';
import './calendar.js';
import './sound.js';
import './state.js';
import './game.js';
import './strategy.js';
import './physics.js';
import './race.js';
import './results.js';
import './tracks.js';
import './views.js';
import './sheet.js';
import './weekend-views.js';
import './race-view.js';
import './results-views.js';
import './ui.js';
import './menu.js';
import { game, race } from './state.js';
import { render } from './ui.js';
/* ---------- arranque ---------- */
// acceso a la partida y a la carrera desde la consola del navegador (y para las pruebas con Playwright)
window.__mdb = {
  get game() {
    return game;
  },
  get race() {
    return race;
  },
};
render();
