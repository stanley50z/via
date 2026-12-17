// Simulated O2 keyboard at the VIA raw-HID report level, for tests only.
//
// Node tests call `handle()` directly. Browser tests inject this file through
// `tests/sim/fake-webhid.mjs`, so the app's real KeyboardAPI talks to it.
// Behavior follows os_keyboard_beta/os_raw_hid.c, os_joystick.c and QMK's
// quantum/via.c and rgblight.c, including what each command persists:
// - Channel 0 sets persist immediately. In Hold, both modes persist as Keys.
// - Channel 2 (rgblight) sets are noeeprom until a channel 2 save.
// - With All Off, only keyboards with layer colors accept brightness changes.
//   Breathing ignores brightness and Rainbow Mood/Swirl ignore hue.
// `reconnect()` reloads runtime state from the simulated EEPROM, and
// `reflash()` restores factory EEPROM, like a new build date or a reset.
// The factory keymap is a fixed test pattern, not the real O2 keymap.

export const O2_ROWS = 10;
export const O2_COLS = 6;
export const O2_LAYERS = 11;
export const O2_MACRO_COUNT = 16;
export const O2_MACRO_BUFFER_SIZE = 1024;

const clone = (value) => JSON.parse(JSON.stringify(value));

const factoryKeymap = () =>
  Array.from({length: O2_LAYERS}, (_, layer) =>
    Array.from({length: O2_ROWS * O2_COLS}, (_, key) =>
      layer === 0 ? 0x04 + (key % 26) : 0x0001,
    ),
  );

export const factoryEeprom = () => ({
  keymap: factoryKeymap(),
  macros: new Array(O2_MACRO_BUFFER_SIZE).fill(0),
  kb: {legacy: 0, lxFlip: 0, lyFlip: 0, rxFlip: 0, ryFlip: 0, lSwap: 0, rSwap: 0},
  user: {
    modes: [0, 0],
    keyCounts: [4, 4],
    keys: [
      [0xe1, 0x2c, 0xe2, 0xe0, 0, 0, 0, 0],
      [0x52, 0x4f, 0x51, 0x50, 0, 0, 0, 0],
    ],
    gaming: 0,
    disableWin: 1,
    alignCenter: 1,
    threshold: 60,
    socd: 0,
    eightWay: 1,
    sens: [128, 128],
    swmHold: 0,
    autoMouse: 7,
    stickyDirections: 1,
    curves: [
      [0, 38, 67, 162, 207, 224, 239, 255, 0, 46, 57, 69, 120, 160, 200, 255],
      [0, 38, 67, 162, 207, 224, 239, 255, 0, 46, 57, 69, 120, 160, 200, 255],
    ],
  },
  rgb: {enable: 1, mode: 1, hue: 0, sat: 255, val: 255, speed: 0},
});

const BREATHING = [2, 5];
const RAINBOW_MOOD = [6, 8];
const RAINBOW_SWIRL = [9, 14];
const inRange = (mode, [min, max]) => mode >= min && mode <= max;

export class SimulatedO2 {
  constructor(eeprom = factoryEeprom(), firmwareVersion = 1, supportsStickySwipe = false, supportsLayerColors = false) {
    this.supportsLayerColors = supportsLayerColors;
    this.supportsStickySwipe = supportsStickySwipe;
    // Releases before 2.3.0 report VIA_FIRMWARE_VERSION 1.
    this.firmwareVersion = firmwareVersion;
    this.eeprom = clone(eeprom);
    this.reconnect();
  }

  // Power cycle: runtime state comes back from EEPROM.
  reconnect() {
    this.state = clone(this.eeprom);
    if (this.state.user.swmHold) this.state.user.modes = [1, 1];
  }

  // A new firmware build or EEPROM reset: factory settings on next boot.
  reflash() {
    this.eeprom = factoryEeprom();
    this.reconnect();
  }

  persistUser() {
    const user = clone(this.state.user);
    if (user.swmHold) user.modes = [1, 1];
    this.eeprom.user = user;
  }

  // Takes the 32-byte report after the report ID and returns the reply.
  handle(report) {
    const data = Array.from(report).slice(0, 32);
    while (data.length < 32) data.push(0);
    const s = this.state;
    const be16 = (offset) => (data[offset] << 8) | data[offset + 1];
    switch (data[0]) {
      case 0x01: // protocol version
        data[1] = 0x00;
        data[2] = 0x0d;
        break;
      case 0x02: // keyboard value
        if (data[1] === 0x01 || data[1] === 0x02) {
          data.fill(0, 2, 6);
        } else if (data[1] === 0x04) {
          // VIA_FIRMWARE_VERSION, 32-bit big-endian
          const v = this.firmwareVersion;
          [data[2], data[3], data[4], data[5]] = [v >>> 24, (v >> 16) & 0xff, (v >> 8) & 0xff, v & 0xff];
        } else if (data[1] === 0x06) {
          // QMK keycodes version 0x00000009
          data.fill(0, 2, 6);
          data[5] = 9;
        } else {
          data[0] = 0xff;
        }
        break;
      case 0x03:
        break;
      case 0x04: {
        const [layer, row, col] = data.slice(1, 4);
        const keycode = s.keymap[layer]?.[row * O2_COLS + col] ?? 0;
        data[4] = keycode >> 8;
        data[5] = keycode & 0xff;
        break;
      }
      case 0x05: {
        const [layer, row, col] = data.slice(1, 4);
        s.keymap[layer][row * O2_COLS + col] = be16(4);
        this.eeprom.keymap = clone(s.keymap);
        break;
      }
      case 0x07:
      case 0x08:
      case 0x09:
        this.customCommand(data);
        break;
      case 0x0a: // EEPROM reset takes effect on the next boot
        this.eeprom = factoryEeprom();
        break;
      case 0x0b:
        break;
      case 0x0c:
        data[1] = O2_MACRO_COUNT;
        break;
      case 0x0d:
        data[1] = O2_MACRO_BUFFER_SIZE >> 8;
        data[2] = O2_MACRO_BUFFER_SIZE & 0xff;
        break;
      case 0x0e: {
        const offset = be16(1);
        const size = data[3];
        for (let i = 0; i < size; i++) data[4 + i] = s.macros[offset + i] ?? 0;
        break;
      }
      case 0x0f: {
        const offset = be16(1);
        const size = data[3];
        for (let i = 0; i < size; i++) s.macros[offset + i] = data[4 + i];
        this.eeprom.macros = clone(s.macros);
        break;
      }
      case 0x10:
        s.macros.fill(0);
        this.eeprom.macros = clone(s.macros);
        break;
      case 0x11:
        data[1] = O2_LAYERS;
        break;
      case 0x12:
      case 0x13: {
        const offset = be16(1);
        const size = data[3];
        const flat = s.keymap.flat();
        for (let i = 0; i < size; i++) {
          const byte = offset + i;
          const index = byte >> 1;
          if (data[0] === 0x12) {
            data[4 + i] = byte & 1 ? flat[index] & 0xff : flat[index] >> 8;
          } else {
            const layer = Math.floor(index / (O2_ROWS * O2_COLS));
            const key = index % (O2_ROWS * O2_COLS);
            const old = s.keymap[layer][key];
            s.keymap[layer][key] =
              byte & 1 ? (old & 0xff00) | data[4 + i] : (data[4 + i] << 8) | (old & 0xff);
          }
        }
        if (data[0] === 0x13) this.eeprom.keymap = clone(s.keymap);
        break;
      }
      default:
        data[0] = 0xff;
    }
    return Uint8Array.from(data);
  }

  customCommand(data) {
    const [command, channel] = data;
    if (channel === 0) {
      if (command === 0x07) this.setJoystick(data);
      else if (command === 0x08) this.getJoystick(data);
      else {
        this.persistUser();
        this.eeprom.kb = clone(this.state.kb);
      }
    } else if (channel === 2) {
      if (command === 0x07) this.setRgb(data);
      else if (command === 0x08) this.getRgb(data);
      else this.eeprom.rgb = clone(this.state.rgb);
    } else {
      data[0] = 0xff;
    }
  }

  getJoystick(data) {
    const {user, kb} = this.state;
    const id = data[2];
    const v = data.slice(3);
    const scalar = {
      1: user.modes[0],
      2: user.modes[1],
      3: user.keyCounts[0],
      4: user.keyCounts[1],
      8: user.gaming,
      9: kb.lxFlip,
      10: kb.lyFlip,
      11: kb.rxFlip,
      12: kb.ryFlip,
      13: 1,
      15: user.socd,
      16: user.eightWay,
      17: user.sens[0],
      18: user.sens[1],
      19: user.disableWin,
      20: user.alignCenter,
      21: user.threshold,
      22: kb.lSwap,
      23: kb.rSwap,
      24: kb.legacy,
      26: user.swmHold,
      27: user.autoMouse,
      28: this.firmwareVersion >= 0x00020300 ? user.stickyDirections : 0,
      29: this.supportsStickySwipe ? (kb.stickySwipe ?? 1) : 0,
    };
    if (id === 5 || id === 6) {
      const keycode = user.keys[id - 5][v[0]];
      if (keycode === undefined) return void (data[0] = 0xff);
      data[4] = keycode >> 8;
      data[5] = keycode & 0xff;
    } else if (id === 30 || id === 31) {
      user.curves[id - 30].forEach((byte, i) => (data[3 + i] = byte));
    } else if (id === 32) {
      data.fill(0, 3, 7);
    } else if (id === 33 && this.supportsLayerColors) {
      const palette = kb.layerColors ?? [2,255,255,255,255,255,255,0,0,170,255,85,255,21,255,191,255,43,255,213,255,106,255,0,0,128,255,0,255];
      data.splice(3, palette.length, ...palette);
    } else {
      data[3] = scalar[id] ?? 0;
    }
  }

  setJoystick(data) {
    const {user, kb} = this.state;
    const id = data[2];
    const v = data.slice(3);
    let userChanged = true;
    let kbChanged = false;
    const setKb = (key) => {
      kb[key] = v[0];
      userChanged = false;
      kbChanged = true;
    };
    switch (id) {
      case 1:
      case 2:
        user.modes[id - 1] = v[0] & 3;
        break;
      case 3:
      case 4:
        if (v[0] < 1 || v[0] > 4) return void (data[0] = 0xff);
        user.keyCounts[id - 3] = v[0];
        break;
      case 5:
      case 6:
        if (v[0] >= 8) return void (data[0] = 0xff);
        user.keys[id - 5][v[0]] = (v[1] << 8) | v[2];
        break;
      case 8: user.gaming = v[0] ? 1 : 0; break;
      case 9: setKb('lxFlip'); break;
      case 10: setKb('lyFlip'); break;
      case 11: setKb('rxFlip'); break;
      case 12: setKb('ryFlip'); break;
      case 13:
        this.recenterCount = (this.recenterCount ?? 0) + 1;
        return;
      case 15: user.socd = v[0]; break;
      case 16: user.eightWay = v[0]; break;
      case 17: user.sens[0] = v[0]; break;
      case 18: user.sens[1] = v[0]; break;
      case 19: user.disableWin = v[0] ? 1 : 0; break;
      case 20: user.alignCenter = v[0] ? 1 : 0; break;
      case 21: user.threshold = v[0]; break;
      case 22: setKb('lSwap'); break;
      case 23: setKb('rSwap'); break;
      case 24: setKb('legacy'); break;
      case 25: {
        const factory = factoryEeprom();
        this.eeprom.user = factory.user;
        this.eeprom.kb = factory.kb;
        this.state.user = clone(factory.user);
        this.state.kb = clone(factory.kb);
        return;
      }
      case 26:
        user.swmHold = v[0] ? 1 : 0;
        if (user.swmHold) user.modes = [1, 1];
        break;
      case 27:
        user.autoMouse = v[0] >= 3 && v[0] <= 40 ? v[0] : 7;
        break;
      case 28:
        if (this.firmwareVersion < 0x00020300) return;
        user.stickyDirections = v[0];
        break;
      case 29:
        if (!this.supportsStickySwipe) return;
        if (v[0] !== 1 && v[0] !== 2) return void (data[0] = 0xff);
        setKb('stickySwipe');
        break;
      case 33:
        if (!this.supportsLayerColors) return;
        if (v[0] !== 1 && v[0] !== 2) return void (data[0] = 0xff);
        kb.layerColors = v.slice(0, 29);
        kbChanged = true;
        userChanged = false;
        break;
      case 30:
      case 31:
        user.curves[id - 30] = v.slice(0, 16);
        break;
      default:
        userChanged = false;
    }
    if (userChanged) this.persistUser();
    if (kbChanged) this.eeprom.kb = clone(kb);
  }

  getRgb(data) {
    const rgb = this.state.rgb;
    switch (data[2]) {
      case 1: data[3] = rgb.val; break;
      case 2: data[3] = rgb.enable ? rgb.mode : 0; break;
      case 3: data[3] = rgb.speed; break;
      case 4: data[3] = rgb.hue; data[4] = rgb.sat; break;
      default: break;
    }
  }

  setRgb(data) {
    const rgb = this.state.rgb;
    const v = data.slice(3);
    const sethsv = (hue, sat, val) => {
      if (!rgb.enable) return;
      if (inRange(rgb.mode, BREATHING)) val = rgb.val;
      if (inRange(rgb.mode, RAINBOW_MOOD) || inRange(rgb.mode, RAINBOW_SWIRL)) hue = rgb.hue;
      Object.assign(rgb, {hue, sat, val});
    };
    switch (data[2]) {
      case 1:
        if (!rgb.enable && this.supportsLayerColors) rgb.val = v[0];
        else sethsv(rgb.hue, rgb.sat, v[0]);
        break;
      case 2:
        if (v[0] === 0) rgb.enable = 0;
        else Object.assign(rgb, {enable: 1, mode: v[0]});
        break;
      case 3: rgb.speed = v[0]; break;
      case 4: sethsv(v[0], v[1], rgb.val); break;
      default: break;
    }
  }
}
