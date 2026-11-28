import { clamp } from './util.js';
import { CIRCUITS } from './calendar.js';
import { game, TYRES } from './state.js';
import { lifeEst } from './game.js';
import { degPen } from './physics.js';
import { tyre } from './views.js';
/* ---------- estrategias ---------- */
export function estStints(start, stops, L, lives, c) {
  const seq = [start, ...stops.map(s => s.tyre)];
  const ends = [...stops.map(s => s.lap), L];
  let tot = 0,
    prev = 0;
  seq.forEach((k, i) => {
    const n = ends[i] - prev;
    const rate = 1 / lives[k];
    for (let j = 1; j <= n; j++) tot += TYRES[k].pace + degPen((j - 0.5) * rate);
    prev = ends[i];
  });
  return tot + stops.length * (c.pitLoss + 2.4);
}
export function buildStrategies() {
  const weekend = game.weekend,
    circuit = CIRCUITS[weekend.ci],
    L = circuit.laps;
  const lives = { S: lifeEst('S'), M: lifeEst('M'), H: lifeEst('H') };
  const out = [];
  [
    ['M', 'H'],
    ['H', 'M'],
    ['H', 'S'],
    ['S', 'H'],
    ['S', 'M'],
    ['M', 'S'],
  ].forEach(([a, b]) => {
    let best = null;
    for (let x = 4; x <= L - 4; x++) {
      const e = estStints(a, [{ lap: x, tyre: b }], L, lives, circuit);
      if (!best || e < best.e) best = { e, stops: [{ lap: x, tyre: b }] };
    }
    out.push({ start: a, stops: best.stops, e: best.e });
  });
  [
    ['S', 'M', 'S'],
    ['S', 'H', 'S'],
    ['M', 'H', 'S'],
    ['H', 'M', 'S'],
    ['S', 'S', 'M'],
  ].forEach(([a, b, d]) => {
    let best = null;
    for (let x = 4; x <= L - 8; x++)
      for (let y = x + 4; y <= L - 3; y++) {
        const st = [
          { lap: x, tyre: b },
          { lap: y, tyre: d },
        ];
        const e = estStints(a, st, L, lives, circuit);
        if (!best || e < best.e) best = { e, stops: st };
      }
    out.push({ start: a, stops: best.stops, e: best.e });
  });
  out.sort((a, b) => a.e - b.e);
  const sel = [out[0]];
  const add = o => {
    if (o && !sel.includes(o)) sel.push(o);
  };
  ['S', 'M', 'H'].forEach(k => add(out.find(o => o.start === k)));
  add(out.find(o => o.stops.length === 1));
  add(out.find(o => o.stops.length === 2));
  sel.sort((a, b) => a.e - b.e);
  weekend.strats = sel.map(o => ({ start: o.start, stops: o.stops, d: o.e - sel[0].e }));
  weekend.bestE = sel[0].e;
  weekend.lives = lives;
  if (weekend.rain && weekend.rain.start === 0) {
    const L = circuit.laps,
      rp = weekend.rain,
      wk = rp.wet0 > 0.68 ? 'W' : 'I';
    const est = clamp(Math.round((weekend.fc.to || rp.dur) + (rp.peak - 0.22) / 0.06), 3, L - 3),
      rem = L - est;
    const dk = rem <= lives.S * 0.9 ? 'S' : rem <= lives.M * 0.95 ? 'M' : 'H',
      dk2 = dk === 'S' ? 'M' : dk === 'M' ? 'H' : 'M';
    const wp = [
      { start: wk, stops: [{ lap: est, tyre: dk }], wet: true },
      { start: wk, stops: [{ lap: est, tyre: dk2 }], wet: true },
    ];
    if (wk === 'W')
      wp.push({
        start: 'W',
        stops: [
          { lap: clamp(Math.round(est - (rp.peak - 0.6) / 0.06), 2, est - 2), tyre: 'I' },
          { lap: est, tyre: dk },
        ],
        wet: true,
      });
    else wp.push({ start: 'I', stops: [{ lap: clamp(est - 3, 2, L - 3), tyre: dk }], wet: true });
    weekend.strats = wp;
    weekend.dryLapEst = est;
  }
  weekend.plans = [0, 1].map(() => ({
    start: weekend.strats[0].start,
    stops: weekend.strats[0].stops.map(x => ({ ...x })),
  }));
}
export function planEst(pl) {
  const weekend = game.weekend,
    circuit = CIRCUITS[weekend.ci];
  const ks = [pl.start, ...pl.stops.map(x => x.tyre)];
  if (ks.some(k => TYRES[k].wet)) return null;
  const st = pl.stops.slice().sort((a, b) => a.lap - b.lap);
  return estStints(pl.start, st, circuit.laps, weekend.lives, circuit) - weekend.bestE;
}
export function samePlan(a, b) {
  return (
    a.start === b.start &&
    a.stops.length === b.stops.length &&
    a.stops.every((x, i) => x.lap === b.stops[i].lap && x.tyre === b.stops[i].tyre)
  );
}
export function stratName(s) {
  return s.stops.length === 1 ? '1 parada' : s.stops.length + ' paradas';
}
export function tySeq(start, stops) {
  return (
    '<span class="tyseq">' +
    [start, ...stops.map(s => s.tyre)].map((k, i) => (i ? '<em>›</em>' : '') + tyre(k)).join('') +
    '</span>'
  );
}
