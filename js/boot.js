'use strict';
/* ---------- arranque: carga los datos (data/*.json) y después el código del juego, en orden ---------- */
// Los datos se leen con fetch, así que el juego necesita servirse desde una web (GitHub Pages o un servidor local).
let TRACKS, GPS, SEASONS, CLASSIC, REAL_WX, TEAM_DEFS, DRIVER_DEFS;
(function(){
  const DATA = {tracks:v=>TRACKS=v, gps:v=>GPS=v, seasons:v=>SEASONS=v, classic:v=>CLASSIC=v,
                real_wx:v=>REAL_WX=v, teams:v=>TEAM_DEFS=v, drivers:v=>DRIVER_DEFS=v};
  // el orden importa: cada archivo usa lo definido en los anteriores
  const JS = ['util','calendar','sound','state','game','strategy','physics','race','results','tracks','views','sheet','ui','menu','main'];
  const fail = () => {
    const app = document.getElementById('app');
    app.innerHTML = '<section class="panel stack" style="max-width:620px;margin:10vh auto 0">'
      + '<h2>No se han podido cargar los datos del juego</h2>'
      + '<p>Muro de Boxes tiene que abrirse desde una web: en GitHub Pages o con un servidor local. '
      + 'Por ejemplo, en la carpeta del juego ejecuta <code>python3 -m http.server</code> y abre '
      + '<code>http://localhost:8000</code>.</p></section>';
  };
  Promise.all(Object.entries(DATA).map(([k, set]) =>
    fetch('data/' + k + '.json').then(r => { if (!r.ok) throw new Error(k); return r.json(); }).then(set)))
  .then(() => {
    JS.forEach(n => { const s = document.createElement('script'); s.src = 'js/' + n + '.js'; s.async = false; document.body.appendChild(s); });
  }, fail);
})();
