// Azar reproducible para los tests (mismo generador que en las comparaciones con Playwright).
export function seeded(seed = 12345) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}
