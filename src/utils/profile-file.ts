import type {LayoutCodec} from './profile-codec';
import {
  O2_VENDOR_PRODUCT_ID,
  O2Profile,
  O2ProfileValue,
  O2ProfileAPI,
  ViaSaveFile,
  diffO2Profile,
  parseO2Profile,
  readO2Profile,
  writeO2Profile,
} from './o2-profile';

// Saves, checks and restores VIA save files, with the O2 settings when the
// keyboard is an O2. The app adapts Redux and KeyboardAPI to ProfileTarget;
// tests adapt the simulated O2 in tests/sim.

// Keymap, macros and encoders as the keyboard stores them.
export type RawLayout = {
  keymap: number[][];
  macros?: number[];
  encoders?: [number, number][][];
};

export type ProfileTarget = {
  name: string;
  vendorProductId: number;
  lighting: boolean;
  api: O2ProfileAPI;
  keysPerLayer: number[];
  // Undefined when the keyboard has no macro support.
  macroCount?: number;
  readLayout(): Promise<RawLayout>;
  writeLayout(layout: RawLayout): Promise<void>;
  codec: LayoutCodec;
};

export const isO2 = (vendorProductId: number) =>
  vendorProductId === O2_VENDOR_PRODUCT_ID;

// Reads everything the keyboard keeps, ready for serializeSaveFile.
export const captureProfile = async (
  target: ProfileTarget,
): Promise<ViaSaveFile> => {
  const {macros, layers, encoders} = await target.codec.decode(
    await target.readLayout(),
  );
  const o2Profile = isO2(target.vendorProductId)
    ? await readO2Profile(target.api, target.lighting)
    : undefined;
  return {
    name: target.name,
    vendorProductId: target.vendorProductId,
    macros,
    layers,
    encoders,
    ...(o2Profile && {o2Profile}),
  };
};

// Translation keys with interpolation values, shown to the user as-is.
export type ProfileMessage = {key: string; values?: Record<string, string>};

// Accepts a file only if every part of it fits this keyboard, so a restore
// never half-applies. Files without o2Profile restore the layout only.
export const parseSaveFile = (
  text: string,
  target: ProfileTarget,
): {file: ViaSaveFile} | {error: ProfileMessage; reason?: string} => {
  let file: ViaSaveFile;
  try {
    file = JSON.parse(text);
  } catch (e) {
    return {error: {key: 'Could not load file: invalid data.'}, reason: `${e}`};
  }
  if (
    !file ||
    typeof file.name !== 'string' ||
    !Array.isArray(file.layers) ||
    !file.vendorProductId
  ) {
    return {error: {key: 'Could not load file: invalid data.'}};
  }
  if (file.vendorProductId !== target.vendorProductId) {
    return {
      error: {
        key: 'Could not import layout. This file was created for a different keyboard: {{name}}',
        values: {name: file.name},
      },
    };
  }
  if (
    file.layers.length > target.keysPerLayer.length ||
    file.layers.some(
      (layer, i) =>
        !Array.isArray(layer) || layer.length !== target.keysPerLayer[i],
    )
  ) {
    return {
      error: {
        key: 'Could not import layout: incorrect number of keys in one or more layers.',
      },
    };
  }
  if (
    target.macroCount !== undefined &&
    file.macros &&
    file.macros.length !== target.macroCount
  ) {
    return {
      error: {key: 'Could not import layout: incorrect number of macros.'},
    };
  }
  if (file.o2Profile !== undefined) {
    const parsed = isO2(target.vendorProductId)
      ? parseO2Profile(file.o2Profile, target.lighting)
      : {error: 'o2Profile on a keyboard that is not an O2'};
    if ('error' in parsed) {
      return {
        error: {
          key: 'Could not load file: the O2 settings are invalid or from a newer version.',
        },
        reason: parsed.error,
      };
    }
    file = {...file, o2Profile: parsed.profile};
  }
  return {file};
};

const sameBytes = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

// A part of the profile the keyboard reports differently after writing.
export type Mismatch =
  | {kind: 'layer'; layer: number}
  | {kind: 'macros'}
  | {kind: 'encoders'}
  | {kind: 'setting'; value: O2ProfileValue};

export type RestoreResult = {
  // Number of layers, macro buffers and O2 settings checked after writing.
  checked: number;
  mismatches: Mismatch[];
};

// Writes a parsed file, then reads the keyboard back and compares.
export const restoreProfile = async (
  target: ProfileTarget,
  file: ViaSaveFile,
): Promise<RestoreResult> => {
  const expected = target.codec.encode(file);
  const current = await target.readLayout();
  // Layers missing from the file keep their current keys, as before.
  const layout: RawLayout = {
    keymap: current.keymap.map((layer, i) => expected.keymap[i] ?? layer),
    macros:
      target.macroCount !== undefined && file.macros
        ? expected.macros
        : undefined,
    encoders: file.encoders?.length ? expected.encoders : undefined,
  };
  await target.writeLayout(layout);
  if (file.o2Profile) {
    await writeO2Profile(target.api, file.o2Profile);
  }
  return verifyProfile(target, layout, file.o2Profile);
};

const verifyProfile = async (
  target: ProfileTarget,
  layout: RawLayout,
  o2Profile?: O2Profile,
): Promise<RestoreResult> => {
  const actual = await target.readLayout();
  const mismatches: Mismatch[] = [];
  layout.keymap.forEach((layer, i) => {
    if (!sameBytes(layer, actual.keymap[i])) {
      mismatches.push({kind: 'layer', layer: i});
    }
  });
  if (layout.macros && !sameMacros(layout.macros, actual.macros)) {
    mismatches.push({kind: 'macros'});
  }
  if (layout.encoders && !sameBytes(layout.encoders, actual.encoders)) {
    mismatches.push({kind: 'encoders'});
  }
  let checked = layout.keymap.length + (layout.macros ? 1 : 0);
  if (o2Profile) {
    const readBack = await readO2Profile(target.api, target.lighting);
    diffO2Profile(o2Profile, readBack).forEach((value) =>
      mismatches.push({kind: 'setting', value}),
    );
    checked += o2Profile.values.length;
  }
  return {checked, mismatches};
};

// The macro buffer after the written bytes is cleared, so compare the prefix
// and require the rest to be empty.
const sameMacros = (expected: number[], actual: number[] = []) =>
  expected.every((byte, i) => actual[i] === byte) &&
  actual.slice(expected.length).every((byte) => byte === 0);
