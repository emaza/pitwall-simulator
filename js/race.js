import { REAL_WX } from './data.js';
import { clamp, esc, fmtLap, num, pick, rand, randInt, rnd } from './util.js';
import { CIRCUITS } from './calendar.js';
import { sndRadio } from './sound.js';
import { MODES, race, game, TYRES, save, setRace, teamDrivers } from './state.js';
import { realWeatherText, setupDistance, trackTempWearFactor, ensureWeekendSetup } from './game.js';
import {
  OUT_LAP_WARMUP_LOSS,
  aiPitDecision,
  tyreForConditions,
  wearPenalty,
  logDecision,
  duelMessages,
  lapTime,
  formatPercent,
  pitStopTime,
  playerPit,
  formatProbability,
  slickCrashRisk,
  twoStopAdvantage,
  tyreNameLower,
  usedTwoDryCompounds,
  wearRate,
  wetnessPenalty,
} from './physics.js';
import { carState, getTrack } from './tracks.js';
import { updateRaceUI, wetLabel } from './sheet.js';
import { render } from './ui.js';
/* ---------- carrera ---------- */
export const SPEEDS = [1, 4, 16, 60];
export const PIT_LANE = { span: 0.085, gLine: 0.62 };
PIT_LANE.fin = 1 - PIT_LANE.gLine * PIT_LANE.span;
PIT_LANE.fout = (1 - PIT_LANE.gLine) * PIT_LANE.span;
export const boxPosition = ti => 0.2 + ti * 0.036;
export function startRace() {
  const weekend = game.weekend,
    circuit = CIRCUITS[weekend.ci];
  setRace({
    c: circuit,
    L: circuit.laps,
    lap: 0,
    clock: 0,
    speed: 4,
    paused: true,
    started: false,
    finished: false,
    done: false,
    cars: [],
    sc: { active: false, left: 0 },
    scWin: { from: Infinity, to: Infinity },
    tempWear: trackTempWearFactor(weekend.trackC),
    wet: weekend.rain && weekend.rain.start === 0 ? weekend.rain.wet0 : 0,
    maxWet: weekend.rain && weekend.rain.start === 0 ? weekend.rain.wet0 : 0,
    rain: weekend.rain,
    log: [],
    pend: [],
    autoPause: true,
    fastest: { t: Infinity, car: null },
    track: getTrack(weekend.ci),
    pc: [],
    duels: [],
    lapMsgs: [],
    dlog: [],
    dlogDirty: true,
    dcats: { pit: 1, strat: 1, pass: 1, inc: 1, race: 1 },
    dwho: 'all',
    uiT: 0,
    uiNow: true,
    ctrlKey: '',
    ovKey: '',
    logDirty: true,
  });
  weekend.quali.forEach((qualiEntry, i) => {
    const ti = qualiEntry.ti,
      team = game.teams[ti],
      d = game.drivers[qualiEntry.di],
      player = ti === game.player;
    // la IA decide antes de la salida si hará 1 o 2 paradas según lo que conviene en este circuito
    const dlt = twoStopAdvantage(circuit),
      p2 = clamp(0.5 - dlt / 6, 0.05, 0.9),
      tgt = player ? null : rnd() < p2 ? 2 : 1;
    let tyreK;
    if (player) tyreK = weekend.plans[qualiEntry.di % 2].start;
    else if (race.wet > 0.22) tyreK = race.wet > 0.68 + rand(-0.05, 0.05) ? 'W' : 'I';
    else if (tgt === 2) tyreK = rnd() < 0.75 ? 'S' : 'M';
    else tyreK = i < 10 ? (rnd() < 0.7 ? 'M' : 'S') : pick(['H', 'H', 'M', 'M', 'S']);
    const car = {
      di: qualiEntry.di,
      ti,
      team,
      d,
      player,
      grid: i,
      total: i * 0.3,
      prev: i * 0.3,
      tyre: tyreK,
      wear: 0,
      age: 0,
      stops: 0,
      used: [tyreK],
      mode: 'normal',
      plan: [],
      req: null,
      dnf: false,
      dnfLap: 0,
      why: '',
      last: null,
      best: Infinity,
      setupPen: player ? setupDistance(qualiEntry.di % 2) * 0.09 : weekend.aiErr[ti] * 0.07,
      thresh: rand(0.8, 0.97),
      react: rand(0, 0.12),
      ucAgg: rand(0.15, 1),
      ocAgg: rand(0.15, 1),
      ocUntil: 0,
      targetStops: tgt,
      p2,
      warn: {},
      gapAhead: 99,
      pitTo: null,
      lastPit: null,
      rec: {},
      cur: 1,
      gridF: -(0.006 + i * 0.0042),
    };
    if (player) {
      car.plan = weekend.plans[qualiEntry.di % 2].stops
        .map(x => ({ lap: x.lap, tyre: x.tyre }))
        .sort((a, b) => a.lap - b.lap);
    }
    race.cars.push(car);
  });
  race.pc = teamDrivers(game.player).map(di => race.cars.find(c => c.di === di));
  if (weekend.realWx) {
    const RW = REAL_WX[circuit.wxKey];
    logDecision(
      'race',
      null,
      `Clima real del ${circuit.name} ${circuit.date ? circuit.date.slice(0, 4) : ''}: ${realWeatherText(RW, circuit.laps)}${RW.track != null ? `; pista ${RW.track} °C → desgaste de los slicks ×${num(trackTempWearFactor(RW.track), 2)}` : ''}.`
    );
  }
  logDecision(
    'race',
    null,
    `Circuito: ${circuit.place}, ${circuit.laps} v., facilidad para adelantar ${num(circuit.pass, 2)}, desgaste ×${num(circuit.wear, 2)}, prob. de Safety Car ${formatProbability(circuit.sc)} por vuelta, pérdida en el carril de boxes ${num(circuit.pitLoss, 1)} s (${circuit.pitLossReal} s en la carrera real de ${circuit.realLaps} v., escalada a ${circuit.laps} v.) + la parada. Humedad inicial ${formatPercent(race.wet)}.`
  );
  race.cars.forEach(car => {
    if (car.player)
      logDecision(
        'race',
        car,
        `${car.d.code} (tú): sale P${car.grid + 1} con ${tyreNameLower(car.tyre)}; carga ${ensureWeekendSetup(weekend).setupD[car.di % 2]} y le va mejor ${weekend.idealD[car.di % 2]}: ${setupDistance(car.di % 2)} puntos fuera (+${num(car.setupPen, 2)} s/v); plan: ${car.plan.length ? car.plan.map(x => 'V' + x.lap + ' → ' + tyreNameLower(x.tyre)).join(', ') : 'sin paradas'}.`
      );
    else
      logDecision(
        'race',
        car,
        `${car.d.code} (${car.team.short}): sale P${car.grid + 1} con ${tyreNameLower(car.tyre)}; plan de ${car.targetStops} ${car.targetStops === 1 ? 'parada' : 'paradas'} (en este circuito 2 paradas ${twoStopAdvantage(circuit) < 0 ? 'ganan' : 'pierden'} ~${num(Math.abs(twoStopAdvantage(circuit)), 1)} s → prob. de elegir 2: ${formatPercent(car.p2)}); para cuando sus gomas llegan al ${formatPercent(car.thresh)}; reacciona a la lluvia con +${formatPercent(car.react)} de margen; agresividad undercut ${formatPercent(car.ucAgg)}, overcut ${formatPercent(car.ocAgg)}; reglaje +${num(car.setupPen, 2)} s/v.`
      );
  });
  const fc = weekend.fc;
  if (race.wet > 0.08)
    radio(
      `Salida en mojado: la pista está ${wetLabel(race.wet).toLowerCase()} (${Math.round(race.wet * 100)} %). Con slicks se pierde mucho tiempo y es fácil acabar en el muro.`,
      'warn'
    );
  radio(
    `Bienvenido al muro. ${circuit.laps} vueltas en ${circuit.place}. Probabilidad de lluvia: ${fc.pct} %${fc.from ? ` (ventana probable: V${fc.from}–V${fc.to})` : ''}.`,
    'info'
  );
  game.phase = 'race';
  save();
  render();
}
export function runningCars() {
  return race.cars.filter(c => !c.dnf).sort((a, b) => a.total - b.total);
}
export function classification() {
  return runningCars().concat(race.cars.filter(c => c.dnf).sort((a, b) => b.dnfLap - a.dnfLap));
}
export function displayedLap() {
  if (!race.started) return 0;
  if (race.finished) return race.L;
  return clamp(race.lap, 1, race.L);
}
export function isSafetyCarVisible() {
  return race.clock >= race.scWin.from && race.clock < race.scWin.to;
}
export function radio(text, kind, o) {
  o = o || {};
  const e = {
    text,
    kind: kind || 'info',
    at: o.at == null ? race.clock : o.at,
    pause: !!o.pause,
    key: o.key,
    cond: o.cond,
  };
  if (e.at <= race.clock) releaseMsg(e);
  else race.pend.push(e);
}
export function releaseMsg(e) {
  if (e.cond && !e.cond()) return;
  e.lap = displayedLap();
  race.log.unshift(e);
  if (race.log.length > 80) race.log.pop();
  toast(e);
  race.logDirty = true;
  if (race.started) sndRadio(e.pause);
  if (e.pause && race.autoPause && race.started && !race.finished) {
    race.paused = true;
    race.uiNow = true;
  }
}
export function releaseDueRadio() {
  if (!race.pend.length) return;
  race.pend.sort((a, b) => a.at - b.at);
  while (race.pend.length && race.pend[0].at <= race.clock) {
    releaseMsg(race.pend.shift());
    if (race.paused) break;
  }
}
export function toast(e) {
  const box = document.getElementById('toasts');
  if (!box) return;
  const el = document.createElement('div');
  el.className = 'toast ' + e.kind;
  el.innerHTML = `<span class="lv">V${e.lap}</span><span>${esc(e.text)}</span>`;
  el.addEventListener('click', () => el.remove());
  box.appendChild(el);
  while (box.children.length > 3) box.firstElementChild.remove();
  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 300);
  }, 4200);
}
export function clearToasts() {
  const b = document.getElementById('toasts');
  if (b) b.innerHTML = '';
}
export function retireCar(car, n, why) {
  car.dnf = true;
  car.dnfLap = n;
  car.why = why;
  car.dnfEst = car.last || race.c.base;
  car.dnfF = rand(0.1, 0.9);
  car.dnfAt = car.total + car.dnfF * car.dnfEst;
  if (car.player) radio(`¡${car.d.code} se retira! ${why}.`, 'bad', { at: car.dnfAt, pause: true });
  else
    radio(`Abandono de ${car.d.code} (${car.team.short}): ${why.toLowerCase()}.`, 'info', {
      at: car.dnfAt,
    });
}
export function updateWeather(n) {
  const rp = race.rain,
    before = race.wet;
  if (rp && n === rp.warn) radio('Radar: se acerca lluvia, debería llegar en 2–4 vueltas.', 'warn');
  let target = 0;
  if (rp && n >= rp.start && n < rp.start + rp.dur) target = rp.peak;
  if (rp && rp.more)
    rp.more.forEach(m => {
      if (n === m.warn) radio('Radar: viene otro chubasco, debería llegar en 2–4 vueltas.', 'warn');
      if (n >= m.start && n < m.start + m.dur) target = Math.max(target, m.peak);
    });
  if (target > race.wet) race.wet = Math.min(target, race.wet + rand(0.1, 0.2));
  else race.wet = Math.max(target, race.wet - rand(0.04, 0.08));
  race.maxWet = Math.max(race.maxWet, race.wet);
  const w = race.wet;
  if (Math.abs(w - before) > 0.005)
    logDecision(
      'race',
      null,
      `Clima: humedad de la pista ${formatPercent(before)} → ${formatPercent(w)} (objetivo ${formatPercent(target)}${target > 0 ? ', está lloviendo' : ', secándose'}).`
    );
  if (before < 0.15 && w >= 0.15)
    radio('Empieza a llover. Los slicks pierden agarre vuelta a vuelta.', 'warn', { pause: true });
  if (before < 0.4 && w >= 0.4)
    radio('Pista mojada: con intermedios se gana mucho tiempo.', 'warn');
  if (before < 0.72 && w >= 0.72)
    radio('Lluvia intensa: es terreno de neumáticos de lluvia extrema.', 'warn');
  if (before >= 0.6 && w < 0.6 && w > 0.25)
    radio('Remite la lluvia: los intermedios ya van mejor que los de lluvia.', 'info');
  if (before >= 0.22 && w < 0.22)
    radio('Se forma la línea seca: los slicks ya son más rápidos.', 'warn', { pause: true });
}
export function computeLap() {
  const n = ++race.lap,
    circuit = race.c,
    L = race.L;
  const order = runningCars();
  const startPos = new Map(order.map((car, i) => [car, i]));
  const lead0 = order[0].total;
  updateWeather(n);
  const sc = race.sc.active;
  order.forEach((car, i) => {
    car.prev = car.total;
    car.gapAhead = i ? car.total - order[i - 1].total : 99;
    car.pitTo = null;
    car.punct = false;
    car.pitInfo = null;
    car.aheadCar = order[i - 1] || null;
    car.startIdx = i;
    car.ucIntent = false;
    car.rec[n] = { s: car.total, tyre: car.tyre, age: car.age, wear: car.wear };
  });
  // ritmo de la IA: ataca en las 5 últimas vueltas si le quedan gomas
  order.forEach(car => {
    if (car.player) return;
    const m = !sc && L - n < 5 && car.wear < 0.85 && race.wet < 0.3 ? 'push' : 'normal';
    if (m !== car.mode) {
      logDecision(
        'strat',
        car,
        `${car.d.code}: cambia a ritmo ${MODES[m].label.toLowerCase()} (${m === 'push' ? 'quedan ' + (L - n + 1) + ' v. y gomas al ' + formatPercent(car.wear) : 'deja de atacar'}).`
      );
      car.mode = m;
    }
  });
  order.forEach(car => {
    if (!sc && car.wear > 1.05) {
      const pp = (race.c.perLap || 1) * (car.wear - 1.0) * 0.35,
        roll = rnd();
      if (roll < pp) {
        car.punct = true;
        logDecision(
          'inc',
          car,
          `${car.d.code}: PINCHAZO con gomas al ${formatPercent(car.wear)} (prob. ${formatProbability(pp)} por vuelta, dado ${formatPercent(roll)}).`
        );
      }
    }
    let to = car.player ? playerPit(car, n) : aiPitDecision(car, n);
    if (car.punct && !to)
      to = car.player && car.plan.length ? car.plan.shift().tyre : tyreForConditions(car, L - n);
    car.pitTo = to;
  });
  race.newDuels = [];
  if (!sc && race.wet < 0.15)
    order.forEach((car, i) => {
      const ah = car.aheadCar;
      if (
        !car.pitTo ||
        TYRES[car.pitTo].wet ||
        !ah ||
        ah.pitTo ||
        ah.ti === car.ti ||
        car.gapAhead > 2.5 ||
        ah.age < car.age - 3 ||
        L - n <= 5
      )
        return;
      if (race.duels.some(d => !d.done && (d.att === car || d.tgt === car))) return;
      const d = {
        kind: 'uc',
        att: car,
        tgt: ah,
        lap: n,
        gap: car.gapAhead,
        top: i < 10 && (car.ucIntent || car.player),
        sa: car.stops,
        st: ah.stops,
      };
      race.duels.push(d);
      race.newDuels.push(d);
      logDecision(
        'strat',
        [car, ah],
        `Duelo: ${car.d.code} para con ${ah.d.code} a ${num(car.gapAhead)} s delante → cuenta como undercut${car.ucIntent || car.player ? '' : ' (aunque paró por desgaste, no a propósito)'}. Se resolverá cuando ambos hayan parado.`
      );
    });
  const pitTeams = {};
  let crashAt = null;
  order.forEach(car => {
    let t = lapTime(car, n);
    const M = MODES[car.mode],
      d = car.d,
      s = car.total;
    if (car.punct) {
      t += rand(9, 15);
      radio(
        car.player
          ? `¡Pinchazo de ${car.d.code}! Vuelve a boxes con la rueda destrozada.`
          : `Pinchazo de ${car.d.code}.`,
        car.player ? 'bad' : 'info',
        { at: s + t * 0.45, pause: car.player }
      );
    }
    const why = `regularidad ${d.cons}, ritmo ${M.label.toLowerCase()}${race.wet > 0.05 ? ', pista ' + formatPercent(race.wet) : ''}${slickCrashRisk(car) > 1 ? ', slicks en mojado ×' + num(slickCrashRisk(car), 1) : ''}${n === 1 ? ', 1.ª vuelta ×4' : ''}`;
    if (!sc) {
      const pm =
        (race.c.perLap || 1) *
        0.01 *
        (1 + (90 - d.cons) / 15) *
        M.risk *
        (1 + race.wet * 3) *
        Math.sqrt(slickCrashRisk(car));
      if (rnd() < pm) {
        const loss = rand(0.8, 3.5);
        t += loss;
        logDecision(
          'inc',
          car,
          `${car.d.code}: error, pierde ${num(loss)} s (prob. ${formatProbability(pm)} por vuelta: ${why}).`
        );
        if (car.player)
          radio(`${car.d.code} se pasa de frenada y pierde ${num(loss)} s.`, 'warn', {
            at: s + t * 0.5,
          });
      }
      const pcr =
        (race.c.perLap || 1) *
        0.0006 *
        (1 + Math.max(0, 90 - d.cons) / 10) *
        M.risk *
        (1 + race.wet * 7) *
        slickCrashRisk(car) *
        (n === 1 ? 4 : 1);
      if (rnd() < pcr) {
        retireCar(car, n, 'Accidente');
        const roll = rnd();
        const scY = roll < 0.75 && crashAt == null;
        if (scY) crashAt = car.dnfAt;
        logDecision(
          'inc',
          car,
          `${car.d.code}: ACCIDENTE y abandono (prob. ${formatProbability(pcr)} por vuelta: ${why}). ${scY ? 'Provoca Safety Car (prob. 75 %, dado ' + formatPercent(roll) + ').' : crashAt != null && roll < 0.75 ? 'Ya hay otro incidente que saca el Safety Car.' : 'No sale Safety Car (prob. 75 %, dado ' + formatPercent(roll) + ').'}`
        );
        return;
      }
    }
    const pf = (((race.c.perLap || 1) * (100 - car.team.rel)) / 100) * 0.004 * M.rel;
    if (rnd() < pf) {
      const why2 = pick([
        'Motor',
        'Caja de cambios',
        'Hidráulica',
        'Frenos',
        'Electrónica',
        'Sobrecalentamiento',
      ]);
      retireCar(car, n, why2);
      logDecision(
        'inc',
        car,
        `${car.d.code}: AVERÍA (${why2.toLowerCase()}) y abandono (prob. ${formatProbability(pf)} por vuelta: fiabilidad ${Math.round(car.team.rel)}, ritmo ${M.label.toLowerCase()}).`
      );
      return;
    }
    if (car.pitTo) {
      car.pitInfo = pitStopTime(car, s, t);
      car.driveT = t;
      t += car.pitInfo.total;
      const pi = car.pitInfo;
      logDecision(
        'pit',
        car,
        `${car.d.code}: parada de ${num(pi.stop)} s${pi.slow ? ' (lenta: error de los mecánicos)' : ''}${pi.wait ? ', espera ' + num(pi.wait) + ' s a que su compañero deje el box' : ''}; pierde ${num(pi.total)} s en total${sc ? ' (con Safety Car el carril cuesta ×0,55)' : ''}. Mecánicos ${Math.round(car.team.crew)}.`
      );
    }
    car.lapT = t;
    car.newT = car.total + t;
  });
  const live = order.filter(c => !c.dnf);
  // adelantamientos: un coche que habría terminado la vuelta por delante de otros tiene que pasarlos uno a uno
  const passed = new Set(),
    done = [];
  const md = x => (x.mode === 'normal' ? '' : ' [' + MODES[x.mode].label.toLowerCase() + ']');
  for (const car of live) {
    if (car.pitTo) continue;
    if (sc) {
      const blk = done.reduce((m, x) => Math.max(m, x.newT), -Infinity);
      if (car.newT < blk + 0.4) car.newT = blk + 0.4;
    } else {
      const cands = done.filter(x => x.newT > car.newT).sort((a, b) => b.newT - a.newT);
      let lastPassT = Infinity;
      for (const bc of cands) {
        const delta = bc.newT - car.newT;
        const p = clamp(
          0.08 + (delta + 0.1) * circuit.pass * (n === 1 ? 1.7 : 1) * (race.wet > 0.3 ? 1.25 : 1),
          0.03,
          0.92
        );
        const roll = rnd(),
          ok = roll < p;
        logDecision(
          'pass',
          [car, bc],
          `${car.d.code}${md(car)} ataca a ${bc.d.code}${md(bc)}: le habría sacado ${num(delta, 2)} s en la vuelta → prob. ${formatPercent(p)} = 0,08 + (${num(delta, 2)} + 0,1) × facilidad ${num(circuit.pass, 2)}${n === 1 ? ' × 1,7 (1.ª vuelta)' : ''}${race.wet > 0.3 ? ' × 1,25 (mojado)' : ''}${p >= 0.92 ? ', limitada al 92 %' : p <= 0.03 ? ', mínimo 3 %' : ''}; dado ${formatPercent(roll)} → ${ok ? 'ADELANTA' : 'se queda detrás'}.`
        );
        // si falla se queda detrás de este coche, pero sigue delante de los que ya había pasado
        if (!ok) {
          car.newT = bc.newT + Math.min(rand(0.15, 0.5), (lastPassT - bc.newT) / 2);
          break;
        }
        passed.add(car.di + '>' + bc.di);
        lastPassT = bc.newT;
      }
      const ahead = done.reduce(
        (m, x) => (x.newT <= car.newT && x.newT > m ? x.newT : m),
        -Infinity
      );
      if (car.newT < ahead + 0.15) {
        let t2 = ahead + 0.15 + rnd() * 0.1;
        if (t2 >= lastPassT - 0.02) t2 = (Math.max(ahead, car.newT) + lastPassT) / 2;
        car.newT = Math.max(car.newT, t2);
      }
    }
    done.push(car);
  }
  if (sc) {
    const s = live.slice().sort((a, b) => a.newT - b.newT);
    for (let i = 1; i < s.length; i++) {
      const m = s[i - 1].newT + 0.45;
      s[i].newT = s[i].newT > m ? m + (s[i].newT - m) * 0.12 : m;
    }
  } // cada vuelta de SC deja solo el 12 % del hueco
  live.forEach(car => {
    const r = car.rec[n];
    car.total = car.newT;
    car.last = car.lapT;
    r.e = car.total;
    if (car.pitTo) {
      r.pit = {
        newTyre: car.pitTo,
        stopDur: car.pitInfo.stop + car.pitInfo.wait,
        wait: car.pitInfo.wait,
        total: car.pitInfo.total,
        prevBusy: car.pitInfo.prevBusy,
        prevLastPit: car.lastPit,
        replaced: car._replaced || null,
        driveT: Math.min(car.driveT, car.newT - r.s - car.pitInfo.total * 0.5),
      };
      car._replaced = null;
    }
    if (!car.pitTo && !sc && !car.punct && n > 1) {
      if (car.lapT < car.best) car.best = car.lapT;
      if (car.lapT < race.fastest.t) {
        race.fastest = { t: car.lapT, car };
        if (car.player && n > 3)
          radio(`Vuelta rápida de ${car.d.code}: ${fmtLap(car.lapT)}.`, 'good', { at: r.e });
      }
    }
    car.wear += wearRate(car);
    car.age++;
    if (car.pitTo) {
      car.tyre = car.pitTo;
      car.wear = 0;
      car.age = 0;
      car.stops++;
      car.warn = {};
      if (!car.used.includes(car.pitTo)) car.used.push(car.pitTo);
      car.lastPit = n;
    }
  });
  const now = runningCars();
  // cambios de posición que no son un adelantamiento en pista: paradas de otros, Safety Car, etc.
  {
    const np = new Map(now.map((x, i) => [x, i]));
    now.forEach(a => {
      order.forEach(b => {
        if (
          a === b ||
          b.dnf ||
          !startPos.has(a) ||
          startPos.get(b) >= startPos.get(a) ||
          np.get(b) < np.get(a) ||
          passed.has(a.di + '>' + b.di)
        )
          return;
        let why;
        if (b.pitInfo && !a.pitInfo)
          why = `porque ${b.d.code} entra en boxes (pierde ${num(b.pitInfo.total)} s)`;
        else if (b.pitInfo && a.pitInfo)
          why = `al parar los dos en la misma vuelta: ${a.d.code} pierde ${num(a.pitInfo.total)} s y ${b.d.code} ${num(b.pitInfo.total)} s`;
        else if (b.punct) why = `porque ${b.d.code} pincha`;
        else if (sc) why = 'durante el Safety Car (reagrupamiento)';
        else
          why = `por ritmo: ${a.d.code} hace la vuelta en ${num(a.lapT, 2)} s y ${b.d.code} en ${num(b.lapT, 2)} s`;
        logDecision(
          'pass',
          [a, b],
          `Posición: ${a.d.code} pasa por delante de ${b.d.code} ${why}. Ahora P${np.get(a) + 1} y P${np.get(b) + 1}.`
        );
      });
    });
  }
  duelMessages(n);
  race.pc.forEach(car => {
    if (car.dnf) return;
    const p = now.indexOf(car) + 1,
      p0 = startPos.get(car) + 1,
      at = car.rec[n].e;
    // los avisos de neumáticos solo salen si al llegar su momento sigue con las mismas gomas
    const sk = car.stops,
      tk = car.tyre,
      still = () => !car.dnf && car.stops === sk && car.tyre === tk;
    if (car.pitInfo) {
      const pi = car.pitInfo;
      radio(
        `${car.d.code} para: ${num(pi.stop)} s${pi.wait ? ` (+${num(pi.wait)} s esperando al compañero)` : ''}${pi.slow ? ' — parada lenta' : ''}. Sale P${p} con ${TYRES[car.tyre].name.toLowerCase()}.`,
        pi.slow ? 'bad' : 'info',
        { at, key: 'pit' + car.di + '_' + n }
      );
    } else if (n === 1)
      radio(
        `Salida de ${car.d.code}: de P${p0} a P${p}.`,
        p < p0 ? 'good' : p > p0 ? 'warn' : 'info',
        { at }
      );
    else if (p < p0)
      radio(
        `${car.d.code} gana ${p0 - p === 1 ? 'una posición' : p0 - p + ' posiciones'}: ahora P${p}.`,
        'good',
        { at }
      );
    else if (p > p0)
      radio(
        `${car.d.code} pierde ${p - p0 === 1 ? 'una posición' : p - p0 + ' posiciones'}: ahora P${p}.`,
        'warn',
        { at }
      );
    if (car.wear >= 0.8 && !car.warn.w80) {
      car.warn.w80 = true;
      radio(
        `${car.d.code}: neumáticos al 80 %. ${car.plan.length ? 'Parada prevista en la V' + car.plan[0].lap + '.' : 'No hay parada planificada.'}`,
        'warn',
        { at, cond: still }
      );
    }
    if (
      car.wear >= 1.0 &&
      !car.warn.w100 &&
      !(car.req || (car.plan.length && car.plan[0].lap <= n + 1))
    ) {
      car.warn.w100 = true;
      radio(
        `${car.d.code}: ¡las gomas están acabadas! Perdemos más de un segundo por vuelta y hay riesgo de pinchazo.`,
        'bad',
        { at, pause: true, cond: still }
      );
    }
    if (!TYRES[car.tyre].wet && race.wet > 0.32 && !car.warn.wet) {
      car.warn.wet = true;
      radio(
        `${car.d.code} sigue con ${TYRES[car.tyre].name.toLowerCase()}s en pista mojada: pierde unos ${num(wetnessPenalty(car.tyre, race.wet), 0)} s por vuelta y el riesgo de accidente es ${slickCrashRisk(car) > 8 ? 'altísimo' : 'alto'}.`,
        'bad',
        { at, cond: () => still() && race.wet > 0.25 }
      );
    }
    if (TYRES[car.tyre].wet && race.wet < 0.15 && !car.warn.dry) {
      car.warn.dry = true;
      radio(`${car.d.code} lleva neumáticos de agua en pista seca: se están destruyendo.`, 'bad', {
        at,
        cond: () => still() && race.wet < 0.2,
      });
    }
    if (L - n === 6 && !usedTwoDryCompounds(car) && !car.plan.length)
      radio(
        `¡Atención! ${car.d.code} aún no ha usado dos compuestos de seco: sin parada recibirá 20 s de sanción.`,
        'bad',
        { at }
      );
  });
  if (race.sc.active) {
    race.sc.left--;
    if (race.sc.left <= 0) {
      logDecision('race', null, `Safety Car: última vuelta en pista (V${n}); se retira al final.`);
      race.sc.active = false;
      const le = Math.min(...now.map(x => x.total));
      race.scWin.inLap = lead0;
      race.scWin.to = le - 2;
      radio(
        'SAFETY CAR IN THIS LAP: el Safety Car entra en boxes al final de esta vuelta. Preparad la relanzada.',
        'sc',
        { at: lead0 }
      );
      radio('Bandera verde: relanzada, se puede adelantar.', 'good', { at: le - 2 });
    }
  } else if (
    n < L - 1 &&
    (crashAt != null || rnd() < circuit.sc * (circuit.perLap || 1) * (1 + race.wet * 2))
  ) {
    race.sc = { active: true, left: randInt(1, 3) };
    logDecision(
      'race',
      null,
      `Safety Car: ${crashAt != null ? 'sale por un accidente' : 'sale por un incidente en pista (prob. ' + formatProbability(circuit.sc * (1 + race.wet * 2)) + ' por vuelta en este circuito' + (race.wet > 0 ? ', ×' + num(1 + race.wet * 2, 2) + ' por el mojado' : '') + ')'}; durará ${race.sc.left} ${race.sc.left === 1 ? 'vuelta' : 'vueltas'} (al azar entre 1 y 3).`
    );
    const le = Math.min(...now.map(x => x.total));
    const at = crashAt != null ? crashAt + rand(3, 8) : lead0 + rand(0.25, 0.85) * (le - lead0);
    race.scWin = { from: at, to: Infinity };
    radio(
      `¡SAFETY CAR! Parar ahora cuesta unos ${num(circuit.pitLoss * 0.55 + 2.4, 0)} s en vez de ${num(circuit.pitLoss + 2.4, 0)}.`,
      'sc',
      { at, pause: true }
    );
  }
}
export function endRace() {
  race.finished = true;
  if (race.maxWet < 0.15)
    runningCars().forEach(car => {
      if (!usedTwoDryCompounds(car)) {
        car.total += 20;
        car.pen = 20;
        radio(
          `${car.d.code} recibe 20 s de sanción por no usar dos compuestos.`,
          car.player ? 'bad' : 'info'
        );
      }
    });
  const w = runningCars()[0];
  if (w) radio(`¡Bandera a cuadros! Gana ${w.d.name} (${w.team.name}).`, 'good');
}
export function applyTeamOrder() {
  const [a, b] = race.pc;
  if (a.dnf || b.dnf) return;
  const run = runningCars();
  const ia = run.indexOf(a),
    ib = run.indexOf(b);
  if (Math.abs(ia - ib) !== 1) return;
  const ahead = ia < ib ? a : b,
    behind = ia < ib ? b : a;
  const t = ahead.total;
  ahead.total = behind.total + 0.35;
  behind.total = t;
  if (ahead.rec[race.lap]) ahead.rec[race.lap].e = ahead.total;
  if (behind.rec[race.lap]) behind.rec[race.lap].e = behind.total;
  ahead.d.morale = clamp(ahead.d.morale - 5, 40, 100);
  logDecision(
    'strat',
    [ahead, behind],
    `Orden de equipo (tú): ${ahead.d.code} cede la posición a ${behind.d.code}; moral de ${ahead.d.code} −5.`
  );
  radio(
    `Orden de equipo: ${ahead.d.code} deja pasar a ${behind.d.code}. A ${ahead.d.code} no le ha hecho ninguna gracia.`,
    'warn'
  );
  updateRaceUI();
}
export function cancelNextPlanned(car) {
  if (!car.plan.length) return null;
  const p = car.plan.shift();
  radio(
    `${car.d.code}: parada prevista en la V${p.lap} cancelada, la sustituye esta parada.${car.plan.length ? ' Sigue prevista la de la V' + car.plan[0].lap + '.' : ''}`,
    'info'
  );
  return p;
}
// parada ya calculada (esta vuelta o la siguiente) y si todavía se puede anular
export function pendingPit(car, st) {
  const m = car.cur,
    n = race.lap;
  for (const x of [m, m + 1]) {
    const r = car.rec[x];
    if (x > n || !r || !r.pit) continue;
    if (x === m && (st.lane || st.f == null || st.f >= PIT_LANE.fin - 0.01))
      return { lap: x, locked: true };
    return { lap: x, locked: false };
  }
  return null;
}
export function cancelPit(car) {
  if (car.dnf || race.finished || !race.started) return;
  const st = carState(car, race.clock),
    pp = pendingPit(car, st);
  if (!pp || pp.locked) return;
  const m = pp.lap,
    n = race.lap,
    r = car.rec[m],
    pit = r.pit,
    old = r.tyre;
  const tot = pit.total != null ? pit.total : Math.max(0, r.e - r.s - pit.driveT);
  r.e -= tot;
  delete r.pit;
  car.tyre = old;
  const wr = wearRate(car);
  if (m < n) {
    const q = car.rec[n],
      len = q.e - q.s,
      w0 = r.wear + wr;
    const adj =
      -OUT_LAP_WARMUP_LOSS[pit.newTyre] +
      wearPenalty(w0) -
      wearPenalty(0) +
      (TYRES[old].wet ? 0 : TYRES[old].pace) -
      (TYRES[pit.newTyre].wet ? 0 : TYRES[pit.newTyre].pace);
    q.s = r.e;
    q.e = q.s + Math.max(30, len + adj);
    q.tyre = old;
    q.age = r.age + 1;
    q.wear = w0;
  }
  car.total = car.rec[n].e;
  car.age = r.age + (n - m) + 1;
  car.wear = r.wear + wr * (n - m + 1);
  car.stops--;
  car.lastPit = pit.prevLastPit != null ? pit.prevLastPit : null;
  car.warn = {};
  if (pit.prevBusy != null && race.boxBusy) race.boxBusy[car.ti] = pit.prevBusy;
  car.used = [car.rec[1].tyre];
  for (let x = 1; x <= n; x++) {
    const q = car.rec[x];
    if (q && q.pit && !car.used.includes(q.pit.newTyre)) car.used.push(q.pit.newTyre);
  }
  race.pend = race.pend.filter(e => e.key !== 'pit' + car.di + '_' + m);
  if (pit.replaced && pit.replaced.lap > n) {
    car.plan.push(pit.replaced);
    car.plan.sort((a, b) => a.lap - b.lap);
  }
  logDecision(
    'pit',
    car,
    `${car.d.code} (tú): cancela la parada de la V${m}; sigue con ${tyreNameLower(old)} (${formatPercent(car.wear)} de desgaste).`
  );
  radio(
    `${car.d.code}: parada cancelada, seguimos en pista con ${TYRES[old].name.toLowerCase()}.${pit.replaced && pit.replaced.lap > n ? ' Recuperamos la parada prevista en la V' + pit.replaced.lap + '.' : ''}`,
    'info'
  );
}
export function boxNow(car, k) {
  if (car.dnf || race.finished) return;
  const n = race.lap;
  if (race.started) {
    const st = carState(car, race.clock),
      m = car.cur,
      r = car.rec[m];
    // ya hay una parada calculada en esta vuelta o en la siguiente: solo cambiamos el compuesto
    const pend = [m, m + 1].find(
      x => x <= n && car.rec[x] && car.rec[x].pit && !(x === m && (st.stopped || st.boxDone))
    );
    if (pend != null) {
      const rp = car.rec[pend];
      rp.pit.newTyre = k;
      if (car.rec[pend + 1]) car.rec[pend + 1].tyre = k;
      if (car.lastPit === pend) car.tyre = k;
      if (!car.used.includes(k)) car.used.push(k);
      logDecision(
        'pit',
        car,
        `${car.d.code} (tú): cambia el compuesto de la parada de la V${pend} a ${tyreNameLower(k)}.`
      );
      radio(
        `${car.d.code} ya entra en boxes en la V${pend}: cambiamos a ${TYRES[k].name.toLowerCase()}.`,
        'info'
      );
      return;
    }
    // parada inmediata si aún no ha pasado la entrada de boxes (vaya en la vuelta del líder o una por detrás)
    if (
      r &&
      r.e != null &&
      !r.pit &&
      m <= n &&
      m < race.L &&
      !st.lane &&
      st.f != null &&
      st.f < PIT_LANE.fin - 0.02
    ) {
      const dr = r.e - r.s,
        pt = pitStopTime(car, r.s, dr);
      r.e += pt.total;
      r.pit = {
        newTyre: k,
        stopDur: pt.stop + pt.wait,
        wait: pt.wait,
        driveT: dr,
        total: pt.total,
        prevBusy: pt.prevBusy,
        prevLastPit: car.lastPit,
      };
      let shift = pt.total;
      for (let x = m + 1; x <= n; x++) {
        const q = car.rec[x];
        if (!q) continue;
        q.s += shift;
        if (x === m + 1) {
          q.tyre = k;
          q.age = 0;
          q.wear = 0;
          q.e += shift + OUT_LAP_WARMUP_LOSS[k];
          shift += OUT_LAP_WARMUP_LOSS[k];
        } else q.e += shift;
      }
      car.total += shift;
      car.tyre = k;
      car.age = n - m;
      car.wear = 0;
      if (n > m) car.wear = wearRate(car) * (n - m);
      car.stops++;
      car.warn = {};
      car.lastPit = m;
      if (!car.used.includes(k)) car.used.push(k);
      r.pit.replaced = cancelNextPlanned(car);
      logDecision(
        'pit',
        car,
        `${car.d.code} (tú): parada inmediata pedida antes de la entrada a boxes → ${tyreNameLower(k)}; ${num(pt.stop)} s de parada${pt.wait ? ' + ' + num(pt.wait) + ' s de espera' : ''}, pierde ${num(pt.total)} s.`
      );
      radio(
        `Box, box, ${car.d.code}: entra en boxes en esta vuelta a por ${TYRES[k].name.toLowerCase()}.`,
        'info'
      );
      radio(
        `${car.d.code} para: ${num(pt.stop)} s${pt.wait ? ` (+${num(pt.wait)} s esperando al compañero)` : ''}${pt.slow ? ' — parada lenta' : ''}. Vuelve a pista con ${TYRES[k].name.toLowerCase()}.`,
        pt.slow ? 'bad' : 'info',
        { at: r.e, key: 'pit' + car.di + '_' + m }
      );
      return;
    }
  }
  car.req = k;
  logDecision(
    'pit',
    car,
    `${car.d.code} (tú): pide parada a ${tyreNameLower(k)}, pero ya pasó la entrada de boxes → parará en la próxima vuelta.`
  );
  radio(
    `${car.d.code} ${race.started ? 'ya ha pasado la entrada de boxes: ' : ''}parará en la próxima vuelta a por ${TYRES[k].name.toLowerCase()}.`,
    'info'
  );
}
