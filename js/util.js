export const app = document.getElementById('app');
export const root = document.documentElement;
export const SAVE_KEY = 'muro-de-boxes-v1';

/* ---------- utilidades ---------- */
// azar del juego: una sola fuente, sustituible para pruebas con resultados reproducibles (setRandom).
// Los sonidos usan Math.random aparte, así no cambian los resultados.
export let RNG = Math.random;
export function setRandom(fn) {
  RNG = fn || Math.random;
}
export const rnd = () => RNG();
export const rand = (a, b) => a + rnd() * (b - a);
export const randInt = (a, b) => Math.floor(a + rnd() * (b - a + 1));
export const pick = a => a[Math.floor(rnd() * a.length)];
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const gauss = () => {
  let u = 0,
    v = 0;
  while (!u) u = rnd();
  while (!v) v = rnd();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
};
export const escapeHtml = s =>
  String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const formatNumber = (x, d = 1) => x.toFixed(d).replace('.', ',');
export const formatMoney = x => (x < 0 ? '−' : '') + formatNumber(Math.abs(x), 1) + ' M€';
export const formatLapTime = s => {
  if (!isFinite(s)) return '—';
  const m = Math.floor(s / 60);
  return m + ':' + (s - m * 60).toFixed(3).padStart(6, '0').replace('.', ',');
};
export const $ = s => document.querySelector(s);
