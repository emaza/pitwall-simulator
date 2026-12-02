import { TEAM_DEFS, TRACKS } from './data.js';
import { clamp } from './util.js';
import { CIRCUITS } from './calendar.js';
import { sndPass, soundLatency } from './sound.js';
import { race } from './state.js';
import {
  PIT_LANE,
  applyDueInputs,
  boxPosition,
  computeLap,
  endRace,
  isSafetyCarVisible,
  nextScheduledInput,
  persistRace,
  releaseDueRadio,
  runningCars,
} from './race.js';
import { refreshUI } from './race-view.js';
/* ---------- pistas ---------- */
// Trazados: proyecto f1-circuits, (c) 2019-2025 Tomislav Bacinger, licencia MIT.
//
// Un trazado preparado (track) tiene: pts = puntos [x, y] ya suavizados y girados; cum = distancia acumulada
// hasta cada punto; total = longitud; bb = caja [x0, x1, y0, y1]; side = lado del interior de la curva (±1),
// donde se dibuja el carril de boxes. Las posiciones en la pista van de 0 (línea de meta) a 1 (vuelta completa).

// trazados ya preparados, por clave
export const trackCache = {};

/**
 * Suaviza un trazado cerrado con curvas de Catmull-Rom centrípetas: entre cada par de puntos
 * añade `subdivisions` puntos intermedios.
 */
export function smoothCatmullRom(points, subdivisions) {
  const out = [];
  const count = points.length;
  // separación entre puntos en la parametrización centrípeta (raíz de la distancia)
  const knotGap = (a, b) => Math.pow(Math.hypot(b[0] - a[0], b[1] - a[1]), 0.5) || 1e-4;
  for (let i = 0; i < count; i++) {
    const p0 = points[(i - 1 + count) % count];
    const p1 = points[i];
    const p2 = points[(i + 1) % count];
    const p3 = points[(i + 2) % count];
    const t0 = 0;
    const t1 = t0 + knotGap(p0, p1);
    const t2 = t1 + knotGap(p1, p2);
    const t3 = t2 + knotGap(p2, p3);
    for (let k = 0; k < subdivisions; k++) {
      const t = t1 + ((t2 - t1) * k) / subdivisions;
      // interpolación lineal entre a (en ta) y b (en tb), evaluada en t
      const lerp = (a, b, ta, tb) => [
        ((tb - t) / (tb - ta)) * a[0] + ((t - ta) / (tb - ta)) * b[0],
        ((tb - t) / (tb - ta)) * a[1] + ((t - ta) / (tb - ta)) * b[1],
      ];
      const a1 = lerp(p0, p1, t0, t1);
      const a2 = lerp(p1, p2, t1, t2);
      const a3 = lerp(p2, p3, t2, t3);
      const b1 = lerp(a1, a2, t0, t2);
      const b2 = lerp(a2, a3, t1, t3);
      out.push(lerp(b1, b2, t1, t2));
    }
  }
  return out;
}

// trazado de la carrera número circuitIndex del calendario
export function getTrack(circuitIndex) {
  return getTrackByKey(CIRCUITS[circuitIndex].track);
}

// prepara un trazado de data/tracks.json: suavizado, girado para que quepa mejor en pantalla y medido
export function getTrackByKey(key) {
  if (trackCache[key]) return trackCache[key];
  const flat = TRACKS[key].pts; // x1, y1, x2, y2…
  let points = [];
  for (let i = 0; i < flat.length; i += 2) points.push([flat[i], flat[i + 1]]);
  points = smoothCatmullRom(points, 4);
  // giro (de 3 en 3 grados) con el que el trazado ocupa más en una pantalla el doble de ancha que alta
  let best = { angle: 0, scale: 0 };
  for (let angle = 0; angle < 180; angle += 3) {
    const radians = (angle * Math.PI) / 180;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    let minX = 1e9;
    let maxX = -1e9;
    let minY = 1e9;
    let maxY = -1e9;
    for (const point of points) {
      const x = point[0] * cos - point[1] * sin;
      const y = point[0] * sin + point[1] * cos;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const scale = Math.min(2 / (maxX - minX), 1 / (maxY - minY));
    if (scale > best.scale) best = { angle, scale };
  }
  const radians = (best.angle * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  points = points.map(point => [point[0] * cos - point[1] * sin, point[0] * sin + point[1] * cos]);
  // distancia acumulada hasta cada punto
  const count = points.length;
  const cumulative = [0];
  for (let i = 1; i < count; i++)
    cumulative.push(
      cumulative[i - 1] +
        Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1])
    );
  const total =
    cumulative[count - 1] +
    Math.hypot(points[0][0] - points[count - 1][0], points[0][1] - points[count - 1][1]);
  // caja que lo contiene y centro
  let minX = 1e9;
  let maxX = -1e9;
  let minY = 1e9;
  let maxY = -1e9;
  let centerX = 0;
  let centerY = 0;
  points.forEach(point => {
    minX = Math.min(minX, point[0]);
    maxX = Math.max(maxX, point[0]);
    minY = Math.min(minY, point[1]);
    maxY = Math.max(maxY, point[1]);
    centerX += point[0] / count;
    centerY += point[1] / count;
  });
  const track = { pts: points, cum: cumulative, total, bb: [minX, maxX, minY, maxY], side: 1 };
  // el carril de boxes va hacia el interior: el lado de la recta de meta que mira al centro del trazado
  const start = pointAt(track, 0);
  const ahead = pointAt(track, 0.004);
  const normalX = -(ahead[1] - start[1]);
  const normalY = ahead[0] - start[0];
  track.side = normalX * (centerX - start[0]) + normalY * (centerY - start[1]) > 0 ? 1 : -1;
  return (trackCache[key] = track);
}

// punto [x, y] del trazado en la posición fraction (0–1) de la vuelta
export function pointAt(track, fraction) {
  const distance = fraction * track.total;
  // búsqueda binaria del tramo donde cae esa distancia
  let low = 0;
  let high = track.cum.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (track.cum[middle] <= distance) low = middle;
    else high = middle - 1;
  }
  const a = track.pts[low];
  const b = track.pts[(low + 1) % track.pts.length];
  const segmentEnd = low + 1 < track.cum.length ? track.cum[low + 1] : track.total;
  const segmentLength = segmentEnd - track.cum[low] || 1;
  const along = (distance - track.cum[low]) / segmentLength;
  return [a[0] + (b[0] - a[0]) * along, a[1] + (b[1] - a[1]) * along];
}

// ajusta el canvas a su tamaño en pantalla (con alta densidad de píxeles) y lo limpia
export function fitCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  const pixelRatio = Math.min(2, window.devicePixelRatio || 1);
  const width = Math.max(10, Math.round(rect.width));
  const height = Math.max(10, Math.round(rect.height));
  if (canvas.width !== width * pixelRatio || canvas.height !== height * pixelRatio) {
    canvas.width = width * pixelRatio;
    canvas.height = height * pixelRatio;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  return { ctx, w: width, h: height };
}

// curva en S de 0 a 1 (suaviza la entrada y la salida del carril de boxes)
export const smoothstep = x => {
  x = clamp(x, 0, 1);
  return x * x * (3 - 2 * x);
};

/**
 * Conversión del trazado a píxeles para un canvas de width × height. Devuelve funciones:
 * P(punto) → píxel; at(fracción) → píxel en la pista; nrm(fracción) → dirección hacia el lado del carril;
 * off(fracción, px) → píxel desplazado a un lado; lane(g, px) → píxel en el carril de boxes
 * (g de 0 = entrada a 1 = salida); lw = ancho de la pista en píxeles.
 */
export function trackView(track, width, height) {
  const [minX, maxX, minY, maxY] = track.bb;
  const padding = Math.max(20, Math.min(width, height) * 0.09);
  const scale = Math.min(
    (width - 2 * padding) / (maxX - minX),
    (height - 2 * padding) / (maxY - minY)
  );
  const offsetX = (width - (maxX - minX) * scale) / 2 - minX * scale;
  const offsetY = (height - (maxY - minY) * scale) / 2 - minY * scale;
  const toPixels = point => [point[0] * scale + offsetX, point[1] * scale + offsetY];
  const lineWidth = Math.max(5, Math.min(width, height) * 0.026);
  const at = fraction => toPixels(pointAt(track, ((fraction % 1) + 1) % 1));
  const normal = fraction => {
    const before = at(fraction - 0.0015);
    const after = at(fraction + 0.0015);
    const dx = after[0] - before[0];
    const dy = after[1] - before[1];
    const length = Math.hypot(dx, dy) || 1;
    return [(-dy / length) * track.side, (dx / length) * track.side];
  };
  const offset = (fraction, distance) => {
    const point = at(fraction);
    const direction = normal(fraction);
    return [point[0] + direction[0] * distance, point[1] + direction[1] * distance];
  };
  const lane = (lanePosition, extra) => {
    const fraction = PIT_LANE.fin + lanePosition * PIT_LANE.span;
    // el carril se separa de la pista en el primer 20 % y vuelve a juntarse en el último 20 %
    let separation = 1;
    if (lanePosition < 0.2) separation = smoothstep(lanePosition / 0.2);
    else if (lanePosition > 0.8) separation = smoothstep((1 - lanePosition) / 0.2);
    return offset(fraction, lineWidth * 1.45 * separation + (extra || 0));
  };
  return { P: toPixels, at, nrm: normal, off: offset, lane, lw: lineWidth };
}

// dibuja la pista, el carril de boxes con los garajes, la línea de meta y la flecha del sentido de la carrera
export function drawTrack(ctx, track, width, height, wetness) {
  const view = trackView(track, width, height);
  const lineWidth = view.lw;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const trackPath = () => {
    ctx.beginPath();
    track.pts.forEach((point, i) => {
      const pixel = view.P(point);
      i ? ctx.lineTo(pixel[0], pixel[1]) : ctx.moveTo(pixel[0], pixel[1]);
    });
    ctx.closePath();
  };
  const lanePath = () => {
    ctx.beginPath();
    for (let i = 0; i <= 100; i++) {
      const pixel = view.lane(i / 100);
      i ? ctx.lineTo(pixel[0], pixel[1]) : ctx.moveTo(pixel[0], pixel[1]);
    }
  };
  // el asfalto se vuelve más azulado con la lluvia
  const green = Math.round(38 + wetness * 8);
  const blue = Math.round(48 + wetness * 40);
  const asphalt = `rgb(${green - 4},${green + 4},${blue})`;
  // bordes claros
  lanePath();
  ctx.strokeStyle = 'rgba(255,255,255,0.09)';
  ctx.lineWidth = lineWidth * 0.6 + 4;
  ctx.stroke();
  trackPath();
  ctx.strokeStyle = 'rgba(255,255,255,0.10)';
  ctx.lineWidth = lineWidth + 5;
  ctx.stroke();
  // asfalto
  lanePath();
  ctx.strokeStyle = asphalt;
  ctx.lineWidth = lineWidth * 0.6;
  ctx.stroke();
  trackPath();
  ctx.strokeStyle = asphalt;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
  // línea discontinua central
  trackPath();
  ctx.setLineDash([3, 7]);
  ctx.strokeStyle = 'rgba(255,255,255,0.13)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.setLineDash([]);
  // garaje de cada equipo, con su color
  for (let teamIndex = 0; teamIndex < TEAM_DEFS.length; teamIndex++) {
    const pixel = view.lane(boxPosition(teamIndex), lineWidth * 0.78);
    ctx.fillStyle = TEAM_DEFS[teamIndex].color;
    ctx.globalAlpha = 0.8;
    ctx.fillRect(
      pixel[0] - lineWidth * 0.2,
      pixel[1] - lineWidth * 0.2,
      lineWidth * 0.4,
      lineWidth * 0.4
    );
  }
  ctx.globalAlpha = 1;
  // línea de meta: cuadros blancos y negros perpendiculares a la pista
  const finish = view.at(0);
  const direction = view.nrm(0);
  ctx.save();
  ctx.translate(finish[0], finish[1]);
  ctx.rotate(Math.atan2(direction[1], direction[0]));
  const checker = lineWidth / 4;
  for (let i = -2; i < 2; i++)
    for (let j = 0; j < 2; j++) {
      ctx.fillStyle = (i + j) % 2 ? '#ffffff' : '#111111';
      ctx.fillRect(i * checker, (j - 1) * checker, checker, checker);
    }
  ctx.restore();
  // flecha con el sentido de la carrera, un poco después de la meta
  const arrowTail = view.off(0.025, -lineWidth * 1.25);
  const arrowHead = view.off(0.04, -lineWidth * 1.25);
  ctx.save();
  ctx.translate(arrowHead[0], arrowHead[1]);
  ctx.rotate(Math.atan2(arrowHead[1] - arrowTail[1], arrowHead[0] - arrowTail[0]));
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.beginPath();
  ctx.moveTo(lineWidth * 0.5, 0);
  ctx.lineTo(-lineWidth * 0.35, -lineWidth * 0.38);
  ctx.lineTo(-lineWidth * 0.35, lineWidth * 0.38);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  return view;
}

// mapa pequeño de un circuito (canvas con data-track o data-c)
export function drawStatic(canvas) {
  const { ctx, w, h } = fitCanvas(canvas);
  drawTrack(
    ctx,
    canvas.dataset.track ? getTrackByKey(canvas.dataset.track) : getTrack(+canvas.dataset.c),
    w,
    h,
    0
  );
}

/* ---------- animación ---------- */

export let rafId = null,
  lastTs = 0;

// un fotograma: avanza el reloj de carrera, dibuja y refresca la interfaz cada 250 ms (o cuando se pide)
export function raceLoop(timestamp) {
  rafId = requestAnimationFrame(raceLoop);
  if (!race) return;
  const elapsedMs = Math.min(100, timestamp - (lastTs || timestamp));
  lastTs = timestamp;
  if (race.started && !race.paused && !race.done) advance((elapsedMs / 1000) * race.speed);
  drawRace();
  if (timestamp - race.lastUiUpdate > 250 || race.forceUiUpdate) {
    race.lastUiUpdate = timestamp;
    race.forceUiUpdate = false;
    refreshUI();
  }
}

/**
 * Avanza el reloj de carrera `seconds` segundos. Se detiene en cada fin de vuelta del líder
 * (para calcular la siguiente con computeLap), en cada mensaje de radio programado y, al repetir
 * o retomar una carrera, en cada orden registrada.
 */
export function advance(seconds) {
  advanceTo(race.clock + seconds);
}

/** Avanza el reloj hasta el instante exacto `targetClock` (como mucho `maxSteps` paradas). */
export function advanceTo(targetClock, maxSteps = 80) {
  let guard = 0;
  applyDueInputs();
  while (race.clock < targetClock && !race.paused && guard++ < maxSteps) {
    // momento en que el primer coche termina la vuelta calculada
    let nextLapEnd = Infinity;
    if (!race.finished) {
      const running = runningCars();
      if (running.length)
        nextLapEnd = Math.min(...running.map(car => car.lapRecords[race.lap].end));
    }
    const nextMessage = race.pendingRadio.length
      ? Math.min(...race.pendingRadio.map(message => message.at))
      : Infinity;
    const stopAt = Math.min(targetClock, nextLapEnd, nextMessage, nextScheduledInput());
    race.clock = Math.max(race.clock, stopAt);
    releaseDueRadio();
    const isLapEnd = !race.finished && race.clock >= nextLapEnd;
    if (isLapEnd) {
      if (race.lap < race.totalLaps) computeLap();
      else endRace();
      race.forceUiUpdate = true;
    }
    applyDueInputs();
    if (isLapEnd) persistRace();
    else if (race.clock >= targetClock) break;
  }
  // se da por terminada 1,5 s después de que cruce la meta el último coche
  if (race.finished && !race.done) {
    const running = runningCars();
    const lastFinish = running.length
      ? Math.max(...running.map(car => car.lapRecords[race.totalLaps].end))
      : 0;
    if (race.clock >= lastFinish + 1.5) {
      race.done = true;
      race.paused = true;
      race.forceUiUpdate = true;
    }
  }
}
export function startLoop() {
  if (!rafId) {
    lastTs = 0;
    rafId = requestAnimationFrame(raceLoop);
  }
}
export function stopLoop() {
  if (rafId) cancelAnimationFrame(rafId);
  rafId = null;
}

/**
 * Dónde está un coche en el instante `time` del reloj de carrera, a partir de su registro de vueltas.
 * Devuelve: prog = progreso para ordenar (vueltas completadas + fracción); f = posición en la vuelta (0–1);
 * y según el caso grid (en parrilla), parked (abandonado), finished (ha terminado),
 * lane + g (en el carril de boxes, g de 0 = entrada a 1 = salida), stopped (parado en su box)
 * y boxDone (ya ha salido del box).
 * También avanza car.drawnLap, la vuelta que se está dibujando.
 */
export function carState(car, time) {
  const onGrid = { prog: -car.grid * 0.001, f: car.gridOffset, grid: true };
  if (!race.started) return onGrid;
  if (car.dnf) {
    while (
      car.drawnLap < car.retiredLap &&
      car.lapRecords[car.drawnLap] &&
      car.lapRecords[car.drawnLap].end != null &&
      time >= car.lapRecords[car.drawnLap].end
    )
      car.drawnLap++;
    if (car.drawnLap >= car.retiredLap) {
      const lapRecord = car.lapRecords[car.retiredLap];
      const startFraction = car.retiredLap === 1 ? car.gridOffset : 0;
      if (time < lapRecord.start) return onGrid;
      // sigue en pista hasta el momento del abandono y después queda aparcado a un lado
      if (time < car.dnfAt) {
        const along = (time - lapRecord.start) / car.dnfEst;
        return { prog: car.retiredLap - 1 + along, f: startFraction + along * (1 - startFraction) };
      }
      return {
        prog: -1000 + car.retiredLap + car.dnfF,
        f: startFraction + car.dnfF * (1 - startFraction),
        parked: true,
      };
    }
  }
  while (
    car.lapRecords[car.drawnLap] &&
    car.lapRecords[car.drawnLap].end != null &&
    time >= car.lapRecords[car.drawnLap].end
  )
    car.drawnLap++;
  const lapRecord = car.lapRecords[car.drawnLap];
  if (!lapRecord || lapRecord.end == null) {
    if (car.drawnLap > race.totalLaps && car.lapRecords[race.totalLaps])
      return {
        prog: race.totalLaps + 1 - car.lapRecords[race.totalLaps].end * 1e-6,
        finished: true,
      };
    return { prog: car.drawnLap - 1, f: 0 };
  }
  if (time < lapRecord.start) return onGrid;
  const lap = car.drawnLap;
  const lapDuration = lapRecord.end - lapRecord.start;
  const elapsed = time - lapRecord.start;
  // en la 1.ª vuelta se sale desde la parrilla, detrás de la línea
  const startFraction = lap === 1 ? car.gridOffset : 0;
  if (lapRecord.pit) {
    // vuelta con parada: pista hasta la entrada a boxes, carril hasta su box, parada y carril hasta la salida
    const driveTime = lapRecord.pit.driveT;
    const pitEntryShare = (PIT_LANE.fin - startFraction) / (1 - startFraction);
    const timeToPitEntry = driveTime * pitEntryShare;
    if (elapsed < timeToPitEntry) {
      const fraction = startFraction + (elapsed / driveTime) * (1 - startFraction);
      return { prog: lap - 1 + Math.max(fraction, -0.5), f: fraction };
    }
    const stopDuration = lapRecord.pit.stopDur;
    const laneTime = Math.max(1, lapDuration - timeToPitEntry - stopDuration);
    const boxSpot = boxPosition(car.ti);
    const finishLineSpot = PIT_LANE.gLine;
    const timeToBox = (laneTime * boxSpot) / finishLineSpot;
    const inLane = elapsed - timeToPitEntry;
    let lanePosition;
    let isStopped = false;
    if (inLane < timeToBox) lanePosition = (inLane / timeToBox) * boxSpot;
    else if (inLane < timeToBox + stopDuration) {
      isStopped = true;
      // si espera a que su compañero deje el box, se queda un poco antes
      lanePosition = inLane < timeToBox + (lapRecord.pit.wait || 0) ? boxSpot - 0.025 : boxSpot;
    } else
      lanePosition =
        boxSpot +
        ((inLane - timeToBox - stopDuration) / Math.max(0.1, laneTime - timeToBox)) *
          (finishLineSpot - boxSpot);
    lanePosition = Math.min(lanePosition, finishLineSpot);
    return {
      prog: lap - 1 + PIT_LANE.fin + lanePosition * PIT_LANE.span,
      g: lanePosition,
      lane: true,
      stopped: isStopped,
      boxDone: inLane >= timeToBox + stopDuration,
    };
  }
  const along = elapsed / lapDuration;
  const fraction = startFraction + along * (1 - startFraction);
  // al empezar la vuelta tras una parada, aún recorre el final del carril de boxes
  const previousRecord = car.lapRecords[lap - 1];
  if (previousRecord && previousRecord.pit && fraction >= 0 && fraction < PIT_LANE.fout)
    return {
      prog: lap - 1 + along,
      g: PIT_LANE.gLine + (fraction / PIT_LANE.fout) * (1 - PIT_LANE.gLine),
      lane: true,
      boxDone: true,
    };
  return { prog: lap - 1 + along, f: fraction };
}

// «fiuu» al cruzar la meta, también en la salida desde la parrilla. Se sabe de antemano cuándo cruza cada coche
// (fin de su vuelta), así que el sonido se lanza un poco antes, lo que tarda el audio del dispositivo en salir,
// para que suene justo al pasar
function playFinishLineSounds() {
  const soundLead = soundLatency() * race.speed;
  const now = race.clock;
  race.cars.forEach(car => {
    const lap = car.drawnLap;
    const lapRecord = car.lapRecords[lap];
    if (!lapRecord || lapRecord.end == null || (car.dnf && lap >= car.retiredLap)) return;
    car._fz = car._fz || {}; // cruces que ya han sonado
    const crossAt = (key, at) => {
      if (car._fz[key] || now < at - soundLead) return;
      car._fz[key] = 1;
      if (now <= at + 0.5 * race.speed + soundLead) sndPass(car.player);
    };
    // salida: momento en que cruza la línea desde su puesto de parrilla
    if (lap === 1 && !lapRecord.pit && car.gridOffset < 0)
      crossAt(
        'S',
        lapRecord.start +
          ((lapRecord.end - lapRecord.start) * -car.gridOffset) / (1 - car.gridOffset)
      );
    crossAt('L' + lap, lapRecord.end);
  });
}

// dibuja la pista y los coches en el instante actual del reloj de carrera
export function drawRace() {
  const canvas = document.getElementById('rc');
  if (!canvas || !race) return;
  const { ctx, w, h } = fitCanvas(canvas);
  const view = drawTrack(ctx, race.track, w, h, race.wetness);
  const lineWidth = view.lw;
  const carRadius = Math.max(3.2, lineWidth * 0.42);
  const cars = race.cars.map(car => ({ car, st: carState(car, race.clock) }));
  if (race.started && !race.paused) playFinishLineSounds();
  const toPixel = entry => {
    const state = entry.st;
    if (state.lane) return view.lane(state.g, state.stopped ? lineWidth * 0.4 : 0);
    if (state.parked) return view.off(state.f, -lineWidth * 1.1);
    // en parrilla, a la izquierda y a la derecha alternando
    if (state.grid) return view.off(state.f, (entry.car.grid % 2 ? 1 : -1) * lineWidth * 0.22);
    return view.at(state.f);
  };
  const visible = cars.filter(entry => !entry.st.finished);
  const moving = visible.filter(entry => !entry.st.parked);
  // Safety Car: un punto naranja justo delante del líder
  if (isSafetyCarVisible() && moving.length) {
    const leader = moving.reduce(
      (best, entry) => (entry.st.prog > best.st.prog ? entry : best),
      moving[0]
    );
    if (!leader.st.lane && leader.st.f != null) {
      const pixel = view.at(leader.st.f + 0.015);
      ctx.fillStyle = '#ffb020';
      ctx.beginPath();
      ctx.arc(pixel[0], pixel[1], carRadius * 1.15, 0, 7);
      ctx.fill();
      ctx.strokeStyle = '#1a1200';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
  // abandonados: gris con una cruz roja
  visible
    .filter(entry => entry.st.parked)
    .forEach(entry => {
      const pixel = toPixel(entry);
      ctx.fillStyle = '#4a5560';
      ctx.beginPath();
      ctx.arc(pixel[0], pixel[1], carRadius, 0, 7);
      ctx.fill();
      ctx.strokeStyle = '#ff5468';
      ctx.lineWidth = 1.5;
      const cross = carRadius * 0.6;
      ctx.beginPath();
      ctx.moveTo(pixel[0] - cross, pixel[1] - cross);
      ctx.lineTo(pixel[0] + cross, pixel[1] + cross);
      ctx.moveTo(pixel[0] + cross, pixel[1] - cross);
      ctx.lineTo(pixel[0] - cross, pixel[1] + cross);
      ctx.stroke();
    });
  // rivales: punto del color de su equipo (borde blanco si están parados en boxes)
  moving
    .filter(entry => !entry.car.player)
    .forEach(entry => {
      const pixel = toPixel(entry);
      ctx.fillStyle = entry.car.team.color;
      ctx.beginPath();
      ctx.arc(pixel[0], pixel[1], carRadius, 0, 7);
      ctx.fill();
      ctx.strokeStyle = entry.st.stopped ? '#ffffff' : 'rgba(0,0,0,.6)';
      ctx.lineWidth = entry.st.stopped ? 1.5 : 1;
      ctx.stroke();
    });
  // tus coches: más grandes, con borde blanco y etiqueta con el código del piloto
  moving
    .filter(entry => entry.car.player)
    .forEach(entry => {
      const pixel = toPixel(entry);
      const car = entry.car;
      ctx.fillStyle = car.team.color;
      ctx.beginPath();
      ctx.arc(pixel[0], pixel[1], carRadius * 1.5, 0, 7);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.font = `700 ${Math.round(Math.max(11, carRadius * 2.6))}px 'Barlow Condensed','Arial Narrow',sans-serif`;
      const label = car.driver.code + (entry.st.stopped ? ' · BOX' : '');
      const labelWidth = ctx.measureText(label).width;
      const fontSize = Math.max(11, carRadius * 2.6);
      const labelX = clamp(pixel[0] + carRadius * 2.2, 4, w - labelWidth - 10);
      const labelY = clamp(pixel[1] - carRadius * 2, fontSize + 2, h - 4);
      ctx.fillStyle = 'rgba(8,11,14,.85)';
      ctx.fillRect(labelX - 3, labelY - fontSize * 0.95, labelWidth + 6, fontSize * 1.2);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(label, labelX, labelY);
    });
}
