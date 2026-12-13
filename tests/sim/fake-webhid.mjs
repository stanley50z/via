// Replaces navigator.hid with one simulated O2 for checking the real VIA UI
// without a keyboard. Loaded only by tests/sim/vite.config.ts, before any app
// code, so the page never sees real WebHID devices.
//
// The simulated keyboard keeps its EEPROM and firmware version in this
// origin's localStorage, so reloads keep its settings. A small panel in the
// corner can replug it or flash a new firmware version (factory settings).

import {SimulatedO2} from './o2-device.mjs';

const STORAGE_KEY = 'simulated-o2';

const load = () => {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
  } catch {
    return null;
  }
};

const saved = load();
const sim = new SimulatedO2(saved?.eeprom, saved?.firmwareVersion ?? 1);
const persist = () =>
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({eeprom: sim.eeprom, firmwareVersion: sim.firmwareVersion}),
  );
persist();

class SimulatedHIDDevice extends EventTarget {
  vendorId = 0x4f53;
  productId = 0x0002;
  productName = 'O2 (simulated)';
  collections = [{usagePage: 0xff60, usage: 0x61}];
  opened = false;
  async open() {
    this.opened = true;
  }
  async close() {
    this.opened = false;
  }
  async forget() {}
  async sendReport(_reportId, data) {
    if (!plugged || this !== device) throw new Error('Device unplugged');
    const reply = sim.handle(new Uint8Array(data.buffer ?? data));
    persist();
    // Replies arrive as a separate task, like a real device. MessageChannel
    // is not throttled in background tabs the way setTimeout is.
    afterTask(() => {
      const event = new Event('inputreport');
      event.data = new DataView(reply.buffer);
      event.reportId = 0;
      event.device = this;
      this.dispatchEvent(event);
    });
  }
}

const afterTask = (callback) => {
  const channel = new MessageChannel();
  channel.port1.onmessage = () => {
    channel.port1.close();
    callback();
  };
  channel.port2.postMessage(null);
};

let device = new SimulatedHIDDevice();
let plugged = true;
const hid = new EventTarget();
hid.getDevices = async () => (plugged ? [device] : []);
hid.requestDevice = async () => (plugged ? [device] : []);
Object.defineProperty(navigator, 'hid', {value: hid, configurable: true});

const fire = (type) => {
  const event = new Event(type);
  event.device = device;
  hid.dispatchEvent(event);
};

// A real replug gives the page a new HIDDevice object.
const replug = (beforeConnect) => {
  plugged = false;
  fire('disconnect');
  setTimeout(() => {
    beforeConnect?.();
    sim.reconnect();
    persist();
    device = new SimulatedHIDDevice();
    plugged = true;
    fire('connect');
    render();
  }, 500);
};

const panel = document.createElement('div');
panel.style.cssText =
  'position:fixed;right:12px;bottom:12px;z-index:9999;padding:10px 12px;' +
  'background:#1e1e1e;color:#ddd;border:1px dashed #e3b563;border-radius:6px;' +
  'font:13px/1.4 sans-serif;display:flex;flex-direction:column;gap:6px;max-width:260px';
const button = (label, onClick) => {
  const element = document.createElement('button');
  element.textContent = label;
  element.style.cssText =
    'font:13px sans-serif;padding:4px 8px;cursor:pointer;background:#333;' +
    'color:#eee;border:1px solid #666;border-radius:4px;text-align:left';
  element.onclick = onClick;
  return element;
};
// Release firmware reports 0x00MMmmpp; versions before that report 1.
const nextVersion = (v) => (v < 0x10000 ? 0x00020300 : v + 0x100);
const formatVersion = (v) =>
  v >= 0x10000 ? `${v >> 16}.${(v >> 8) & 0xff}.${v & 0xff}` : `${v}`;

const render = () => {
  panel.replaceChildren(
    Object.assign(document.createElement('b'), {
      textContent: `Simulated O2 · firmware version ${formatVersion(sim.firmwareVersion)}`,
    }),
    Object.assign(document.createElement('span'), {
      textContent: 'Test tool only. No real keyboard is used.',
    }),
    button('Unplug and replug', () => replug()),
    button('Reset settings, same firmware (like Bootmagic reset)', () =>
      replug(() => sim.reflash()),
    ),
    button(
      `Flash firmware version ${formatVersion(nextVersion(sim.firmwareVersion))} (factory settings)`,
      () =>
        replug(() => {
          sim.reflash();
          sim.firmwareVersion = nextVersion(sim.firmwareVersion);
        }),
    ),
    button('Reset simulator to version 1', () =>
      replug(() => {
        sim.reflash();
        sim.firmwareVersion = 1;
      }),
    ),
  );
};
render();
const mount = () => document.body.append(panel);
if (document.body) mount();
else addEventListener('DOMContentLoaded', mount);
