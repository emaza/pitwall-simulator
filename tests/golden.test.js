// Tests de referencia: cada escenario se juega con el azar fijado y se compara con lo que daba el juego
// cuando se guardó la referencia (tests/golden/*.json): cada decisión de la simulación con sus
// probabilidades y tiradas, los mensajes de radio y el resultado con tiempos.
// Si falla tras una refactorización, algo ha cambiado el comportamiento. Si el cambio es a propósito,
// se regeneran con: node tests/golden/update.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SCENARIOS, runScenario } from './helpers/scenarios.js';

for (const name of Object.keys(SCENARIOS)) {
  test(`referencia: ${name}`, () => {
    const expected = JSON.parse(
      readFileSync(new URL(`./golden/${name}.json`, import.meta.url), 'utf8')
    );
    assert.deepEqual(JSON.parse(JSON.stringify(runScenario(name))), expected);
  });
}
