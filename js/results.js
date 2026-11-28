import { SEASONS } from './data.js';
import { clamp, fmtLap, num, rand, randInt } from './util.js';
import { CIRCUITS, setCalendar } from './calendar.js';
import { EXP, POINTS, PT, race, game, carRank, save, setRace, standingsTeams } from './state.js';
import { generateObjective, checkObjective } from './game.js';
import { classification } from './race.js';
import { render } from './ui.js';
/* ---------- resultados ---------- */
export function processResults() {
  const weekend = game.weekend,
    circuit = CIRCUITS[weekend.ci];
  const cls = classification();
  const leader = cls[0];
  const avg = leader.total / race.L;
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
  const mine = res.filter(r => r.ti === game.player);
  const pts = mine.reduce((s, r) => s + r.pts, 0);
  const t = PT();
  const ok = checkObjective(game.objective, res);
  const damage =
    mine.filter(r => r.dnf && r.why === 'Accidente').length * 1.5 +
    mine.filter(r => r.dnf && r.why !== 'Accidente').length * 0.6;
  const fin = {
    sponsor: t.sponsor,
    prize: pts * 0.2,
    bonus: ok ? game.objective.bonus : 0,
    ops: -2.2,
    damage: -damage,
  };
  const total = fin.sponsor + fin.prize + fin.bonus + fin.ops + fin.damage;
  game.money += total;
  const exp = EXP[clamp(game.target - 1, 0, 9)];
  const posNow = standingsTeams().indexOf(game.player) + 1;
  const bd = Math.round(
    clamp(((pts - exp) / Math.max(4, exp)) * 5, -6, 8) +
      (ok ? 3 : -1) +
      (posNow <= game.target ? 2 : posNow > game.target + 2 ? -2 : 0)
  );
  game.board = clamp(game.board + bd, 0, 100);
  const morale = mine.map(r => {
    const d = game.drivers[r.di];
    const before = d.morale;
    const mate = mine.find(x => x.di !== r.di);
    let dm = 0;
    if (r.dnf) dm = r.why === 'Accidente' ? -4 : -3;
    else {
      const ep = carRank(game.player) * 2 + 3;
      dm = clamp((ep - r.pos) * 0.8, -5, 6);
    }
    if (!r.dnf && mate && (mate.dnf || r.pos < mate.pos)) dm += 2;
    else if (mate && !mate.dnf && (r.dnf || r.pos > mate.pos)) dm -= 2;
    d.morale = Math.round(clamp(d.morale + dm, 40, 100));
    return { di: r.di, before, after: d.morale };
  });
  game.drivers.forEach((d, i) => {
    if (Math.floor(i / 2) !== game.player)
      d.morale = Math.round(clamp(d.morale + randInt(-2, 2), 55, 90));
  });
  game.teams.forEach((tm, i) => {
    if (i === game.player) return;
    const rate = (0.6 + (tm.money / 62) * 0.7) * Math.min(1.5, 10 / CIRCUITS.length);
    ['aero', 'engine', 'chassis', 'rel'].forEach(
      k => (tm[k] = Math.min(99, tm[k] + rand(0, rate)))
    );
  });
  const fl = race.fastest.car ? { di: race.fastest.car.di, t: race.fastest.t } : null;
  game.history.push({
    round: game.round,
    ci: weekend.ci,
    winner: res[0].di,
    pts,
    wet: race.maxWet >= 0.15,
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
  game.last = { ci: weekend.ci, res, fin, total, ok, obj: game.objective, bd, morale, fl };
  game.round++;
  game.weekend = null;
  game.objective = game.round < CIRCUITS.length ? generateObjective() : null;
  game.phase = 'results';
  setRace(null);
  save();
  render();
  window.scrollTo(0, 0);
}
export function afterResults() {
  if (game.mode === 'single') {
    game.phase = 'singleEnd';
    save();
    render();
    window.scrollTo(0, 0);
    return;
  }
  if (game.board <= 0) {
    game.phase = 'fired';
    game.firedWhy = 'La directiva ha perdido la confianza en tu proyecto.';
  } else if (game.round >= CIRCUITS.length) {
    const pos = standingsTeams().indexOf(game.player) + 1;
    const diff = game.target - pos;
    game.board = clamp(game.board + diff * 8, 0, 100);
    const prize = (11 - pos) * 1.6;
    game.seasonEnd = { pos, target: game.target, prize, diff };
    game.phase = game.board < 20 ? 'fired' : 'season';
    if (game.phase === 'fired')
      game.firedWhy = `Terminar P${pos} con un objetivo de P${game.target} ha sido demasiado para la directiva.`;
  } else game.phase = 'hq';
  save();
  render();
  window.scrollTo(0, 0);
}
export function newSeason() {
  const se = game.seasonEnd;
  game.teams.forEach(t => {
    ['aero', 'engine', 'chassis'].forEach(
      k => (t[k] = clamp(78 + (t[k] - 78) * 0.7 + rand(-2, 2) + (t.money - 40) / 12, 62, 95))
    );
    t.rel = clamp(78 + (t.rel - 78) * 0.6 + rand(-2, 2), 62, 95);
    t.points = 0;
  });
  game.drivers.forEach(d => {
    d.points = 0;
    d.wins = 0;
    d.podiums = 0;
    d.morale = Math.round((d.morale + 72) / 2);
  });
  game.money += PT().money * 0.5 + se.prize;
  game.target = Math.max(1, Math.min(se.pos, game.target));
  game.projects = game.projects.map(p => ({ ...p, ready: Math.max(0, p.ready - CIRCUITS.length) }));
  if (game.cal && game.cal.type === 'year' && SEASONS[game.cal.year + 1])
    game.cal = { type: 'year', year: game.cal.year + 1 };
  setCalendar();
  game.season++;
  game.round = 0;
  game.history = [];
  game.seasonEnd = null;
  game.last = null;
  game.crewTrainedRound = -1;
  game.objective = generateObjective();
  game.phase = 'hq';
  save();
  render();
  window.scrollTo(0, 0);
}
