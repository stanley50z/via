import React from 'react';
import {useTranslation} from 'react-i18next';
import styled from 'styled-components';
import {ControlRow, Detail, Label} from '../../grid';
import {AccentButton} from '../../../inputs/accent-button';

const Settings = styled.div`
  container-type: inline-size;
  width: 100%;
  box-sizing: border-box;
  padding: 5px 0;
`;

const Heading = styled.h3`
  display: flex;
  align-items: center;
  gap: 12px;
  grid-column: 1 / -1;
  margin: 0;
  color: var(--color_accent);
  font-size: 15px;
  font-weight: 600;
  line-height: 24px;

  &::after {
    content: '';
    flex: 1;
    border-top: 1px solid currentColor;
    opacity: 0.5;
  }
`;

const SwipeHint = styled.p`
  margin: 0;
  padding: 0 0 7px;
  border-bottom: 1px solid var(--border_color_cell);
  color: var(--color_label-highlighted);
  font-size: 13px;
  line-height: 1.4;
`;

const Section = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: clamp(20px, 3cqw, 56px);
  padding: 0 clamp(4px, 1.2cqw, 24px);

  & + & {
    margin-top: 6px;
  }

  ${ControlRow} {
    max-width: none;
    min-height: 40px;
    align-items: center;
    font-size: clamp(15px, 1.3cqw, 18px);
    gap: 12px;
    line-height: 1.2;
    padding: 3px 0;
  }

  ${Label} {
    color: var(--color_label-highlighted);
  }

  ${Detail} {
    min-width: 0;
    justify-content: flex-end;
  }

  [data-setting='id_sticky_swipe'] {
    border-bottom: 0;
  }

  [data-setting='id_joystick_recenter'] ${Detail} {
    flex-direction: row-reverse;
    gap: 12px;
    font-size: 14px;
  }

  ${Detail}:has(input[type='range']),
  ${Detail}:has([role='combobox']) {
    flex: 0 0 clamp(175px, 21cqw, 250px);
  }

  ${Detail} > span:has(input[type='range']) {
    width: 100%;
    min-width: 0;
  }

  input[type='range'] {
    flex: 1;
    min-width: 0;
  }

  ${Detail} > div:has([role='combobox']) {
    min-width: 0;
  }

  ${Detail} .via-select__control {
    width: 100%;
    min-height: 32px;
  }

  ${Detail} .via-select__indicator {
    padding-block: 5px;
  }

  ${AccentButton} {
    height: 32px;
    line-height: 30px;
    font-size: inherit;
  }

  @container (max-width: 795px) {
    ${ControlRow}:has([role='combobox'], input[type='range']) {
      flex-direction: column;
      align-items: stretch;
      gap: 4px;
    }

    ${Detail}:has(input[type='range']),
    ${Detail}:has([role='combobox']) {
      flex-basis: auto;
    }
  }

  @container (max-width: 550px) {
    grid-template-columns: minmax(0, 1fr);
  }
`;

type Control = React.ReactElement<{content: string | readonly unknown[]}>;

// Group by command ID so translations and hidden controls never shift a setting into another group.
export function O2JoystickSettings({controls}: {controls: Control[]}) {
  const {t} = useTranslation();
  const remaining = new Set(controls);
  function take(...names: string[]) {
    return names.map((name) => {
      const control = controls.find((item) => item.props.content[0] === name);
      if (control) remaining.delete(control);
      return control;
    });
  }

  const mode = controls.some((item) => item.props.content[0] === 'id_joystick_Lmode');
  const [stickySwipe] = mode ? take('id_sticky_swipe') : [];
  return (
    <Settings data-o2-settings>
      {mode ? (
        <>
          <Section>
            <section aria-label={t('Gaming')}>
              <Heading>{t('Gaming')}</Heading>
              {take(
                'id_gaming_enabled',
                'id_gaming_disable_win',
                'id_SOCD_mode',
                'id_8way_mode',
              )}
            </section>
            <section aria-label={t('Keys Mode')}>
              <Heading>{t('Keys Mode')}</Heading>
              {take('id_sticky_directions')}
              {stickySwipe}
              {stickySwipe && (
                <SwipeHint>
                  {t('Click while tilted to hold a key. Swipe without clicking and recenter, or press and release a physical key to clear the hold.')}
                </SwipeHint>
              )}
              {take(
                'id_joystick_key_threshold',
                'id_joystick_align_center',
                'id_modeswitch_behavior',
              )}
            </section>
          </Section>
          <Section as="section" aria-label={t('General')}>
            <Heading>{t('General')}</Heading>
            {take(
              'id_joystick_Lmode',
              'id_joystick_Rmode',
              'id_Lmouse_sens',
              'id_Rmouse_sens',
              'id_auto_mouse_timeout',
              'id_joystick_recenter',
            )}
          </Section>
        </>
      ) : (
        <>
          <Section>
            {take('id_joystick_Lkeycount', 'id_joystick_Rkeycount',
              'id_joystick_LxFlip', 'id_joystick_RxFlip',
              'id_joystick_LyFlip', 'id_joystick_RyFlip',
              'id_joystick_Lxy_swap', 'id_joystick_Rxy_swap')}
          </Section>
          <Section>{take('id_is_legacy', 'id_eeprom_default')}</Section>
        </>
      )}
      {remaining.size > 0 && <Section>{Array.from(remaining)}</Section>}
    </Settings>
  );
}
