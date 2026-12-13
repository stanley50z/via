import {createSlice, PayloadAction} from '@reduxjs/toolkit';
import type {ConnectedDevice} from '../types/types';
import type {AppThunk, RootState} from './index';
import {getSelectedDefinition} from './definitionsSlice';
import {getSelectedDefinitionName} from './definitionNameSlice';
import {
  getSelectedConnectedDevice,
  getSelectedDevicePath,
  getSelectedKeyboardAPI,
} from './devicesSlice';
import {
  getSelectedFirmwareVersion,
  getSelectedKeycodesVersion,
} from './firmwareSlice';
import {getSelectedRawLayers, saveKeymapSuccess} from './keymapSlice';
import {loadMacros} from './macrosSlice';
import {updateV3MenuData} from './menusSlice';
import {onKeyboardWrite} from 'src/utils/keyboard-api';
import {
  definitionHasLighting,
  isO2ResetWrite,
  serializeSaveFile,
  type ViaSaveFile,
} from 'src/utils/o2-profile';
import {createLayoutCodec} from 'src/utils/profile-codec';
import {
  captureProfile,
  isO2,
  parseSaveFile,
  restoreProfile,
  type ProfileTarget,
  type RestoreResult,
} from 'src/utils/profile-file';
import {
  compareWithBackup,
  dismissPreviousBackup,
  findPortableBackup,
  readBackups,
  writeBackup,
  type Backups,
} from 'src/utils/profile-backup';

// Automatic browser backups of the connected O2's profile, one per firmware
// version with the copy each replaced; the pause when a keyboard connects
// with settings that differ from its backup; and the offer to carry settings
// over to a new firmware version.

export type PortOffer = {
  fromVersion: number;
  toVersion: number;
  savedAt: number;
};
type BackupSummary = {version: number; savedAt: number; previousAt?: number};
// Set while automatic backups are paused for the connected version.
export type PausedBackup = {version: number; savedAt: number};

type ProfileBackupState = {
  backups: BackupSummary[];
  portOffer: PortOffer | null;
  paused: PausedBackup | null;
};

const initialState: ProfileBackupState = {
  backups: [],
  portOffer: null,
  paused: null,
};

const profileBackupSlice = createSlice({
  name: 'profileBackup',
  initialState,
  reducers: {
    setBackups: (state, action: PayloadAction<BackupSummary[]>) => {
      state.backups = action.payload;
    },
    setPortOffer: (state, action: PayloadAction<PortOffer | null>) => {
      state.portOffer = action.payload;
    },
    setPaused: (state, action: PayloadAction<PausedBackup | null>) => {
      state.paused = action.payload;
    },
  },
});

export const {setPortOffer} = profileBackupSlice.actions;
const {setBackups, setPaused} = profileBackupSlice.actions;
export default profileBackupSlice.reducer;

export const getProfileBackups = (state: RootState) =>
  state.profileBackup.backups;
export const getPortOffer = (state: RootState) => state.profileBackup.portOffer;
export const getPausedBackup = (state: RootState) => state.profileBackup.paused;

const summarize = (backups: Backups) =>
  Object.entries(backups)
    .map(([version, {savedAt, previous}]) => ({
      version: Number(version),
      savedAt,
      previousAt: previous?.savedAt,
    }))
    .sort((a, b) => b.version - a.version);

// Adapts the selected keyboard to the profile logic in src/utils.
export const getProfileTarget = (
  state: RootState,
  dispatch: (action: any) => unknown,
): ProfileTarget | null => {
  const device = getSelectedConnectedDevice(state);
  const api = getSelectedKeyboardAPI(state);
  const definition = getSelectedDefinition(state);
  if (!device || !api || !definition) return null;
  const rawLayers = getSelectedRawLayers(state);
  const {macros} = state;
  const macroCount = macros.isFeatureSupported ? macros.macroCount : undefined;
  const {keys, optionKeys} = definition.layouts;
  const encoderCount =
    Math.max(
      -1,
      ...[
        ...keys,
        ...Object.values(optionKeys).flatMap((a) => Object.values(a).flat()),
      ]
        .filter((key) => 'ei' in key)
        .map((key) => key.ei as number),
    ) + 1;
  const layerIndexes = rawLayers.map((_, i) => i);
  return {
    name: getSelectedDefinitionName(state),
    vendorProductId: definition.vendorProductId,
    lighting: definitionHasLighting(definition as {menus?: unknown[]}),
    api,
    keysPerLayer: rawLayers.map((layer) => layer.keymap.length),
    macroCount,
    codec: createLayoutCodec(
      device.protocol,
      getSelectedKeycodesVersion(state),
      macroCount ?? 0,
    ),
    readLayout: async () => ({
      keymap: await Promise.all(
        layerIndexes.map((i) => api.readRawMatrix(definition.matrix, i)),
      ),
      macros: macroCount !== undefined ? await api.getMacroBytes() : undefined,
      encoders: await Promise.all(
        Array.from({length: encoderCount}, (_, id) =>
          Promise.all(
            layerIndexes.map(
              async (layer) =>
                [
                  await api.getEncoderValue(layer, id, false),
                  await api.getEncoderValue(layer, id, true),
                ] as [number, number],
            ),
          ),
        ),
      ),
    }),
    writeLayout: async ({keymap, macros: macroBytes, encoders}) => {
      await api.writeRawMatrix(definition.matrix, keymap);
      dispatch(
        saveKeymapSuccess({
          layers: keymap.map((layer) => ({keymap: layer, isLoaded: true})),
          devicePath: device.path,
        }),
      );
      if (macroBytes) {
        await api.setMacroBytes(macroBytes);
      }
      for (const [id, encoder] of (encoders ?? []).entries()) {
        for (const [layer, [ccw, cw]] of encoder.entries()) {
          await api.setEncoderValue(layer, id, false, ccw);
          await api.setEncoderValue(layer, id, true, cw);
        }
      }
    },
  };
};

const selectedO2Version = (state: RootState) => {
  const device = getSelectedConnectedDevice(state);
  const version = getSelectedFirmwareVersion(state);
  return device && isO2(device.vendorProductId) && version !== undefined
    ? version
    : null;
};

// Writes made by a restore must not save a half-restored keyboard.
let restoring = false;
let pendingBackup: ReturnType<typeof setTimeout> | undefined;
// Versions whose backup was already replaced since the keyboard connected;
// the first replacement in a session keeps the old backup as `previous`.
const replacedThisSession = new Set<number>();
const BACKUP_DELAY_MS = 2000;

const saveBackupNow = (): AppThunk => async (dispatch, getState) => {
  const state = getState();
  const version = selectedO2Version(state);
  const target = getProfileTarget(state, dispatch);
  if (version === null || !target || getPausedBackup(state)) return;
  const file = await captureProfile(target);
  const old = readBackups(localStorage, file.vendorProductId)[version];
  const backups = writeBackup(
    localStorage,
    file,
    version,
    Date.now(),
    !replacedThisSession.has(version),
  );
  // Rewriting the same profile, as after restoring this backup or while the
  // joystick preview is open, leaves the first real change to keep the
  // session's starting backup as the previous copy.
  if (!old || serializeSaveFile(old.file) !== serializeSaveFile(file)) {
    replacedThisSession.add(version);
  }
  dispatch(setBackups(summarize(backups)));
};

// Starts the automatic backup: about 2 s after the last write VIA sends to
// the selected O2, its whole profile is read back and saved. When that last
// write is Restore Defaults or an EEPROM reset, the backup is left alone, and
// the next change keeps it as the previous copy.
export const watchProfileChanges = (
  dispatch: (thunk: AppThunk) => unknown,
  getState: () => RootState,
) =>
  onKeyboardWrite((kbAddr, command, bytes) => {
    if (restoring || kbAddr !== getSelectedDevicePath(getState())) return;
    const version = selectedO2Version(getState());
    if (version === null) return;
    // Recenter changes the live ADC origin only. Keep any pending settings backup.
    if (command === 0x07 && bytes[0] === 0 && bytes[1] === 13) return;
    clearTimeout(pendingBackup);
    if (isO2ResetWrite(command, bytes)) {
      replacedThisSession.delete(version);
      return;
    }
    pendingBackup = setTimeout(() => {
      Promise.resolve(dispatch(saveBackupNow())).catch((error) =>
        console.error('Automatic profile backup failed:', error),
      );
    }, BACKUP_DELAY_MS);
  });

// Runs once the connected keyboard's keymap and settings have loaded.
export const checkProfileBackups =
  (device: ConnectedDevice): AppThunk =>
  async (dispatch, getState) => {
    replacedThisSession.clear();
    clearTimeout(pendingBackup);
    dispatch(setPaused(null));
    dispatch(setPortOffer(null));
    const version = selectedO2Version(getState());
    if (version === null) {
      dispatch(setBackups([]));
      return;
    }
    const backups = readBackups(localStorage, device.vendorProductId);
    dispatch(setBackups(summarize(backups)));
    const backup = backups[version];
    if (!backup) {
      const portable = findPortableBackup(backups, version);
      dispatch(setPortOffer(portable && {...portable, toVersion: version}));
      return;
    }
    const target = getProfileTarget(getState(), dispatch);
    if (!target) return;
    const comparison = compareWithBackup(
      backup.file,
      await captureProfile(target),
    );
    if (comparison === 'toggled') {
      await dispatch(saveBackupNow());
    } else if (comparison === 'different') {
      dispatch(setPaused({version, savedAt: backup.savedAt}));
    }
  };

// Restores a parsed save file or backup and reads it back. A verified restore
// resumes automatic backups and becomes the connected version's backup.
export const restoreSaveFile =
  (file: ViaSaveFile): AppThunk<Promise<RestoreResult | null>> =>
  async (dispatch, getState) => {
    const state = getState();
    const device = getSelectedConnectedDevice(state);
    const target = getProfileTarget(state, dispatch);
    if (!device || !target) return null;
    restoring = true;
    clearTimeout(pendingBackup);
    try {
      const result = await restoreProfile(target, file);
      await dispatch(loadMacros(device));
      await dispatch(updateV3MenuData(device));
      if (!result.mismatches.length) {
        dispatch(setPaused(null));
        await dispatch(saveBackupNow());
      }
      return result;
    } finally {
      restoring = false;
      dispatch(setPortOffer(null));
    }
  };

// Checks a save file's text against the selected keyboard.
export const parseProfileText =
  (text: string): AppThunk<ReturnType<typeof parseSaveFile> | null> =>
  (dispatch, getState) => {
    const target = getProfileTarget(getState(), dispatch);
    return target && parseSaveFile(text, target);
  };

// Backups from other firmware versions get the same checks as a file.
export const restoreBackup =
  (
    version: number,
    copy: 'current' | 'previous' = 'current',
  ): AppThunk<Promise<RestoreResult | string | null>> =>
  async (dispatch, getState) => {
    const device = getSelectedConnectedDevice(getState());
    const record =
      device && readBackups(localStorage, device.vendorProductId)[version];
    const snapshot = copy === 'previous' ? record?.previous : record;
    const parsed =
      snapshot && dispatch(parseProfileText(JSON.stringify(snapshot.file)));
    if (!parsed) return null;
    if ('error' in parsed) {
      console.error('Backup cannot be restored:', parsed.reason);
      return parsed.error.key;
    }
    return dispatch(restoreSaveFile(parsed.file));
  };

// "Keep keyboard settings" in the port offer: the connected version starts
// its own backup, and the older one stays available in Save + Load.
export const declinePortOffer = (): AppThunk => async (dispatch) => {
  dispatch(setPortOffer(null));
  await dispatch(saveBackupNow());
};

// "Keep Keyboard Settings" while paused: the keyboard's settings become the
// backup, and the old backup stays as the previous copy.
export const keepKeyboardSettings = (): AppThunk => async (dispatch) => {
  dispatch(setPaused(null));
  await dispatch(saveBackupNow());
};

export const dismissPrevious =
  (version: number): AppThunk =>
  (dispatch, getState) => {
    const device = getSelectedConnectedDevice(getState());
    if (!device) return;
    dispatch(
      setBackups(
        summarize(
          dismissPreviousBackup(localStorage, device.vendorProductId, version),
        ),
      ),
    );
  };

export const captureSelectedProfile =
  (): AppThunk<Promise<ViaSaveFile | null>> => async (dispatch, getState) => {
    const target = getProfileTarget(getState(), dispatch);
    return target ? captureProfile(target) : null;
  };
