import type {O2Profile} from '../../src/utils/o2-profile';

// The non-default O2 state behind tests/fixtures/o2-profile/full-profile.json.
// Every setting differs from the factory value, so a restore that skips one
// fails verification.

const keycodeSlot = (id: number, index: number, code: number) => ({
  channel: 0,
  id,
  data: [index, code >> 8, code & 0xff],
});

export const customO2Profile: O2Profile = {
  version: 1,
  values: [
    {channel: 0, id: 1, data: [3]}, // left: 8-way Mode
    {channel: 0, id: 2, data: [2]}, // right: Mouse Mode
    {channel: 0, id: 3, data: [2]},
    {channel: 0, id: 4, data: [3]},
    ...[0x1a, 0x04, 0x16, 0x07, 0x2c, 0xe1, 0x29, 0x2b].map((code, i) =>
      keycodeSlot(5, i, code),
    ),
    ...[0x52, 0x4f, 0x51, 0x50, 0x5210, 0x7e00, 0x0001, 0x0000].map(
      (code, i) => keycodeSlot(6, i, code),
    ),
    {channel: 0, id: 8, data: [1]}, // Gaming Mode on
    {channel: 0, id: 9, data: [1]},
    {channel: 0, id: 10, data: [0]},
    {channel: 0, id: 11, data: [1]},
    {channel: 0, id: 12, data: [1]},
    {channel: 0, id: 15, data: [2]}, // SOCD ESDF
    {channel: 0, id: 16, data: [3]}, // 8-way Keys: Custom (Keymap)
    {channel: 0, id: 17, data: [200]},
    {channel: 0, id: 18, data: [90]},
    {channel: 0, id: 19, data: [0]},
    {channel: 0, id: 20, data: [0]}, // Edge-aligned
    {channel: 0, id: 21, data: [35]},
    {channel: 0, id: 22, data: [1]},
    {channel: 0, id: 23, data: [1]},
    {channel: 0, id: 24, data: [1]}, // Legacy Mode
    {channel: 0, id: 26, data: [0]}, // SWM Toggle
    {channel: 0, id: 27, data: [25]}, // Auto Mouse 2.5 s
    {
      channel: 0,
      id: 30,
      data: [0, 30, 60, 100, 150, 200, 230, 255, 0, 10, 40, 90, 130, 180, 220, 255],
    },
    {
      channel: 0,
      id: 31,
      data: [0, 20, 50, 90, 140, 190, 225, 255, 0, 60, 80, 110, 150, 190, 230, 250],
    },
    {channel: 2, id: 1, data: [180]},
    {channel: 2, id: 2, data: [9]}, // Rainbow Swirl, which ignores hue writes
    {channel: 2, id: 3, data: [2]},
    {channel: 2, id: 4, data: [120, 200]},
  ],
};

// One changed key or more on every layer, including layer 10.
export const customLayerEdits: Record<number, Record<number, string>> = {
  0: {0: 'KC_ESC', 5: 'KC_BSPC', 30: 'MO(10)', 59: 'CUSTOM(0)'},
  1: {1: 'KC_F1', 2: 'KC_F2'},
  2: {3: 'KC_HOME'},
  3: {4: 'KC_END'},
  4: {5: 'KC_PGUP'},
  5: {6: 'KC_PGDN'},
  6: {7: 'KC_VOLU'},
  7: {8: 'KC_VOLD'},
  8: {9: 'KC_MUTE'},
  9: {10: 'KC_MS_BTN1', 11: 'KC_MS_BTN2'},
  10: {12: 'TO(0)', 13: 'CUSTOM(1)'},
};

export const customMacros = ['Hello{KC_ENT}', '{KC_LCTL,KC_C}'];
