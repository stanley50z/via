import {readFileSync} from 'node:fs';
import {createLayoutCodec} from '../../src/utils/profile-codec';
import type {ProfileTarget, RawLayout} from '../../src/utils/profile-file';
import {
  O2_COLS,
  O2_LAYERS,
  O2_MACRO_BUFFER_SIZE,
  O2_MACRO_COUNT,
  O2_ROWS,
  SimulatedO2,
} from './o2-device.mjs';

// Drives a SimulatedO2 the way VIA's KeyboardAPI does: the same command bytes,
// the same echo check, and the same slicing of custom-value replies.
export const simulatedApi = (device: SimulatedO2, kbAddr = 'sim-o2') => {
  const command = async (bytes: number[]) => {
    const reply = Array.from(device.handle(Uint8Array.from(bytes)));
    if (bytes.some((byte, i) => reply[i] !== byte)) {
      throw new Error(`Bad response to ${bytes}: ${reply}`);
    }
    return reply;
  };
  const chunks = (size: number) =>
    Array.from({length: Math.ceil(size / 28)}, (_, i) => i * 28);
  return {
    kbAddr,
    command,
    getCustomMenuValue: async (bytes: number[]) =>
      (await command([0x08, ...bytes])).slice(bytes.length),
    setCustomMenuValue: async (...bytes: number[]) => {
      await command([0x07, ...bytes]);
    },
    commitCustomMenu: async (channel: number) => {
      await command([0x09, channel]);
    },
    readKeymap: async () => {
      const size = O2_LAYERS * O2_ROWS * O2_COLS * 2;
      const bytes = (
        await Promise.all(
          chunks(size).map(async (offset) =>
            (
              await command([0x12, offset >> 8, offset & 0xff, Math.min(28, size - offset)])
            ).slice(4, 4 + Math.min(28, size - offset)),
          ),
        )
      ).flat();
      return Array.from({length: O2_LAYERS}, (_, layer) =>
        Array.from({length: O2_ROWS * O2_COLS}, (_, key) => {
          const i = (layer * O2_ROWS * O2_COLS + key) * 2;
          return (bytes[i] << 8) | bytes[i + 1];
        }),
      );
    },
    writeKeymap: async (keymap: number[][]) => {
      const bytes = keymap.flat().flatMap((code) => [code >> 8, code & 0xff]);
      for (const offset of chunks(bytes.length)) {
        const part = bytes.slice(offset, offset + 28);
        await command([0x13, offset >> 8, offset & 0xff, part.length, ...part]);
      }
    },
    readMacros: async () =>
      (
        await Promise.all(
          chunks(O2_MACRO_BUFFER_SIZE).map(async (offset) =>
            (await command([0x0e, offset >> 8, offset & 0xff, 28])).slice(4),
          ),
        )
      )
        .flat()
        .slice(0, O2_MACRO_BUFFER_SIZE),
    // Same sequence as KeyboardAPI.setMacroBytes.
    writeMacros: async (bytes: number[]) => {
      const last = O2_MACRO_BUFFER_SIZE - 1;
      await command([0x10]);
      await command([0x0f, last >> 8, last & 0xff, 1, 0xff]);
      for (const offset of chunks(bytes.length)) {
        const part = bytes.slice(offset, offset + 28);
        await command([0x0f, offset >> 8, offset & 0xff, part.length, ...part]);
      }
      await command([0x0f, last >> 8, last & 0xff, 1, 0x00]);
    },
  };
};

const o2Definition = JSON.parse(
  readFileSync('public/definitions/v3/1330839554.json', 'utf8'),
);

// A ProfileTarget for the simulated O2 with the protocol and keycode version
// that O2 firmware reports (VIA 13, QMK keycodes 9).
export const simulatedTarget = (device: SimulatedO2): ProfileTarget => {
  const api = simulatedApi(device);
  return {
    name: o2Definition.name,
    vendorProductId: o2Definition.vendorProductId,
    lighting: o2Definition.menus.includes('qmk_rgblight'),
    api,
    keysPerLayer: new Array(O2_LAYERS).fill(O2_ROWS * O2_COLS),
    macroCount: O2_MACRO_COUNT,
    codec: createLayoutCodec(13, 9, O2_MACRO_COUNT),
    readLayout: async (): Promise<RawLayout> => ({
      keymap: await api.readKeymap(),
      macros: await api.readMacros(),
    }),
    writeLayout: async ({keymap, macros}: RawLayout) => {
      await api.writeKeymap(keymap);
      if (macros) await api.writeMacros(macros);
    },
  };
};
