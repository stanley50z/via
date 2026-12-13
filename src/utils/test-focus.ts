import {TestKeyState} from 'src/types/types';

// A shortcut can move focus before the browser delivers its keyup.
export function releaseTestKeys(keys: TestKeyState[]) {
  return keys.map((key) =>
    key === TestKeyState.KeyDown ? TestKeyState.KeyUp : key,
  );
}

// Start one keyboard test session for each period of visible window focus.
export function whileTestFocused(start: () => () => void) {
  let stop: (() => void) | undefined;
  const pause = () => {
    stop?.();
    stop = undefined;
  };
  const sync = () => {
    if (document.hidden || !document.hasFocus()) {
      pause();
    } else {
      stop ??= start();
    }
  };

  window.addEventListener('blur', pause);
  window.addEventListener('focus', sync);
  document.addEventListener('visibilitychange', sync);
  sync();
  return () => {
    window.removeEventListener('blur', pause);
    window.removeEventListener('focus', sync);
    document.removeEventListener('visibilitychange', sync);
    pause();
  };
}
