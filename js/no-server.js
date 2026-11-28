'use strict';
// Aviso si el juego se abre desde el disco (file://): ahí el navegador no deja cargar módulos ni datos.
// Es un script clásico a propósito: los módulos no llegan a ejecutarse en file://.
if (location.protocol === 'file:') {
  document.getElementById('app').innerHTML =
    '<section class="panel stack" style="max-width:620px;margin:10vh auto 0">' +
    '<h2>Abre el juego desde una web</h2>' +
    '<p>Muro de Boxes tiene que abrirse en GitHub Pages o con un servidor local. ' +
    'Por ejemplo, en la carpeta del juego ejecuta <code>python3 -m http.server</code> y abre ' +
    '<code>http://localhost:8000</code>.</p></section>';
}
