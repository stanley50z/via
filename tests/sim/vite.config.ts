import {defineConfig, mergeConfig} from 'vite';
import base from '../../vite.config';

// The real VIA dev server with a simulated O2 in place of WebHID, for checking
// UI flows without a keyboard. Run from the VIA checkout:
//   npx vite --config tests/sim/vite.config.ts
// then open http://127.0.0.1:43199/ (port registered in ~/LOCALHOST_PORTS.md).
// The page's only entry script is tests/sim/boot.mjs, which installs the
// simulator before importing VIA, and the server refuses any page that would
// load VIA directly.
const BOOT = '/tests/sim/boot.mjs';
// VIA's own entry tag, including the ?t= Vite adds after a reload and the
// base path (/config/via/) of the website's embedded copy.
const APP_ENTRY =
  /<script type="module" src="[^"]*\/src\/index\.tsx[^"]*"><\/script>/;

export default mergeConfig(
  base,
  defineConfig({
    plugins: [
      {
        name: 'simulated-o2',
        transformIndexHtml: {
          order: 'post',
          handler: (html) => {
            const page = html.replace(
              APP_ENTRY,
              `<script type="module" src="${BOOT}"></script>`,
            );
            if (!page.includes(BOOT) || page.includes('/src/index.tsx')) {
              throw new Error('Simulated O2 missing; refusing to serve VIA');
            }
            return page;
          },
        },
      },
    ],
    server: {host: '127.0.0.1', port: 43199, strictPort: true, open: false},
  }),
);
