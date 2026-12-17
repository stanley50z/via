import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {
  formatFirmwareVersion,
  getO2RestoreCommands,
  isO2ResetWrite,
  parseO2Profile,
  readO2Profile,
  serializeSaveFile,
  writeO2Profile,
  type ViaSaveFile,
} from '../src/utils/o2-profile';
import {
  captureProfile,
  parseSaveFile,
  restoreProfile,
} from '../src/utils/profile-file';
import {
  compareWithBackup,
  dismissPreviousBackup,
  findPortableBackup,
  readBackups,
  writeBackup,
} from '../src/utils/profile-backup';
import {restoreMessage} from '../src/components/panes/configure-panes/profile-restore-message';
import {SimulatedO2} from './sim/o2-device.mjs';
import {simulatedTarget} from './sim/sim-target';
import {FIXTURE_DIR, applyCustomState} from './sim/write-o2-fixtures';

// All checks run against tests/sim/o2-device.mjs, never a real keyboard.
// The fixtures are shared byte for byte with the website's embedded VIA.

const O2 = 0x4f530002;
const fixture = (name: string) =>
  readFileSync(`${FIXTURE_DIR}/${name}.json`, 'utf8');
const parsed = (name: string) => JSON.parse(fixture(name)) as ViaSaveFile;

const customizedDevice = async () => {
  const device = new SimulatedO2();
  await applyCustomState(device);
  return device;
};

const memoryStorage = () => {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  };
};

const restoreText = async (device: SimulatedO2, text: string) => {
  const target = simulatedTarget(device);
  const result = parseSaveFile(text, target);
  assert.ok('file' in result, JSON.stringify(result));
  return restoreProfile(target, result.file);
};

test('a customized O2 saves to the shared full-profile fixture byte for byte', async () => {
  const file = await captureProfile(simulatedTarget(await customizedDevice()));
  assert.equal(serializeSaveFile(file), fixture('full-profile'));
  assert.equal(
    serializeSaveFile(await captureProfile(simulatedTarget(new SimulatedO2()))),
    fixture('factory-device'),
  );
});

test('restoring the full profile onto a factory O2 verifies and survives reconnect', async () => {
  const device = new SimulatedO2();
  const result = await restoreText(device, fixture('full-profile'));
  assert.deepEqual(result.mismatches, []);
  assert.equal(result.checked, 11 + 1 + parsed('full-profile').o2Profile!.values.length);

  device.reconnect();
  const file = await captureProfile(simulatedTarget(device));
  assert.equal(serializeSaveFile(file), fixture('full-profile'));
  // Spot-check persisted firmware state, independent of the reader.
  assert.deepEqual(device.eeprom.user.sens, [200, 90]);
  assert.equal(device.eeprom.user.eightWay, 3);
  assert.equal(device.eeprom.kb.legacy, 1);
  assert.deepEqual(
    [device.eeprom.rgb.mode, device.eeprom.rgb.hue, device.eeprom.rgb.val],
    [9, 120, 180],
  );
});

test('an older layout-only export restores keys and macros and leaves O2 settings alone', async () => {
  const device = new SimulatedO2();
  const factoryO2 = await readO2Profile(simulatedTarget(device).api, true);
  const result = await restoreText(device, fixture('layout-only'));
  assert.deepEqual(result.mismatches, []);
  const file = await captureProfile(simulatedTarget(device));
  const full = parsed('full-profile');
  assert.deepEqual(file.layers, full.layers);
  assert.deepEqual(file.macros, full.macros);
  assert.deepEqual(file.o2Profile, factoryO2);
});

test('sticky directions survive a profile restore independently of Gaming Mode', async () => {
  const board = new SimulatedO2(undefined, 0x00020300);
  const target = simulatedTarget(board);
  await target.api.setCustomMenuValue(0, 8, 1);
  await target.api.setCustomMenuValue(0, 28, 2);
  const file = await captureProfile(target);
  assert.deepEqual(file.o2Profile!.values.find((v) => v.id === 28), {
    channel: 0, id: 28, data: [2],
  });
  board.reflash();
  assert.deepEqual((await restoreProfile(target, file)).mismatches, []);
  board.reconnect();
  assert.equal(board.eeprom.user.gaming, 1);
  assert.equal((await target.api.getCustomMenuValue([0, 28]))[1], 2);
});

test('Sticky Swipe survives profile restore independently of Sticky and is absent on older boards', async () => {
  const older = new SimulatedO2(undefined, 0x00020300);
  const oldFile = await captureProfile(simulatedTarget(older));
  assert.equal(oldFile.o2Profile!.values.some((v) => v.id === 29), false);
  const board = new SimulatedO2(undefined, 0x00020300, true);
  const target = simulatedTarget(board);
  await target.api.setCustomMenuValue(0, 29, 2);
  const file = await captureProfile(target);
  assert.deepEqual(file.o2Profile!.values.find((v) => v.id === 29), {
    channel: 0, id: 29, data: [2],
  });
  board.reflash();
  assert.equal((await target.api.getCustomMenuValue([0, 29]))[1], 1);
  assert.deepEqual((await restoreProfile(target, file)).mismatches, []);
  board.reconnect();
  assert.equal((await target.api.getCustomMenuValue([0, 29]))[1], 2);
  assert.equal((await target.api.getCustomMenuValue([0, 28]))[1], 1);
  await restoreProfile(target, oldFile);
  assert.equal((await target.api.getCustomMenuValue([0, 29]))[1], 2);
});

test('layer colors and a two-half key mask survive profile restore and reconnect', async () => {
  const board = new SimulatedO2(undefined, 0x00020300, true, true);
  const target = simulatedTarget(board);
  const config = (await target.api.getCustomMenuValue([0, 33])).slice(1);
  assert.equal(config.length, 29);
  config.splice(1, 6, 1, 0, 0, 0, 0, 128);
  config[7] = 2;
  config[9] = 85;
  await target.api.setCustomMenuValue(0, 33, ...config);
  const file = await captureProfile(target);
  assert.deepEqual(file.o2Profile!.values.find((v) => v.id === 33)?.data, config);
  board.reflash();
  assert.deepEqual((await restoreProfile(target, file)).mismatches, []);
  board.reconnect();
  assert.deepEqual(Array.from(await target.api.getCustomMenuValue([0, 33])).slice(1), config);
});

test('a new firmware version offers the last backup from another version', async () => {
  const storage = memoryStorage();
  const device = await customizedDevice();
  const target = simulatedTarget(device);
  writeBackup(storage, await captureProfile(target), 1, 1000, true);
  assert.equal(findPortableBackup(readBackups(storage, O2), 1), null);

  // Flashing firmware version 2 resets the keyboard's settings.
  device.reflash();
  device.firmwareVersion = 2;
  assert.deepEqual(findPortableBackup(readBackups(storage, O2), 2), {
    fromVersion: 1,
    savedAt: 1000,
  });

  const result = await restoreProfile(target, readBackups(storage, O2)[1].file);
  assert.deepEqual(result.mismatches, []);
  writeBackup(storage, await captureProfile(target), 2, 2000, true);
  device.reconnect();
  assert.equal(
    serializeSaveFile(await captureProfile(target)),
    fixture('full-profile'),
  );

  // Edits under version 2 never touch the version 1 backup.
  await target.api.setCustomMenuValue(0, 17, 100);
  writeBackup(storage, await captureProfile(target), 2, 3000, false);
  const backups = readBackups(storage, O2);
  assert.equal(serializeSaveFile(backups[1].file), fixture('full-profile'));
  assert.equal(backups[2].savedAt, 3000);
  assert.equal(findPortableBackup(backups, 2), null);
  // A later version with no backup of its own is offered the newest one.
  assert.equal(findPortableBackup(backups, 3)?.fromVersion, 2);
});

test('a reset keyboard on the same version pauses backups, and the replaced copy survives', async () => {
  const storage = memoryStorage();
  const device = await customizedDevice();
  const target = simulatedTarget(device);
  const good = await captureProfile(target);
  writeBackup(storage, good, 1, 1000, true);

  // SWM and Ctrl+SWM toggles saved by the keyboard itself do not pause.
  await target.api.setCustomMenuValue(0, 1, 1);
  await target.api.setCustomMenuValue(0, 8, 0);
  assert.equal(compareWithBackup(good, await captureProfile(target)), 'toggled');
  assert.equal(compareWithBackup(good, good), 'same');

  // Same firmware version, factory settings: different, so backups pause.
  device.reflash();
  const reset = await captureProfile(target);
  assert.equal(compareWithBackup(good, reset), 'different');

  // Later sessions: the first write keeps the old backup as previous,
  // further writes in that session keep it.
  writeBackup(storage, reset, 1, 2000, true);
  writeBackup(storage, reset, 1, 3000, false);
  let record = readBackups(storage, O2)[1];
  assert.equal(record.savedAt, 3000);
  assert.equal(record.previous?.savedAt, 1000);
  assert.equal(serializeSaveFile(record.previous!.file), fixture('full-profile'));

  const result = await restoreProfile(target, record.previous!.file);
  assert.deepEqual(result.mismatches, []);
  // Saving the restored profile in a new session leaves the previous copy,
  // because an identical backup is not worth keeping twice.
  const restored = await captureProfile(target);
  writeBackup(storage, restored, 1, 4000, true);
  writeBackup(storage, restored, 1, 5000, true);
  assert.equal(readBackups(storage, O2)[1].previous?.savedAt, 3000);
  dismissPreviousBackup(storage, O2, 1);
  record = readBackups(storage, O2)[1];
  assert.equal(record.previous, undefined);
  assert.equal(record.savedAt, 5000);
});

test('Restore Defaults and EEPROM reset are recognized; versions display as releases', () => {
  assert.equal(isO2ResetWrite(0x07, [0, 25, 10]), true);
  assert.equal(isO2ResetWrite(0x0a, []), true);
  assert.equal(isO2ResetWrite(0x07, [0, 17, 100]), false);
  assert.equal(isO2ResetWrite(0x07, [2, 25, 1]), false);
  assert.equal(formatFirmwareVersion(1), '1');
  assert.equal(formatFirmwareVersion(0x00020300), '2.3.0');
  assert.equal(formatFirmwareVersion(131840), '2.3.0');
});

test('backups record the stored modes, and Keys Mode under SWM Hold', async () => {
  const device = await customizedDevice();
  const {api} = simulatedTarget(device);
  const modes = async () =>
    (await readO2Profile(api, true)).values.filter((v) => v.channel === 0 && v.id <= 2);

  await api.setCustomMenuValue(0, 1, 3);
  await api.setCustomMenuValue(0, 2, 2);
  assert.deepEqual((await modes()).map((v) => v.data), [[3], [2]]);

  // In Hold the firmware saves Keys Mode; a held SWM shows Mouse live.
  await api.setCustomMenuValue(0, 26, 1);
  device.state.user.modes = [2, 2];
  assert.deepEqual((await modes()).map((v) => v.data), [[1], [1]]);
});

test('restore writes Switch Mode Behavior before the modes and lighting under Static Light', async () => {
  const commands = getO2RestoreCommands({
    version: 1,
    values: [
      {channel: 2, id: 4, data: [10, 20]},
      {channel: 2, id: 2, data: [0]},
      {channel: 0, id: 1, data: [2]},
      {channel: 0, id: 26, data: [1]},
      {channel: 2, id: 1, data: [99]},
    ],
  });
  assert.deepEqual(commands, [
    [0, 26, 1],
    [0, 1, 2],
    [2, 2, 1],
    [2, 1, 99],
    [2, 4, 10, 20],
    [2, 2, 0],
  ]);

  // Lighting saved off still restores its color and brightness.
  const device = new SimulatedO2();
  device.state.rgb.enable = 0;
  const profile = {
    version: 1 as const,
    values: [
      {channel: 2, id: 1, data: [40]},
      {channel: 2, id: 2, data: [0]},
      {channel: 2, id: 4, data: [77, 88]},
    ],
  };
  const {api} = simulatedTarget(device);
  await writeO2Profile(api, profile);
  device.reconnect();
  const rgb = (await readO2Profile(api, true)).values.filter((v) => v.channel === 2);
  assert.deepEqual(rgb.map((v) => v.data), [[40], [0], [0], [77, 88]]);
});

test('a subset o2Profile writes and verifies only its entries', async () => {
  const device = new SimulatedO2();
  const file = {...parsed('layout-only'), o2Profile: {version: 1, values: [{channel: 0, id: 17, data: [222]}]}};
  const result = await restoreText(device, JSON.stringify(file));
  assert.deepEqual(result.mismatches, []);
  assert.equal(result.checked, 11 + 1 + 1);
  assert.deepEqual(device.eeprom.user.sens, [222, 128]);
});

test('invalid or newer o2Profile files are refused before anything is written', async () => {
  const full = parsed('full-profile');
  const withProfile = (o2Profile: unknown) => JSON.stringify({...full, o2Profile});
  const values = full.o2Profile!.values;
  const cases = {
    newer: withProfile({version: 2, values}),
    unknown: withProfile({version: 1, values: [...values, {channel: 0, id: 25, data: [1]}]}),
    telemetry: withProfile({version: 1, values: [{channel: 0, id: 32, data: [0, 0, 0, 0]}]}),
    duplicate: withProfile({version: 1, values: [...values, values[5]]}),
    length: withProfile({version: 1, values: [{channel: 0, id: 30, data: [1, 2]}]}),
    byte: withProfile({version: 1, values: [{channel: 0, id: 17, data: [256]}]}),
    slot: withProfile({version: 1, values: [{channel: 0, id: 5, data: [8, 0, 4]}]}),
  };
  for (const [name, text] of Object.entries(cases)) {
    const device = new SimulatedO2();
    const before = JSON.stringify(device.eeprom);
    const result = parseSaveFile(text, simulatedTarget(device));
    assert.ok('error' in result, name);
    assert.equal(JSON.stringify(device.eeprom), before, name);
  }
  assert.ok('error' in parseO2Profile({version: 1, values: [{channel: 2, id: 1, data: [1]}]}, false));
  assert.ok('profile' in parseO2Profile({version: 1, values: [{channel: 2, id: 1, data: [1]}]}, true));
});

test('files for other keyboards or layouts keep the existing errors', () => {
  const target = simulatedTarget(new SimulatedO2());
  const full = parsed('full-profile');
  const message = (text: string) => {
    const result = parseSaveFile(text, target);
    return 'error' in result ? result.error.key : 'accepted';
  };
  assert.equal(message('{'), 'Could not load file: invalid data.');
  assert.match(message(JSON.stringify({...full, vendorProductId: 1})), /different keyboard/);
  assert.match(
    message(JSON.stringify({...full, layers: [...full.layers, full.layers[0]]})),
    /incorrect number of keys/,
  );
  assert.match(message(JSON.stringify({...full, macros: ['x']})), /incorrect number of macros/);
});

test('restore mismatches are named by their O2 menu labels', () => {
  const definition = JSON.parse(
    readFileSync('public/definitions/v3/1330839554.json', 'utf8'),
  );
  const t = ((key: string, values?: Record<string, unknown>) =>
    key.replace(/{{(\w+)}}/g, (_, name) => String(values?.[name]))) as any;
  const message = restoreMessage(
    {
      checked: 3,
      mismatches: [
        {kind: 'layer', layer: 10},
        {kind: 'setting', value: {channel: 0, id: 27, data: [25]}},
        {kind: 'setting', value: {channel: 0, id: 5, data: [2, 0, 4]}},
        {kind: 'setting', value: {channel: 0, id: 31, data: []}},
        {kind: 'setting', value: {channel: 2, id: 4, data: [1, 2]}},
      ],
    },
    definition.menus,
    t,
  );
  assert.equal(message.ok, false);
  assert.equal(
    message.text,
    'Restored, but the keyboard reports different values for: Layer 10, Auto Mouse Timeout (0.3-4.0 seconds), Left joystick key 3, Right Speed Curve, Color',
  );
  assert.deepEqual(restoreMessage({checked: 1, mismatches: []}, [], t), {
    ok: true,
    text: 'Restored and verified.',
  });
});
