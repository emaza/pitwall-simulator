/* ---------- datos del juego (data/*.json) ---------- */
// Se cargan al importar este módulo (top-level await): los módulos que los usan esperan a que estén.
// En el navegador se leen con fetch, así que el juego tiene que servirse desde una web (GitHub Pages o un servidor local).
// En Node (tests) se leen del disco.
async function load(name) {
  const url = new URL(`../data/${name}.json`, import.meta.url);
  if (url.protocol === 'file:') {
    const { readFile } = await import('node:fs/promises');
    return JSON.parse(await readFile(url, 'utf8'));
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error(`No se pudo cargar data/${name}.json (${r.status})`);
  return r.json();
}
export const [TRACKS, GPS, SEASONS, CLASSIC, REAL_WX, TEAM_DEFS, DRIVER_DEFS] = await Promise.all(
  ['tracks', 'gps', 'seasons', 'classic', 'real_wx', 'teams', 'drivers'].map(load)
);
