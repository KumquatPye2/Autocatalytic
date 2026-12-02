import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { CatalyticNetwork, LegacyRandom, ResourceLimitError } from '../public/js/model.js';

const fixtures = JSON.parse(await readFile(new URL('./legacy-fixtures.json', import.meta.url), 'utf8'));
for (const { parameters, snapshots } of fixtures.cases) {
  test(`legacy DLL parity: length=${parameters.length}, probability=${parameters.probability}, seed=${parameters.seed}`, () => {
    const model = new CatalyticNetwork(parameters);
    for (const [step, expected] of snapshots.entries()) {
      if (step) assert.equal(model.advance(), true);
      assert.deepEqual(model.snapshot(), expected, `Complete state differs at generation ${step}`);
    }
  });
}
test('retains duplicate entries without duplicating chemical history', () => {
  const model = new CatalyticNetwork({ seed: 1 }); model.advance();
  assert.equal(model.Chemicals.length, 9); assert.equal(model.ChemicalHistory.length, 8);
});
test('zero probability settles with six food chemicals and cannot advance', () => {
  const model = new CatalyticNetwork({ probability: 0 });
  assert.equal(model.Chemicals.length, 6); assert.equal(model.Reactions.length, 0);
  assert.equal(model.AnyUnrealized, false); assert.equal(model.IsAutocatalytic, false);
  assert.equal(model.advance(), false); assert.equal(model.generation, 0);
});
test('rejects unsafe, nonnumeric and out-of-range parameters', () => {
  for (const values of [{ length: 1 }, { length: 5 }, { length: 2.5 }, { probability: NaN },
    { probability: Infinity }, { probability: -0.1 }, { probability: 1.1 }, { seed: -1 }, { seed: 1.5 }, { seed: 2147483648 }])
    assert.throws(() => new CatalyticNetwork(values), RangeError);
});
test('growth stops only after the original pre-generation entry limit is exceeded', () => {
  const model = new CatalyticNetwork({ probability: 0.3, seed: 1234 });
  for (let step = 0; step < 3; step++) assert.equal(model.advance(), true);
  assert.ok(model.Chemicals.length > 40);
  const before = JSON.stringify(model.snapshot());
  assert.equal(model.advance(), false); assert.equal(JSON.stringify(model.snapshot()), before);
});
test('oversized generation rolls back chemicals, reactions, history and random state', () => {
  const model = new CatalyticNetwork({ length: 4, probability: 1, seed: 1 });
  const before = JSON.stringify(model.snapshot()), randomBefore = JSON.stringify(model.random);
  assert.throws(() => model.advance(), ResourceLimitError);
  assert.equal(JSON.stringify(model.snapshot()), before);
  assert.equal(JSON.stringify(model.random), randomBefore); assert.equal(model.generation, 0);
});
test('random generator clones resume at the exact next sample', () => {
  const random = new LegacyRandom(2147483647);
  for (let i = 0; i < 50; i++) random.nextDouble();
  const copy = random.clone();
  for (let i = 0; i < 100; i++) assert.equal(random.nextDouble(), copy.nextDouble());
});
