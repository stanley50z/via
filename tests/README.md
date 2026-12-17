# VIA tests

## Interface language

`language.test.ts` uses the real i18next engine and browser language detector.
It checks saved-choice precedence, browser preference order, Chinese regional
variants, English fallback, and OS Keyboard translations. All Chinese language
variants currently use the existing Simplified Chinese (`zh`) translation.

The UI language is independent of the host keyboard layout and never changes
firmware settings. Use the A/文 icon in VIA's top bar to override detection;
the choice is saved in the browser's `i18nextLng` localStorage entry.

Local verification artifacts are in `.codex-logs/language/`: `build.log`,
`tests.log`, `server.log`, `browser.log` (including any walkthrough stack traces),
`walkthrough.json`, and screenshots. This directory is ignored by Git.

## Macro recording

`keyboard-lock.test.ts` checks that macro recording starts and stops when
Keyboard Lock is refused or missing. Chrome refuses the lock inside the
website's `/config/` iframe, and only a top-level fullscreen page can capture
reserved keys such as Esc. Ordinary keys record either way.
`src/utils/keyboard-lock.ts` and this test are identical in the website's
embedded copy (`website/packages/via`); change both together.

## Hardware safety

Never change a physically connected keyboard's settings for testing. This includes
mode switches, sensitivity or curve writes, saves, resets, and restore commands.
Use offline firmware fixtures or explicitly simulated HID devices only. Browser
checks must run in an isolated context with real WebHID access blocked before
application code loads; do not test through the user's live VIA session.

Run `bun run test` from the VIA checkout. No keyboard or C compiler is needed for
these tests.

`fixtures/joystick-mouse.json` contains 7,035 reports captured by compiling the
current O2 firmware's `speed_curve_compute_tangents`, `speed_curve_lookup`, `os_mouse_radius_percent`, and
`adc_to_mouse_report` functions with a host C compiler. It records a SHA-256 of
those functions. It covers signed percentages -100 through 100, seven curves,
and sensitivities 0, 20, 67, 128, and 255. The response model deliberately retains
the firmware's fixed-point rounding and tangent scaling; the editor's smooth
floating-point preview is not the source of truth for the shaded region.

To recapture after an intentional firmware change:

```bash
python tests/capture-firmware-mouse.py ../qmk_firmware --cc gcc
bun run test
```

Pass the absolute path to a host GCC with `--cc` if it is not on PATH. The capture
script requires the O2 12-bit axis configuration (maximum 2047). Review changed
reference data against the firmware change before accepting it.

The tests also cover the 19%/sensitivity-67 regression, radial and older axis
cutoffs, saved versus draft curves, disjoint no-movement bands, raised curve
origins and invalid firmware settings. The indicator describes each joystick's
contribution; opposing reports from both joysticks can still cancel each other.

## Joystick pane modes and saves

O2 firmware saves every channel-0 set to EEPROM as it arrives, and a reload or
unplug runs no cleanup. The Joystick pane therefore never writes joystick
modes; it only notes that sticks move the pointer in Mouse Mode.
`joystick-pane.test.ts` mounts the real pane against the simulated O2 with a
minimal React renderer (`react-reconciler`, no DOM). It checks that opening the
pane sends no writes and the modes survive a simulated reboot, that Save Left
Curve and Save Both store the expected 16-byte curves, and that failed curve or
sensitivity writes are reported instead of shown as saved. The website's
embedded copy has its own version of this test; change both together.

## O2 profile backup and restore

The layer editor and profile backups share a 29-byte payload on channel 0, ID 33.
Byte 0 is 1 for off or 2 for on. Bytes 1–6 select keys in row order, left half
first. Bytes 7–8 select which layers inherit underglow. Bytes 9–28 are the ten
hue and saturation pairs. A zero first byte identifies older firmware. Those
boards allow previews only and omit this field from backups.

`o2-profile.test.ts` runs Save + Load and the automatic backups against
`sim/o2-device.mjs`, a simulated O2 that answers VIA's raw-HID reports with the
firmware's save rules (Hold saves Keys Mode, lighting changes apply only while
lighting is on and persist on save). The Node tests cover the file round trip,
older layout-only files, invalid files, the stored joystick modes, the lighting
write order, and the offer to carry settings to a new firmware version.

`fixtures/o2-profile/` holds the files shared byte for byte with the website's
embedded VIA (`website/packages/via`). Regenerate them only together with that
copy: `node --import tsx tests/sim/write-o2-fixtures.ts`.

To try the real VIA UI with the simulated O2 instead of a keyboard, run
`npx vite --config tests/sim/vite.config.ts` and open http://127.0.0.1:43199/
in a browser profile that has no WebHID permissions, for example a fresh
headless Chrome started with `--user-data-dir=<temp dir> --disable-features=WebHID`.
The page's only entry script is `sim/boot.mjs`, which installs the simulator
before importing VIA, so a simulator error stops the page instead of reaching
real WebHID. The server refuses any page that would load VIA directly. A panel in the corner replugs the keyboard, resets
its settings on the same firmware version, or flashes the next release
version (1, then 2.3.0, 2.4.0, ...) with factory settings.

The automatic backup keeps one backup per firmware version, as reported by
`VIA_FIRMWARE_VERSION` (`0x00020300` is shown as 2.3.0). The first change after
each connect keeps the replaced backup as that version's previous copy. When
a keyboard connects with settings that differ from its version's backup in
more than the SWM-toggled joystick modes and Gaming Mode, backups pause until
the user restores or keeps. Restore Defaults and EEPROM reset never update
the backup.

Browser checks save logs and screenshots under `.codex-logs/o2-profile/` at the repository root.
