import {FC, useEffect, useRef, useState} from 'react';
import styled from 'styled-components';
import {useTranslation} from 'react-i18next';
import {AccentButton} from './inputs/accent-button';
import {ModalContainer, PromptText} from './inputs/dialog-base';
import {useAppDispatch, useAppSelector} from 'src/store/hooks';
import {getSelectedDefinition} from 'src/store/definitionsSlice';
import {
  declinePortOffer,
  getPortOffer,
  restoreBackup,
  setPortOffer,
} from 'src/store/profileBackupSlice';
import {restoreMessage} from './panes/configure-panes/profile-restore-message';
import {formatFirmwareVersion} from 'src/utils/o2-profile';

const Dialog = styled.dialog`
  padding: 0;
  border-width: 0;
  background: transparent;
  &::backdrop {
    background: rgba(0, 0, 0, 0.75);
  }
`;

const Detail = styled.div`
  color: var(--color_label);
  font-size: 16px;
  line-height: 1.4;
  max-width: 560px;
  text-align: center;
  white-space: pre-line;
`;

const Controls = styled.div`
  display: flex;
  gap: 12px;
  justify-content: center;
`;

type Step = {kind: 'offer'} | {kind: 'busy'} | {kind: 'done'; text: string};

// Shown when an O2 connects with a firmware version this browser has no
// backup for, while a backup from another version exists.
export const ProfilePortDialog: FC = () => {
  const {t, i18n} = useTranslation();
  const dispatch = useAppDispatch();
  const offer = useAppSelector(getPortOffer);
  const definition = useAppSelector(getSelectedDefinition);
  const ref = useRef<HTMLDialogElement>(null);
  const [step, setStep] = useState<Step>({kind: 'offer'});
  const open = !!offer || step.kind !== 'offer';

  useEffect(() => {
    if (!ref.current) return;
    if (open && !ref.current.open) ref.current.showModal();
    if (!open && ref.current.open) ref.current.close();
  }, [open]);

  const restore = async () => {
    if (!offer) return;
    setStep({kind: 'busy'});
    try {
      const result = await dispatch(restoreBackup(offer.fromVersion));
      setStep({
        kind: 'done',
        text:
          typeof result === 'string'
            ? t(result)
            : result
              ? restoreMessage(result, (definition as any)?.menus, t).text
              : t('Could not load file: invalid data.'),
      });
    } catch (error) {
      console.error('Restoring settings from another firmware failed:', error);
      setStep({
        kind: 'done',
        text: t('The keyboard stopped responding. Reconnect it and try again.'),
      });
    }
  };

  const close = () => {
    setStep({kind: 'offer'});
    dispatch(setPortOffer(null));
  };

  return (
    <Dialog ref={ref} onCancel={(event) => event.preventDefault()}>
      <ModalContainer>
        {step.kind === 'offer' && offer && (
          <>
            <PromptText>
              {t('Restore settings from firmware version {{version}}?', {
                version: formatFirmwareVersion(offer.fromVersion),
              })}
            </PromptText>
            <Detail>
              {t(
                'This keyboard runs firmware version {{to}}, which has no backup in this browser yet. The settings saved with firmware version {{from}} on {{time}} can be written to it.',
                {
                  to: formatFirmwareVersion(offer.toVersion),
                  from: formatFirmwareVersion(offer.fromVersion),
                  time: new Date(offer.savedAt).toLocaleString(i18n.language, {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  }),
                },
              )}
            </Detail>
            <Controls>
              <AccentButton onClick={restore}>
                {t('Restore Settings')}
              </AccentButton>
              <AccentButton onClick={() => dispatch(declinePortOffer())}>
                {t('Keep Keyboard Settings')}
              </AccentButton>
            </Controls>
          </>
        )}
        {step.kind === 'busy' && (
          <PromptText>{t('Writing and checking the keyboard...')}</PromptText>
        )}
        {step.kind === 'done' && (
          <>
            <PromptText>{step.text}</PromptText>
            <Controls>
              <AccentButton onClick={close}>{t('OK')}</AccentButton>
            </Controls>
          </>
        )}
      </ModalContainer>
    </Dialog>
  );
};
