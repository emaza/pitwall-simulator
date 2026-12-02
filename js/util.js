export const app = document.getElementById('app');
export const root = document.documentElement;
// clave de la partida guardada en el almacenamiento del navegador
export const SAVE_KEY = 'muro-de-boxes-v1';

/* ---------- utilidades ---------- */

// Azar del juego: una sola fuente, sustituible para pruebas con resultados reproducibles (setRandom).
// Los sonidos usan Math.random aparte, así no cambian los resultados.
export let RNG = Math.random;
export function setRandom(randomFn) {
  RNG = randomFn || Math.random;
}
export const rnd = () => RNG(); // número al azar entre 0 y 1
export const rand = (min, max) => min + rnd() * (max - min); // decimal entre min y max
export const randInt = (min, max) => Math.floor(min + rnd() * (max - min + 1)); // entero, ambos incluidos
export const pick = options => options[Math.floor(rnd() * options.length)];
export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
// número al azar con distribución normal (media 0, desviación 1), por el método de Box-Muller
export const gauss = () => {
  let u = 0;
  let v = 0;
  while (!u) u = rnd();
  while (!v) v = rnd();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
};

// texto seguro para meter en HTML
export const escapeHtml = text =>
  String(text).replace(
    /[&<>"]/g,
    char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]
  );
// número con coma decimal: 1,5
export const formatNumber = (value, decimals = 1) => value.toFixed(decimals).replace('.', ',');
// dinero en millones: 62,0 M€ / −2,2 M€
export const formatMoney = millions =>
  (millions < 0 ? '−' : '') + formatNumber(Math.abs(millions), 1) + ' M€';
// tiempo de vuelta: 1:32,456
export const formatLapTime = seconds => {
  if (!isFinite(seconds)) return '—';
  const minutes = Math.floor(seconds / 60);
  return minutes + ':' + (seconds - minutes * 60).toFixed(3).padStart(6, '0').replace('.', ',');
};
// primer elemento de la página que cumple el selector CSS
export const $ = selector => document.querySelector(selector);

// Azar con semilla (mulberry32): la misma semilla da siempre la misma secuencia.
// Cada carrera se juega con una semilla propia para poder repetirla o retomarla igual.
export function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// semilla nueva al azar (con Math.random, para no gastar el azar del juego)
export const newSeed = () => Math.floor(Math.random() * 4294967296);
