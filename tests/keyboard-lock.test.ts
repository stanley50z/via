import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {test, type TestContext} from 'node:test';
import i18next from 'i18next';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {lockKeyboard, unlockKeyboard} from '../src/utils/keyboard-lock';

// Installs a navigator whose Keyboard Lock API is `keyboard` (absent when undefined).
function withKeyboard(t: TestContext, keyboard?: Navigator['keyboard']) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {keyboard},
  });
  t.mock.method(console, 'warn', () => {});
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'navigator', original);
    else Reflect.deleteProperty(globalThis, 'navigator');
  });
}

test('recording starts when Chrome refuses the lock inside an iframe', async (t) => {
  const calls: string[] = [];
  withKeyboard(t, {
    async lock() {
      calls.push('lock');
      throw new DOMException(
        'Must be called from a top-level browsing context',
        'InvalidStateError',
      );
    },
    unlock() {
      calls.push('unlock');
    },
  });
  await lockKeyboard();
  unlockKeyboard();
  assert.deepEqual(calls, ['lock', 'unlock']);
});

test('Stop stays available when the browser exits fullscreen during recording', async () => {
  // Load styled-components through its CommonJS entry in both test runners.
  const load = createRequire(resolve('package.json'));
  const {MacroEditControls}: typeof import('../src/components/panes/configure-panes/submenus/macros/macro-controls') =
    load('./src/components/panes/configure-panes/submenus/macros/macro-controls');
  await i18next
    .use(load('react-i18next').initReactI18next)
    .init({lng: 'en', resources: {}});
  const noop = () => {};
  const html = renderToStaticMarkup(
    createElement(MacroEditControls, {
      isRecording: true,
      isFullscreen: false,
      isEmpty: true,
      optimizeRecording: true,
      recordDelays: false,
      isDelaySupported: true,
      undoChanges: noop,
      deleteMacro: noop,
      saveChanges: noop,
      toggleOptimizeRecording: noop,
      toggleRecordDelays: noop,
      toggleFullscreen: noop,
      recordingToggleChange: noop,
      addText: noop,
    }),
  );
  const stop = html
    .match(/<button[^>]*>.*?<\/button>/g)
    ?.find((button) => button.includes('data-icon="square"'));
  assert.ok(stop);
  assert.doesNotMatch(stop, /disabled/);
  assert.match(stop, /Stop Recording/);
});

test('recording starts and stops in browsers without Keyboard Lock', async (t) => {
  withKeyboard(t, undefined);
  await lockKeyboard();
  assert.doesNotThrow(unlockKeyboard);
});

test('top-level recording still locks and unlocks the keyboard', async (t) => {
  const calls: string[] = [];
  withKeyboard(t, {
    async lock() {
      calls.push('lock');
    },
    unlock() {
      calls.push('unlock');
    },
  });
  await lockKeyboard();
  unlockKeyboard();
  assert.deepEqual(calls, ['lock', 'unlock']);
});
