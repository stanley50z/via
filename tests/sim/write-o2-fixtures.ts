import assert from 'node:assert/strict';
import {mkdirSync, writeFileSync} from 'node:fs';
import {
  serializeSaveFile,
  writeO2Profile,
  type ViaSaveFile,
} from '../../src/utils/o2-profile';
import {captureProfile} from '../../src/utils/profile-file';
import {O2_MACRO_COUNT, SimulatedO2} from './o2-device.mjs';
import {customLayerEdits, customMacros, customO2Profile} from './o2-fixture-state';
import {simulatedTarget} from './sim-target';

// Regenerates tests/fixtures/o2-profile from the simulated O2. The website's
// embedded VIA keeps byte-identical copies, so update both after a change:
//   node --import tsx tests/sim/write-o2-fixtures.ts

export const FIXTURE_DIR = 'tests/fixtures/o2-profile';

// Puts the simulated O2 into the customized state through VIA commands.
export const applyCustomState = async (device: SimulatedO2) => {
  const target = simulatedTarget(device);
  const factory = await captureProfile(target);
  const file: ViaSaveFile = {
    ...factory,
    layers: factory.layers.map((layer, i) =>
      layer.map((code, key) => customLayerEdits[i]?.[key] ?? code),
    ),
    macros: [
      ...customMacros,
      ...new Array(O2_MACRO_COUNT - customMacros.length).fill(''),
    ],
  };
  await target.writeLayout(target.codec.encode(file));
  await writeO2Profile(target.api, customO2Profile);
};

const main = async () => {
  mkdirSync(FIXTURE_DIR, {recursive: true});
  const factory = new SimulatedO2();
  const factoryFile = await captureProfile(simulatedTarget(factory));

  const custom = new SimulatedO2();
  await applyCustomState(custom);
  const full = await captureProfile(simulatedTarget(custom));
  // The fixture must read back exactly as written, name for name.
  assert.deepEqual(full.o2Profile, customO2Profile);
  assert.deepEqual(full.macros?.slice(0, customMacros.length), customMacros);
  Object.entries(customLayerEdits).forEach(([layer, edits]) =>
    Object.entries(edits).forEach(([key, code]) =>
      assert.equal(full.layers[+layer][+key], code),
    ),
  );
  const {o2Profile, ...layoutOnly} = full;

  writeFileSync(`${FIXTURE_DIR}/factory-device.json`, serializeSaveFile(factoryFile));
  writeFileSync(`${FIXTURE_DIR}/full-profile.json`, serializeSaveFile(full));
  writeFileSync(`${FIXTURE_DIR}/layout-only.json`, serializeSaveFile(layoutOnly));
};

if (process.argv[1]?.endsWith('write-o2-fixtures.ts')) {
  void main();
}
