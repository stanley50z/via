import assert from 'node:assert/strict';
import {test} from 'node:test';
import React from 'react';
import Reconciler from 'react-reconciler';
import {Provider} from 'react-redux';
import type {KeyboardAPI} from '../src/utils/keyboard-api';
import {SimulatedO2, factoryEeprom} from './sim/o2-device.mjs';
import {simulatedApi} from './sim/sim-target';

// Mounts the real Joystick pane against tests/sim/o2-device.mjs, which saves
// every channel-0 set to EEPROM like O2 firmware v2.3.0. A minimal renderer
// keeps each element's type, props and children, so tests can read text and
// call handlers without a browser.

// The pane's store imports touch window and localStorage when loaded.
const items = new Map<string, string>();
Object.assign(globalThis, {
  window: new EventTarget(),
  localStorage: {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  },
});
// Load the store first, as the app does, so its circular imports resolve.
const loadModules = async () => {
  await import('../src/store');
  return {
    ...(await import('../src/components/panes/joystick')),
    ...(await import('../src/components/panes/speed-curve-editor')),
  };
};

type Node = {
  type?: string;
  props?: any;
  text?: string;
  children: Node[];
};

const noop = () => {};
const append = (parent: Node, child: Node) => void parent.children.push(child);
const remove = (parent: Node, child: Node) => {
  parent.children = parent.children.filter((node) => node !== child);
};
const insert = (parent: Node, child: Node, before: Node) => {
  remove(parent, child);
  parent.children.splice(parent.children.indexOf(before), 0, child);
};
const renderer = Reconciler({
  supportsMutation: true,
  supportsPersistence: false,
  supportsHydration: false,
  isPrimaryRenderer: true,
  noTimeout: -1,
  scheduleTimeout: setTimeout,
  cancelTimeout: clearTimeout,
  getCurrentEventPriority: () => 16,
  getRootHostContext: () => ({}),
  getChildHostContext: (context: object) => context,
  createInstance: (type: string, props: object) => ({
    type,
    props,
    children: [],
  }),
  createTextInstance: (text: string) => ({text, children: []}),
  shouldSetTextContent: () => false,
  finalizeInitialChildren: () => false,
  prepareUpdate: () => true,
  commitUpdate: (
    node: Node,
    _: unknown,
    __: string,
    ___: object,
    props: object,
  ) => {
    node.props = props;
  },
  commitTextUpdate: (node: Node, _: string, text: string) => {
    node.text = text;
  },
  getPublicInstance: (instance: Node) => instance,
  prepareForCommit: () => null,
  resetAfterCommit: noop,
  preparePortalMount: noop,
  clearContainer: (container: Node) => {
    container.children = [];
  },
  appendInitialChild: append,
  appendChild: append,
  appendChildToContainer: append,
  insertBefore: insert,
  insertInContainerBefore: insert,
  removeChild: remove,
  removeChildFromContainer: remove,
  resetTextContent: noop,
  hideInstance: noop,
  hideTextInstance: noop,
  unhideInstance: noop,
  unhideTextInstance: noop,
  detachDeletedInstance: noop,
  beforeActiveInstanceBlur: noop,
  afterActiveInstanceBlur: noop,
  getInstanceFromNode: () => null,
  prepareScopeUpdate: noop,
  getInstanceFromScope: () => null,
} as any);

const textOf = (node: Node): string =>
  node.text ?? node.children.map(textOf).join('');
const findAll = (node: Node, match: (node: Node) => boolean): Node[] => [
  ...(match(node) ? [node] : []),
  ...node.children.flatMap((child) => findAll(child, match)),
];

// RecenterJoysticks reads the selected device; none is selected here.
const store = {
  getState: () => ({devices: {selectedDevicePath: null}}),
  subscribe: () => noop,
  dispatch: noop,
};

const LEFT_8WAY_RIGHT_KEYS = [3, 1];
const FACTORY_CURVE = factoryEeprom().user.curves[0];
const SET = 0x07;
const SAVE = 0x09;

const waitFor = async (check: () => boolean, what: string) => {
  for (let i = 0; i < 100; i++) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  assert.fail(`Timed out waiting for ${what}`);
};

// Opens the pane on a simulated O2 in left 8-way, right Keys Mode. It records
// every report and fails the ones `rejects` matches, like a lost USB write.
const openPane = async () => {
  const modules = await loadModules();
  const eeprom = factoryEeprom();
  eeprom.user.modes = [...LEFT_8WAY_RIGHT_KEYS];
  const device = new SimulatedO2(eeprom, 0x00020300);
  const sim = simulatedApi(device);
  const sent: number[][] = [];
  const answers: number[][] = [];
  let axes: number[] | undefined;
  let rejects = (_bytes: number[]) => false;
  const command = async (bytes: number[]) => {
    if (rejects(bytes)) throw new Error('HID write failed');
    sent.push(bytes);
    const reply = await sim.command(bytes);
    answers.push(bytes);
    if (bytes[0] === 0x08 && bytes[2] === 32 && axes) {
      return [...reply.slice(0, 3), ...axes];
    }
    return reply;
  };
  const api = {
    ...sim,
    command,
    getCustomMenuValue: async (bytes: number[]) =>
      (await command([0x08, ...bytes])).slice(bytes.length),
    setCustomMenuValue: async (...bytes: number[]) => {
      await command([SET, ...bytes]);
    },
    commitCustomMenu: async (channel: number) => {
      await command([SAVE, channel]);
    },
  } as unknown as KeyboardAPI;
  const container: Node = {children: []};
  const root = renderer.createContainer(
    container,
    0,
    null,
    false,
    null,
    '',
    noop,
    null,
  );
  renderer.updateContainer(
    React.createElement(
      Provider,
      {store: store as any},
      React.createElement(modules.JoystickControls, {api}),
    ),
    root,
    null,
    null,
  );
  const text = () => textOf(container);
  const button = (label: string) => {
    const [found] = findAll(
      container,
      (node) => node.type === 'button' && textOf(node) === label,
    );
    assert.ok(found, `button ${label}`);
    return found;
  };
  const click = (label: string) => {
    const target = button(label);
    assert.ok(!target.props.disabled, `${label} is enabled`);
    target.props.onClick();
  };
  const curveBytes = (name: string) => {
    const {points} = modules.PRESETS.find((preset) => preset.name === name)!;
    return [
      ...points.map((point) => Math.round(point.x * 255)),
      ...points.map((point) => Math.round(point.y * 255)),
    ];
  };
  const answered = (id: number) =>
    answers.some((bytes) => bytes[0] === 0x08 && bytes[2] === id);
  // Settings and both curves have loaded; one more task lets React commit.
  await waitFor(
    () => text().includes('Connected') && answered(30) && answered(31),
    'the pane to load',
  );
  await new Promise((resolve) => setTimeout(resolve, 20));
  // Leaves the effects running, as a reload or unplug does, unless closed.
  const close = () => renderer.updateContainer(null, root, null, null);
  const rebootedModes = () =>
    new SimulatedO2(device.eeprom, 0x00020300).state.user.modes;
  return {
    device,
    sent,
    text,
    click,
    curveBytes,
    close,
    rebootedModes,
    container,
    setAxes: (values: number[]) => {
      axes = values;
    },
    reject: (match: (bytes: number[]) => boolean) => {
      rejects = match;
    },
  };
};

// The same displayed X/Y percentages can straddle the true 10% radial boundary.
test('the monitor follows calibrated radii, saved curves and older axis-only replies', async () => {
  const pane = await openPane();
  try {
    const moving = () => findAll(pane.container, (n) =>
      n.type === 'div' && textOf(n) === 'Pointer movement',
    ).length;
    pane.setAxes([7, 7, 7, 7, 0x80 | 10, 0x80 | 9]);
    await waitFor(() => moving() === 1, 'the left stick to cross the ring');
    assert.equal(findAll(pane.container, (n) =>
      n.type === 'circle' && n.props.strokeDasharray === '4 4',
    ).length, 2);
    pane.click('Exponential');
    assert.equal(moving(), 1);
    pane.click('Save Left Curve');
    await waitFor(() => pane.text().includes('Saved!') && moving() === 0, 'saved curve');
    pane.setAxes([7, 7, 7, 7, 0, 0]);
    await waitFor(() => !pane.text().includes('10% dead zone'), 'legacy monitor');
    assert.equal(moving(), 0);
  } finally {
    pane.close();
  }
});

test('opening the pane leaves the saved modes for a reload or unplug', async () => {
  const pane = await openPane();
  try {
    await waitFor(
      () => pane.sent.some((bytes) => bytes[0] === 0x08 && bytes[2] === 32),
      'the pane to poll raw joystick input',
    );
    assert.deepEqual(
      pane.sent.filter((bytes) => bytes[0] === SET || bytes[0] === SAVE),
      [],
    );
    assert.deepEqual(pane.device.state.user.modes, LEFT_8WAY_RIGHT_KEYS);
    // A reload or unplug runs no cleanup; the next boot reads EEPROM.
    assert.deepEqual(pane.rebootedModes(), LEFT_8WAY_RIGHT_KEYS);
  } finally {
    pane.close();
  }
});

test('Save Left Curve stores only the left curve and keeps the modes', async () => {
  const pane = await openPane();
  try {
    pane.click('Linear');
    pane.click('Save Left Curve');
    await waitFor(() => pane.text().includes('Saved!'), 'Saved!');
    const linear = pane.curveBytes('Linear');
    assert.deepEqual(
      pane.sent.filter((bytes) => bytes[0] === SET || bytes[0] === SAVE),
      [
        [SET, 0, 30, ...linear],
        [SAVE, 0],
      ],
    );
    assert.deepEqual(pane.device.eeprom.user.curves, [linear, FACTORY_CURVE]);
    assert.deepEqual(pane.rebootedModes(), LEFT_8WAY_RIGHT_KEYS);
  } finally {
    pane.close();
  }
});

test('Save Both stores both curves and keeps the modes', async () => {
  const pane = await openPane();
  try {
    pane.click('Right Joystick');
    pane.click('Exponential');
    pane.click('Save Both');
    await waitFor(() => pane.text().includes('Saved!'), 'Saved!');
    const exponential = pane.curveBytes('Exponential');
    assert.deepEqual(
      pane.sent.filter((bytes) => bytes[0] === SET || bytes[0] === SAVE),
      [
        [SET, 0, 30, ...FACTORY_CURVE],
        [SET, 0, 31, ...exponential],
        [SAVE, 0],
      ],
    );
    assert.deepEqual(pane.device.eeprom.user.curves, [
      FACTORY_CURVE,
      exponential,
    ]);
    assert.deepEqual(pane.rebootedModes(), LEFT_8WAY_RIGHT_KEYS);
  } finally {
    pane.close();
  }
});

test('failed curve and sensitivity writes are reported, not shown as saved', async () => {
  const pane = await openPane();
  try {
    pane.reject((bytes) => bytes[0] === SET || bytes[0] === SAVE);
    pane.click('Save Both');
    await waitFor(() => pane.text().includes('Save failed.'), 'Save failed.');
    assert.ok(!pane.text().includes('Saved!'));

    const [slider] = findAll(
      pane.container,
      (node) => node.props?.['aria-label'] === 'Left mouse sensitivity',
    );
    slider.props.onChange({target: {value: '200'}});
    await waitFor(
      () => pane.text().includes('Sensitivity update failed.'),
      'Sensitivity update failed.',
    );
    assert.deepEqual(pane.device.eeprom.user.curves, [
      FACTORY_CURVE,
      FACTORY_CURVE,
    ]);
    assert.deepEqual(pane.device.eeprom.user.sens, [128, 128]);
    assert.deepEqual(pane.rebootedModes(), LEFT_8WAY_RIGHT_KEYS);
  } finally {
    pane.close();
  }
});
