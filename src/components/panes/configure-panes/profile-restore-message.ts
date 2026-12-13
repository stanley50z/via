import type {TFunction} from 'i18next';
import type {Mismatch, RestoreResult} from 'src/utils/profile-file';

// Turns a restore result into the line shown under Save + Load and in the
// firmware-version dialog, naming settings by their menu labels.

type MenuNode = {label?: string; content?: unknown};

const collectLabels = (node: unknown, labels: Map<string, string>) => {
  if (Array.isArray(node)) {
    node.forEach((child) => collectLabels(child, labels));
  } else if (node && typeof node === 'object') {
    const {label, content} = node as MenuNode;
    if (
      label &&
      Array.isArray(content) &&
      typeof content[0] === 'string' &&
      typeof content[1] === 'number'
    ) {
      labels.set(`${content[1]}:${content[2]}`, label);
    }
    Object.values(node).forEach((child) => collectLabels(child, labels));
  }
};

// Settings that no O2 menu shows.
const FIXED_LABELS: Record<string, string> = {
  '0:30': 'Left Speed Curve',
  '0:31': 'Right Speed Curve',
  '2:1': 'Brightness',
  '2:2': 'Effect',
  '2:3': 'Effect Speed',
  '2:4': 'Color',
};

const describe = (
  mismatch: Mismatch,
  labels: Map<string, string>,
  t: TFunction,
) => {
  switch (mismatch.kind) {
    case 'layer':
      return t('Layer {{layer}}', {layer: mismatch.layer});
    case 'macros':
      return t('Macros');
    case 'encoders':
      return t('Encoders');
    case 'setting': {
      const {channel, id, data} = mismatch.value;
      if (channel === 0 && (id === 5 || id === 6)) {
        return t(
          id === 5
            ? 'Left joystick key {{slot}}'
            : 'Right joystick key {{slot}}',
          {slot: data[0] + 1},
        );
      }
      const key = `${channel}:${id}`;
      const label = labels.get(key) ?? FIXED_LABELS[key];
      return label ? t(label) : key;
    }
  }
};

export const restoreMessage = (
  result: RestoreResult,
  menus: unknown,
  t: TFunction,
) => {
  if (!result.mismatches.length) {
    return {ok: true, text: t('Restored and verified.')};
  }
  const labels = new Map<string, string>();
  collectLabels(menus, labels);
  return {
    ok: false,
    text: t(
      'Restored, but the keyboard reports different values for: {{list}}',
      {
        list: result.mismatches.map((m) => describe(m, labels, t)).join(', '),
      },
    ),
  };
};
