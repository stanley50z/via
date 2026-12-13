# O2 VIA definition

The source for this bundle is `keyboards/os_keyboard_beta/via.json` in the
[O2 firmware repository](https://github.com/stanley50z/qmk_firmware), at the
firmware commit that VIA is released with.

## Custom keys

Controller buttons retain their existing positions, but display the Xbox input
names: A/B/X/Y, LB/RB, LT/RT, Back/Start, L3/R3 (stick presses), D-pad directions,
and Guide. Slots 17–31 say **No input** because they have no Xbox equivalent.
These keys remain in **Custom**, not Special.

The OS Keyboard VIA app adds MO(10) and TO(10) shortcuts at the end of O2's
Custom picker. These send the existing native QMK keycodes, exactly like entering
MO(10) or TO(10) through Any. They are not new custom-keycode indices and require
no firmware update. The source definition keeps all 33 existing custom entries;
stock VIA can still assign these layer actions through Any. Existing keycodes,
layout, and menus are unchanged.

If a manually imported definition overrides autoloading, import the revised
`via.json` to see the new controller labels. The shortcuts are app-side and do
not depend on replacing that definition.

## Updating the bundle

The source and its converted autoload asset,
`public/definitions/v3/1330839554.json`, are both kept in Git. Other generated
keyboard definitions stay ignored. Dev and production builds generate the
upstream definitions alongside the bundled O2 asset; no release download is
needed during builds. The application's definition-cache hash includes the
bundled O2 asset as well as the upstream hash, so label changes reach existing
users on reload without clearing their manually imported overrides.

Firmware, VIA and the website are released together. A firmware change that
alters the definition is copied here in the same coordinated change, and all
three are checked locally before the firmware release is tagged and published.
No workflow pulls definitions from published releases. From the VIA repository
root, with the firmware checked out next to it:

```bash
node scripts/sync-o2-definition.js ../qmk_firmware/keyboards/os_keyboard_beta/via.json
bun run test
bun run build
```

The script copies the source byte for byte and writes the converted autoload
asset. It refuses a definition for another keyboard. The PR build and the
main build both run `bun run test`, which checks that the autoload asset matches
its source. Merge the checked VIA definition first so the firmware and website
CI jobs can compare their copies with VIA's main branch.

Once the firmware tag has published its downloads, the website's **Deploy website**
workflow publishes the [hosted configurator](https://os-keyboard.com/config/) on AWS.
The optional standalone Cloudflare Pages target is separate from the O2 website.

Validation logs, failure stack traces, and browser evidence for the controller labels
are in `.codex-logs/issue-5/` (`tests.log`, `typecheck.log`, `build.log`, and
`browser.log`). Earlier bundling logs remain in `.codex-logs/o2-definition/`.
