# Datos, estado y estructura del código

## Estructura

Juego estático, sin dependencias ni compilación; solo carga fuentes de Google Fonts. El código son módulos ES nativos (`import`/`export`) y los datos se leen con `fetch`, así que hay que servirlo desde una web (GitHub Pages o `python3 -m http.server`); abriendo `index.html` desde el disco muestra un aviso.

| Archivo | Qué contiene |
|---|---|
| `index.html` | Página base: fuentes, `css/styles.css`, `js/no-server.js` y el módulo `js/main.js`. |
| `css/styles.css` | Todos los estilos. |
| `data/*.json` | Datos: circuitos (`tracks.json` → `TRACKS`), grandes premios (`gps.json` → `GPS`), calendarios (`seasons.json` → `SEASONS`), calendario clásico (`classic.json` → `CLASSIC`), tiempo real de cada GP (`real_wx.json` → `REAL_WX`), equipos (`teams.json` → `TEAM_DEFS`) y pilotos (`drivers.json` → `DRIVER_DEFS`). Formato en [data/README.md](../data/README.md). |
| `js/no-server.js` | Script clásico: si se abre desde el disco (`file://`) muestra cómo servir el juego. |
| `js/data.js` | Carga los JSON con *top-level await* y los exporta (`TRACKS`, `GPS`…). En Node los lee del disco. |
| `js/util.js` | Utilidades: azar (`rnd`, que `setRandom` puede fijar), formato de números y tiempos, escape de HTML (`escapeHtml`). |
| `js/calendar.js` | `makeCircuit`, `calendarFor`, `setCalendar`: construyen la lista de carreras de la partida (`CIRCUITS`); preferencias del jugador. |
| `js/sound.js` | Sonidos con Web Audio (coches, radio, semáforo) y su compensación de retraso. |
| `js/state.js` | Neumáticos, puntos, modos de ritmo; partida (`game`), carrera en curso (`race`) y guardado. `game` y `race` solo se cambian con `setGame` / `setRace`. |
| `js/game.js` | Nueva partida, desarrollo en la sede, libres y clasificación. |
| `js/strategy.js` | Estrategias de paradas propuestas. |
| `js/physics.js` | Degradación, agua, desgaste, tiempo por vuelta, paradas. |
| `js/race.js` | Simulación vuelta a vuelta, IA, adelantamientos, incidentes, Safety Car, clima, radio y registro. |
| `js/results.js` | Puntos, dinero, directiva, moral, cambio de temporada. |
| `js/tracks.js` | Suavizado de trazados, dibujo en canvas, carril de boxes, animación de los coches. |
| `js/views.js` | HTML de las pantallas de inicio, elección de equipo, sede y fin de carrera suelta; piezas comunes (`tyreBadge`, `ratingDots`, `circuitTraits`). |
| `js/weekend-views.js` | Libres, clasificación y estrategia del fin de semana (`viewPractice`, `viewQuali`, `viewStrategy`, `planEditor`). |
| `js/race-view.js` | Interfaz de carrera: torre de tiempos, tarjetas de tus pilotos, controles, panel sobre el circuito y registro de decisiones (`viewRace`, `refreshUI`, `updateRaceUI`). |
| `js/results-views.js` | Resultados de la carrera, cierre de temporada y despido. |
| `js/sheet.js` | Hoja de campeonato y datos, que se abre encima de cualquier pantalla. |
| `js/ui.js` | `render`, acciones de los botones, eventos y teclado. |
| `js/menu.js` | Menú desplegable (sonido e ir al inicio). |
| `js/main.js` | Punto de entrada: importa los módulos en orden y hace el primer `render()`. |
| `js/types.js` | Solo documentación: tipos JSDoc de la partida, la carrera, los coches, los circuitos, los equipos y los pilotos. Con `jsconfig.json`, el editor los usa para autocompletar. |
| `tests/` | Tests de la lógica con `node --test` (ver abajo). |

Cada módulo importa lo que usa de los demás y exporta lo que ofrece; nada queda en el ámbito global. Reglas:

- **El estado tiene dueño.** Una variable se reasigna solo en el módulo que la declara (`game` y `race` en `state.js` con `setGame` / `setRace`, `CIRCUITS` y `PREFS` en `calendar.js`, el bucle de animación en `tracks.js` con `startLoop` / `stopLoop`). Los demás pueden leerla o cambiar sus propiedades, pero no reasignarla: los `import` de JavaScript son de solo lectura.
- **Nada se ejecuta al cargar que dependa de otro módulo**, salvo los datos de `data.js`. Hay dependencias circulares entre vistas, acciones y carrera, y son seguras porque solo se usan dentro de funciones.
- **El azar del juego pasa por `rnd()`** (`util.js`). Los sonidos usan `Math.random` aparte para no alterar los resultados.

## Tests

```sh
npm test        # o: node --test tests/*.test.js
```

Sin dependencias: usan el runner integrado de Node (versión 20 o posterior). `tests/helpers/fake-dom.js` simula una página mínima para poder cargar los módulos.

- `tests/logic.test.js`: datos coherentes, calendarios, física (desgaste y agua), escape de HTML y azar reproducible.
- `tests/game.test.js`: guardado (la carrera suelta no toca la temporada; la temporada terminada se borra) y una carrera completa con azar fijado, que debe dar exactamente el orden de llegada de referencia. Si se cambia la lógica de carrera a propósito, hay que actualizar esa referencia.
- `tests/golden.test.js`: **referencias**. Juega 6 escenarios con el azar fijado (3 carreras en Baréin, Bélgica con lluvia y Safety Car, Brasil 2024 con su tiempo real y una temporada de 3 rondas) y compara con `tests/golden/*.json`: cada decisión de la simulación con sus probabilidades y tiradas, los mensajes de radio y el resultado con tiempos. En una refactorización no deben cambiar nunca; si se cambia el comportamiento a propósito, se regeneran con `node tests/golden/update.js`.

## Nombres en el código

Para que se lea sin descifrar:

- **Nombres completos en inglés**, como los que ya hay (`weekend`, `circuit`, `driver`, `qualiEntry`, `pitLoss`). Los comentarios, en español.
- **Booleanos con `is` / `has`** (`isPlayer`, `hasRain`) y **unidades** en el nombre cuando no son obvias (`lapTimeSec`).
- **La partida es `game` y la carrera en curso es `race`**; se cambian con `setGame` / `setRace`.
- **Números con significado, en constantes con nombre** y un comentario que explique de dónde salen.
- **Un solo nivel de `? :`**; las decisiones con varios casos van en `if` / `else` o en una función con nombre.
- **El HTML largo, en trozos con nombre** (`teamRow`, `boxControls`, `plannedStopRow`…) y **en vertical**: un elemento o una celda por línea, cada uno en su propio texto y unidos con `+`. El HTML generado no lleva saltos de línea ni sangría: entre elementos en línea (`<span>`, `<b>`, `<button>`) se verían como un espacio. Si hace falta un espacio entre dos elementos, se escribe un espacio normal.
- **Números de los atributos `data-*` con `Number(...)`**: `Number(el.dataset.i)`, no `+el.dataset.i`. Los atributos siempre llegan como texto.
- **No se renombran las propiedades que se guardan en la partida** (`game.weekend`, `game.last`, `ti` / `di` en la clasificación…): cambiarlas rompería las partidas guardadas. Se documentan en `js/types.js`.

## Formato del código

El código se formatea con [Prettier](https://prettier.io/) (configuración en `.prettierrc.json`: comillas simples, líneas de hasta 100 caracteres). Después de editar:

```sh
npm run format          # formatea js/, css/, tests/ e index.html
npm run format:check    # solo comprueba
```

Los datos (`data/`), `tools/` y los `.md` no se formatean (`.prettierignore`). Las plantillas de HTML dentro de los textos de JavaScript se dejan como están, porque cambiar sus espacios podría cambiar lo que se ve.

Una GitHub Action (`.github/workflows/test.yml`) ejecuta los tests y comprueba el formato en cada PR.

## Guardado

- **Partida**: `localStorage`, clave `muro-de-boxes-v1`, cada vez que cambia algo fuera de la carrera. También se conserva en memoria mientras la página está abierta, por si el navegador no deja guardar.
- **Preferencias**: clave `muro-de-boxes-prefs`: si se corren las vueltas reales y si se usa el tiempo real de ese día.
- **Solo se guarda la temporada**: una carrera suelta (`mode: 'single'`) nunca se escribe ni borra la temporada guardada, así que se puede tener una temporada a medias y correr carreras sueltas. Un guardado antiguo de carrera suelta se descarta al cargar.
- **Una temporada terminada no se guarda**: al llegar al final de la temporada (`season`) o al ser despedido (`fired`) se borra la partida guardada, así que el inicio ya no ofrece **Continuar**. Desde la pantalla de fin de temporada aún se puede empezar la siguiente mientras la página siga abierta.
- **La carrera en curso no se guarda**: si se recarga o se sale al menú a mitad de carrera, se vuelve a la pantalla de estrategia de ese gran premio.

## Estado de la partida (`game`)

| Campo | Contenido |
|---|---|
| `phase` | Pantalla actual: `intro`, `mode`, `teams`, `hq`, `practice`, `quali`, `strategy`, `race`, `results`, `season`, `singleEnd`, `fired`. |
| `cal`, `mode`, `realLaps`, `realWeather` | Calendario elegido (`{type:'year',year}`, `{type:'classic'}` o `{type:'single',track}`, con `year` y `round` si la carrera suelta es de un año concreto), modo (`season` / `single`), si se corren las vueltas reales y si se usa el tiempo real de ese día. |
| `season`, `round` | Número de temporada de la partida y ronda actual. |
| `player` | Índice de tu equipo. |
| `money`, `board`, `target` | Presupuesto, confianza de la directiva (0–100) y objetivo de constructores. |
| `objective` | Objetivo del patrocinador de la próxima carrera. |
| `teams[]` | Por equipo: nombre, color, aero, motor, chasis, fiabilidad, mecánicos, presupuesto base, patrocinio por carrera y puntos. |
| `drivers[]` | Por piloto: ritmo, regularidad, neumáticos, moral, puntos, victorias, podios y preferencia de carga (`pref`, −2 a +2). |
| `projects[]` | Tus mejoras en fábrica: área, tipo, mejora (oculta hasta que llega), ronda de llegada y coste. |
| `crewTrainedRound` | Ronda en la que se entrenó a los mecánicos por última vez. |
| `history[]` | Por carrera disputada: ronda, circuito, ganador, tus puntos, si llovió, vuelta rápida y clasificación completa (posición, salida, paradas, puntos, abandono y motivo). |
| `last` | Última carrera: clasificación, balance económico, objetivo, cambio de confianza y moral. |
| `weekend` | Fin de semana en curso (abajo). |
| `seasonEnd` | Resumen al cerrar la temporada. |

### Fin de semana (`game.weekend`)

| Campo | Contenido |
|---|---|
| `ci` | Índice de la carrera en el calendario. |
| `ideal`, `idealD[]`, `setupD[]` | Carga ideal del circuito, ideal de cada uno de tus pilotos y carga elegida para cada uno. |
| `runs[]` | Tandas de libres: carga, tiempos y comentarios. |
| `noise` | Error de la estimación de vida de los neumáticos. |
| `aiErr[]` | Error de reglaje de cada rival. |
| `rain`, `fc` | Lluvia prevista (oculta: al azar o del tiempo real, con tramos extra en `rain.more`) y la previsión que se muestra. |
| `realWx`, `trackC` | Si este fin de semana usa el tiempo real y la temperatura de la pista. |
| `risk[]`, `quali[]` | Riesgo elegido en clasificación y parrilla resultante. |
| `strats[]`, `plans[]`, `lives` | Estrategias propuestas, plan de cada piloto y vidas estimadas usadas. |
| `arrived[]` | Mejoras que se estrenan este fin de semana. |

## Carrera en curso (`race`, no se guarda)

- Reloj de carrera, vuelta, velocidad, pausa, humedad, Safety Car.
- **Por coche**: tiempo total, neumático, desgaste, edad del juego, paradas, compuestos usados, modo de ritmo, plan de paradas, carácter de la IA (umbral, reacción, agresividad, plan de 1 o 2 paradas) y el registro de cada vuelta (inicio, fin, parada y neumático), que se usa para animar el mapa y la tabla.
- Duelos de undercut y overcut, mensajes de radio pendientes y registro de decisiones (hasta 5000 entradas).

Nombres principales:

| Campo | Contenido |
|---|---|
| `race.wetness`, `race.safetyCar`, `race.safetyCarWindow` | Humedad de la pista (0–1), Safety Car en pista (`active`, `left`: vueltas que quedan) y cuándo se ve en el reloj de carrera. |
| `race.playerCars` | Tus dos coches. |
| `race.decisionLog`, `race.pendingRadio` | Registro de decisiones y mensajes de radio programados. |
| `car.lapRecords[vuelta]` | `{ start, end, pit, tyre, age, wear }`: inicio y fin de cada vuelta en el reloj de carrera, para animar el mapa. |
| `car.drawnLap` | Vuelta que se está dibujando. |
| `car.requestedTyre`, `car.pitTyre` | Parada pedida desde el muro y neumático al que para en esta vuelta. |
| `car.retireReason`, `car.retiredLap` | Motivo y vuelta del abandono. |
| `car.ti`, `car.di`, `car.dnf` | Índice del equipo y del piloto y si abandonó: se llaman igual que en los resultados que se guardan. |

## Fuentes de datos

- **Trazados**: [f1-circuits](https://github.com/bacinger/f1-circuits) (© Tomislav Bacinger, MIT). Se proyectan, se normalizan a 0–1000 y se suavizan con Catmull-Rom.
- **Calendarios 2020–2026, fechas, nombre del gran premio y distancia**: [F1DB](https://github.com/f1db/f1db) (CC BY 4.0).
  - Las vueltas reales de cada carrera se calculan como `distancia / longitud del trazado actual`. Así, el GP de Sakhir 2020, que se corrió en el óvalo exterior, usa las vueltas del trazado principal.
  - El calendario 2026 es el que trae la base de datos, incluidos sus cambios (por ejemplo, el GP de Baréin disputado en Sepang).
- **Tiempo real de cada GP** (`data/real_wx.json`, opcional): ver `tools/clima/`.
  - **2023–2026:** estación meteorológica del circuito vía [OpenF1](https://openf1.org): lluvia minuto a minuto y temperatura de la pista.
  - **Intensidad de la lluvia:** [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0).
  - **2020–2022:** datos recopilados a mano (`tools/clima/datos-2020-2022.csv`): salida en mojado, vueltas con lluvia, intensidad y temperatura de la pista.
  - **Sin datos:** Catar y Abu Dabi 2026, porque aún no se habían disputado.
- **Características de cada circuito**: estimación propia (tabla de abajo). La pérdida en boxes es la del carril en la carrera real; en el juego se escala con la duración (ver [LOGICA.md](LOGICA.md)).
- **Calendario Clásico**: 10 carreras (Baréin, Australia, España, Mónaco, Canadá, Gran Bretaña, Bélgica, Italia, Singapur y Brasil).

## Circuitos

| Circuito | País | Longitud | Vuelta base | Peso aero / motor / chasis | Desgaste | Adelantar | Safety Car por vuelta | Lluvia | Boxes (real) | Carga ideal |
|---|---|---|---|---|---|---|---|---|---|---|
| Nürburgring | Alemania | 5,148 km | 90 s | 0,35/0,3/0,35 | ×1,0 | 0,8 | 1,0 % | 35 % | 20 s | 6 |
| Yeda | Arabia Saudí | 6,174 km | 89 s | 0,25/0,5/0,25 | ×0,85 | 0,9 | 2,0 % | 2 % | 20 s | 3 |
| Melbourne | Australia | 5,278 km | 80,5 s | 0,34/0,33/0,33 | ×1,0 | 0,75 | 1,4 % | 20 % | 20 s | 6 |
| Spielberg | Austria | 4,326 km | 68 s | 0,3/0,45/0,25 | ×1,05 | 1,15 | 1,0 % | 30 % | 21 s | 4 |
| Bakú | Azerbaiyán | 6,003 km | 105 s | 0,2/0,55/0,25 | ×0,8 | 1,15 | 2,2 % | 5 % | 20 s | 3 |
| Sakhir | Baréin | 5,412 km | 92 s | 0,32/0,38/0,3 | ×1,3 | 1,0 | 0,6 % | 3 % | 22 s | 5 |
| Interlagos | Brasil | 4,309 km | 71 s | 0,33/0,37/0,3 | ×1,05 | 1,0 | 1,3 % | 45 % | 21 s | 5 |
| Spa-Francorchamps | Bélgica | 7,004 km | 106 s | 0,3/0,5/0,2 | ×1,1 | 1,2 | 1,0 % | 55 % | 19 s | 3 |
| Montreal | Canadá | 4,361 km | 74 s | 0,22/0,5/0,28 | ×0,9 | 1,1 | 1,6 % | 30 % | 18 s | 3 |
| Lusail | Catar | 5,419 km | 86 s | 0,45/0,25/0,3 | ×1,35 | 0,7 | 0,8 % | 2 % | 26 s | 7 |
| Shanghái | China | 5,451 km | 96 s | 0,35/0,35/0,3 | ×1,15 | 1,0 | 1,0 % | 25 % | 22 s | 6 |
| Yas Marina | Emiratos Árabes Unidos | 5,281 km | 88 s | 0,3/0,4/0,3 | ×0,9 | 0,8 | 0,8 % | 2 % | 22 s | 5 |
| Madrid | España | 5,416 km | 90 s | 0,3/0,4/0,3 | ×0,95 | 0,9 | 1,5 % | 8 % | 21 s | 5 |
| Montmeló | España | 4,657 km | 78,5 s | 0,45/0,25/0,3 | ×1,2 | 0,55 | 0,6 % | 12 % | 22 s | 7 |
| Austin | Estados Unidos | 5,513 km | 98 s | 0,4/0,3/0,3 | ×1,2 | 1,0 | 1,0 % | 10 % | 21 s | 6 |
| Las Vegas | Estados Unidos | 6,201 km | 96 s | 0,15/0,6/0,25 | ×0,8 | 1,2 | 1,5 % | 3 % | 21 s | 2 |
| Miami | Estados Unidos | 5,412 km | 90 s | 0,3/0,4/0,3 | ×0,95 | 0,9 | 1,2 % | 20 % | 20 s | 4 |
| Le Castellet | Francia | 5,842 km | 96 s | 0,35/0,35/0,3 | ×1,0 | 0,8 | 0,6 % | 10 % | 20 s | 5 |
| Silverstone | Gran Bretaña | 5,891 km | 88 s | 0,5/0,28/0,22 | ×1,25 | 0,85 | 0,8 % | 40 % | 21 s | 6 |
| Budapest | Hungría | 4,381 km | 80 s | 0,45/0,15/0,4 | ×1,1 | 0,35 | 0,8 % | 20 % | 21 s | 9 |
| Imola | Italia | 4,909 km | 79 s | 0,35/0,3/0,35 | ×0,9 | 0,35 | 1,2 % | 25 % | 28 s | 7 |
| Monza | Italia | 5,793 km | 82 s | 0,15/0,65/0,2 | ×0,85 | 1,25 | 0,8 % | 10 % | 23 s | 1 |
| Mugello | Italia | 5,245 km | 80 s | 0,5/0,25/0,25 | ×1,25 | 0,4 | 2,0 % | 10 % | 26 s | 7 |
| Suzuka | Japón | 5,807 km | 93 s | 0,5/0,25/0,25 | ×1,25 | 0,55 | 1,0 % | 30 % | 22 s | 7 |
| Sepang | Malasia | 5,543 km | 96 s | 0,4/0,35/0,25 | ×1,25 | 1,0 | 0,8 % | 45 % | 21 s | 6 |
| Ciudad de México | México | 4,304 km | 80 s | 0,35/0,35/0,3 | ×0,95 | 0,9 | 1,2 % | 10 % | 22 s | 8 |
| Montecarlo | Mónaco | 3,337 km | 73 s | 0,3/0,1/0,6 | ×0,7 | 0,12 | 1,8 % | 15 % | 20 s | 10 |
| Zandvoort | Países Bajos | 4,259 km | 74 s | 0,5/0,15/0,35 | ×1,1 | 0,3 | 1,2 % | 30 % | 22 s | 9 |
| Portimão | Portugal | 4,653 km | 82 s | 0,4/0,3/0,3 | ×1,05 | 0,7 | 0,8 % | 10 % | 21 s | 6 |
| Sochi | Rusia | 5,848 km | 98 s | 0,25/0,45/0,3 | ×0,8 | 0,85 | 1,0 % | 10 % | 23 s | 4 |
| Marina Bay | Singapur | 4,927 km | 94 s | 0,3/0,15/0,55 | ×1,0 | 0,35 | 2,2 % | 25 % | 27 s | 9 |
| Estambul | Turquía | 5,338 km | 90 s | 0,4/0,3/0,3 | ×1,1 | 0,9 | 1,0 % | 30 % | 21 s | 6 |

- **Desgaste**: multiplicador del desgaste de los slicks.
- **Adelantar**: factor de la fórmula de adelantamiento (más alto = más fácil).
- **Carga ideal**: punto de partida del reglaje (1 = mínima carga, 10 = máxima); cambia ±1 cada fin de semana.

## Equipos y pilotos (ficticios)

| Equipo | Aero | Motor | Chasis | Fiabilidad | Mecánicos | Presupuesto inicial | Patrocinio por carrera |
|---|---|---|---|---|---|---|---|
| Vector Grand Prix (VEC) | 88 | 86 | 87 | 85 | 84 | 62 M€ | 6,0 M€ |
| Aurora Motorsport (AUR) | 86 | 88 | 84 | 81 | 82 | 58 M€ | 5,6 M€ |
| Corsa Valtari (VAL) | 85 | 85 | 84 | 78 | 80 | 55 M€ | 5,4 M€ |
| Kestrel Racing (KES) | 82 | 80 | 83 | 83 | 85 | 45 M€ | 4,8 M€ |
| Nordlys GP (NOR) | 79 | 82 | 78 | 80 | 78 | 40 M€ | 4,4 M€ |
| Atlas Performance (ATL) | 78 | 78 | 79 | 76 | 76 | 36 M€ | 4,0 M€ |
| Halcón Racing (HAL) | 75 | 77 | 76 | 78 | 74 | 32 M€ | 3,6 M€ |
| Meridian F-Team (MER) | 74 | 75 | 74 | 74 | 72 | 30 M€ | 3,4 M€ |
| Brava Motorsport (BRA) | 72 | 74 | 72 | 73 | 72 | 27 M€ | 3,1 M€ |
| Zenith Engineering (ZEN) | 70 | 72 | 70 | 70 | 70 | 24 M€ | 2,9 M€ |

| Piloto | Código | Ritmo | Regularidad | Neumáticos |
|---|---|---|---|---|
| Lucas Brennan | BRE | 93 | 90 | 86 |
| Kenji Moriyama | MOR | 88 | 87 | 84 |
| Théo Marchand | MAR | 92 | 86 | 88 |
| Sofía Varela | VAR | 88 | 89 | 85 |
| Matteo Rinaldi | RIN | 91 | 84 | 83 |
| Oskar Lindqvist | LIN | 86 | 88 | 87 |
| Daniel Okafor | OKA | 88 | 86 | 85 |
| Rhys Callaghan | CAL | 84 | 85 | 82 |
| Emil Haugen | HAU | 86 | 84 | 86 |
| Iván Castillo | CAS | 83 | 86 | 84 |
| Noah Fischer | FIS | 85 | 83 | 82 |
| Rafael Duarte | DUA | 82 | 85 | 85 |
| Álvaro Ruiz | RUI | 85 | 84 | 83 |
| Yuki Tanabe | TAN | 82 | 86 | 86 |
| Léo Dubois | DUB | 83 | 82 | 80 |
| Arjun Mehta | MEH | 81 | 84 | 83 |
| Pietro Galli | GAL | 81 | 83 | 81 |
| Mia Kowalski | KOW | 80 | 85 | 84 |
| Tom Whitfield | WHI | 80 | 81 | 80 |
| Diego Ferreyra | FER | 79 | 82 | 82 |

Los pilotos van por parejas en el orden de los equipos (los dos primeros son de Vector Grand Prix, y así sucesivamente). Todos empiezan con moral 72. La preferencia de carga de cada piloto se asigna al azar la primera vez que hace libres.
