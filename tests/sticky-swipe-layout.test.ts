import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {test} from 'node:test';
import {createInstance} from 'i18next';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import en from '../src/locales/en.json';
import zh from '../src/locales/zh.json';

// Use the same styled-components entry point in both configurators.
const load = createRequire(resolve('package.json'));
const {O2JoystickSettings}: typeof import('../src/components/panes/configure-panes/custom/o2-joystick-settings') =
  load('./src/components/panes/configure-panes/custom/o2-joystick-settings');

// The menu generator removes unsupported controls before grouping them.
function renderSettings(supported: boolean) {
  const ids = ['id_joystick_Lmode', 'id_joystick_key_threshold', 'id_sticky_directions'];
  if (supported) ids.push('id_sticky_swipe');
  const Field = ({content}: {content: string[]}) => createElement('div', null, content[0]);
  const controls = ids.map((id) => createElement(Field, {key: id, content: [id]}));
  return renderToStaticMarkup(createElement(O2JoystickSettings, {controls}));
}

test('Keys Mode places the swipe toggle and release hint together only on supported boards', async () => {
  const i18n = createInstance();
  await i18n.use(load('react-i18next').initReactI18next).init({
    lng: 'en',
    resources: {en: {translation: en}, zh: {translation: zh}},
  });
  for (const [language, hint, physical] of [
    ['en', 'Swipe without clicking', 'press and release a physical key'],
    ['zh', '回正后释放', '按下并松开实体键'],
  ]) {
    await i18n.changeLanguage(language);
    const html = renderSettings(true);
    const section = html.split(`aria-label="${i18n.t('Keys Mode')}"`)[1].split('</section>')[0];
    const positions = ['id_sticky_directions', 'id_sticky_swipe', hint, 'id_joystick_key_threshold']
      .map((text) => section.indexOf(text));
    assert.ok(positions.every((pos, i) => pos >= 0 && (!i || pos > positions[i - 1])), section);
    assert.ok(section.includes(physical));
    const older = renderSettings(false);
    assert.ok(!older.includes('id_sticky_swipe') && !older.includes(hint));
  }
});
