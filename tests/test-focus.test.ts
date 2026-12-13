import assert from 'node:assert/strict';
import {test, type TestContext} from 'node:test';
import {TestKeyState} from '../src/types/types';
import {releaseTestKeys, whileTestFocused} from '../src/utils/test-focus';

// Each test runs with a window that can lose focus without becoming hidden.
function testPage(t: TestContext) {
  const window = new EventTarget();
  const document = Object.assign(new EventTarget(), {
    hidden: false,
    focused: true,
    hasFocus() {
      return this.focused;
    },
  });
  Object.assign(globalThis, {window, document});
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'window');
    Reflect.deleteProperty(globalThis, 'document');
  });
  return {window, document};
}

test('blur releases held keys without erasing test history or needing keyup', (t) => {
  const {window, document} = testPage(t);
  const {Initial, KeyDown, KeyUp} = TestKeyState;
  let keys = [KeyUp, KeyDown, Initial, KeyDown];
  const stop = whileTestFocused(() => () => {
    keys = releaseTestKeys(keys);
  });
  document.focused = false;
  window.dispatchEvent(new Event('blur'));
  assert.deepEqual(keys, [KeyUp, KeyUp, Initial, KeyUp]);
  stop();
});

test('testing runs once per focused, visible session and stops on cleanup', (t) => {
  const {window, document} = testPage(t);
  document.focused = false;
  const events: string[] = [];
  const stop = whileTestFocused(() => {
    events.push('start');
    return () => events.push('stop');
  });
  assert.deepEqual(events, []);
  document.focused = true;
  window.dispatchEvent(new Event('focus'));
  document.dispatchEvent(new Event('visibilitychange'));
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  window.dispatchEvent(new Event('blur'));
  window.dispatchEvent(new Event('focus'));
  assert.deepEqual(events, ['start', 'stop']);
  document.hidden = false;
  document.dispatchEvent(new Event('visibilitychange'));
  stop();
  window.dispatchEvent(new Event('focus'));
  assert.deepEqual(events, ['start', 'stop', 'start', 'stop']);
});
