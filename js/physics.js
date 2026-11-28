import { gauss, num, rand, randInt, rnd } from './util.js';
import { MODES, race, TYRES, circuitLife, perf } from './state.js';
import { estimateRaceTime } from './strategy.js';
import { PIT_LANE, boxPosition, cancelNextPlanned, radio } from './race.js';
/* ---------- física ---------- */
export const OUT_LAP_WARMUP_LOSS = { S: 0.5, M: 0.8, H: 1.3, I: 0.4, W: 0.4 }; // s perdidos en la vuelta de salida con gomas frías
export const SLICK_IN_WET_FACTOR = { S: 1, M: 1.25, H: 1.55 }; // cuánto peor va cada compuesto de seco sobre mojado
export function slickCrashRisk(car) {
  const T = TYRES[car.tyre];
  return T.wet || race.wet < 0.12 ? 1 : 1 + (race.wet - 0.1) * 16 * SLICK_IN_WET_FACTOR[car.tyre];
}
// pérdida por desgaste: progresiva desde la primera vuelta y con caída fuerte a partir del 90 %
export function wearPenalty(w) {
  return 0.5 * w + 0.9 * w * w + (w > 0.9 ? (w - 0.9) * 12 : 0);
}
export function wetnessPenalty(k, w) {
  if (k === 'I')
    return (
      (w < 0.45 ? 3.5 * Math.pow((0.45 - w) / 0.45, 1.2) : 0) +
      (w > 0.6 ? 10 * Math.pow(w - 0.6, 1.2) : 0)
    );
  if (k === 'W') return (w < 0.75 ? 4 * Math.pow((0.75 - w) / 0.75, 1.1) : 0) + 0.6;
  return w > 0.05 ? 18 * Math.pow(w - 0.05, 1.3) * (SLICK_IN_WET_FACTOR[k] || 1) : 0;
}
export function wearRate(car) {
  const T = TYRES[car.tyre];
  let r = (1 / (T.life * (race.c.lifeMul || 1))) * (T.wet ? 1 : race.c.wear * (race.tempWear || 1));
  r *= MODES[car.mode].wear;
  r *= 1.15 - (car.d.tyre / 100) * 0.3;
  if (T.wet && race.wet < 0.25) r *= 1 + (0.25 - race.wet) * 7;
  if (!T.wet && race.wet > 0.25) r *= 0.6;
  if (race.sc.active) r *= 0.3;
  return r;
}
export function lapTime(car, n) {
  const circuit = race.c;
  if (race.sc.active) return circuit.base * 1.4 + rand(0, 0.3);
  const T = TYRES[car.tyre],
    M = MODES[car.mode],
    d = car.d;
  let t =
    circuit.base +
    (95 - perf(car.team, circuit)) * 0.065 +
    (95 - d.pace) * 0.035 * (1 + race.wet * 0.6) -
    (d.morale - 70) * 0.004 +
    car.setupPen;
  if (!T.wet) t += T.pace;
  t +=
    wearPenalty(car.wear) +
    wetnessPenalty(car.tyre, race.wet) +
    race.wet * 5 +
    (race.L - n) * 0.03 * (race.c.perLap || 1) +
    M.pace;
  t += gauss() * (0.16 + (100 - d.cons) * 0.006);
  if (car.stops > 0 && car.age <= 1) t += OUT_LAP_WARMUP_LOSS[car.tyre] * (car.age === 0 ? 1 : 0.3);
  if (n === 1) t += 2.5 + car.grid * 0.05 + gauss() * 0.5;
  else if (n > 2 && car.gapAhead < 1.0 && race.wet < 0.3) t -= 0.28 * circuit.drs;
  if (n > 1 && car.gapAhead < 1.6) t += 0.18;
  return t;
}
// s = momento en que el coche empieza la vuelta, dr = tiempo de esa vuelta sin la parada
export function pitStopTime(car, s, dr) {
  const base = race.c.pitLoss * (race.sc.active ? 0.55 : 1);
  let stop = 1.9 + (100 - car.team.crew) * 0.035 + Math.abs(gauss()) * 0.25;
  let slow = false,
    wait = 0;
  if (rnd() < 0.05 * (1.6 - car.team.crew / 100)) {
    stop += rand(2, 6);
    slow = true;
  }
  // llegada al garaje: entrada a boxes + recorrido del carril hasta su box
  const travel = base + dr * (1 - PIT_LANE.fin);
  const arrive = s + dr * PIT_LANE.fin + (travel * boxPosition(car.ti)) / PIT_LANE.gLine;
  race.boxBusy = race.boxBusy || {};
  const busy = race.boxBusy[car.ti] || -Infinity;
  if (busy > arrive) wait = busy - arrive + 0.4; // el compañero sigue en el box: hay que esperar
  race.boxBusy[car.ti] = arrive + wait + stop;
  return { total: base + stop + wait, stop, slow, wait, prevBusy: busy };
}
export const formatPercent = x => Math.round(x * 100) + ' %';
export const formatProbability = x =>
  (x * 100 < 1 ? (x * 100).toFixed(2) : (x * 100).toFixed(1)).replace('.', ',') + ' %';
export const tyreNameLower = k => TYRES[k].name.toLowerCase();
// registro de decisiones del algoritmo
export function logDecision(cat, cars, txt) {
  if (!race) return;
  const cs = (Array.isArray(cars) ? cars : [cars]).filter(Boolean);
  race.dlog.push({ n: race.lap, cat, me: cs.some(c => c.player), who: cs.map(c => c.di), txt });
  if (race.dlog.length > 5000) race.dlog.shift();
  race.dlogDirty = true;
}
// diferencia estimada entre la mejor estrategia de 2 paradas y la mejor de 1 en este circuito (negativa = conviene 2)
export function twoStopAdvantage(c) {
  if (c._stopDelta != null) return c._stopDelta;
  const lives = {
      S: circuitLife('S', c, 84),
      M: circuitLife('M', c, 84),
      H: circuitLife('H', c, 84),
    },
    L = c.laps;
  let b1 = Infinity,
    b2 = Infinity;
  [
    ['M', 'H'],
    ['H', 'M'],
    ['S', 'H'],
    ['S', 'M'],
    ['M', 'S'],
    ['H', 'S'],
  ].forEach(([a, b]) => {
    for (let x = 4; x <= L - 4; x++)
      b1 = Math.min(b1, estimateRaceTime(a, [{ lap: x, tyre: b }], L, lives, c));
  });
  [
    ['S', 'M', 'S'],
    ['S', 'H', 'S'],
    ['M', 'H', 'S'],
    ['H', 'M', 'S'],
    ['S', 'S', 'M'],
    ['M', 'S', 'S'],
  ].forEach(([a, b, d]) => {
    for (let x = 4; x <= L - 8; x++)
      for (let y = x + 4; y <= L - 3; y++)
        b2 = Math.min(
          b2,
          estimateRaceTime(
            a,
            [
              { lap: x, tyre: b },
              { lap: y, tyre: d },
            ],
            L,
            lives,
            c
          )
        );
  });
  return (c._stopDelta = b2 - b1);
}
export function chooseDryTyre(car, left) {
  const circuit = race.c;
  const lf = k => circuitLife(k, circuit, car.d.tyre);
  const stints = !car.player && car.targetStops ? Math.max(1, car.targetStops - car.stops) : 1,
    need = Math.ceil(left / stints);
  let ch = ['S', 'M', 'H'].find(k => lf(k) * 0.95 >= need);
  let why;
  if (ch)
    why =
      stints > 1
        ? `plan de ${car.targetStops} paradas: el más blando que aguanta una tanda de ~${need} v. (quedan ${left} v. en ${stints} tandas)`
        : `el más blando que aguanta las ${left} v. que quedan`;
  else {
    ch = left > lf('M') * 1.4 ? 'H' : 'M';
    why = `ninguno aguanta ${left} v., coge el más duro razonable`;
  }
  const dryUsed = car.used.filter(k => !TYRES[k].wet);
  if (race.maxWet < 0.15 && dryUsed.length === 1 && dryUsed[0] === ch) {
    const o = ch;
    ch = ch === 'H' ? 'M' : ch === 'S' ? 'M' : lf('H') >= left ? 'H' : 'S';
    why += `; cambia ${tyreNameLower(o)} por ${tyreNameLower(ch)} para cumplir la regla de dos compuestos`;
  }
  car._why = `elige ${tyreNameLower(ch)} (${why}; vida estimada B ${Math.round(lf('S'))}, M ${Math.round(lf('M'))}, D ${Math.round(lf('H'))} v.)`;
  return ch;
}
export function tyreForConditions(car, left) {
  if (race.wet > 0.7) return 'W';
  if (race.wet > 0.22) return 'I';
  return chooseDryTyre(car, left);
}
export function usedTwoDryCompounds(car) {
  if (race.maxWet >= 0.15) return true;
  const s = new Set(car.used.filter(k => !TYRES[k].wet));
  return s.size >= 2 || car.used.some(k => TYRES[k].wet);
}
export function aiPitDecision(car, n) {
  const left = race.L - n,
    w = race.wet,
    T = TYRES[car.tyre],
    c = car.d.code;
  const thW = 0.26 + car.react;
  if (!T.wet && w > thW && left > 1) {
    const k = w > 0.7 ? 'W' : 'I';
    logDecision(
      'pit',
      car,
      `${c}: pista mojada ${formatPercent(w)} > su umbral de reacción ${formatPercent(thW)} → para a ${tyreNameLower(k)}.`
    );
    return k;
  }
  if (car.tyre === 'I' && w > 0.78 + car.react * 0.5 && left > 2) {
    logDecision(
      'pit',
      car,
      `${c}: lluvia intensa ${formatPercent(w)} > ${formatPercent(0.78 + car.react * 0.5)} → cambia intermedios por lluvia.`
    );
    return 'W';
  }
  if (car.tyre === 'W' && w < 0.55 - car.react * 0.5 && left > 2) {
    logDecision(
      'pit',
      car,
      `${c}: la lluvia baja a ${formatPercent(w)} < ${formatPercent(0.55 - car.react * 0.5)} → cambia lluvia por intermedios.`
    );
    return 'I';
  }
  if (T.wet && w < 0.13 - car.react * 0.4 && left > 2) {
    const k = chooseDryTyre(car, left);
    logDecision(
      'pit',
      car,
      `${c}: pista casi seca ${formatPercent(w)} < ${formatPercent(0.13 - car.react * 0.4)} → vuelve a slicks: ${car._why}.`
    );
    return k;
  }
  if (T.wet || left <= 1) return null;
  if (race.sc.active && car.wear > 0.35 && left > 6 && car.age > 5) {
    const roll = rnd(),
      ok = roll < 0.75;
    if (ok) {
      const k = chooseDryTyre(car, left);
      logDecision(
        'pit',
        car,
        `${c}: Safety Car con gomas al ${formatPercent(car.wear)} → aprovecha la parada barata (prob. 75 %, dado ${formatPercent(roll)}): ${car._why}.`
      );
      return k;
    }
    logDecision(
      'pit',
      car,
      `${c}: Safety Car con gomas al ${formatPercent(car.wear)} → decide no parar (prob. 75 %, dado ${formatPercent(roll)}).`
    );
  }
  const st = aiStrategy(car, n, left);
  if (st !== undefined) return st;
  if (car.wear >= car.thresh && left > 3) {
    const k = chooseDryTyre(car, left);
    logDecision(
      'pit',
      car,
      `${c}: desgaste ${formatPercent(car.wear)} ≥ su umbral de parada ${formatPercent(car.thresh)} → para: ${car._why}.`
    );
    return k;
  }
  if (left <= 4 && !usedTwoDryCompounds(car)) {
    const k = chooseDryTyre(car, left);
    logDecision(
      'pit',
      car,
      `${c}: quedan ${left} v. y solo ha usado un compuesto de seco → parada obligatoria: ${car._why}.`
    );
    return k;
  }
  return null;
}
export function aiStrategy(car, n, left) {
  if (race.sc.active || race.wet > 0.15 || left <= 3) return;
  const c = car.d.code;
  if (car.ocUntil) {
    if (n < car.ocUntil && car.wear < 0.98) {
      logDecision(
        'strat',
        car,
        `${c}: sigue alargando la tanda (overcut hasta la V${car.ocUntil}, gomas al ${formatPercent(car.wear)}).`
      );
      return null;
    }
    car.ocUntil = 0;
    const k = chooseDryTyre(car, left);
    logDecision('strat', car, `${c}: termina el overcut y para: ${car._why}.`);
    return k;
  }
  // respuesta a un undercut del coche que venía detrás
  const ev = race.duels.find(
    d => d.kind === 'uc' && d.tgt === car && d.lap === n - 1 && !d.reacted
  );
  if (ev) {
    ev.reacted = true;
    const a = ev.att.d.code;
    if (left > 6 && car.wear < 0.62) {
      const pOc = 0.35 + 0.45 * car.ocAgg,
        roll = rnd();
      if (roll < pOc) {
        car.ocUntil = n + randInt(2, 4);
        const d = {
          kind: 'oc',
          att: car,
          tgt: ev.att,
          lap: n,
          top: ev.top,
          sa: car.stops,
          st: ev.att.stops - 1,
        };
        race.duels.push(d);
        ev.done = true;
        logDecision(
          'strat',
          [car, ev.att],
          `${c}: ${a} le hizo undercut. Gomas al ${formatPercent(car.wear)} (< 62 %) → responde con overcut hasta la V${car.ocUntil} (prob. ${formatPercent(pOc)} por su carácter, dado ${formatPercent(roll)}).`
        );
        race.lapMsgs.push({ car, d, type: 'ocReact' });
        return null;
      }
      logDecision(
        'strat',
        [car, ev.att],
        `${c}: ${a} le hizo undercut. Podía intentar el overcut (prob. ${formatPercent(pOc)}) pero el dado sale ${formatPercent(roll)}.`
      );
    }
    if (car.wear >= 0.3) {
      const k = chooseDryTyre(car, left);
      logDecision(
        'strat',
        [car, ev.att],
        `${c}: cubre el undercut de ${a} y para esta vuelta: ${car._why}.`
      );
      race.lapMsgs.push({ car, d: ev, type: 'cover' });
      return k;
    }
    logDecision(
      'strat',
      [car, ev.att],
      `${c}: no cubre a ${a}: sus gomas están casi nuevas (${formatPercent(car.wear)}).`
    );
  }
  const ah = car.aheadCar;
  if (!ah || ah.ti === car.ti || left <= 6) return;
  const a = ah.d.code;
  // overcut: el rival de delante para y yo alargo la tanda con aire limpio
  if (
    ah.pitTo &&
    !TYRES[ah.pitTo].wet &&
    car.gapAhead < 2.5 &&
    car.wear >= car.thresh - 0.25 &&
    car.wear < 0.82
  ) {
    const pOc = 0.25 + 0.45 * car.ocAgg,
      roll = rnd();
    if (roll < pOc) {
      car.ocUntil = n + randInt(2, 4);
      const d = {
        kind: 'oc',
        att: car,
        tgt: ah,
        lap: n,
        top: car.startIdx < 10,
        sa: car.stops,
        st: ah.stops,
      };
      race.duels.push(d);
      logDecision(
        'strat',
        [car, ah],
        `${c}: ${a} (a ${num(car.gapAhead)} s delante) para; gomas al ${formatPercent(car.wear)} → overcut hasta la V${car.ocUntil} (prob. ${formatPercent(pOc)}, dado ${formatPercent(roll)}).`
      );
      race.lapMsgs.push({ car, d, type: 'ocStart' });
      return null;
    }
    logDecision(
      'strat',
      [car, ah],
      `${c}: ${a} para delante; podía intentar el overcut (prob. ${formatPercent(pOc)}) pero el dado sale ${formatPercent(roll)}.`
    );
  }
  // undercut: paro antes que el de delante para atacarle con gomas nuevas
  if (
    !ah.pitTo &&
    car.gapAhead > 0.2 &&
    car.gapAhead < 2.2 &&
    ah.age >= car.age - 2 &&
    left > 8 &&
    car.wear >= Math.max(0.45, car.thresh - 0.3)
  ) {
    const nt = chooseDryTyre(car, left);
    const why = car._why;
    const gain = wearPenalty(ah.wear + 0.04) - wearPenalty(0.04) + TYRES[ah.tyre].pace - TYRES[nt].pace,
      need = car.gapAhead + 0.15;
    const base = `${c} evalúa undercut sobre ${a}: hueco ${num(car.gapAhead)} s; ganancia estimada ${num(gain, 2)} s/v × 1,4 = ${num(gain * 1.4, 2)} s frente a ${num(need, 2)} s necesarios`;
    if (gain * 1.4 > need) {
      const pUc = 0.3 + 0.5 * car.ucAgg,
        roll = rnd();
      if (roll < pUc) {
        car.ucIntent = true;
        logDecision(
          'strat',
          [car, ah],
          `${base} → compensa; lo intenta (prob. ${formatPercent(pUc)}, dado ${formatPercent(roll)}): ${why}.`
        );
        return nt;
      }
      logDecision(
        'strat',
        [car, ah],
        `${base} → compensaría, pero no se arriesga (prob. ${formatPercent(pUc)}, dado ${formatPercent(roll)}).`
      );
    } else logDecision('strat', [car, ah], `${base} → no compensa.`);
  }
}
export function pitEntryTime(car, n) {
  const r = car.rec[n];
  if (!r) return race.clock;
  const dr = r.pit ? r.pit.driveT : r.e != null ? r.e - r.s : race.c.base;
  return r.s + dr * PIT_LANE.fin;
}
export function duelMessages(n) {
  const tag = c => `${c.d.code}${c.player ? '' : ' (' + c.team.short + ')'}`;
  // duelos nuevos de undercut (de cualquier coche, también los tuyos)
  race.newDuels.forEach(d => {
    const at = pitEntryTime(d.att, n),
      a = d.att,
      t = d.tgt;
    if (t.player)
      radio(
        `¡Undercut de ${tag(a)} sobre ${t.d.code}! Ha entrado a boxes a ${num(d.gap)} s. Si no cubrimos pronto, nos adelantará en la parada.`,
        'bad',
        { at, pause: true }
      );
    else if (a.player)
      radio(
        `${a.d.code} intenta el undercut sobre ${tag(t)}, que va ${num(d.gap)} s delante.`,
        'info',
        { at }
      );
    else if (d.top && a.ucIntent)
      radio(`Undercut: ${tag(a)} para antes para atacar a ${tag(t)}.`, 'info', { at });
  });
  race.lapMsgs.forEach(m => {
    const c = m.car,
      d = m.d,
      at = pitEntryTime(c, n);
    const rel = c.player || d.att.player || d.tgt.player;
    if (m.type === 'cover') {
      const o = d.att;
      if (o.player)
        radio(`${tag(c)} cubre el undercut de ${o.d.code} y para en esta vuelta.`, 'warn', { at });
      else if (d.top) radio(`${tag(c)} cubre el undercut de ${tag(o)}.`, 'info', { at });
    } else if (m.type === 'ocReact') {
      const o = d.tgt;
      if (o.player)
        radio(
          `${tag(c)} no responde a la parada de ${o.d.code}: alarga la tanda para intentar el overcut.`,
          'warn',
          { at }
        );
      else if (d.top)
        radio(`Overcut: ${tag(c)} no cubre a ${tag(o)} y se queda en pista.`, 'info', { at });
    } else if (m.type === 'ocStart') {
      const o = d.tgt;
      if (o.player)
        radio(`${tag(c)} no para tras ${o.d.code}: intenta el overcut con pista libre.`, 'warn', {
          at,
        });
      else if (d.top)
        radio(`Overcut: ${tag(c)} se queda en pista mientras ${tag(o)} para.`, 'info', { at });
    }
    void rel;
  });
  // sugerencia de overcut para tus pilotos
  race.pc.forEach(car => {
    const ah = car.aheadCar;
    if (
      car.dnf ||
      car.pitTo ||
      !ah ||
      !ah.pitTo ||
      ah.ti === car.ti ||
      car.gapAhead > 2.5 ||
      car.wear > 0.85 ||
      race.L - n < 6 ||
      race.wet > 0.15 ||
      race.sc.active
    )
      return;
    radio(
      `${tag(ah)}, que iba ${num(car.gapAhead)} s delante de ${car.d.code}, entra a boxes. Si alargamos la tanda con aire limpio podemos intentar el overcut.`,
      'info',
      { at: pitEntryTime(ah, n) }
    );
  });
  // resultado de los duelos
  race.duels.forEach(d => {
    if (d.done) return;
    if (d.att.dnf || d.tgt.dnf || n - d.lap > 14) {
      d.done = true;
      return;
    }
    if (d.att.stops > d.sa && d.tgt.stops > d.st && (d.att.lastPit === n || d.tgt.lastPit === n)) {
      d.done = true;
      const ok = d.att.total < d.tgt.total;
      const late = d.att.lastPit === n ? d.att : d.tgt;
      const at = late.rec[n].e;
      logDecision(
        'strat',
        [d.att, d.tgt],
        `Duelo resuelto: el ${d.kind === 'uc' ? 'undercut' : 'overcut'} de ${d.att.d.code} sobre ${d.tgt.d.code} ${ok ? 'HA FUNCIONADO' : 'ha fallado'} (tras las dos paradas, ${d.att.d.code} queda ${num(Math.abs(d.att.total - d.tgt.total))} s ${ok ? 'delante' : 'detrás'}).`
      );
      const name = d.kind === 'uc' ? 'undercut' : 'overcut';
      const a = d.att,
        t = d.tgt;
      if (a.player || t.player) {
        const good = a.player ? ok : !ok;
        radio(
          `El ${name} de ${tag(a)} sobre ${tag(t)} ${ok ? 'ha funcionado: ' + a.d.code + ' queda por delante' : 'ha fallado: ' + t.d.code + ' mantiene la posición'}.`,
          good ? 'good' : 'bad',
          { at }
        );
      } else if (d.top)
        radio(
          `El ${name} de ${tag(a)} sobre ${tag(t)} ${ok ? 'ha funcionado' : 'no ha salido bien'}.`,
          'info',
          { at }
        );
    }
  });
  race.newDuels = [];
  race.lapMsgs = [];
}
export function playerPit(car, n) {
  if (car.req) {
    const k = car.req;
    car.req = null;
    car._replaced = cancelNextPlanned(car);
    logDecision('pit', car, `${car.d.code} (tú): parada pedida desde el muro → ${tyreNameLower(k)}.`);
    return k;
  }
  if (car.plan.length && car.plan[0].lap <= n) {
    const k = car.plan.shift().tyre;
    logDecision('pit', car, `${car.d.code} (tú): parada del plan en la V${n} → ${tyreNameLower(k)}.`);
    return k;
  }
  return null;
}
