import React, {useState} from 'react';
import {useTranslation} from 'react-i18next';
import styled from 'styled-components';
import {useAppSelector} from 'src/store/hooks';
import {getSelectedKeyboardAPI} from 'src/store/devicesSlice';
import {AccentButton} from '../inputs/accent-button';

const RecenterButton = styled(AccentButton)`
  font-size: 15px;
  height: 32px;
  line-height: 30px;
  &:focus-visible {
    outline: 2px solid var(--color_accent);
    outline-offset: 2px;
  }
`;

// Both entry points send the same one-shot action, with no EEPROM commit.
export function RecenterJoysticks({
  connected = true,
  compact = false,
}: {
  connected?: boolean;
  compact?: boolean;
}) {
  const {t} = useTranslation();
  const api = useAppSelector(getSelectedKeyboardAPI);
  const [status, setStatus] = useState<'idle' | 'sending' | 'done' | 'error'>(
    'idle',
  );

  async function recenter() {
    if (!api) return;
    setStatus('sending');
    try {
      await api.setCustomMenuValue(0, 13, 10);
      setStatus('done');
    } catch (error) {
      console.error('Recenter Joysticks failed', error);
      setStatus('error');
    }
  }

  return (
    <>
      <RecenterButton
        aria-label={t('Recenter Joysticks')}
        disabled={!api || !connected || status === 'sending'}
        onClick={recenter}
        title={t('Release both sticks before recentering.')}
      >
        {compact ? t('Click') : t('Recenter Joysticks')}
      </RecenterButton>
      {status === 'done' && (
        <span role="status">{t('Joysticks recentered')}</span>
      )}
      {status === 'error' && (
        <span role="alert">
          {t('Recenter failed. Check the connection between halves.')}
        </span>
      )}
    </>
  );
}
