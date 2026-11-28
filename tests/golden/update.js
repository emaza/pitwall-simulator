// Regenera las referencias de tests/golden.test.js con el código actual:
//   node tests/golden/update.js
// Úsalo SOLO cuando cambies el comportamiento del juego a propósito; en una refactorización
// las referencias no deben cambiar.
import { writeFileSync } from 'node:fs';
import { SCENARIOS, runScenario } from '../helpers/scenarios.js';

for (const name of Object.keys(SCENARIOS)) {
  const file = new URL(`./${name}.json`, import.meta.url);
  writeFileSync(file, JSON.stringify(runScenario(name), null, 1) + '\n');
  console.log('escrito', name);
}
