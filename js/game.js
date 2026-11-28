import { DRIVER_DEFS, REAL_WX, TEAM_DEFS } from './data.js';
import { clamp, gauss, pick, rand, randInt, rnd } from './util.js';
import { CIRCUITS, PREFS, setCalendar } from './calendar.js';
import {
  playerTeam,
  RISKS,
  game,
  TYRES,
  carRank,
  tyreLifeAt,
  carPerformance,
  rankOrder,
  save,
  setGame,
  teamDrivers,
} from './state.js';
import { render } from './ui.js';
/* ---------- nueva partida ---------- */

// partida nueva con el equipo elegido (el calendario viene de game.pending)
export function newGame(teamIndex) {
  const calendar = (game && game.pending) || { type: 'classic' };
  setGame({
    phase: 'hq',
    season: 1,
    round: 0,
    player: teamIndex,
    cal: calendar,
    mode: calendar.type === 'single' ? 'single' : 'season',
    realLaps: !!PREFS.realLaps,
    realWeather: !!PREFS.realWeather,
    teams: TEAM_DEFS.map(team => ({ ...team, points: 0 })),
    // data/drivers.json: [nombre, código, ritmo, constancia, cuidado de neumáticos]
    drivers: DRIVER_DEFS.map(([name, code, pace, consistency, tyreSkill]) => ({
      name,
      code,
      pace,
      cons: consistency,
      tyre: tyreSkill,
      morale: 72,
      points: 0,
      wins: 0,
      podiums: 0,
    })),
    money: TEAM_DEFS[teamIndex].money,
    board: 60,
    // objetivo de puesto en constructores: los equipos de cabeza, mejorar uno; el resto, mantenerse
    target: teamIndex >= 5 ? teamIndex : teamIndex + 1,
    projects: [],
    crewTrainedRound: -1,
    history: [],
    weekend: null,
    last: null,
    objective: null,
    seasonEnd: null,
  });
  setCalendar();
  game.objective = generateObjective();
  if (game.mode === 'single') {
    startWeekend();
    return;
  }
  save();
  render();
  window.scrollTo(0, 0);
}

// objetivo de la carrera según lo bueno que es tu coche (puesto en el ranking de coches, 0 = el mejor)
export function generateObjective() {
  const carRanking = carRank(game.player);
  let options;
  if (carRanking <= 1)
    options = [
      { type: 'bestPos', n: 1, text: 'Ganar la carrera', bonus: 3 },
      { type: 'bothPos', n: 3, text: 'Doble podio', bonus: 3.5 },
      { type: 'bothPos', n: 5, text: 'Ambos coches en el top 5', bonus: 2.5 },
    ];
  else if (carRanking <= 4)
    options = [
      { type: 'bestPos', n: 3, text: 'Un coche en el podio', bonus: 3 },
      { type: 'bothPos', n: 8, text: 'Ambos coches en el top 8', bonus: 2.5 },
      { type: 'points', n: 15, text: 'Sumar al menos 15 puntos', bonus: 2.5 },
    ];
  else if (carRanking <= 6)
    options = [
      { type: 'bothPos', n: 10, text: 'Ambos coches en los puntos', bonus: 2.5 },
      { type: 'bestPos', n: 6, text: 'Un coche en el top 6', bonus: 2.5 },
      { type: 'points', n: 6, text: 'Sumar al menos 6 puntos', bonus: 2 },
    ];
  else {
    // equipos de abajo: ganar al equipo que tiene justo por delante en el ranking de coches
    const ranking = rankOrder();
    const rival = ranking[carRanking - 1];
    options = [
      { type: 'bestPos', n: 10, text: 'Puntuar con al menos un coche', bonus: 2 },
      {
        type: 'beatTeam',
        rival,
        text: 'Ambos coches por delante de ' + game.teams[rival].name,
        bonus: 1.5,
      },
      { type: 'bothPos', n: 14, text: 'Ambos coches en el top 14', bonus: 1.5 },
    ];
  }
  return pick(options);
}

// ¿se ha cumplido el objetivo con estos resultados? (pos null = abandono, cuenta como el último)
export function checkObjective(objective, results) {
  const myPositions = results
    .filter(entry => entry.ti === game.player)
    .map(entry => entry.pos || 99);
  if (objective.type === 'bestPos') return Math.min(...myPositions) <= objective.n;
  if (objective.type === 'bothPos') return Math.max(...myPositions) <= objective.n;
  if (objective.type === 'points')
    return (
      results
        .filter(entry => entry.ti === game.player)
        .reduce((sum, entry) => sum + entry.pts, 0) >= objective.n
    );
  if (objective.type === 'beatTeam') {
    const rivalPositions = results
      .filter(entry => entry.ti === objective.rival)
      .map(entry => entry.pos || 99);
    return Math.max(...myPositions) < Math.min(...rivalPositions);
  }
  return false;
}

/* ---------- desarrollo ---------- */
// coste (M€) de una evolución ('evo') o de un paquete grande; sube cuanto mejor es ya esa área
export function projectCost(area, kind) {
  const currentLevel = playerTeam()[area];
  const difficulty = 1 + Math.max(0, currentLevel - 70) / 35;
  return Math.round((kind === 'evo' ? 3.4 : 8.6) * difficulty * 10) / 10;
}

// encarga una mejora: la evolución llega en la próxima carrera; el paquete grande, dos carreras después
export function startProject(area, kind) {
  if (game.projects.some(project => project.area === area)) return;
  const cost = projectCost(area, kind);
  if (game.money < cost) return;
  let gain;
  if (kind === 'evo') gain = area === 'rel' ? rand(2, 5) : rand(1, 3);
  else if (rnd() < 0.15)
    gain = rand(0, 1); // el paquete grande puede salir mal (15 %)
  else gain = area === 'rel' ? rand(5, 10) : rand(3, 7);
  game.money -= cost;
  game.projects.push({
    area,
    kind,
    gain,
    ready: kind === 'evo' ? game.round : game.round + 2,
    cost,
  });
  save();
  render();
}

// entrenar a los mecánicos: una vez por carrera, hasta 97
export function trainCrew() {
  if (game.money < 1.5 || game.crewTrainedRound === game.round || playerTeam().crew >= 97) return;
  game.money -= 1.5;
  playerTeam().crew = Math.min(97, playerTeam().crew + 3);
  game.crewTrainedRound = game.round;
  save();
  render();
}

/* ---------- fin de semana ---------- */

// lluvia al azar del fin de semana (si no se usa el tiempo real): null, o el plan de lluvia
function randomRainPlan(circuit) {
  if (!(rnd() < circuit.rain)) return null;
  if (rnd() < 0.4) {
    // 40 %: ya llueve en la salida
    const rain = {
      start: 0,
      dur: Math.round(randInt(4, Math.min(16, circuit.short - 8)) * (circuit.lifeMul || 1)),
      peak: rand(0.35, 1),
      warn: -1,
    };
    rain.wet0 = clamp(rain.peak * rand(0.85, 1.05), 0.3, 1);
    return rain;
  }
  // 60 %: empieza a llover durante la carrera, con aviso del radar 2–4 vueltas antes
  const start = randInt(5, Math.max(6, circuit.laps - 10));
  const rain = {
    start,
    dur: Math.round(randInt(5, 18) * (circuit.lifeMul || 1)),
    peak: rand(0.3, 1),
  };
  rain.warn = Math.max(1, start - randInt(2, 4));
  return rain;
}

// previsión que se muestra al jugador: probabilidad y ventana de vueltas, con algo de error
function weatherForecast(rain, circuit) {
  let chance;
  if (!rain) chance = randInt(0, Math.round(circuit.rain * 55));
  else if (rain.start === 0) chance = 100;
  else chance = randInt(50, 90);
  const forecast = { pct: chance, wetStart: !!(rain && rain.start === 0) };
  if (rain) {
    forecast.from = Math.max(1, rain.start + randInt(-3, 2));
    forecast.to = Math.min(circuit.laps, rain.start + rain.dur + randInt(-3, 3));
  } else if (chance > 15) {
    // sin lluvia real, una previsión con más del 15 % da igualmente una ventana (que no se cumplirá)
    forecast.from = randInt(5, circuit.laps - 10);
    forecast.to = forecast.from + randInt(4, 12);
  }
  if (rain && rain.more && rain.more.length) {
    const lastShower = rain.more[rain.more.length - 1];
    forecast.to = Math.min(circuit.laps, lastShower.start + lastShower.dur + randInt(-3, 3));
  }
  if (forecast.from) forecast.to = Math.max(forecast.from, forecast.to);
  return forecast;
}

// empieza el fin de semana de la ronda actual: llegan las mejoras, se decide el tiempo y se va a libres
export function startWeekend() {
  const circuit = CIRCUITS[game.round];
  const arrived = [];
  game.projects = game.projects.filter(project => {
    if (project.ready <= game.round) {
      const myTeam = playerTeam();
      myTeam[project.area] = Math.min(99, myTeam[project.area] + project.gain);
      arrived.push({ area: project.area, gain: project.gain, kind: project.kind });
      return false;
    }
    return true;
  });
  // error de reglaje de cada equipo de la IA (0–2 puntos; los de cabeza, 0–1)
  const aiSetupError = game.teams.map((team, teamIndex) =>
    teamIndex === game.player ? 0 : randInt(0, carRank(teamIndex) < 3 ? 1 : 2)
  );
  const realWeather = realWeatherFor(circuit);
  const rain = realWeather ? realRainPlan(realWeather, circuit) : randomRainPlan(circuit);
  const forecast = weatherForecast(rain, circuit);
  circuit._stopDelta = null;
  // se guarda en la partida con estos nombres
  const idealSetup = clamp(circuit.setup + randInt(-1, 1), 1, 10);
  game.weekend = {
    ci: game.round,
    realWx: !!realWeather,
    trackC: realWeather && realWeather.track != null ? realWeather.track : null,
    ideal: idealSetup,
    setup: 5,
    runs: [],
    arrived,
    aiErr: aiSetupError,
    rain,
    fc: forecast,
    // error de la estimación de vida de cada compuesto (vueltas); se reduce con cada tanda de libres
    noise: { S: rand(-4, 4), M: rand(-5, 5), H: rand(-6, 6) },
    risk: ['normal', 'normal'],
    quali: null,
    strats: null,
    choice: [0, 0],
  };
  game.phase = 'practice';
  save();
  render();
  window.scrollTo(0, 0);
}

// ---------- tiempo real de ese día ----------
export function realWeatherFor(circuit) {
  const isOn = game.realWeather || (game.cal && game.cal.type === 'single' && game.cal.year);
  return isOn && circuit && circuit.wxKey && REAL_WX[circuit.wxKey] ? REAL_WX[circuit.wxKey] : null;
}

// convierte los datos reales al mismo objeto «rain» que usa el tiempo al azar (vueltas = fracción × vueltas de esta carrera)
export function realRainPlan(realWeather, circuit) {
  const totalLaps = circuit.laps;
  const showers = (realWeather.seg || []).map(([from, to, peak]) => ({
    start: from <= 0.02 ? 0 : Math.max(1, Math.round(from * totalLaps)),
    dur: Math.max(1, Math.round((to - from) * totalLaps)),
    peak,
  }));
  if (!realWeather.w0 && !showers.length) return null;
  let rain;
  if (realWeather.w0) {
    // sale en mojado: el primer chubasco (si empieza en la salida) marca cuánto dura y cuánto llueve
    const first = showers.length && showers[0].start === 0 ? showers.shift() : null;
    rain = {
      start: 0,
      dur: first ? first.dur : 0,
      peak: first ? first.peak : realWeather.w0,
      warn: -1,
      wet0: realWeather.w0,
    };
  } else {
    rain = showers.shift();
    rain.start = Math.max(1, rain.start);
    rain.warn = Math.max(1, rain.start - randInt(2, 4));
  }
  showers.forEach(shower => {
    shower.warn = Math.max(1, shower.start - randInt(2, 4));
  });
  if (showers.length) rain.more = showers;
  rain.real = true;
  return rain;
}

// resumen del tiempo real: «sale en mojado (50 %), lluvia de la V12 a la V20 (máx. 45 %)»
export function realWeatherText(realWeather, totalLaps) {
  if (!realWeather.w0 && !(realWeather.seg || []).length) return 'carrera seca';
  const parts = [];
  if (realWeather.w0) parts.push('sale en mojado (' + Math.round(realWeather.w0 * 100) + ' %)');
  (realWeather.seg || []).forEach(([from, to, peak]) =>
    parts.push(
      'lluvia de la V' +
        Math.max(1, Math.round(from * totalLaps)) +
        ' a la V' +
        Math.round(to * totalLaps) +
        ' (máx. ' +
        Math.round(peak * 100) +
        ' %)'
    )
  );
  return parts.join(', ');
}

// temperatura de la pista: más caliente = algo más de desgaste en los slicks (solo con dato real)
export function trackTempWearFactor(trackTempC) {
  return trackTempC == null ? 1 : clamp(1 + (trackTempC - 35) * 0.005, 0.9, 1.15);
}

// vida estimada (vueltas) de un compuesto para tus pilotos; con cada tanda de libres se afina
export function tyreLifeEstimate(tyreKey) {
  const weekend = game.weekend;
  const circuit = CIRCUITS[weekend.ci];
  const myDrivers = teamDrivers(game.player).map(driverIndex => game.drivers[driverIndex]);
  const tyreSkill = (myDrivers[0].tyre + myDrivers[1].tyre) / 2;
  // parte del error que queda tras 0, 1, 2 o 3 tandas
  const remainingError = [1, 0.55, 0.3, 0.12][Math.min(3, weekend.runs.length)];
  return Math.max(
    4,
    tyreLifeAt(tyreKey, circuit, tyreSkill) + weekend.noise[tyreKey] * remainingError
  );
}

// cada piloto tiene su estilo: prefiere más (+) o menos (−) carga que el ideal del circuito
export function driverSetupPreference(driver) {
  if (driver.pref == null) driver.pref = pick([-2, -1, -1, 0, 0, 0, 1, 1, 2]);
  return driver.pref;
}

// prepara la carga elegida (setupD) y la ideal (idealD) de cada uno de tus pilotos
export function ensureWeekendSetup(weekend) {
  if (!weekend.setupD) weekend.setupD = [weekend.setup || 5, weekend.setup || 5];
  if (!weekend.idealD)
    weekend.idealD = teamDrivers(game.player).map(driverIndex =>
      clamp(weekend.ideal + driverSetupPreference(game.drivers[driverIndex]), 1, 10)
    );
  return weekend;
}

// puntos de carga que separan el reglaje de tu piloto (0 o 1) de su ideal
export function setupDistance(driverSlot) {
  const weekend = ensureWeekendSetup(game.weekend);
  return Math.abs(weekend.setupD[driverSlot] - weekend.idealD[driverSlot]);
}

// lo que dice el piloto tras una tanda; los poco constantes a veces se equivocan en un punto
export function driverFeedback(setupDiff, driver) {
  let perceived = setupDiff;
  if (driver.cons < 86 && rnd() < 0.15) perceived += pick([-1, 1]);
  const distance = Math.abs(perceived);
  if (distance === 0) return 'El coche está clavado. Yo no tocaría nada.';
  if (perceived > 0) {
    if (distance === 1) return 'Casi perfecto, aunque me vendría bien un punto más de carga.';
    if (distance <= 3) return 'Falta carga: el coche desliza en las curvas lentas.';
    return 'Falta muchísima carga, no puedo atacar ninguna curva.';
  }
  if (distance === 1) return 'Muy cerca. Quizá un punto menos de carga para ganar en recta.';
  if (distance <= 3) return 'Sobra carga: perdemos mucho en las rectas.';
  return 'Llevamos un ala de paracaídas. Nos pasan en recta como si nada.';
}

// una tanda de libres (máximo 3): tiempo de cada piloto con su reglaje y lo que comenta
export function practiceRun() {
  const weekend = game.weekend;
  if (weekend.runs.length >= 3) return;
  const circuit = CIRCUITS[weekend.ci];
  const myTeam = playerTeam();
  ensureWeekendSetup(weekend);
  const myDrivers = teamDrivers(game.player).map(driverIndex => game.drivers[driverIndex]);
  const times = myDrivers.map(
    (driver, slot) =>
      circuit.base +
      0.8 +
      (95 - carPerformance(myTeam, circuit)) * 0.065 +
      (95 - driver.pace) * 0.035 +
      setupDistance(slot) * 0.09 +
      gauss() * 0.12
  );
  const feedback = myDrivers.map((driver, slot) =>
    driverFeedback(weekend.idealD[slot] - weekend.setupD[slot], driver)
  );
  weekend.runs.push({ setups: weekend.setupD.slice(), times, fb: feedback });
  save();
  render();
}

// vuelta de clasificación de un piloto con el riesgo elegido (segura, normal o al límite)
export function qualiLapTime(driverIndex, teamIndex, riskKey) {
  const weekend = game.weekend;
  const circuit = CIRCUITS[weekend.ci];
  const team = game.teams[teamIndex];
  const driver = game.drivers[driverIndex];
  const risk = RISKS[riskKey];
  const setupPenalty =
    teamIndex === game.player
      ? setupDistance(driverIndex % 2) * 0.09
      : weekend.aiErr[teamIndex] * 0.07;
  // con poco combustible (−1,6 s) y blandos
  let time =
    circuit.base -
    1.6 +
    (95 - carPerformance(team, circuit)) * 0.065 +
    (95 - driver.pace) * 0.035 -
    (driver.morale - 70) * 0.004 +
    setupPenalty +
    TYRES.S.pace +
    gauss() * (0.08 + (100 - driver.cons) * 0.004) +
    risk.mean;
  let isError = false;
  if (rnd() < risk.err) {
    time += rand(0.5, 2.2);
    isError = true;
  }
  // se guarda en la partida (weekend.quali) con estos nombres
  return { di: driverIndex, ti: teamIndex, t: time, err: isError };
}

// clasificación: todos los pilotos, ordenados por tiempo
export function runQuali() {
  const weekend = game.weekend;
  const results = [];
  game.drivers.forEach((driver, driverIndex) => {
    const teamIndex = Math.floor(driverIndex / 2);
    const riskKey = teamIndex === game.player ? weekend.risk[driverIndex % 2] : 'normal';
    results.push(qualiLapTime(driverIndex, teamIndex, riskKey));
  });
  results.sort((a, b) => a.t - b.t);
  weekend.quali = results;
  save();
  render();
}
