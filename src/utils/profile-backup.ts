import {serializeSaveFile, type ViaSaveFile} from './o2-profile';

// The browser's automatic profile backups: the last settings seen for each
// firmware version of one keyboard model, plus the copy each one replaced.
// Editing updates the connected version only, so backups taken under other
// versions stay as they were until the user restores one.

type Snapshot = {savedAt: number; file: ViaSaveFile};
// `previous` is the backup as it was before the current session's changes.
export type BackupRecord = Snapshot & {previous?: Snapshot};
// Keyed by the firmware version the keyboard reports.
export type Backups = Record<string, BackupRecord>;

// localStorage in the app; a Map-backed stub in tests.
export type BackupStorage = Pick<Storage, 'getItem' | 'setItem'>;

const backupKey = (vendorProductId: number) =>
  `via-profile-backups:${vendorProductId}`;

export const readBackups = (
  storage: BackupStorage,
  vendorProductId: number,
): Backups => {
  try {
    const backups = JSON.parse(
      storage.getItem(backupKey(vendorProductId)) ?? '{}',
    );
    return backups && typeof backups === 'object' ? backups : {};
  } catch {
    return {};
  }
};

const store = (
  storage: BackupStorage,
  vendorProductId: number,
  backups: Backups,
) => {
  storage.setItem(backupKey(vendorProductId), JSON.stringify(backups));
  return backups;
};

// Saves the connected version's backup. With `keepPrevious`, a different
// backup it replaces becomes that version's previous copy; otherwise the
// existing previous copy stays.
export const writeBackup = (
  storage: BackupStorage,
  file: ViaSaveFile,
  firmwareVersion: number,
  savedAt: number,
  keepPrevious: boolean,
): Backups => {
  const backups = readBackups(storage, file.vendorProductId);
  const old = backups[firmwareVersion];
  // An unchanged profile, such as right after restoring this backup, does not
  // replace the previous copy.
  const changed =
    !old || serializeSaveFile(old.file) !== serializeSaveFile(file);
  const previous =
    keepPrevious && old && changed
      ? {savedAt: old.savedAt, file: old.file}
      : old?.previous;
  return store(storage, file.vendorProductId, {
    ...backups,
    [firmwareVersion]: {savedAt, file, ...(previous && {previous})},
  });
};

export const dismissPreviousBackup = (
  storage: BackupStorage,
  vendorProductId: number,
  firmwareVersion: number,
): Backups => {
  const backups = readBackups(storage, vendorProductId);
  const record = backups[firmwareVersion];
  if (!record) return backups;
  const {previous, ...current} = record;
  return store(storage, vendorProductId, {
    ...backups,
    [firmwareVersion]: current,
  });
};

// When the connected firmware version has no backup yet, offers the most
// recent backup from another version so its settings can be carried over.
export const findPortableBackup = (
  backups: Backups,
  firmwareVersion: number,
) => {
  if (backups[firmwareVersion]) return null;
  const [version, record] =
    Object.entries(backups).sort(([, a], [, b]) => b.savedAt - a.savedAt)[0] ??
    [];
  return record
    ? {fromVersion: Number(version), savedAt: record.savedAt}
    : null;
};

// SWM toggles both joystick modes and Ctrl+SWM toggles Gaming Mode; the
// keyboard saves both itself, so they can differ without any reset.
const KEYBOARD_TOGGLED_IDS = [1, 2, 8];

const withoutKeyboardToggles = (file: ViaSaveFile): ViaSaveFile => ({
  ...file,
  name: '',
  ...(file.o2Profile && {
    o2Profile: {
      ...file.o2Profile,
      values: file.o2Profile.values.filter(
        ({channel, id}) => channel !== 0 || !KEYBOARD_TOGGLED_IDS.includes(id),
      ),
    },
  }),
});

// Compares a keyboard that just connected with its version's backup:
// 'same', 'toggled' (only keyboard-side toggles differ) or 'different',
// which pauses automatic backups until the user restores or keeps.
export const compareWithBackup = (backup: ViaSaveFile, current: ViaSaveFile) =>
  serializeSaveFile({...backup, name: ''}) ===
  serializeSaveFile({...current, name: ''})
    ? 'same'
    : serializeSaveFile(withoutKeyboardToggles(backup)) ===
        serializeSaveFile(withoutKeyboardToggles(current))
      ? 'toggled'
      : 'different';
