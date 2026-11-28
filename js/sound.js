import { clamp } from './util.js';
import { PREFS } from './calendar.js';
/* ---------- sonido (Web Audio, sin archivos) ---------- */
export const SND = { ctx: null, master: null, noise: null, lastPass: 0 };
// tres interruptores independientes: 'imp' (notificaciones importantes), 'track' (coches en meta) y 'radio' (avisos normales de radio)
export const SND_CH = ['imp', 'track', 'radio'],
  SND_KEY = { imp: 'sndImp', track: 'sndTrack', radio: 'sndRadio' };

export function isSoundOn(ch) {
  return PREFS[SND_KEY[ch]] !== false;
}
export function isAnySoundOn() {
  return SND_CH.some(isSoundOn);
}
export function sndInit() {
  if (SND.ctx) {
    if (SND.ctx.state === 'suspended') SND.ctx.resume().catch(() => {});
    return SND.ctx;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try {
    SND.ctx = new AC();
  } catch (e) {
    return null;
  }
  SND.master = SND.ctx.createGain();
  SND.master.gain.value = 0.5;
  SND.master.connect(SND.ctx.destination);
  const len = SND.ctx.sampleRate,
    b = SND.ctx.createBuffer(1, len, len),
    d = b.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  SND.noise = b;
  return SND.ctx;
}
export function sndReady(ch) {
  if (!isSoundOn(ch)) return null;
  const c = SND.ctx;
  if (!c || c.state !== 'running') return null;
  return c;
}
export function sndOut(c, pan) {
  if (!c.createStereoPanner || pan == null) return SND.master;
  const p = c.createStereoPanner();
  p.pan.value = pan;
  p.connect(SND.master);
  return p;
}
// «fiuu» de un coche que cruza la meta: soplido filtrado + tono que cae (efecto Doppler) y se mueve de izquierda a derecha
export function sndPass(player) {
  const c = sndReady('track');
  if (!c) return;
  const now = c.currentTime;
  if (now - SND.lastPass < (player ? 0.05 : 0.12)) return;
  SND.lastPass = now;
  const dur = 0.7,
    v = player ? 0.55 : 0.28,
    up = 1 + (Math.random() - 0.5) * 0.12;
  const out = c.createStereoPanner ? c.createStereoPanner() : null;
  if (out) {
    out.pan.setValueAtTime(-0.7, now);
    out.pan.linearRampToValueAtTime(0.7, now + dur);
    out.connect(SND.master);
  }
  const dst = out || SND.master;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.exponentialRampToValueAtTime(v, now + dur * 0.3);
  g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  g.connect(dst);
  const n = c.createBufferSource();
  n.buffer = SND.noise;
  const bp = c.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 3;
  bp.frequency.setValueAtTime(3200 * up, now);
  bp.frequency.exponentialRampToValueAtTime(700 * up, now + dur);
  n.connect(bp);
  bp.connect(g);
  n.start(now, Math.random() * 0.5);
  n.stop(now + dur);
  const o = c.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(820 * up, now);
  o.frequency.exponentialRampToValueAtTime(300 * up, now + dur);
  const og = c.createGain();
  og.gain.value = 0.12;
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 1800;
  o.connect(lp);
  lp.connect(og);
  og.connect(g);
  o.start(now);
  o.stop(now + dur);
}
export function sndTone(c, dst, f, t0, d, v, type) {
  const o = c.createOscillator(),
    g = c.createGain();
  o.type = type || 'sine';
  o.frequency.value = f;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(v, t0 + 0.012);
  g.gain.setValueAtTime(v, t0 + d * 0.6);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
  o.connect(g);
  g.connect(dst);
  o.start(t0);
  o.stop(t0 + d + 0.02);
}
export function sndStatic(c, dst, t0, d, v) {
  const n = c.createBufferSource();
  n.buffer = SND.noise;
  const hp = c.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 2500;
  const g = c.createGain();
  g.gain.setValueAtTime(v, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
  n.connect(hp);
  hp.connect(g);
  g.connect(dst);
  n.start(t0, Math.random() * 0.5);
  n.stop(t0 + d);
}
// aviso de radio: 'leve' = chasquido + un pitido; 'importante' = chasquido + dos pitidos (el segundo más agudo)
export function sndRadio(important) {
  const c = sndReady(important ? 'imp' : 'radio');
  if (!c) return;
  if (!important) {
    if (c.currentTime - (SND.lastRadio || 0) < 0.3) return;
    SND.lastRadio = c.currentTime;
  }
  const t = c.currentTime + 0.01,
    dst = sndOut(c, 0);
  sndStatic(c, dst, t, 0.06, 0.12);
  sndTone(c, dst, 1320, t + 0.06, 0.07, 0.16);
  if (important) sndTone(c, dst, 1760, t + 0.15, 0.09, 0.14);
}
// retraso de la salida de audio del dispositivo (en móviles y con Bluetooth puede pasar de 0,1 s): los sonidos se adelantan esa cantidad para ir a la vez que la imagen
export function soundLatency() {
  const c = SND.ctx;
  if (!c) return 0;
  return clamp((c.outputLatency || 0) + (c.baseLatency || 0), 0, 0.5);
}
// pitido del semáforo de salida: uno igual por cada luz que se apaga (canal «sonido ambiente»)
export function sndLight() {
  const c = sndReady('track');
  if (!c) return;
  sndTone(c, sndOut(c, 0), 880, c.currentTime + 0.01, 0.13, 0.2, 'triangle');
}
['pointerdown', 'keydown'].forEach(ev =>
  document.addEventListener(
    ev,
    () => {
      if (isAnySoundOn()) sndInit();
    },
    true
  )
);
