import {useEffect, useState} from 'react';
import {TestKeyState} from 'src/types/types';
import {getIndexByEvent} from './key-event';
import {releaseTestKeys, whileTestFocused} from './test-focus';

// Track browser key events only while the tester has keyboard focus.
export const useGlobalKeys = (enableGlobalKeys: boolean) => {
  const selectedKeysState = useState<TestKeyState[]>([]);
  const [, setSelectedKeys] = selectedKeysState;

  useEffect(() => {
    if (!enableGlobalKeys) return;
    const handleKey = (evt: KeyboardEvent) => {
      evt.preventDefault();
      const index = getIndexByEvent(evt);
      if (index < 0 || evt.repeat) return;
      const state =
        evt.type === 'keydown' ? TestKeyState.KeyDown : TestKeyState.KeyUp;
      setSelectedKeys((keys) => {
        if (keys[index] === state) return keys;
        const next = keys.slice();
        next[index] = state;
        return next;
      });
    };

    return whileTestFocused(() => {
      window.addEventListener('keydown', handleKey);
      window.addEventListener('keyup', handleKey);
      return () => {
        window.removeEventListener('keydown', handleKey);
        window.removeEventListener('keyup', handleKey);
        setSelectedKeys(releaseTestKeys);
      };
    });
  }, [enableGlobalKeys]);
  return selectedKeysState;
};
