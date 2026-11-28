import { $, clamp, escapeHtml, formatLapTime, formatNumber } from './util.js';
import { MODES, TYRES, TYRE_KEYS, race } from './state.js';
import { wearRate } from './physics.js';
import {
  SPEEDS,
  classification,
  displayedLap,
  isSafetyCarVisible,
  pendingPit,
  runningCars,
} from './race.js';
import { carState } from './tracks.js';
import { tyreBadge } from './views.js';
/* ---------- interfaz de carrera: torre, tarjetas de tus pilotos, controles y registro ---------- */
export function viewRace() {
  return `<section class="race"><div class="rtitle"><div class="eyebrow">${escapeHtml(race.circuit.place)} · ${race.totalLaps} vueltas</div><h2>${escapeHtml(race.circuit.name)}</h2></div>
   <div class="rhead" id="rhead">
     <div class="lapc"><span>Vuelta</span><b id="lapn">0/${race.totalLaps}</b></div>
     <div class="chips"><span class="chip" id="wx">Seco</span><span class="chip sc" id="scchip" hidden>Safety Car</span><span class="chip flag" id="flag" hidden>Bandera a cuadros</span></div>
     <div class="ctl"><button class="btn sm" data-act="sheet" title="Campeonato y datos">Campeonato</button><button class="btn playbtn primary" id="playbtn" data-act="pause" title="Barra espaciadora" aria-keyshortcuts="Space">▶ Salida</button>
       <div class="seg speeds" role="group" aria-label="Velocidad" title="Teclas + y − para cambiar la velocidad">${SPEEDS.map(v => `<button class="btn sm ${v === race.speed ? 'on' : ''}" data-act="speed" data-v="${v}">${v}×</button>`).join('')}</div></div>
   </div>
   <div class="race-grid">
    <div class="panel tower-wrap" style="padding:8px"><div class="scroll"><table class="tower" id="tower"></table></div><p class="muted" style="font-size:12px;padding:8px 4px 2px">Última vuelta: <span style="color:#c084ff;font-weight:700">morado</span> = vuelta rápida de la carrera, <span class="good">verde</span> = mejor vuelta del piloto. El aro de color del neumático es la vida que le queda.</p></div>
    <div class="race-main" style="min-width:0">
      <div class="panel track-panel"><canvas id="rc"></canvas><div id="overlay"></div></div>
      <div class="ctrls" id="ctrls"></div>
      <div class="panel radio-panel"><div class="panel-head"><h3>Radio del equipo</h3><label class="chk"><input type="checkbox" id="autop" ${race && race.autoPause ? 'checked' : ''}> Pausar en momentos clave</label></div><ol class="log" id="log"></ol></div>
      <div class="panel dlog-panel"><div class="panel-head"><h3>Registro de decisiones</h3><button class="btn sm" data-act="dcopy">Copiar registro</button></div>
        <p class="muted" style="font-size:12.5px;margin-bottom:10px">Cada decisión de la simulación con sus números: por qué para cada coche, qué neumático elige, undercuts y overcuts, cada intento de adelantamiento con su probabilidad y el dado, incidentes, clima y Safety Car. Se calcula cuando el líder empieza cada vuelta, así que puede ir un poco por delante de lo que ves en pista.</p>
        <div class="row" style="margin-bottom:10px" id="dfil"></div>
        <textarea id="dcopybox" class="dcopy" hidden readonly aria-label="Registro para copiar"></textarea>
        <div class="dlog" id="dlog"></div></div>
    </div>
   </div></section>`;
}
export function wetLabel(w) {
  if (w < 0.08) return 'Seco';
  if (w < 0.22) return 'Húmedo';
  if (w < 0.45) return 'Mojado';
  if (w < 0.72) return 'Lluvia';
  return 'Lluvia intensa';
}
export function liveOrder() {
  if (race.done)
    return classification().map(car => ({
      car,
      st: { finished: !car.dnf, parked: car.dnf },
      prog: 0,
    }));
  const arr = race.cars.map(car => {
    const st = carState(car, race.clock);
    return { car, st, prog: st.prog };
  });
  arr.sort((a, b) => b.prog - a.prog);
  return arr;
}
export function lastCompletedLap(car) {
  return Math.min(car.cur - 1, race.totalLaps);
}
export function formatGap(x, lead, ahead) {
  if (race.done) {
    const avg = lead.car.total / race.totalLaps,
      g = x.car.total - lead.car.total;
    if (g > avg) return '+' + Math.floor(g / avg) + ' V';
    return '+' + formatNumber(x.car.total - ahead.car.total, 1);
  }
  const d = lead.prog - x.prog;
  if (d >= 1) return '+' + Math.floor(d) + ' V';
  if (!race.started) return '';
  const k = lastCompletedLap(x.car);
  if (k < 1)
    return (
      '+' +
      formatNumber(
        Math.max(
          0.1,
          (ahead.prog - x.prog) *
            (x.car.rec[1] && x.car.rec[1].e != null
              ? x.car.rec[1].e - x.car.rec[1].s
              : race.circuit.base)
        ),
        1
      )
    ); // 1.ª vuelta: estimación por posición en pista
  const a = ahead.car.rec[k],
    m = x.car.rec[k];
  const est = Math.max(0.1, (ahead.prog - x.prog) * race.circuit.base);
  if (!a || a.e == null || !m || m.e == null || m.e - a.e <= 0.05 || ahead.st.lane || x.st.lane)
    return '+' + formatNumber(est, 1);
  return '+' + formatNumber(m.e - a.e, 1);
}
export function visibleTyre(car, st) {
  const r = car.rec[car.cur];
  if (!race.started || !r || car.cur > race.totalLaps || (st && (st.parked || st.finished)))
    return { k: car.tyre, age: car.age, wear: car.wear };
  if (r.pit && st && st.lane && st.boxDone) return { k: r.pit.newTyre, age: 0, wear: 0 };
  // desgaste en directo: se interpola entre el inicio y el final de la vuelta en curso
  let w = r.wear;
  if (!r.pit && r.e != null && r.e > r.s) {
    const nx = car.rec[car.cur + 1];
    const end = nx && nx.wear != null ? nx.wear : car.cur === race.lap ? car.wear : r.wear;
    w = r.wear + (end - r.wear) * clamp((race.clock - r.s) / (r.e - r.s), 0, 1);
  }
  return { k: r.tyre, age: r.age, wear: w };
}
export function updateRaceHeader() {
  const lapn = $('#lapn');
  if (!lapn) return;
  lapn.textContent = `${displayedLap()}/${race.totalLaps}`;
  const wx = $('#wx');
  wx.textContent =
    wetLabel(race.wet) + (race.wet >= 0.08 ? ' · ' + Math.round(race.wet * 100) + ' %' : '');
  wx.classList.toggle('wet', race.wet >= 0.08);
  const scc = $('#scchip');
  scc.hidden = !isSafetyCarVisible() || race.finished;
  const scEnd = race.clock >= race.scWin.inLap;
  scc.classList.toggle('ending', scEnd);
  scc.textContent = scEnd ? 'SC in this lap' : 'Safety Car';
  $('#flag').hidden = !race.finished;
  const pb = $('#playbtn');
  pb.textContent = !race.started
    ? '▶ Salida'
    : race.finished
      ? 'Ver resultados'
      : race.paused
        ? '▶ Seguir'
        : '❚❚ Pausa';
  pb.classList.toggle('primary', !race.started || race.paused || race.finished);
  document
    .querySelectorAll('[data-act=speed]')
    .forEach(b => b.classList.toggle('on', +b.dataset.v === race.speed));
}
// mejor vuelta visible de cada coche (sin vueltas de parada ni de salida de boxes) y la mejor de todas
export function lapBests() {
  const bests = new Map();
  let bestAll = Infinity;
  if (race.started)
    race.cars.forEach(c => {
      let b = Infinity;
      const K = lastCompletedLap(c);
      for (let x = 2; x <= K; x++) {
        const q = c.rec[x];
        if (!q || q.e == null || q.pit || (c.rec[x - 1] && c.rec[x - 1].pit)) continue;
        b = Math.min(b, q.e - q.s);
      }
      if (b < Infinity) {
        bests.set(c, b);
        bestAll = Math.min(bestAll, b);
      }
    });
  return { bests, bestAll };
}
// última vuelta completada y su color: 'fl' morado (la más rápida), 'pb' verde (mejor personal), '' gris
export function lastLapInfo(car, lb) {
  const k = race.started ? lastCompletedLap(car) : 0,
    lr = k >= 1 ? car.rec[k] : null,
    lt = lr && lr.e != null ? lr.e - lr.s : null;
  const cls =
    lt == null || lr.pit
      ? ''
      : Math.abs(lt - lb.bestAll) < 1e-6
        ? 'fl'
        : Math.abs(lt - (lb.bests.get(car) || 0)) < 1e-6
          ? 'pb'
          : '';
  return { lt, cls };
}
export function renderTower(live) {
  const lead = live[0];
  const lb = lapBests();
  $('#tower').innerHTML = `<tbody>${live
    .map((x, i) => {
      const car = x.car,
        st = x.st || {};
      const out = car.dnf && (race.done || st.parked);
      let gap;
      if (out) gap = '<span class="muted">OUT</span>';
      else if (!race.started) gap = '';
      else if (i === 0) gap = race.finished ? '<span class="good">Meta</span>' : 'Líder';
      else gap = formatGap(x, lead, live[i - 1]);
      if (st.lane && !out) gap = '<span class="pit">BOX</span>';
      const vt = visibleTyre(car, st);
      const { lt, cls: ltc } = lastLapInfo(car, lb);
      const d0 = car.grid - i;
      const mv =
        race.started && !out
          ? d0 > 0
            ? `<span class="up">▲${d0}</span>`
            : d0 < 0
              ? `<span class="dn">▼${-d0}</span>`
              : ''
          : '';
      return `<tr class="${car.player ? 'me' : ''} ${out ? 'dnf' : ''}"><td class="p">${i + 1}</td><td class="sw" style="--tc:${car.team.color}"></td><td class="cd">${car.driver.code}</td><td class="st">${mv}</td><td class="gp">${gap}</td><td class="lt ${ltc}">${lt == null || out ? '' : formatLapTime(lt)}</td><td>${tyreBadge(vt.k, false, 1 - vt.wear)}</td><td class="ag">${vt.age}</td></tr>`;
    })
    .join('')}</tbody>`;
}
export function controlsKey(live) {
  return (
    race.pc
      .map(car => {
        const i = live.findIndex(x => x.car === car);
        const st = (live[i] && live[i].st) || {};
        const r = car.rec[car.cur];
        return [
          i,
          car.cur,
          car.dnf && (st.parked || race.done),
          car.req,
          car.mode,
          JSON.stringify(car.plan),
          st.lane ? 1 : 0,
          st.boxDone ? 1 : 0,
          st.stopped ? 1 : 0,
          r && r.pit ? 1 : 0,
          JSON.stringify(race.started && !car.dnf ? pendingPit(car, st) : null),
        ].join(',');
      })
      .join('|') +
    '|' +
    race.finished +
    '|' +
    race.started +
    '|' +
    race.done +
    '|' +
    (() => {
      const lb = lapBests();
      return race.pc.map(c => lastLapInfo(c, lb).cls).join(',');
    })()
  );
}
export function renderCtrls(live) {
  let h = race.pc.map((car, k) => driverCard(car, k, live)).join('');
  const [a, b] = race.pc;
  const ia = live.findIndex(x => x.car === a),
    ib = live.findIndex(x => x.car === b);
  if (!a.dnf && !b.dnf && Math.abs(ia - ib) === 1 && race.started && !race.finished) {
    const ah = ia < ib ? a : b,
      bh = ah === a ? b : a;
    h += `<div class="panel row" style="grid-column:1/-1;justify-content:space-between"><span><span class="lbl">Orden de equipo</span><br><span style="font-size:14px">${ah.driver.code} va justo delante de ${bh.driver.code}.</span></span><button class="btn" data-act="swap">${ah.driver.code}, deja pasar a ${bh.driver.code}</button></div>`;
  }
  $('#ctrls').innerHTML = h;
}
export function renderOverlay() {
  let ov = '';
  if (!race.started)
    ov = `<div class="overlay"><div class="box"><div class="lights" aria-hidden="true"><i class="lit"></i><i class="lit"></i><i class="lit"></i><i class="lit"></i><i class="lit"></i></div><h2>Coches en parrilla</h2><p class="muted">A velocidad 1× cada vuelta dura lo mismo que en la realidad. Usa 4×, 16× o 60× para acelerar.</p><button class="btn primary big" data-act="go">Salida</button></div></div>`;
  else if (race.done) {
    const top = runningCars().slice(0, 3);
    ov = `<div class="overlay"><div class="box"><div class="eyebrow">Bandera a cuadros</div><div class="podium">${top.map((car, i) => `<div style="--tc:${car.team.color}"><span class="lbl">P${i + 1}</span><b>${car.driver.code}</b><span class="muted" style="font-size:12px">${car.team.short}</span></div>`).join('')}</div><button class="btn primary big" data-act="results">Ver resultados</button></div></div>`;
  }
  $('#overlay').innerHTML = ov;
}
export function refreshUI() {
  if (!race || !$('#rhead')) return;
  const live = liveOrder();
  updateRaceHeader();
  renderTower(live);
  const key = controlsKey(live);
  if (key !== race.ctrlKey) {
    race.ctrlKey = key;
    renderCtrls(live);
  }
  if (race.dlogDirty) {
    race.dlogDirty = false;
    renderDecisionLog();
  }
  if (race.logDirty) {
    race.logDirty = false;
    $('#log').innerHTML = race.log
      .map(
        l =>
          `<li class="${l.kind}"><span class="lv">V${l.lap}</span><span>${escapeHtml(l.text)}</span></li>`
      )
      .join('');
  }
  const ok = (race.started ? 1 : 0) + '|' + (race.done ? 1 : 0);
  if (ok !== race.ovKey) {
    race.ovKey = ok;
    renderOverlay();
  }
}
export const DECISION_CATEGORIES = {
  pit: 'Paradas',
  strat: 'Estrategia',
  pass: 'Adelantamientos',
  inc: 'Incidentes',
  race: 'Carrera y clima',
};
export function decisionLogRows() {
  const w = race.dwho;
  return race.dlog.filter(
    e => race.dcats[e.cat] && (w === 'all' || (w === 'mine' ? e.me : (e.who || []).includes(+w)))
  );
}
export function renderDecisionLog() {
  const f = $('#dfil'),
    box = $('#dlog');
  if (!f || !box) return;
  f.innerHTML =
    Object.keys(DECISION_CATEGORIES)
      .map(
        k =>
          `<button class="btn sm ${race.dcats[k] ? 'on' : ''}" data-act="dcat" data-v="${k}">${DECISION_CATEGORIES[k]} <span class="mono">${race.dlog.filter(e => e.cat === k).length}</span></button>`
      )
      .join('') +
    `<span class="seg" role="group" aria-label="Filtrar por piloto" style="margin-left:auto">${[['all', 'Todos'], ['mine', 'Mis pilotos'], ...race.pc.map(c => [String(c.di), c.driver.code])].map(([v, l]) => `<button class="btn sm ${String(race.dwho) === v ? 'on' : ''}" data-act="dwho" data-v="${v}">${l}</button>`).join('')}</span>`;
  const rows = decisionLogRows();
  const show = rows.slice(-300).reverse();
  box.innerHTML = show.length
    ? show
        .map(
          e =>
            `<div class="dl ${e.cat}${e.me ? ' me' : ''}"><span class="lv">V${e.n}</span><span class="dc">${DECISION_CATEGORIES[e.cat]}</span><span class="tx">${escapeHtml(e.txt)}</span></div>`
        )
        .join('') +
      (rows.length > 300
        ? `<p class="muted" style="font-size:12px;padding:6px">Se muestran las 300 más recientes de ${rows.length}. «Copiar registro» copia todas.</p>`
        : '')
    : '<p class="muted" style="font-size:13px">Todavía no hay decisiones con estos filtros.</p>';
}
export function updateRaceUI() {
  if (!race) return;
  race.ctrlKey = '';
  race.ovKey = '';
  race.logDirty = true;
  refreshUI();
}
export function driverCard(car, k, live) {
  const d = car.driver;
  const i = live.findIndex(x => x.car === car);
  const x = live[i];
  const st = x.st || {};
  if (car.dnf && (st.parked || race.done))
    return `<div class="panel dcard" style="--tc:${car.team.color}"><div class="dc-top"><span class="pos">—</span><span class="code">${d.code}</span><span class="muted">${escapeHtml(d.name)}</span></div><p class="bad">Retirado en la vuelta ${car.dnfLap}: ${escapeHtml(car.why.toLowerCase())}.</p></div>`;
  const pos = i + 1,
    ah = live[i - 1],
    bh = live[i + 1];
  const gA = ah ? formatGap(x, live[0], ah).replace('+', '') : '',
    gB =
      bh && !(bh.car.dnf && bh.st && bh.st.parked)
        ? formatGap(bh, live[0], x).replace('+', '')
        : '';
  const vt = visibleTyre(car, st);
  const wear = Math.round(vt.wear * 100);
  const wc = wear < 60 ? 'good' : wear < 85 ? 'warn' : 'bad';
  const rate = wearRate({ tyre: vt.k, mode: car.mode, driver: d }) / (race.sc.active ? 0.3 : 1);
  const lapsLeft = Math.max(0, (1 - vt.wear) / rate);
  const curLap = Math.min(car.cur, race.totalLaps),
    untilLap = Math.floor(curLap - 1 + lapsLeft);
  const lifeTxt =
    untilLap >= race.totalLaps
      ? 'llega a meta'
      : untilLap < curLap
        ? 'al límite'
        : 'aguanta hasta la V' + untilLap;
  const lock = race.finished;
  const r = car.rec[car.cur];
  const plan = car.plan
    .map(
      (p, j) => `<div class="stop"><span class="lapv">V${p.lap}</span>→ ${tyreBadge(p.tyre)}
     <button class="btn sm" data-act="plan" data-op="minus" data-car="${k}" data-i="${j}" aria-label="Una vuelta antes" ${lock ? 'disabled' : ''}>−1</button>
     <button class="btn sm" data-act="plan" data-op="plus" data-car="${k}" data-i="${j}" aria-label="Una vuelta después" ${lock ? 'disabled' : ''}>+1</button>
     <button class="btn sm" data-act="plan" data-op="cycle" data-car="${k}" data-i="${j}" ${lock ? 'disabled' : ''}>Compuesto</button>
     <button class="btn sm" data-act="plan" data-op="del" data-car="${k}" data-i="${j}" ${lock ? 'disabled' : ''}>Quitar</button></div>`
    )
    .join('');
  let boxUI = '';
  const pp = race.started && !car.dnf ? pendingPit(car, st) : null;
  if (lock) boxUI = '';
  else if (pp && car.cur <= race.totalLaps && !(st.lane && st.boxDone))
    boxUI = `<div class="boxed"><span>${st.stopped ? 'Parado en el box' : st.lane && pp.lap === car.cur ? 'En el carril de boxes' : pp.lap === car.cur ? 'Entra en boxes esta vuelta' : 'Entra en boxes la próxima vuelta'} · ${TYRES[car.rec[pp.lap].pit.newTyre].name}</span>${pp.locked ? '' : `<button class="btn sm" data-act="unbox" data-car="${k}">Cancelar</button>`}</div>`;
  else if (car.req)
    boxUI = `<div class="boxed"><span>Box en la próxima vuelta · ${TYRES[car.req].name}</span><button class="btn sm" data-act="box" data-car="${k}" data-v="${car.req}">Cancelar</button></div>`;
  else
    boxUI = `<div><div class="lbl" style="margin-bottom:5px">Parar en boxes</div><div class="seg">${TYRE_KEYS.map(t => `<button class="btn sm" data-act="box" data-car="${k}" data-v="${t}" title="${TYRES[t].name}">${tyreBadge(t)}</button>`).join('')}</div></div>`;
  return `<div class="panel dcard" style="--tc:${car.team.color}">
   <div class="dc-top"><span class="pos">P${pos}</span><span class="code">${d.code}</span>${(() => {
     const li = lastLapInfo(car, lapBests());
     return li.lt == null
       ? `<span class="muted" style="font-size:13px">Sale P${car.grid + 1}</span>`
       : `<span class="muted" style="font-size:13px">Última: <span class="lapt ${li.cls}">${formatLapTime(li.lt)}</span></span>`;
   })()}
     <span class="gaps">${ah ? '↑ ' + (gA || '—') : 'Líder'}<br>${bh ? '↓ ' + (gB || '—') : '—'}</span></div>
   <div class="dc-ty">${tyreBadge(vt.k, true, 1 - vt.wear)}<div style="flex:1;display:grid;gap:4px"><div class="row" style="justify-content:space-between;font-size:12.5px"><span>${TYRES[vt.k].name} · ${vt.age} v.</span><span class="mono" title="Estimación con el ritmo elegido">${wear} % · ${lifeTxt}</span></div><div class="meter ${wc}"><i style="width:${clamp(wear, 0, 100)}%"></i></div></div></div>
   <div><div class="lbl" style="margin-bottom:5px">Ritmo</div><div class="seg">${Object.keys(MODES)
     .map(
       m =>
         `<button class="btn sm ${car.mode === m ? 'on' : ''}" data-act="mode" data-car="${k}" data-v="${m}" ${lock ? 'disabled' : ''}>${MODES[m].label}</button>`
     )
     .join('')}</div></div>
   <div><div class="lbl" style="margin-bottom:5px">Paradas planificadas</div><div class="stack" style="gap:6px">${plan || '<span class="muted" style="font-size:13px">Sin paradas previstas.</span>'}
     ${car.plan.length < 3 && !lock ? `<div><button class="btn sm" data-act="plan" data-op="add" data-car="${k}">+ Añadir parada</button></div>` : ''}</div></div>
   ${boxUI}
  </div>`;
}
