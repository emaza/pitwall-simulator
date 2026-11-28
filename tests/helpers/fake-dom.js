// Página falsa mínima para cargar los módulos del juego en Node.
// Los tests comprueban la lógica (física, estrategias, carrera, guardado), no lo que se pinta:
// cualquier elemento acepta cualquier propiedad o método y no hace nada.
const noop = () => {};
const fakeEl = () =>
  new Proxy(function () {}, {
    get: (t, k) =>
      k === Symbol.toPrimitive
        ? () => ''
        : k === 'then'
          ? undefined
          : k === 'querySelectorAll' || k === 'getElementsByTagName'
            ? () => []
            : k === 'classList'
              ? { add: noop, remove: noop, toggle: noop, contains: () => false }
              : k === 'dataset'
                ? {}
                : fakeEl(),
    set: () => true,
    apply: () => fakeEl(),
  });
const store = new Map();
Object.assign(globalThis, {
  window: globalThis,
  document: {
    getElementById: () => fakeEl(),
    querySelector: () => fakeEl(),
    querySelectorAll: () => [],
    createElement: () => fakeEl(),
    addEventListener: noop,
    documentElement: fakeEl(),
    body: fakeEl(),
    activeElement: null,
  },
  localStorage: {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: k => store.delete(k),
    clear: () => store.clear(),
  },
  location: { protocol: 'http:' },
  addEventListener: noop,
  removeEventListener: noop,
  requestAnimationFrame: () => 0,
  cancelAnimationFrame: noop,
  scrollTo: noop,
  innerWidth: 1280,
  innerHeight: 900,
  devicePixelRatio: 1,
  getComputedStyle: () => ({ getPropertyValue: () => '' }),
  matchMedia: () => ({ matches: false, addEventListener: noop }),
});
export { store };
