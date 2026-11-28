import { clamp } from './util.js';
import { PREFS } from './calendar.js';
/* ---------- sonido (Web Audio, sin archivos) ---------- */
// Todos los sonidos se generan con osciladores y ruido; no hay archivos de audio.
// Usan Math.random y no el azar del juego, para que el sonido no cambie los resultados.

// contexto de audio, volumen general, ruido blanco de 1 s y momento del último «fiuu» y aviso de radio
export const SND = { ctx: null, master: null, noise: null, lastPass: 0 };
// tres interruptores independientes: 'imp' (notificaciones importantes), 'track' (coches en meta) y 'radio' (avisos normales de radio)
export const SND_CH = ['imp', 'track', 'radio'],
  SND_KEY = { imp: 'sndImp', track: 'sndTrack', radio: 'sndRadio' }; // clave en las preferencias

export function isSoundOn(channel) {
  return PREFS[SND_KEY[channel]] !== false;
}
export function isAnySoundOn() {
  return SND_CH.some(isSoundOn);
}

// crea el audio la primera vez (el navegador solo lo permite tras un clic o una tecla)
export function sndInit() {
  if (SND.ctx) {
    if (SND.ctx.state === 'suspended') SND.ctx.resume().catch(() => {});
    return SND.ctx;
  }
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;
  try {
    SND.ctx = new AudioContextClass();
  } catch (e) {
    return null;
  }
  SND.master = SND.ctx.createGain();
  SND.master.gain.value = 0.5;
  SND.master.connect(SND.ctx.destination);
  // 1 s de ruido blanco, que se reutiliza para el soplido de los coches y la estática de la radio
  const length = SND.ctx.sampleRate;
  const buffer = SND.ctx.createBuffer(1, length, length);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) samples[i] = Math.random() * 2 - 1;
  SND.noise = buffer;
  return SND.ctx;
}

// el audio si ese canal está activado y listo; si no, null
export function sndReady(channel) {
  if (!isSoundOn(channel)) return null;
  const audio = SND.ctx;
  if (!audio || audio.state !== 'running') return null;
  return audio;
}

// salida con paneo (−1 izquierda, 1 derecha) hacia el volumen general
export function sndOut(audio, pan) {
  if (!audio.createStereoPanner || pan == null) return SND.master;
  const panner = audio.createStereoPanner();
  panner.pan.value = pan;
  panner.connect(SND.master);
  return panner;
}

// «fiuu» de un coche que cruza la meta: soplido filtrado + tono que cae (efecto Doppler) y se mueve de izquierda a derecha
export function sndPass(isPlayer) {
  const audio = sndReady('track');
  if (!audio) return;
  const now = audio.currentTime;
  // si pasan muchos coches seguidos, no suenan todos (los tuyos, con menos separación)
  if (now - SND.lastPass < (isPlayer ? 0.05 : 0.12)) return;
  SND.lastPass = now;
  const duration = 0.7;
  const volume = isPlayer ? 0.55 : 0.28;
  const pitch = 1 + (Math.random() - 0.5) * 0.12; // cada coche suena un poco distinto (±6 %)
  const panner = audio.createStereoPanner ? audio.createStereoPanner() : null;
  if (panner) {
    panner.pan.setValueAtTime(-0.7, now);
    panner.pan.linearRampToValueAtTime(0.7, now + duration);
    panner.connect(SND.master);
  }
  const destination = panner || SND.master;
  // envolvente: sube hasta el 30 % y se apaga
  const envelope = audio.createGain();
  envelope.gain.setValueAtTime(0.0001, now);
  envelope.gain.exponentialRampToValueAtTime(volume, now + duration * 0.3);
  envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  envelope.connect(destination);
  // soplido: ruido por un filtro que baja de 3200 a 700 Hz
  const noise = audio.createBufferSource();
  noise.buffer = SND.noise;
  const bandpass = audio.createBiquadFilter();
  bandpass.type = 'bandpass';
  bandpass.Q.value = 3;
  bandpass.frequency.setValueAtTime(3200 * pitch, now);
  bandpass.frequency.exponentialRampToValueAtTime(700 * pitch, now + duration);
  noise.connect(bandpass);
  bandpass.connect(envelope);
  noise.start(now, Math.random() * 0.5);
  noise.stop(now + duration);
  // motor: tono de sierra que cae de 820 a 300 Hz, suavizado
  const engine = audio.createOscillator();
  engine.type = 'sawtooth';
  engine.frequency.setValueAtTime(820 * pitch, now);
  engine.frequency.exponentialRampToValueAtTime(300 * pitch, now + duration);
  const engineVolume = audio.createGain();
  engineVolume.gain.value = 0.12;
  const lowpass = audio.createBiquadFilter();
  lowpass.type = 'lowpass';
  lowpass.frequency.value = 1800;
  engine.connect(lowpass);
  lowpass.connect(engineVolume);
  engineVolume.connect(envelope);
  engine.start(now);
  engine.stop(now + duration);
}

// pitido: frecuencia (Hz), inicio, duración (s) y volumen; sube en 12 ms, se mantiene y se apaga
export function sndTone(audio, destination, frequency, startTime, duration, volume, waveType) {
  const oscillator = audio.createOscillator();
  const envelope = audio.createGain();
  oscillator.type = waveType || 'sine';
  oscillator.frequency.value = frequency;
  envelope.gain.setValueAtTime(0.0001, startTime);
  envelope.gain.exponentialRampToValueAtTime(volume, startTime + 0.012);
  envelope.gain.setValueAtTime(volume, startTime + duration * 0.6);
  envelope.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
  oscillator.connect(envelope);
  envelope.connect(destination);
  oscillator.start(startTime);
  oscillator.stop(startTime + duration + 0.02);
}

// chasquido de estática de radio: ruido agudo que se apaga enseguida
export function sndStatic(audio, destination, startTime, duration, volume) {
  const noise = audio.createBufferSource();
  noise.buffer = SND.noise;
  const highpass = audio.createBiquadFilter();
  highpass.type = 'highpass';
  highpass.frequency.value = 2500;
  const envelope = audio.createGain();
  envelope.gain.setValueAtTime(volume, startTime);
  envelope.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
  noise.connect(highpass);
  highpass.connect(envelope);
  envelope.connect(destination);
  noise.start(startTime, Math.random() * 0.5);
  noise.stop(startTime + duration);
}

// aviso de radio: 'leve' = chasquido + un pitido; 'importante' = chasquido + dos pitidos (el segundo más agudo)
export function sndRadio(isImportant) {
  const audio = sndReady(isImportant ? 'imp' : 'radio');
  if (!audio) return;
  // los avisos leves no se amontonan: como mucho uno cada 0,3 s
  if (!isImportant) {
    if (audio.currentTime - (SND.lastRadio || 0) < 0.3) return;
    SND.lastRadio = audio.currentTime;
  }
  const startTime = audio.currentTime + 0.01;
  const destination = sndOut(audio, 0);
  sndStatic(audio, destination, startTime, 0.06, 0.12);
  sndTone(audio, destination, 1320, startTime + 0.06, 0.07, 0.16);
  if (isImportant) sndTone(audio, destination, 1760, startTime + 0.15, 0.09, 0.14);
}

// retraso de la salida de audio del dispositivo (en móviles y con Bluetooth puede pasar de 0,1 s): los sonidos se adelantan esa cantidad para ir a la vez que la imagen
export function soundLatency() {
  const audio = SND.ctx;
  if (!audio) return 0;
  return clamp((audio.outputLatency || 0) + (audio.baseLatency || 0), 0, 0.5);
}

// pitido del semáforo de salida: uno igual por cada luz que se apaga (canal «sonido ambiente»)
export function sndLight() {
  const audio = sndReady('track');
  if (!audio) return;
  sndTone(audio, sndOut(audio, 0), 880, audio.currentTime + 0.01, 0.13, 0.2, 'triangle');
}

// el audio se activa con el primer clic o tecla, si hay algún sonido encendido
['pointerdown', 'keydown'].forEach(eventName =>
  document.addEventListener(
    eventName,
    () => {
      if (isAnySoundOn()) sndInit();
    },
    true
  )
);
