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
import './ui.js';
import './menu.js';
import { R, S } from './state.js';
import { render } from './ui.js';
/* ---------- arranque ---------- */
window.__mdb = {
  get S() {
    return S;
  },
  get R() {
    return R;
  },
};
render();
