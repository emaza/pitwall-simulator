import { SEASONS } from './data.js';
import { clamp, fmtLap, num, rand, randInt } from './util.js';
import { CIRCUITS, setCalendar } from './calendar.js';
import { EXP, POINTS, PT, R, S, carRank, save, setR, standingsTeams } from './state.js';
import { genObjective, testObjective } from './game.js';
import { classify } from './race.js';
import { render } from './ui.js';
/* ---------- resultados ---------- */
export function processResults() {
  const w = S.weekend,
    c = CIRCUITS[w.ci];
  const cls = classify();
  const leader = cls[0];
  const avg = leader.total / R.L;
  const res = cls.map((car, i) => {
    const pts = !car.dnf && i < 10 ? POINTS[i] : 0;
    car.d.points += pts;
    car.team.points += pts;
    if (!car.dnf && i === 0) car.d.wins++;
    if (!car.dnf && i < 3) car.d.podiums++;
    let gap = '';
    if (car.dnf) gap = 'Abandono · ' + car.why;
    else if (i === 0)
      gap = fmtLap(car.total).replace(/^(\d+):/, (m, mm) => {
        const h = Math.floor(mm / 60);
        return h + 'h ' + String(mm % 60).padStart(2, '0') + ':';
      });
    else {
      const g = car.total - leader.total;
      gap =
        g > avg
          ? '+' + Math.floor(g / avg) + (Math.floor(g / avg) === 1 ? ' vuelta' : ' vueltas')
          : '+' + num(g, 3) + ' s';
    }
    if (car.pen) gap += ' (incl. 20 s)';
    return {
      di: car.di,
      ti: car.ti,
      pos: car.dnf ? null : i + 1,
      gap,
      stops: car.stops,
      pts,
      grid: car.grid + 1,
      dnf: car.dnf,
      why: car.why,
    };
  });
  const mine = res.filter(r => r.ti === S.player);
  const pts = mine.reduce((s, r) => s + r.pts, 0);
  const t = PT();
  const ok = testObjective(S.objective, res);
  const damage =
    mine.filter(r => r.dnf && r.why === 'Accidente').length * 1.5 +
    mine.filter(r => r.dnf && r.why !== 'Accidente').length * 0.6;
  const fin = {
    sponsor: t.sponsor,
    prize: pts * 0.2,
    bonus: ok ? S.objective.bonus : 0,
    ops: -2.2,
    damage: -damage,
  };
  const total = fin.sponsor + fin.prize + fin.bonus + fin.ops + fin.damage;
  S.money += total;
  const exp = EXP[clamp(S.target - 1, 0, 9)];
  const posNow = standingsTeams().indexOf(S.player) + 1;
  const bd = Math.round(
    clamp(((pts - exp) / Math.max(4, exp)) * 5, -6, 8) +
      (ok ? 3 : -1) +
      (posNow <= S.target ? 2 : posNow > S.target + 2 ? -2 : 0)
  );
  S.board = clamp(S.board + bd, 0, 100);
  const morale = mine.map(r => {
    const d = S.drivers[r.di];
    const before = d.morale;
    const mate = mine.find(x => x.di !== r.di);
    let dm = 0;
    if (r.dnf) dm = r.why === 'Accidente' ? -4 : -3;
    else {
      const ep = carRank(S.player) * 2 + 3;
      dm = clamp((ep - r.pos) * 0.8, -5, 6);
    }
    if (!r.dnf && mate && (mate.dnf || r.pos < mate.pos)) dm += 2;
    else if (mate && !mate.dnf && (r.dnf || r.pos > mate.pos)) dm -= 2;
    d.morale = Math.round(clamp(d.morale + dm, 40, 100));
    return { di: r.di, before, after: d.morale };
  });
  S.drivers.forEach((d, i) => {
    if (Math.floor(i / 2) !== S.player)
      d.morale = Math.round(clamp(d.morale + randInt(-2, 2), 55, 90));
  });
  S.teams.forEach((tm, i) => {
    if (i === S.player) return;
    const rate = (0.6 + (tm.money / 62) * 0.7) * Math.min(1.5, 10 / CIRCUITS.length);
    ['aero', 'engine', 'chassis', 'rel'].forEach(
      k => (tm[k] = Math.min(99, tm[k] + rand(0, rate)))
    );
  });
  const fl = R.fastest.car ? { di: R.fastest.car.di, t: R.fastest.t } : null;
  S.history.push({
    round: S.round,
    ci: w.ci,
    winner: res[0].di,
    pts,
    wet: R.maxWet >= 0.15,
    fl,
    res: res.map(r => ({
      di: r.di,
      ti: r.ti,
      pos: r.pos,
      pts: r.pts,
      grid: r.grid,
      dnf: r.dnf,
      why: r.why,
      stops: r.stops,
      gap: r.gap,
    })),
  });
  S.last = { ci: w.ci, res, fin, total, ok, obj: S.objective, bd, morale, fl };
  S.round++;
  S.weekend = null;
  S.objective = S.round < CIRCUITS.length ? genObjective() : null;
  S.phase = 'results';
  setR(null);
  save();
  render();
  window.scrollTo(0, 0);
}
export function afterResults() {
  if (S.mode === 'single') {
    S.phase = 'singleEnd';
    save();
    render();
    window.scrollTo(0, 0);
    return;
  }
  if (S.board <= 0) {
    S.phase = 'fired';
    S.firedWhy = 'La directiva ha perdido la confianza en tu proyecto.';
  } else if (S.round >= CIRCUITS.length) {
    const pos = standingsTeams().indexOf(S.player) + 1;
    const diff = S.target - pos;
    S.board = clamp(S.board + diff * 8, 0, 100);
    const prize = (11 - pos) * 1.6;
    S.seasonEnd = { pos, target: S.target, prize, diff };
    S.phase = S.board < 20 ? 'fired' : 'season';
    if (S.phase === 'fired')
      S.firedWhy = `Terminar P${pos} con un objetivo de P${S.target} ha sido demasiado para la directiva.`;
  } else S.phase = 'hq';
  save();
  render();
  window.scrollTo(0, 0);
}
export function newSeason() {
  const se = S.seasonEnd;
  S.teams.forEach(t => {
    ['aero', 'engine', 'chassis'].forEach(
      k => (t[k] = clamp(78 + (t[k] - 78) * 0.7 + rand(-2, 2) + (t.money - 40) / 12, 62, 95))
    );
    t.rel = clamp(78 + (t.rel - 78) * 0.6 + rand(-2, 2), 62, 95);
    t.points = 0;
  });
  S.drivers.forEach(d => {
    d.points = 0;
    d.wins = 0;
    d.podiums = 0;
    d.morale = Math.round((d.morale + 72) / 2);
  });
  S.money += PT().money * 0.5 + se.prize;
  S.target = Math.max(1, Math.min(se.pos, S.target));
  S.projects = S.projects.map(p => ({ ...p, ready: Math.max(0, p.ready - CIRCUITS.length) }));
  if (S.cal && S.cal.type === 'year' && SEASONS[S.cal.year + 1])
    S.cal = { type: 'year', year: S.cal.year + 1 };
  setCalendar();
  S.season++;
  S.round = 0;
  S.history = [];
  S.seasonEnd = null;
  S.last = null;
  S.crewTrainedRound = -1;
  S.objective = genObjective();
  S.phase = 'hq';
  save();
  render();
  window.scrollTo(0, 0);
}
