import type {VIADefinitionV2, VIADefinitionV3} from '@the-via/reader';
import {useDispatch} from 'react-redux';
import {KeyboardAPI, KeyboardValue} from './keyboard-api';
import {useEffect, useState} from 'react';
import {setTestMatrixEnabled} from 'src/store/settingsSlice';
import {ConnectedDevice, TestKeyState} from 'src/types/types';
import {releaseTestKeys, whileTestFocused} from './test-focus';

// Read a fresh matrix on focus and keep previously tested keys highlighted.
export const useMatrixTest = (
  startTest: boolean,
  api?: KeyboardAPI,
  device?: ConnectedDevice,
  selectedDefinition?: VIADefinitionV2 | VIADefinitionV3,
) => {
  const selectedKeyArr = useState<TestKeyState[]>([]);
  const [, setSelectedKeys] = selectedKeyArr;
  const dispatch = useDispatch();
  const protocol = device?.protocol;

  useEffect(() => {
    if (!startTest || !api || protocol === undefined || !selectedDefinition) {
      return;
    }
    const {cols, rows} = selectedDefinition.matrix;
    const bytesPerRow = Math.ceil(cols / 8);
    const rowsPerQuery = Math.floor(28 / bytesPerRow);
    const preventDefault = (evt: KeyboardEvent) => evt.preventDefault();

    return whileTestFocused(() => {
      // An outstanding HID read can outlive this focus session.
      let active = true;
      const poll = async () => {
        let previous: number[] = [];
        while (active) {
          const current: number[] = [];
          for (let offset = 0; offset < rows; offset += rowsPerQuery) {
            const bytes = await api.getKeyboardValue(
              KeyboardValue.SWITCH_MATRIX_STATE,
              protocol >= 12 ? [offset] : [],
              Math.min(rows - offset, rowsPerQuery) * bytesPerRow,
            );
            if (!active) return;
            current.push(...bytes);
          }

          if (current.some((byte, i) => byte !== (previous[i] ?? 0))) {
            setSelectedKeys((keys) =>
              Array.from({length: rows * cols}, (_, index) => {
                const row = Math.floor(index / cols);
                const col = index % cols;
                // VIA sends each row's most significant byte first.
                const byte = (row + 1) * bytesPerRow - 1 - Math.floor(col / 8);
                if (current[byte] & (1 << (col % 8))) {
                  return TestKeyState.KeyDown;
                }
                return keys[index] === TestKeyState.KeyDown
                  ? TestKeyState.KeyUp
                  : keys[index] ?? TestKeyState.Initial;
              }),
            );
            previous = current;
          }
          await api.timeout(20);
        }
      };

      window.addEventListener('keydown', preventDefault);
      window.addEventListener('keyup', preventDefault);
      poll().catch(() => {
        if (active) dispatch(setTestMatrixEnabled(false));
      });
      return () => {
        active = false;
        window.removeEventListener('keydown', preventDefault);
        window.removeEventListener('keyup', preventDefault);
        setSelectedKeys(releaseTestKeys);
      };
    });
  }, [startTest, selectedDefinition, api, protocol, dispatch]);

  return selectedKeyArr;
};
