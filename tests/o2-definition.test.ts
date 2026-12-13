import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {test} from 'node:test';
import {
  isVIADefinitionV3,
  keyboardDefinitionV3ToVIADefinitionV3,
} from '@the-via/reader';
import {LOCAL_KEYBOARD_DEFINITIONS} from '../src/utils/local-definitions';

// Check the bundled source and the public URL consumed by automatic loading.
test('O2 bundles the revised firmware definition without Git ignoring it', () => {
  const sourcePath = 'definitions/o2/via.json';
  const publicPath = 'public/definitions/v3/1330839554.json';
  const ignored = spawnSync(
    'git',
    ['check-ignore', '--no-index', sourcePath, publicPath],
    {
      encoding: 'utf8',
    },
  );
  assert.equal(ignored.status, 1, ignored.stdout || ignored.stderr);

  const source = readFileSync(sourcePath);
  const {customKeycodes, firmwareVersion} = JSON.parse(source.toString('utf8'));
  assert.equal(customKeycodes[0].name, 'Switch Mode');
  const definition = JSON.parse(readFileSync(publicPath, 'utf8'));
  assert.ok(isVIADefinitionV3(definition));
  assert.equal(definition.vendorProductId, 1330839554);
  // Releases report their version, e.g. 2.3.0 as 0x00020300; older ones report 1.
  assert.equal(definition.firmwareVersion, firmwareVersion);
  assert.equal(LOCAL_KEYBOARD_DEFINITIONS[1330839554].v3, true);
  assert.equal(
    JSON.stringify(definition),
    JSON.stringify(
      keyboardDefinitionV3ToVIADefinitionV3(
        JSON.parse(source.toString('utf8')),
      ),
    ),
  );
});

// A new firmware menu must reach both the checked-in source and the autoload URL.
test('release sync converts the downloaded O2 definition and preserves its bytes', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'o2-definition-'));
  t.after(() => rmSync(directory, {recursive: true, force: true}));
  mkdirSync(join(directory, 'definitions/o2'), {recursive: true});
  mkdirSync(join(directory, 'public/definitions/v3'), {recursive: true});
  const release = JSON.parse(readFileSync('definitions/o2/via.json', 'utf8'));
  release.menus[0].label = 'Firmware release menu';
  release.firmwareVersion = 0x00020300; // 2.3.0, as release firmware reports it
  const bytes = JSON.stringify(release, null, 2) + '\n';
  const asset = join(directory, 'via.json');
  writeFileSync(asset, bytes);
  const script = resolve('scripts/sync-o2-definition.js');
  const result = spawnSync(process.execPath, [script, asset], {cwd: directory, encoding: 'utf8'});
  assert.equal(result.status, 0, result.stderr);
  assert.equal(readFileSync(join(directory, 'definitions/o2/via.json'), 'utf8'), bytes);
  const served = JSON.parse(readFileSync(join(directory, 'public/definitions/v3/1330839554.json'), 'utf8'));
  assert.deepEqual(served, JSON.parse(JSON.stringify(keyboardDefinitionV3ToVIADefinitionV3(release))));
  assert.equal(served.firmwareVersion, 131840);
  release.productId = '0x0003';
  writeFileSync(asset, JSON.stringify(release));
  const wrongDevice = spawnSync(process.execPath, [script, asset], {cwd: directory, encoding: 'utf8'});
  assert.notEqual(wrongDevice.status, 0);
  assert.equal(readFileSync(join(directory, 'definitions/o2/via.json'), 'utf8'), bytes);
});
