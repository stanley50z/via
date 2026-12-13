// The only entry script of the simulated-O2 page: VIA starts only after the
// simulator has replaced navigator.hid, so a simulator error stops the page
// instead of letting VIA reach real WebHID devices.
await import('./fake-webhid.mjs');
await import('/src/index.tsx');
