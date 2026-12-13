import {FC, useState} from 'react';
import styled from 'styled-components';
import {useTranslation} from 'react-i18next';
import {AccentButton} from './inputs/accent-button';
import {useAppDispatch, useAppSelector} from 'src/store/hooks';
import {getSelectedDefinition} from 'src/store/definitionsSlice';
import {
  getPausedBackup,
  keepKeyboardSettings,
  restoreBackup,
} from 'src/store/profileBackupSlice';
import {formatFirmwareVersion} from 'src/utils/o2-profile';
import {restoreMessage} from './panes/configure-panes/profile-restore-message';

const Box = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  box-sizing: border-box;
  width: 100%;
  max-width: 960px;
  margin: 12px 0 4px;
  padding: 10px 14px;
  border: 1px solid #e3b563;
  border-radius: 6px;
  color: var(--color_label);
  font-size: 15px;
  line-height: 1.4;
`;

// One line between the top menu and the keyboard, so no key is covered.
const BannerBox = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  box-sizing: border-box;
  height: 30px;
  padding: 0 6px 0 12px;
  border: 1px solid #e3b563;
  border-radius: 6px;
  background: var(--bg_menu);
  color: var(--color_label);
  font-size: 14px;
  white-space: nowrap;
  & > span {
    overflow: hidden;
    text-overflow: ellipsis;
    flex: 1;
  }
`;

const BannerButton = styled(AccentButton)`
  height: 22px;
  line-height: 20px;
  font-size: 13px;
  min-width: 0;
  padding: 0 8px;
  flex-shrink: 0;
`;

const Title = styled.div`
  color: #e3b563;
  font-size: 16px;
`;

const Buttons = styled.div`
  display: flex;
  gap: 8px;
`;

const SmallButton = styled(AccentButton)`
  height: 32px;
  line-height: 32px;
  font-size: 15px;
  min-width: 0;
`;

// Shown while automatic backups are paused because the connected keyboard's
// settings differ from its version's backup: in Save + Load, and as a banner
// above the keyboard on Configure.
export const PausedBackupNotice: FC<{banner?: boolean}> = ({
  banner = false,
}) => {
  const {t, i18n} = useTranslation();
  const dispatch = useAppDispatch();
  const paused = useAppSelector(getPausedBackup);
  const definition = useAppSelector(getSelectedDefinition);
  const [state, setState] = useState<'idle' | 'busy' | {text: string}>('idle');

  if (!paused && typeof state !== 'object') return null;

  const restore = async () => {
    if (!paused) return;
    setState('busy');
    try {
      const result = await dispatch(restoreBackup(paused.version));
      setState({
        text:
          typeof result === 'string'
            ? t(result)
            : result
              ? restoreMessage(result, (definition as any)?.menus, t).text
              : t('Could not load file: invalid data.'),
      });
    } catch (error) {
      console.error('Restoring the paused backup failed:', error);
      setState({
        text: t('The keyboard stopped responding. Reconnect it and try again.'),
      });
    }
  };

  const time = paused
    ? new Date(paused.savedAt).toLocaleString(i18n.language, {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : '';
  const version = paused ? formatFirmwareVersion(paused.version) : '';

  if (banner) {
    return (
      <BannerBox role="alert">
        <span
          title={t(
            "This keyboard's settings differ from the backup saved for firmware version {{version}} on {{time}}. If the keyboard was just flashed or reset, restore the backup.",
            {version, time},
          )}
        >
          {typeof state === 'object'
            ? state.text
            : state === 'busy'
              ? t('Writing and checking the keyboard...')
              : t('Backup paused: settings differ from the {{time}} backup.', {
                  time,
                })}
        </span>
        {typeof state === 'object' ? (
          <BannerButton onClick={() => setState('idle')}>
            {t('OK')}
          </BannerButton>
        ) : (
          state === 'idle' && (
            <>
              <BannerButton onClick={restore}>
                {t('Restore Backup')}
              </BannerButton>
              <BannerButton onClick={() => dispatch(keepKeyboardSettings())}>
                {t('Keep Keyboard Settings')}
              </BannerButton>
            </>
          )
        )}
      </BannerBox>
    );
  }

  if (typeof state === 'object') {
    return (
      <Box>
        <span>{state.text}</span>
        <SmallButton onClick={() => setState('idle')}>{t('OK')}</SmallButton>
      </Box>
    );
  }

  return (
    <Box role="alert">
      <div>
        <Title>{t('Automatic backup paused')}</Title>
        {t(
          "This keyboard's settings differ from the backup saved for firmware version {{version}} on {{time}}. If the keyboard was just flashed or reset, restore the backup.",
          {version, time},
        )}
      </div>
      <Buttons>
        {state === 'busy' ? (
          <span>{t('Writing and checking the keyboard...')}</span>
        ) : (
          <>
            <SmallButton onClick={restore}>{t('Restore Backup')}</SmallButton>
            <SmallButton onClick={() => dispatch(keepKeyboardSettings())}>
              {t('Keep Keyboard Settings')}
            </SmallButton>
          </>
        )}
      </Buttons>
    </Box>
  );
};
