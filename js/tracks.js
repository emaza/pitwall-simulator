import { TEAM_DEFS, TRACKS } from './data.js';
import { clamp } from './util.js';
import { CIRCUITS } from './calendar.js';
import { soundLatency, sndPass } from './sound.js';
import { race } from './state.js';
import { formatProbability } from './physics.js';
import {
  PIT_LANE,
  boxPosition,
  computeLap,
  endRace,
  releaseDueRadio,
  runningCars,
  isSafetyCarVisible,
} from './race.js';
import { refreshUI } from './sheet.js';
/* ---------- pistas ---------- */
// Trazados: proyecto f1-circuits, (c) 2019-2025 Tomislav Bacinger, licencia MIT.
export const trackCache = {};
export function smoothCatmullRom(P, sub) {
  const out = [],
    n = P.length;
  const tj = (a, b) => Math.pow(Math.hypot(b[0] - a[0], b[1] - a[1]), 0.5) || 1e-4;
  for (let i = 0; i < n; i++) {
    const p0 = P[(i - 1 + n) % n],
      p1 = P[i],
      p2 = P[(i + 1) % n],
      p3 = P[(i + 2) % n];
    const t0 = 0,
      t1 = t0 + tj(p0, p1),
      t2 = t1 + tj(p1, p2),
      t3 = t2 + tj(p2, p3);
    for (let k = 0; k < sub; k++) {
      const t = t1 + ((t2 - t1) * k) / sub;
      const L = (a, b, ta, tb) => [
        ((tb - t) / (tb - ta)) * a[0] + ((t - ta) / (tb - ta)) * b[0],
        ((tb - t) / (tb - ta)) * a[1] + ((t - ta) / (tb - ta)) * b[1],
      ];
      const A1 = L(p0, p1, t0, t1),
        A2 = L(p1, p2, t1, t2),
        A3 = L(p2, p3, t2, t3),
        B1 = L(A1, A2, t0, t2),
        B2 = L(A2, A3, t1, t3);
      out.push(L(B1, B2, t1, t2));
    }
  }
  return out;
}
export function getTrack(ci) {
  return getTrackByKey(CIRCUITS[ci].track);
}
export function getTrackByKey(key) {
  if (trackCache[key]) return trackCache[key];
  const raw = TRACKS[key].pts,
    cfg = {};
  let pts = [];
  for (let i = 0; i < raw.length; i += 2) pts.push([raw[i], raw[i + 1]]);
  if (cfg.shift) pts = pts.slice(cfg.shift).concat(pts.slice(0, cfg.shift));
  if (cfg.rev) pts = [pts[0]].concat(pts.slice(1).reverse());
  pts = smoothCatmullRom(pts, 4);
  let best = { a: 0, s: 0 };
  for (let a = 0; a < 180; a += 3) {
    const r = (a * Math.PI) / 180,
      co = Math.cos(r),
      si = Math.sin(r);
    let x0 = 1e9,
      x1 = -1e9,
      y0 = 1e9,
      y1 = -1e9;
    for (const p of pts) {
      const x = p[0] * co - p[1] * si,
        y = p[0] * si + p[1] * co;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    const s = Math.min(2 / (x1 - x0), 1 / (y1 - y0));
    if (s > best.s) best = { a, s };
  }
  const ang = ((cfg.rot != null ? cfg.rot : best.a) * Math.PI) / 180,
    co = Math.cos(ang),
    si = Math.sin(ang);
  pts = pts.map(p => [p[0] * co - p[1] * si, p[0] * si + p[1] * co]);
  const N = pts.length,
    cum = [0];
  for (let i = 1; i < N; i++)
    cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = cum[N - 1] + Math.hypot(pts[0][0] - pts[N - 1][0], pts[0][1] - pts[N - 1][1]);
  let x0 = 1e9,
    x1 = -1e9,
    y0 = 1e9,
    y1 = -1e9,
    cx = 0,
    cy = 0;
  pts.forEach(p => {
    x0 = Math.min(x0, p[0]);
    x1 = Math.max(x1, p[0]);
    y0 = Math.min(y0, p[1]);
    y1 = Math.max(y1, p[1]);
    cx += p[0] / N;
    cy += p[1] / N;
  });
  const tr = { pts, cum, total, bb: [x0, x1, y0, y1], side: 1 };
  if (cfg.side) tr.side = cfg.side;
  else {
    const p = pointAt(tr, 0),
      q = pointAt(tr, 0.004);
    const nx = -(q[1] - p[1]),
      ny = q[0] - p[0];
    tr.side = nx * (cx - p[0]) + ny * (cy - p[1]) > 0 ? 1 : -1;
  }
  return (trackCache[key] = tr);
}
export function pointAt(tr, f) {
  const s = f * tr.total;
  let lo = 0,
    hi = tr.cum.length - 1;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (tr.cum[m] <= s) lo = m;
    else hi = m - 1;
  }
  const a = tr.pts[lo],
    b = tr.pts[(lo + 1) % tr.pts.length];
  const segEnd = lo + 1 < tr.cum.length ? tr.cum[lo + 1] : tr.total;
  const seg = segEnd - tr.cum[lo] || 1;
  const u = (s - tr.cum[lo]) / seg;
  return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
}
export function fitCanvas(cv) {
  const r = cv.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(10, Math.round(r.width)),
    h = Math.max(10, Math.round(r.height));
  if (cv.width !== w * dpr || cv.height !== h * dpr) {
    cv.width = w * dpr;
    cv.height = h * dpr;
  }
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}
export const smoothstep = x => {
  x = clamp(x, 0, 1);
  return x * x * (3 - 2 * x);
};
export function trackView(tr, w, h) {
  const [x0, x1, y0, y1] = tr.bb;
  const pad = Math.max(20, Math.min(w, h) * 0.09);
  const sc = Math.min((w - 2 * pad) / (x1 - x0), (h - 2 * pad) / (y1 - y0));
  const ox = (w - (x1 - x0) * sc) / 2 - x0 * sc,
    oy = (h - (y1 - y0) * sc) / 2 - y0 * sc;
  const P = p => [p[0] * sc + ox, p[1] * sc + oy];
  const lw = Math.max(5, Math.min(w, h) * 0.026);
  const at = f => P(pointAt(tr, ((f % 1) + 1) % 1));
  const nrm = f => {
    const a = at(f - 0.0015),
      b = at(f + 0.0015);
    const dx = b[0] - a[0],
      dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    return [(-dy / l) * tr.side, (dx / l) * tr.side];
  };
  const off = (f, d) => {
    const p = at(f),
      n = nrm(f);
    return [p[0] + n[0] * d, p[1] + n[1] * d];
  };
  const lane = (g, extra) => {
    const f = PIT_LANE.fin + g * PIT_LANE.span;
    const r = g < 0.2 ? smoothstep(g / 0.2) : g > 0.8 ? smoothstep((1 - g) / 0.2) : 1;
    return off(f, lw * 1.45 * r + (extra || 0));
  };
  return { P, at, nrm, off, lane, lw };
}
export function drawTrack(ctx, tr, w, h, wet) {
  const V = trackView(tr, w, h),
    lw = V.lw;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const path = () => {
    ctx.beginPath();
    tr.pts.forEach((p, i) => {
      const q = V.P(p);
      i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]);
    });
    ctx.closePath();
  };
  const lanePath = () => {
    ctx.beginPath();
    for (let i = 0; i <= 100; i++) {
      const q = V.lane(i / 100);
      i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]);
    }
  };
  const gr = Math.round(38 + wet * 8),
    bl = Math.round(48 + wet * 40);
  const asph = `rgb(${gr - 4},${gr + 4},${bl})`;
  lanePath();
  ctx.strokeStyle = 'rgba(255,255,255,0.09)';
  ctx.lineWidth = lw * 0.6 + 4;
  ctx.stroke();
  path();
  ctx.strokeStyle = 'rgba(255,255,255,0.10)';
  ctx.lineWidth = lw + 5;
  ctx.stroke();
  lanePath();
  ctx.strokeStyle = asph;
  ctx.lineWidth = lw * 0.6;
  ctx.stroke();
  path();
  ctx.strokeStyle = asph;
  ctx.lineWidth = lw;
  ctx.stroke();
  path();
  ctx.setLineDash([3, 7]);
  ctx.strokeStyle = 'rgba(255,255,255,0.13)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.setLineDash([]);
  for (let ti = 0; ti < TEAM_DEFS.length; ti++) {
    const q = V.lane(boxPosition(ti), lw * 0.78);
    ctx.fillStyle = TEAM_DEFS[ti].color;
    ctx.globalAlpha = 0.8;
    ctx.fillRect(q[0] - lw * 0.2, q[1] - lw * 0.2, lw * 0.4, lw * 0.4);
  }
  ctx.globalAlpha = 1;
  const a = V.at(0),
    n = V.nrm(0);
  ctx.save();
  ctx.translate(a[0], a[1]);
  ctx.rotate(Math.atan2(n[1], n[0]));
  const cs = lw / 4;
  for (let i = -2; i < 2; i++)
    for (let j = 0; j < 2; j++) {
      ctx.fillStyle = (i + j) % 2 ? '#ffffff' : '#111111';
      ctx.fillRect(i * cs, (j - 1) * cs, cs, cs);
    }
  ctx.restore();
  const p = V.off(0.025, -lw * 1.25),
    q = V.off(0.04, -lw * 1.25);
  ctx.save();
  ctx.translate(q[0], q[1]);
  ctx.rotate(Math.atan2(q[1] - p[1], q[0] - p[0]));
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.beginPath();
  ctx.moveTo(lw * 0.5, 0);
  ctx.lineTo(-lw * 0.35, -lw * 0.38);
  ctx.lineTo(-lw * 0.35, lw * 0.38);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  return V;
}
export function drawStatic(cv) {
  const { ctx, w, h } = fitCanvas(cv);
  drawTrack(
    ctx,
    cv.dataset.track ? getTrackByKey(cv.dataset.track) : getTrack(+cv.dataset.c),
    w,
    h,
    0
  );
}

export let rafId = null,
  lastTs = 0;
export function raceLoop(ts) {
  rafId = requestAnimationFrame(raceLoop);
  if (!race) return;
  const dt = Math.min(100, ts - (lastTs || ts));
  lastTs = ts;
  if (race.started && !race.paused && !race.done) advance((dt / 1000) * race.speed);
  drawRace();
  if (ts - race.uiT > 250 || race.uiNow) {
    race.uiT = ts;
    race.uiNow = false;
    refreshUI();
  }
}
export function advance(sec) {
  const target = race.clock + sec;
  let guard = 0;
  while (race.clock < target && !race.paused && guard++ < 80) {
    let lc = Infinity;
    if (!race.finished) {
      const run = runningCars();
      if (run.length) lc = Math.min(...run.map(c => c.rec[race.lap].e));
    }
    const pm = race.pend.length ? Math.min(...race.pend.map(p => p.at)) : Infinity;
    race.clock = Math.max(race.clock, Math.min(target, lc, pm));
    releaseDueRadio();
    if (!race.finished && race.clock >= lc) {
      if (race.lap < race.totalLaps) computeLap();
      else endRace();
      race.uiNow = true;
    } else if (race.clock >= target) break;
  }
  if (race.finished && !race.done) {
    const run = runningCars();
    const mx = run.length ? Math.max(...run.map(c => c.rec[race.totalLaps].e)) : 0;
    if (race.clock >= mx + 1.5) {
      race.done = true;
      race.paused = true;
      race.uiNow = true;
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
export function carState(car, T) {
  if (!race.started) return { prog: -car.grid * 0.001, f: car.gridF, grid: true };
  if (car.dnf) {
    while (
      car.cur < car.dnfLap &&
      car.rec[car.cur] &&
      car.rec[car.cur].e != null &&
      T >= car.rec[car.cur].e
    )
      car.cur++;
    if (car.cur >= car.dnfLap) {
      const r = car.rec[car.dnfLap],
        g0 = car.dnfLap === 1 ? car.gridF : 0;
      if (T < r.s) return { prog: -car.grid * 0.001, f: car.gridF, grid: true };
      if (T < car.dnfAt) {
        const u = (T - r.s) / car.dnfEst;
        return { prog: car.dnfLap - 1 + u, f: g0 + u * (1 - g0) };
      }
      return { prog: -1000 + car.dnfLap + car.dnfF, f: g0 + car.dnfF * (1 - g0), parked: true };
    }
  }
  while (car.rec[car.cur] && car.rec[car.cur].e != null && T >= car.rec[car.cur].e) car.cur++;
  const r = car.rec[car.cur];
  if (!r || r.e == null) {
    if (car.cur > race.totalLaps && car.rec[race.totalLaps])
      return { prog: race.totalLaps + 1 - car.rec[race.totalLaps].e * 1e-6, finished: true };
    return { prog: car.cur - 1, f: 0 };
  }
  if (T < r.s) return { prog: -car.grid * 0.001, f: car.gridF, grid: true };
  const n = car.cur,
    D = r.e - r.s,
    t = T - r.s,
    g0 = n === 1 ? car.gridF : 0;
  if (r.pit) {
    const dr = r.pit.driveT,
      uIn = (PIT_LANE.fin - g0) / (1 - g0),
      tIn = dr * uIn;
    if (t < tIn) {
      const f = g0 + (t / dr) * (1 - g0);
      return { prog: n - 1 + Math.max(f, -0.5), f };
    }
    const stop = r.pit.stopDur,
      travel = Math.max(1, D - tIn - stop),
      gb = boxPosition(car.ti),
      gl = PIT_LANE.gLine,
      t1 = (travel * gb) / gl,
      tt = t - tIn;
    let g,
      stopped = false;
    if (tt < t1) g = (tt / t1) * gb;
    else if (tt < t1 + stop) {
      stopped = true;
      g = tt < t1 + (r.pit.wait || 0) ? gb - 0.025 : gb;
    } else g = gb + ((tt - t1 - stop) / Math.max(0.1, travel - t1)) * (gl - gb);
    g = Math.min(g, gl);
    return {
      prog: n - 1 + PIT_LANE.fin + g * PIT_LANE.span,
      g,
      lane: true,
      stopped,
      boxDone: tt >= t1 + stop,
    };
  }
  const u = t / D,
    f = g0 + u * (1 - g0),
    pr = car.rec[n - 1];
  if (pr && pr.pit && f >= 0 && f < PIT_LANE.fout)
    return {
      prog: n - 1 + u,
      g: PIT_LANE.gLine + (f / PIT_LANE.fout) * (1 - PIT_LANE.gLine),
      lane: true,
      boxDone: true,
    };
  return { prog: n - 1 + u, f };
}
export function drawRace() {
  const cv = document.getElementById('rc');
  if (!cv || !race) return;
  const { ctx, w, h } = fitCanvas(cv);
  const V = drawTrack(ctx, race.track, w, h, race.wet);
  const lw = V.lw;
  const rr = Math.max(3.2, lw * 0.42);
  const xs = race.cars.map(car => ({ car, st: carState(car, race.clock) }));
  // «fiuu» al cruzar la meta, también en la salida desde la parrilla. Se sabe de antemano cuándo cruza cada coche (fin de su vuelta),
  // así que el sonido se lanza un poco antes, lo que tarda el audio del dispositivo en salir, para que suene justo al pasar
  if (race.started && !race.paused) {
    const lead = soundLatency() * race.speed,
      now = race.clock;
    race.cars.forEach(car => {
      const n = car.cur,
        r = car.rec[n];
      if (!r || r.e == null || (car.dnf && n >= car.dnfLap)) return;
      car._fz = car._fz || {};
      const hit = (key, at) => {
        if (car._fz[key] || now < at - lead) return;
        car._fz[key] = 1;
        if (now <= at + 0.5 * race.speed + lead) sndPass(car.player);
      };
      if (n === 1 && !r.pit && car.gridF < 0)
        hit('S', r.s + ((r.e - r.s) * -car.gridF) / (1 - car.gridF));
      hit('L' + n, r.e);
    });
  }
  const xy = x => {
    const st = x.st;
    if (st.lane) return V.lane(st.g, st.stopped ? lw * 0.4 : 0);
    if (st.parked) return V.off(st.f, -lw * 1.1);
    if (st.grid) return V.off(st.f, (x.car.grid % 2 ? 1 : -1) * lw * 0.22);
    return V.at(st.f);
  };
  const vis = xs.filter(x => !x.st.finished);
  const act = vis.filter(x => !x.st.parked);
  if (isSafetyCarVisible() && act.length) {
    const lead = act.reduce((m, x) => (x.st.prog > m.st.prog ? x : m), act[0]);
    if (!lead.st.lane && lead.st.f != null) {
      const q = V.at(lead.st.f + 0.015);
      ctx.fillStyle = '#ffb020';
      ctx.beginPath();
      ctx.arc(q[0], q[1], rr * 1.15, 0, 7);
      ctx.fill();
      ctx.strokeStyle = '#1a1200';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
  vis
    .filter(x => x.st.parked)
    .forEach(x => {
      const q = xy(x);
      ctx.fillStyle = '#4a5560';
      ctx.beginPath();
      ctx.arc(q[0], q[1], rr, 0, 7);
      ctx.fill();
      ctx.strokeStyle = '#ff5468';
      ctx.lineWidth = 1.5;
      const d = rr * 0.6;
      ctx.beginPath();
      ctx.moveTo(q[0] - d, q[1] - d);
      ctx.lineTo(q[0] + d, q[1] + d);
      ctx.moveTo(q[0] + d, q[1] - d);
      ctx.lineTo(q[0] - d, q[1] + d);
      ctx.stroke();
    });
  act
    .filter(x => !x.car.player)
    .forEach(x => {
      const q = xy(x);
      ctx.fillStyle = x.car.team.color;
      ctx.beginPath();
      ctx.arc(q[0], q[1], rr, 0, 7);
      ctx.fill();
      ctx.strokeStyle = x.st.stopped ? '#ffffff' : 'rgba(0,0,0,.6)';
      ctx.lineWidth = x.st.stopped ? 1.5 : 1;
      ctx.stroke();
    });
  act
    .filter(x => x.car.player)
    .forEach(x => {
      const q = xy(x),
        car = x.car;
      ctx.fillStyle = car.team.color;
      ctx.beginPath();
      ctx.arc(q[0], q[1], rr * 1.5, 0, 7);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.font = `700 ${Math.round(Math.max(11, rr * 2.6))}px 'Barlow Condensed','Arial Narrow',sans-serif`;
      const lbl = car.driver.code + (x.st.stopped ? ' · BOX' : '');
      const tw = ctx.measureText(lbl).width;
      const fs = Math.max(11, rr * 2.6);
      const lx = clamp(q[0] + rr * 2.2, 4, w - tw - 10),
        ly = clamp(q[1] - rr * 2, fs + 2, h - 4);
      ctx.fillStyle = 'rgba(8,11,14,.85)';
      ctx.fillRect(lx - 3, ly - fs * 0.95, tw + 6, fs * 1.2);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(lbl, lx, ly);
    });
}
