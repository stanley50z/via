import {getByteForCode, getByteToKey, getCodeForByte} from './key';
import deprecatedKeycodes from './key-to-byte/deprecated-keycodes';
import {getBasicKeyDict} from './key-to-byte/dictionary-store';
import {getMacroAPI} from './macro-api';
import {
  expressionToSequence,
  optimizedSequenceToRawSequence,
  rawSequenceToOptimizedSequence,
  sequenceToExpression,
} from './macro-api/macro-api.common';
import type {KeyboardAPI} from './keyboard-api';
import type {ViaSaveFile} from './o2-profile';
import type {RawLayout} from './profile-file';

// Converts save-file text (keycode names, macro expressions) to the bytes the
// keyboard stores and back, the same way VIA's keymap and macro editors do.
export const createLayoutCodec = (
  protocol: number,
  keycodesVersion: number | undefined,
  macroCount: number,
) => {
  const basicKeyToByte = getBasicKeyDict(protocol, keycodesVersion);
  const byteToKey = getByteToKey(basicKeyToByte);
  // Only the byte conversion of the macro API is used, never the keyboard.
  const macroApiFor = (bytes: number[]) =>
    getMacroAPI(protocol, keycodesVersion, {
      getMacroBytes: async () => bytes,
      getMacroCount: async () => macroCount,
    } as unknown as KeyboardAPI);
  const toByte = (code: string) =>
    getByteForCode(`${deprecatedKeycodes[code] ?? code}`, basicKeyToByte);
  const toCode = (byte: number) =>
    getCodeForByte(byte, basicKeyToByte, byteToKey) || '';

  return {
    encode: (file: ViaSaveFile): RawLayout => ({
      keymap: file.layers.map((layer) => layer.map(toByte)),
      macros: file.macros
        ? macroApiFor([]).rawKeycodeSequencesToMacroBytes(
            file.macros.map((expression) =>
              optimizedSequenceToRawSequence(expressionToSequence(expression)),
            ),
          )
        : undefined,
      encoders: file.encoders?.map((encoder) =>
        encoder.map(
          ([ccw, cw]) => [toByte(ccw), toByte(cw)] as [number, number],
        ),
      ),
    }),
    decode: async (layout: RawLayout) => ({
      macros: layout.macros
        ? (await macroApiFor(layout.macros).readRawKeycodeSequences()).map(
            (sequence) =>
              sequenceToExpression(rawSequenceToOptimizedSequence(sequence)),
          )
        : undefined,
      layers: layout.keymap.map((layer) => layer.map(toCode)),
      encoders: (layout.encoders ?? []).map((encoder) =>
        encoder.map(
          ([ccw, cw]) => [toCode(ccw), toCode(cw)] as [string, string],
        ),
      ),
    }),
  };
};

export type LayoutCodec = ReturnType<typeof createLayoutCodec>;
