import {FC, Fragment, useState} from 'react';
import styled from 'styled-components';
import {ErrorMessage, SuccessMessage} from '../../styled';
import {AccentUploadButton} from '../../inputs/accent-upload-button';
import {AccentButton} from '../../inputs/accent-button';
import {title, component} from '../../icons/save';
import {CenterPane} from '../pane';
import {
  Detail,
  Label,
  ControlRow,
  IndentedControlRow,
  SpanOverflowCell,
} from '../grid';
import {PausedBackupNotice} from '../../profile-backup-notice';
import {getSelectedDefinition} from 'src/store/definitionsSlice';
import {useAppDispatch, useAppSelector} from 'src/store/hooks';
import {getSelectedConnectedDevice} from 'src/store/devicesSlice';
import {getSelectedFirmwareVersion} from 'src/store/firmwareSlice';
import {getSelectedDefinitionName} from 'src/store/definitionNameSlice';
import {
  captureSelectedProfile,
  dismissPrevious,
  getProfileBackups,
  parseProfileText,
  restoreBackup,
  restoreSaveFile,
} from 'src/store/profileBackupSlice';
import {useTranslation} from 'react-i18next';
import {formatFirmwareVersion, serializeSaveFile} from 'src/utils/o2-profile';
import {isO2, type RestoreResult} from 'src/utils/profile-file';
import {restoreMessage} from './profile-restore-message';

const SaveLoadPane = styled(CenterPane)`
  height: 100%;
  background: var(--color_dark_grey);
`;

const Container = styled.div`
  display: flex;
  align-items: center;
  flex-direction: column;
  padding: 0 12px;
`;

const SectionTitle = styled.div`
  width: 100%;
  max-width: 960px;
  margin-top: 24px;
  font-size: 14px;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--color_label);
  opacity: 0.7;
`;

const Note = styled.div`
  width: 100%;
  max-width: 960px;
  margin: 6px 0;
  font-size: 15px;
  color: var(--color_label);
  opacity: 0.8;
`;

const SubLabel = styled.div`
  font-size: 14px;
  line-height: 20px;
  margin-bottom: 8px;
  opacity: 0.75;
`;

const Buttons = styled(Detail)`
  gap: 8px;
`;

type Status = {kind: 'busy'} | {kind: 'success' | 'error'; text: string} | null;

// Save + Load. For an O2, files include the joystick and lighting settings,
// and the pane lists the automatic backups kept for each firmware version.
export const Pane: FC = () => {
  const {t, i18n} = useTranslation();
  const dispatch = useAppDispatch();
  const definition = useAppSelector(getSelectedDefinition);
  const device = useAppSelector(getSelectedConnectedDevice);
  const firmwareVersion = useAppSelector(getSelectedFirmwareVersion);
  const backups = useAppSelector(getProfileBackups);
  const definitionName = useAppSelector(getSelectedDefinitionName);
  const [status, setStatus] = useState<Status>(null);

  if (!definition || !device) {
    return null;
  }
  const o2 = isO2(device.vendorProductId);
  const busy = status?.kind === 'busy';

  const showResult = (result: RestoreResult | string | null) => {
    if (!result) {
      setStatus({kind: 'error', text: t('Could not load file: invalid data.')});
    } else if (typeof result === 'string') {
      setStatus({kind: 'error', text: t(result)});
    } else {
      const message = restoreMessage(result, (definition as any).menus, t);
      setStatus({kind: message.ok ? 'success' : 'error', text: message.text});
    }
  };

  const run = async (work: () => Promise<void>) => {
    setStatus({kind: 'busy'});
    try {
      await work();
    } catch (error) {
      console.error('Save + Load failed:', error);
      setStatus({
        kind: 'error',
        text: t('The keyboard stopped responding. Reconnect it and try again.'),
      });
    }
  };

  const saveFile = async () => {
    let handle: FileSystemFileHandle;
    try {
      handle = await window.showSaveFilePicker({
        suggestedName:
          definitionName.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase() +
          '.layout.json',
      });
    } catch {
      return; // The user cancelled the file picker.
    }
    await run(async () => {
      const file = await dispatch(captureSelectedProfile());
      if (!file) throw new Error('No keyboard selected');
      const writable = await handle.createWritable();
      await writable.write(
        new Blob([serializeSaveFile(file)], {type: 'application/json'}),
      );
      await writable.close();
      setStatus({kind: 'success', text: t('Saved!')});
    });
  };

  const loadFile = ([file]: File[]) =>
    run(async () => {
      const parsed = dispatch(parseProfileText(await file.text()));
      if (!parsed || 'error' in parsed) {
        if (parsed?.reason) console.error('Rejected file:', parsed.reason);
        setStatus({
          kind: 'error',
          text: parsed
            ? t(parsed.error.key, parsed.error.values)
            : t('Could not load file: invalid data.'),
        });
        return;
      }
      showResult(await dispatch(restoreSaveFile(parsed.file)));
    });

  const restore = (version: number, copy?: 'previous') =>
    run(async () => showResult(await dispatch(restoreBackup(version, copy))));

  const formatTime = (time: number) =>
    new Date(time).toLocaleString(i18n.language, {
      dateStyle: 'medium',
      timeStyle: 'short',
    });

  return (
    <SpanOverflowCell>
      <SaveLoadPane>
        <Container>
          {o2 && <SectionTitle>{t('Profile File')}</SectionTitle>}
          <ControlRow>
            <Label>{t(o2 ? 'Save to File' : 'Save Current Layout')}</Label>
            <Detail>
              <AccentButton disabled={busy} onClick={saveFile}>
                {t('Save')}
              </AccentButton>
            </Detail>
          </ControlRow>
          <ControlRow>
            <Label>{t(o2 ? 'Load from File' : 'Load Saved Layout')}</Label>
            <Detail>
              <AccentUploadButton onLoad={loadFile}>
                {t('Load')}
              </AccentUploadButton>
            </Detail>
          </ControlRow>
          {o2 && (
            <>
              <SectionTitle>{t('Automatic Backup')}</SectionTitle>
              <Note>
                {t(
                  'This browser keeps the last settings for each firmware version and updates them after each change.',
                )}
              </Note>
              {backups.length === 0 && (
                <Note>
                  {t('No backup yet. One is saved after your next change.')}
                </Note>
              )}
              <PausedBackupNotice />
              {backups.map(({version, savedAt, previousAt}) => (
                <Fragment key={version}>
                  <ControlRow>
                    <Label>
                      {t(
                        version === firmwareVersion
                          ? 'Firmware version {{version}} (this keyboard)'
                          : 'Firmware version {{version}}',
                        {version: formatFirmwareVersion(version)},
                      )}
                      <SubLabel>
                        {t('Updated {{time}}', {time: formatTime(savedAt)})}
                      </SubLabel>
                    </Label>
                    <Buttons>
                      <AccentButton
                        disabled={busy}
                        onClick={() => restore(version)}
                      >
                        {t('Restore')}
                      </AccentButton>
                    </Buttons>
                  </ControlRow>
                  {previousAt !== undefined && (
                    <IndentedControlRow>
                      <Label>
                        {t('Previous copy')}
                        <SubLabel>
                          {t(
                            'Saved {{time}}, before the changes in a later session replaced it',
                            {time: formatTime(previousAt)},
                          )}
                        </SubLabel>
                      </Label>
                      <Buttons>
                        <AccentButton
                          disabled={busy}
                          onClick={() => restore(version, 'previous')}
                        >
                          {t('Restore')}
                        </AccentButton>
                        <AccentButton
                          disabled={busy}
                          onClick={() => dispatch(dismissPrevious(version))}
                        >
                          {t('Dismiss')}
                        </AccentButton>
                      </Buttons>
                    </IndentedControlRow>
                  )}
                </Fragment>
              ))}
            </>
          )}
          {status?.kind === 'busy' && (
            <SuccessMessage>
              {t('Writing and checking the keyboard...')}
            </SuccessMessage>
          )}
          {status?.kind === 'error' && (
            <ErrorMessage>{status.text}</ErrorMessage>
          )}
          {status?.kind === 'success' && (
            <SuccessMessage>{status.text}</SuccessMessage>
          )}
        </Container>
      </SaveLoadPane>
    </SpanOverflowCell>
  );
};

export const Icon = component;
export const Title = title;
