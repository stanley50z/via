import stringify from 'json-stringify-pretty-compact';
import type {KeyboardAPI} from './keyboard-api';

// The o2Profile file contract shared with the website's embedded VIA
// (website/packages/via). Both apps must write byte-identical files, so change
// it only together with that copy.

export const O2_VENDOR_PRODUCT_ID = 0x4f530002;
export const O2_PROFILE_VERSION = 1;

const JOYSTICK_CHANNEL = 0;
const RGBLIGHT_CHANNEL = 2;
const LEFT_MODE_ID = 1;
const RIGHT_MODE_ID = 2;
const SWITCH_MODE_BEHAVIOR_ID = 26;
const STICKY_DIRECTIONS_ID = 28;
const RGBLIGHT_BRIGHTNESS_ID = 1;
const RGBLIGHT_EFFECT_ID = 2;
const RGBLIGHT_SPEED_ID = 3;
const RGBLIGHT_COLOR_ID = 4;
const KEYS_MODE = 1;
const HOLD_BEHAVIOR = 1;
const STATIC_LIGHT_EFFECT = 1;
const JOYSTICK_KEYCODE_SLOTS = 8;
const KEYCODE_IDS = [5, 6];

export type O2ProfileValue = {channel: number; id: number; data: number[]};
export type O2Profile = {
  version: typeof O2_PROFILE_VERSION;
  values: O2ProfileValue[];
};

// Existing VIA layout fields first, in VIA's order; o2Profile only for O2.
export type ViaSaveFile = {
  name: string;
  vendorProductId: number;
  macros?: string[];
  layers: string[][];
  encoders?: [string, string][][];
  o2Profile?: O2Profile;
};

type Field = {channel: number; id: number; index?: number; length: number};

const single = (id: number): Field => ({
  channel: JOYSTICK_CHANNEL,
  id,
  length: 1,
});
const keycodeSlots = (id: number): Field[] =>
  Array.from({length: JOYSTICK_KEYCODE_SLOTS}, (_, index) => ({
    channel: JOYSTICK_CHANNEL,
    id,
    index,
    length: 3,
  }));

// Every persisted O2 setting, in file order. Left out: current key (7),
// Recenter (13), display info (14), Restore Defaults (25) and raw axes (32).
const JOYSTICK_FIELDS: Field[] = [
  ...[1, 2, 3, 4].map(single),
  ...KEYCODE_IDS.flatMap((id) => keycodeSlots(id)),
  ...[8, 9, 10, 11, 12, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 26, 27].map(
    single,
  ),
  single(STICKY_DIRECTIONS_ID),
  {channel: JOYSTICK_CHANNEL, id: 30, length: 16},
  {channel: JOYSTICK_CHANNEL, id: 31, length: 16},
];

// VIA's built-in qmk_rgblight menu values.
const LIGHTING_FIELDS: Field[] = [
  {channel: RGBLIGHT_CHANNEL, id: RGBLIGHT_BRIGHTNESS_ID, length: 1},
  {channel: RGBLIGHT_CHANNEL, id: RGBLIGHT_EFFECT_ID, length: 1},
  {channel: RGBLIGHT_CHANNEL, id: RGBLIGHT_SPEED_ID, length: 1},
  {channel: RGBLIGHT_CHANNEL, id: RGBLIGHT_COLOR_ID, length: 2},
];

export const getO2ProfileFields = (lighting: boolean) =>
  lighting ? [...JOYSTICK_FIELDS, ...LIGHTING_FIELDS] : JOYSTICK_FIELDS;

// Lighting is part of the profile only when the definition shows its menu.
export const definitionHasLighting = (definition: {menus?: unknown[]}) =>
  !!definition.menus?.includes('qmk_rgblight');

// Names one entry, such as "0:17" or "0:5[3]" for an indexed keycode slot.
export const describeO2Value = ({channel, id, data}: O2ProfileValue) =>
  channel === JOYSTICK_CHANNEL && KEYCODE_IDS.includes(id)
    ? `${channel}:${id}[${data[0]}]`
    : `${channel}:${id}`;

const findField = (fields: Field[], value: O2ProfileValue) =>
  fields.findIndex(
    (field) =>
      field.channel === value.channel &&
      field.id === value.id &&
      (field.index === undefined || field.index === value.data[0]),
  );

export type O2ProfileAPI = Pick<
  KeyboardAPI,
  'kbAddr' | 'getCustomMenuValue' | 'setCustomMenuValue' | 'commitCustomMenu'
>;

const CUSTOM_MENU_SET_VALUE = 0x07;
const EEPROM_RESET = 0x0a;
const RESTORE_DEFAULTS_ID = 25;

// True for the VIA writes that reset O2 settings: Restore Defaults and an
// EEPROM reset. Automatic backups do not record their result.
export const isO2ResetWrite = (command: number, bytes: number[]) =>
  command === EEPROM_RESET ||
  (command === CUSTOM_MENU_SET_VALUE &&
    bytes[0] === JOYSTICK_CHANNEL &&
    bytes[1] === RESTORE_DEFAULTS_ID);

// Shows 0x00020300 as "2.3.0"; older firmware reports a plain number such as 1.
export const formatFirmwareVersion = (version: number) =>
  version >= 0x10000
    ? `${version >> 16}.${(version >> 8) & 0xff}.${version & 0xff}`
    : `${version}`;

// The joystick preview switches both joysticks to Mouse Mode while it is open.
// It registers the modes it replaced here so backups store those instead.
const temporaryModes = new Map<string, {left: number; right: number}>();

export const setTemporaryJoystickModes = (
  kbAddr: string,
  persisted: {left: number; right: number} | null,
) => {
  if (persisted) temporaryModes.set(kbAddr, persisted);
  else temporaryModes.delete(kbAddr);
};

// Reads the settings the keyboard keeps across power cycles, in file order.
export const readO2Profile = async (
  api: O2ProfileAPI,
  lighting: boolean,
): Promise<O2Profile> => {
  const fields = getO2ProfileFields(lighting);
  const responses = await Promise.all(
    fields.map(({channel, id, index}) =>
      api.getCustomMenuValue(
        index === undefined ? [channel, id] : [channel, id, index],
      ),
    ),
  );
  const values = fields.map(({channel, id, index, length}, i) => ({
    channel,
    id,
    // Responses start at the last command byte: the value ID, or the index.
    data: Array.from(
      index === undefined
        ? responses[i].slice(1, 1 + length)
        : responses[i].slice(0, length),
    ),
  }));
  const mode = (id: number) =>
    values.find((v) => v.channel === JOYSTICK_CHANNEL && v.id === id)!;
  const preview = temporaryModes.get(api.kbAddr);
  if (preview) {
    mode(LEFT_MODE_ID).data = [preview.left];
    mode(RIGHT_MODE_ID).data = [preview.right];
  }
  // In Hold, firmware saves Keys Mode; the live mode is the held SWM state.
  if (mode(SWITCH_MODE_BEHAVIOR_ID).data[0] === HOLD_BEHAVIOR) {
    mode(LEFT_MODE_ID).data = [KEYS_MODE];
    mode(RIGHT_MODE_ID).data = [KEYS_MODE];
  }
  // Older firmware returns zero for unknown IDs. Omit unsupported settings from backups.
  const supported = values.filter(
    (v) => v.channel !== JOYSTICK_CHANNEL || v.id !== STICKY_DIRECTIONS_ID || v.data[0] !== 0,
  );
  return {version: O2_PROFILE_VERSION, values: supported};
};

const isByte = (value: unknown) =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 255;

// Checks an o2Profile from a file against this keyboard's fields. A file
// with any unknown, duplicate or malformed entry must not be restored at all.
export const parseO2Profile = (
  raw: unknown,
  lighting: boolean,
): {profile: O2Profile} | {error: string} => {
  const candidate = raw as Partial<O2Profile> | null;
  if (!candidate || typeof candidate !== 'object') {
    return {error: 'o2Profile is not an object'};
  }
  if (candidate.version !== O2_PROFILE_VERSION) {
    return {error: `unsupported o2Profile version ${candidate.version}`};
  }
  if (!Array.isArray(candidate.values)) {
    return {error: 'o2Profile.values is not an array'};
  }
  const fields = getO2ProfileFields(lighting);
  const seen = new Set<string>();
  const values: O2ProfileValue[] = [];
  for (const entry of candidate.values as unknown[]) {
    const value = entry as O2ProfileValue;
    if (
      !value ||
      !Number.isInteger(value.channel) ||
      !Number.isInteger(value.id) ||
      !Array.isArray(value.data) ||
      !value.data.every(isByte)
    ) {
      return {error: `malformed entry ${JSON.stringify(entry)}`};
    }
    const fieldIndex = findField(fields, value);
    const field = fields[fieldIndex];
    if (!field) {
      return {error: `unknown entry ${value.channel}:${value.id}`};
    }
    if (value.data.length !== field.length) {
      return {error: `wrong data length for ${value.channel}:${value.id}`};
    }
    const key = describeO2Value(value);
    if (seen.has(key)) {
      return {error: `duplicate entry ${key}`};
    }
    seen.add(key);
    values.push({channel: value.channel, id: value.id, data: [...value.data]});
  }
  return {profile: {version: O2_PROFILE_VERSION, values}};
};

const sortByFields = (values: O2ProfileValue[], fields: Field[]) =>
  [...values].sort((a, b) => findField(fields, a) - findField(fields, b));

// Returns the HID set commands for a restore, in the order the firmware needs.
// Switch Mode Behavior goes first because choosing Hold forces Keys Mode.
// Lighting is written under Static Light because the firmware ignores color
// and brightness while lighting is off, and some effects ignore hue or val.
export const getO2RestoreCommands = (profile: O2Profile): number[][] => {
  const fields = getO2ProfileFields(true);
  const sorted = sortByFields(profile.values, fields);
  const joystick = sorted.filter((v) => v.channel === JOYSTICK_CHANNEL);
  const behavior = joystick.filter((v) => v.id === SWITCH_MODE_BEHAVIOR_ID);
  const lighting = sorted.filter((v) => v.channel === RGBLIGHT_CHANNEL);
  const effect = lighting.find((v) => v.id === RGBLIGHT_EFFECT_ID);
  const lightingOrder = effect
    ? [
        {...effect, data: [STATIC_LIGHT_EFFECT]},
        ...[
          RGBLIGHT_BRIGHTNESS_ID,
          RGBLIGHT_COLOR_ID,
          RGBLIGHT_SPEED_ID,
        ].flatMap((id) => lighting.filter((v) => v.id === id)),
        effect,
      ]
    : lighting;
  return [
    ...behavior,
    ...joystick.filter((v) => v.id !== SWITCH_MODE_BEHAVIOR_ID),
    ...lightingOrder,
  ].map(({channel, id, data}) => [channel, id, ...data]);
};

// Writes the profile and saves each channel. Verify with readO2Profile.
export const writeO2Profile = async (api: O2ProfileAPI, profile: O2Profile) => {
  const commands = getO2RestoreCommands(profile);
  const channels = [...new Set(commands.map(([channel]) => channel))];
  for (const channel of channels) {
    for (const command of commands.filter(([c]) => c === channel)) {
      await api.setCustomMenuValue(...command);
    }
    await api.commitCustomMenu(channel);
  }
};

// Lists every expected entry the keyboard reports differently.
export const diffO2Profile = (expected: O2Profile, actual: O2Profile) => {
  const actualData = new Map(
    actual.values.map((value) => [describeO2Value(value), value.data.join()]),
  );
  return expected.values.filter(
    (value) => actualData.get(describeO2Value(value)) !== value.data.join(),
  );
};

// Serializes a save file with the key order both apps use.
export const serializeSaveFile = ({
  name,
  vendorProductId,
  macros,
  layers,
  encoders,
  o2Profile,
}: ViaSaveFile) =>
  stringify({
    name,
    vendorProductId,
    macros,
    layers,
    encoders,
    ...(o2Profile && {
      o2Profile: {
        version: o2Profile.version,
        values: o2Profile.values.map(({channel, id, data}) => ({
          channel,
          id,
          data,
        })),
      },
    }),
  });
