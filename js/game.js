import { DRIVER_DEFS, REAL_WX, TEAM_DEFS } from './data.js';
import { clamp, gauss, pick, rand, randInt, rnd } from './util.js';
import { CIRCUITS, PREFS, setCalendar } from './calendar.js';
import {
  PT,
  RISKS,
  S,
  TYRES,
  carRank,
  circuitLife,
  perf,
  rankOrder,
  save,
  setS,
  teamDrivers,
} from './state.js';
import { render } from './ui.js';
/* ---------- nueva partida ---------- */
export function newGame(ti) {
  const cal = (S && S.pending) || { type: 'classic' };
  setS({
    phase: 'hq',
    season: 1,
    round: 0,
    player: ti,
    cal,
    mode: cal.type === 'single' ? 'single' : 'season',
    realLaps: !!PREFS.realLaps,
    realWeather: !!PREFS.realWeather,
    teams: TEAM_DEFS.map(t => ({ ...t, points: 0 })),
    drivers: DRIVER_DEFS.map(d => ({
      name: d[0],
      code: d[1],
      pace: d[2],
      cons: d[3],
      tyre: d[4],
      morale: 72,
      points: 0,
      wins: 0,
      podiums: 0,
    })),
    money: TEAM_DEFS[ti].money,
    board: 60,
    target: ti >= 5 ? ti : ti + 1,
    projects: [],
    crewTrainedRound: -1,
    history: [],
    weekend: null,
    last: null,
    objective: null,
    seasonEnd: null,
  });
  setCalendar();
  S.objective = genObjective();
  if (S.mode === 'single') {
    startWeekend();
    return;
  }
  save();
  render();
  window.scrollTo(0, 0);
}

export function genObjective() {
  const r = carRank(S.player);
  let opts;
  if (r <= 1)
    opts = [
      { type: 'bestPos', n: 1, text: 'Ganar la carrera', bonus: 3 },
      { type: 'bothPos', n: 3, text: 'Doble podio', bonus: 3.5 },
      { type: 'bothPos', n: 5, text: 'Ambos coches en el top 5', bonus: 2.5 },
    ];
  else if (r <= 4)
    opts = [
      { type: 'bestPos', n: 3, text: 'Un coche en el podio', bonus: 3 },
      { type: 'bothPos', n: 8, text: 'Ambos coches en el top 8', bonus: 2.5 },
      { type: 'points', n: 15, text: 'Sumar al menos 15 puntos', bonus: 2.5 },
    ];
  else if (r <= 6)
    opts = [
      { type: 'bothPos', n: 10, text: 'Ambos coches en los puntos', bonus: 2.5 },
      { type: 'bestPos', n: 6, text: 'Un coche en el top 6', bonus: 2.5 },
      { type: 'points', n: 6, text: 'Sumar al menos 6 puntos', bonus: 2 },
    ];
  else {
    const ro = rankOrder();
    const rival = ro[r - 1];
    opts = [
      { type: 'bestPos', n: 10, text: 'Puntuar con al menos un coche', bonus: 2 },
      {
        type: 'beatTeam',
        rival,
        text: 'Ambos coches por delante de ' + S.teams[rival].name,
        bonus: 1.5,
      },
      { type: 'bothPos', n: 14, text: 'Ambos coches en el top 14', bonus: 1.5 },
    ];
  }
  return pick(opts);
}
export function testObjective(o, res) {
  const mine = res.filter(r => r.ti === S.player).map(r => r.pos || 99);
  if (o.type === 'bestPos') return Math.min(...mine) <= o.n;
  if (o.type === 'bothPos') return Math.max(...mine) <= o.n;
  if (o.type === 'points')
    return res.filter(r => r.ti === S.player).reduce((s, r) => s + r.pts, 0) >= o.n;
  if (o.type === 'beatTeam') {
    const th = res.filter(r => r.ti === o.rival).map(r => r.pos || 99);
    return Math.max(...mine) < Math.min(...th);
  }
  return false;
}

/* ---------- desarrollo ---------- */
export function projCost(area, kind) {
  const v = PT()[area];
  const f = 1 + Math.max(0, v - 70) / 35;
  return Math.round((kind === 'evo' ? 3.4 : 8.6) * f * 10) / 10;
}
export function startProject(area, kind) {
  if (S.projects.some(p => p.area === area)) return;
  const cost = projCost(area, kind);
  if (S.money < cost) return;
  let gain;
  if (kind === 'evo') gain = area === 'rel' ? rand(2, 5) : rand(1, 3);
  else gain = rnd() < 0.15 ? rand(0, 1) : area === 'rel' ? rand(5, 10) : rand(3, 7);
  S.money -= cost;
  S.projects.push({ area, kind, gain, ready: kind === 'evo' ? S.round : S.round + 2, cost });
  save();
  render();
}
export function trainCrew() {
  if (S.money < 1.5 || S.crewTrainedRound === S.round || PT().crew >= 97) return;
  S.money -= 1.5;
  PT().crew = Math.min(97, PT().crew + 3);
  S.crewTrainedRound = S.round;
  save();
  render();
}

/* ---------- fin de semana ---------- */
export function startWeekend() {
  const c = CIRCUITS[S.round];
  const arrived = [];
  S.projects = S.projects.filter(p => {
    if (p.ready <= S.round) {
      const t = PT();
      t[p.area] = Math.min(99, t[p.area] + p.gain);
      arrived.push({ area: p.area, gain: p.gain, kind: p.kind });
      return false;
    }
    return true;
  });
  const aiErr = S.teams.map((t, i) => (i === S.player ? 0 : randInt(0, carRank(i) < 3 ? 1 : 2)));
  let rain = null;
  const RW = realWxFor(c);
  if (RW) rain = realRain(RW, c);
  else if (rnd() < c.rain) {
    if (rnd() < 0.4) {
      rain = {
        start: 0,
        dur: Math.round(randInt(4, Math.min(16, c.short - 8)) * (c.lifeMul || 1)),
        peak: rand(0.35, 1),
        warn: -1,
      };
      rain.wet0 = clamp(rain.peak * rand(0.85, 1.05), 0.3, 1);
    } else {
      const start = randInt(5, Math.max(6, c.laps - 10));
      rain = { start, dur: Math.round(randInt(5, 18) * (c.lifeMul || 1)), peak: rand(0.3, 1) };
      rain.warn = Math.max(1, start - randInt(2, 4));
    }
  }
  const pct = rain
    ? rain.start === 0
      ? 100
      : randInt(50, 90)
    : randInt(0, Math.round(c.rain * 55));
  const fc = { pct, wetStart: !!(rain && rain.start === 0) };
  if (rain) {
    fc.from = Math.max(1, rain.start + randInt(-3, 2));
    fc.to = Math.min(c.laps, rain.start + rain.dur + randInt(-3, 3));
  } else if (pct > 15) {
    fc.from = randInt(5, c.laps - 10);
    fc.to = fc.from + randInt(4, 12);
  }
  if (rain && rain.more && rain.more.length) {
    const m = rain.more[rain.more.length - 1];
    fc.to = Math.min(c.laps, m.start + m.dur + randInt(-3, 3));
  }
  if (fc.from) fc.to = Math.max(fc.from, fc.to);
  c._stopDelta = null;
  S.weekend = {
    ci: S.round,
    realWx: !!RW,
    trackC: RW && RW.track != null ? RW.track : null,
    ideal: clamp(c.setup + randInt(-1, 1), 1, 10),
    setup: 5,
    runs: [],
    arrived,
    aiErr,
    rain,
    fc,
    noise: { S: rand(-4, 4), M: rand(-5, 5), H: rand(-6, 6) },
    risk: ['normal', 'normal'],
    quali: null,
    strats: null,
    choice: [0, 0],
  };
  S.phase = 'practice';
  save();
  render();
  window.scrollTo(0, 0);
}
// ---------- tiempo real de ese día ----------
export function realWxFor(c) {
  const on = S.realWeather || (S.cal && S.cal.type === 'single' && S.cal.year);
  return on && c && c.wxKey && REAL_WX[c.wxKey] ? REAL_WX[c.wxKey] : null;
}
// convierte los datos reales al mismo objeto «rain» que usa el tiempo al azar (vueltas = fracción × vueltas de esta carrera)
export function realRain(RW, c) {
  const L = c.laps,
    seg = (RW.seg || []).map(([a, b, p]) => ({
      start: a <= 0.02 ? 0 : Math.max(1, Math.round(a * L)),
      dur: Math.max(1, Math.round((b - a) * L)),
      peak: p,
    }));
  if (!RW.w0 && !seg.length) return null;
  let rain;
  if (RW.w0) {
    const first = seg.length && seg[0].start === 0 ? seg.shift() : null;
    rain = {
      start: 0,
      dur: first ? first.dur : 0,
      peak: first ? first.peak : RW.w0,
      warn: -1,
      wet0: RW.w0,
    };
  } else {
    rain = seg.shift();
    rain.start = Math.max(1, rain.start);
    rain.warn = Math.max(1, rain.start - randInt(2, 4));
  }
  seg.forEach(m => {
    m.warn = Math.max(1, m.start - randInt(2, 4));
  });
  if (seg.length) rain.more = seg;
  rain.real = true;
  return rain;
}
export function realWxText(RW, L) {
  if (!RW.w0 && !(RW.seg || []).length) return 'carrera seca';
  const p = [];
  if (RW.w0) p.push('sale en mojado (' + Math.round(RW.w0 * 100) + ' %)');
  (RW.seg || []).forEach(([a, b, h]) =>
    p.push(
      'lluvia de la V' +
        Math.max(1, Math.round(a * L)) +
        ' a la V' +
        Math.round(b * L) +
        ' (máx. ' +
        Math.round(h * 100) +
        ' %)'
    )
  );
  return p.join(', ');
}
// temperatura de la pista: más caliente = algo más de desgaste en los slicks (solo con dato real)
export function tempWearFactor(trackC) {
  return trackC == null ? 1 : clamp(1 + (trackC - 35) * 0.005, 0.9, 1.15);
}
export function lifeEst(key) {
  const w = S.weekend,
    c = CIRCUITS[w.ci];
  const ds = teamDrivers(S.player).map(i => S.drivers[i]);
  const skill = (ds[0].tyre + ds[1].tyre) / 2;
  const f = [1, 0.55, 0.3, 0.12][Math.min(3, w.runs.length)];
  return Math.max(4, circuitLife(key, c, skill) + w.noise[key] * f);
}
// cada piloto tiene su estilo: prefiere más (+) o menos (−) carga que el ideal del circuito
export function drvPref(d) {
  if (d.pref == null) d.pref = pick([-2, -1, -1, 0, 0, 0, 1, 1, 2]);
  return d.pref;
}
export function wkSetup(w) {
  if (!w.setupD) w.setupD = [w.setup || 5, w.setup || 5];
  if (!w.idealD)
    w.idealD = teamDrivers(S.player).map(di => clamp(w.ideal + drvPref(S.drivers[di]), 1, 10));
  return w;
}
export function setupOff(j) {
  const w = wkSetup(S.weekend);
  return Math.abs(w.setupD[j] - w.idealD[j]);
}
export function feedback(diff, d) {
  let p = diff;
  if (d.cons < 86 && rnd() < 0.15) p += pick([-1, 1]);
  const a = Math.abs(p);
  if (a === 0) return 'El coche está clavado. Yo no tocaría nada.';
  if (p > 0) {
    if (a === 1) return 'Casi perfecto, aunque me vendría bien un punto más de carga.';
    if (a <= 3) return 'Falta carga: el coche desliza en las curvas lentas.';
    return 'Falta muchísima carga, no puedo atacar ninguna curva.';
  }
  if (a === 1) return 'Muy cerca. Quizá un punto menos de carga para ganar en recta.';
  if (a <= 3) return 'Sobra carga: perdemos mucho en las rectas.';
  return 'Llevamos un ala de paracaídas. Nos pasan en recta como si nada.';
}
export function practiceRun() {
  const w = S.weekend;
  if (w.runs.length >= 3) return;
  const c = CIRCUITS[w.ci];
  const t = PT();
  wkSetup(w);
  const ds = teamDrivers(S.player).map(di => S.drivers[di]);
  const times = ds.map(
    (d, j) =>
      c.base +
      0.8 +
      (95 - perf(t, c)) * 0.065 +
      (95 - d.pace) * 0.035 +
      setupOff(j) * 0.09 +
      gauss() * 0.12
  );
  const fb = ds.map((d, j) => feedback(w.idealD[j] - w.setupD[j], d));
  w.runs.push({ setups: w.setupD.slice(), times, fb });
  save();
  render();
}
export function qualiTime(di, ti, riskKey) {
  const w = S.weekend,
    c = CIRCUITS[w.ci],
    t = S.teams[ti],
    d = S.drivers[di];
  const rk = RISKS[riskKey];
  const setupPen = ti === S.player ? setupOff(di % 2) * 0.09 : w.aiErr[ti] * 0.07;
  let q =
    c.base -
    1.6 +
    (95 - perf(t, c)) * 0.065 +
    (95 - d.pace) * 0.035 -
    (d.morale - 70) * 0.004 +
    setupPen +
    TYRES.S.pace +
    gauss() * (0.08 + (100 - d.cons) * 0.004) +
    rk.mean;
  let err = false;
  if (rnd() < rk.err) {
    q += rand(0.5, 2.2);
    err = true;
  }
  return { di, ti, t: q, err };
}
export function runQuali() {
  const w = S.weekend;
  const res = [];
  S.drivers.forEach((d, di) => {
    const ti = Math.floor(di / 2);
    const rk = ti === S.player ? w.risk[di % 2] : 'normal';
    res.push(qualiTime(di, ti, rk));
  });
  res.sort((a, b) => a.t - b.t);
  w.quali = res;
  save();
  render();
}
