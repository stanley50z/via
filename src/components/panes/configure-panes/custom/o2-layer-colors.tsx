import React, {useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {useTranslation} from 'react-i18next';
import styled from 'styled-components';
import {useAppDispatch, useAppSelector} from 'src/store/hooks';
import {getSelectedKeyboardAPI} from 'src/store/devicesSlice';
import {getBasicKeyToByte} from 'src/store/definitionsSlice';
import {getSelectedLayerIndex, getSelectedRawLayers, setLayer} from 'src/store/keymapSlice';
import {getSelectedCustomMenuData} from 'src/store/menusSlice';
import {get256HSV, getHex, getRGB} from 'src/utils/color-math';
import {getLabelForByte} from 'src/utils/key';
import {
  changeBit,
  DEFAULT_COLORS,
  defaultLayerColors,
  hasBit,
  LAYER_COLORS_ID,
  readLayerColors,
} from 'src/utils/o2-layer-colors';
import {AccentButton} from '../../../inputs/accent-button';
import {AccentSlider} from '../../../inputs/accent-slider';

const Preview = styled.div`
  position: absolute;
  inset: 42px 0 0;
  container-type: size;
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
  pointer-events: auto;
  background: linear-gradient(115deg, #b9aaa4, #9e9998);
  color: var(--color_label-highlighted);

  .case {
    container-type: inline-size;
    display: grid;
    grid-template-columns: 45% 45%;
    gap: 10%;
    width: min(94%, 660px, calc((100cqh - 100px) * 1.95));
    margin: auto;
    padding: 6px;
    border: 6px solid var(--color_accent);
    border-radius: 10px;
    background: #272425;
    box-shadow: 0 8px 18px #23170b36;
    touch-action: none;
    user-select: none;
  }
  .half {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    grid-template-rows: repeat(7, 6.95cqw);
    gap: 0.42cqw;
  }
  .cap {
    font:
      600 2.15cqw/1.1 'Fira Sans',
      sans-serif;
    border-radius: 0.5cqw;
    border: 1px solid #141315;
    box-shadow:
      inset 0 1px #ffffff32,
      inset 0 -4px #0004;
    background: #383535;
    color: #f6dfd6;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    padding: 0.35cqw;
    min-width: 0;
    position: relative;
  }
  button.cap {
    cursor: pointer;
  }
  button.cap:hover,
  button.cap:focus-visible {
    outline: 2px solid white;
    z-index: 1;
  }
  .marked:after {
    content: '';
    background: white;
    border-radius: 50%;
    width: 1.35cqw;
    height: 1.35cqw;
    box-shadow: 0 0 0 1.5px #252323;
    position: absolute;
    bottom: 0.78cqw;
    right: 0.58cqw;
  }
  .thumb {
    display: grid;
    place-items: center;
    opacity: 0.85;
    font-size: 1.8cqw;
  }
  .bar {
    width: 100%;
    padding: 10px 18px;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px 12px;
    box-sizing: border-box;
    background: var(--bg_menu);
    font-size: 15px;
  }
  .bar button {
    background: var(--bg_control);
    color: inherit;
    cursor: pointer;
    border: none;
    border-radius: 4px;
    font-size: 14px;
    padding: 5px 12px;
  }
  .bar button[aria-pressed='true'] {
    background: var(--color_accent);
    color: var(--color_inside-accent);
  }
  .bar small {
    flex-basis: 100%;
    font-size: 13px;
  }
  output {
    margin-left: auto;
    font-variant-numeric: tabular-nums;
  }
`;

const Editor = styled.div`
  width: min(100%, 910px);
  padding: 10px 0 16px;
  color: var(--color_label-highlighted);
  font-size: 15px;
  .line,
  .chips,
  .tools,
  .presets {
    display: flex;
    gap: 10px;
    justify-content: space-between;
    align-items: center;
  }
  .line {
    min-height: 38px;
    flex-wrap: wrap;
  }
  .tools {
    align-items: start;
    gap: 24px;
    flex-wrap: wrap;
  }
  .tools > div {
    flex: 1 1 215px;
  }
  .chips {
    gap: 5px;
    margin: 8px 0 14px;
    flex-wrap: wrap;
  }
  button {
    cursor: pointer;
    color: var(--color_accent);
    font-size: 14px;
  }
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .chips button {
    display: grid;
    justify-items: center;
    gap: 4px;
    background: var(--bg_control);
    color: var(--color_label-highlighted);
    flex: 1 0 32px;
    border: 2px solid transparent;
    border-radius: 5px;
    padding: 6px 0 3px;
  }
  .chips button[aria-pressed='true'] {
    border-color: var(--color_accent);
  }
  .chips i,
  .presets button {
    display: block;
    width: 21px;
    height: 21px;
    box-sizing: border-box;
    border: 1px solid #8888;
    border-radius: 50%;
  }
  .presets {
    gap: 3px;
    margin-top: 10px;
  }
  .presets button:hover {
    outline: 2px solid var(--color_accent);
  }
  .spectrum {
    position: relative;
    height: 92px;
    cursor: crosshair;
    touch-action: none;
    border-radius: 4px;
    margin: 6px;
    background:
      linear-gradient(to top, white, transparent),
      linear-gradient(to right, red, yellow, lime, aqua, blue, magenta, red);
  }
  .spectrum i {
    position: absolute;
    width: 10px;
    height: 10px;
    border: 2px solid black;
    border-radius: 50%;
    transform: translate(-50%, -50%);
    box-shadow: 0 0 0 2px white;
    pointer-events: none;
  }
  .hex {
    font: 14px monospace;
    padding: 5px 8px;
    width: 78px;
    border: 1px solid var(--color_accent);
    color: inherit;
    background: var(--bg_menu);
    border-radius: 4px;
  }
  .hex:invalid {
    border-color: var(--color_error);
  }
  .link {
    background: none;
    border: none;
    padding: 0;
  }
  .link:hover {
    text-decoration: underline;
  }
  .note {
    font-size: 14px;
    line-height: 1.35;
    margin: 4px 0;
  }
  label input {
    accent-color: var(--color_accent);
    vertical-align: middle;
    margin: 0 6px 0 0;
  }
`;

const positions = Array.from({length: 48}, (_, i) => i);
const thumbs = [
  [2, 1, 2, 3, 2, 5],
  [3, 4, 3, 2, 3, 0],
];
const rows = [5, 6, 7, 6, 6, 6];

// Preview the base key legends, even when a key has no binding on the layer being edited.
function IndicatorBoard({
  data,
  update,
  color,
  underglow,
  brightness,
}: {
  data: number[];
  update: (next: number[]) => void;
  color: string | undefined;
  underglow: string | undefined;
  brightness: number;
}) {
  const {t} = useTranslation();
  const {basicKeyToByte, byteToKey} = useAppSelector(getBasicKeyToByte);
  const base = useAppSelector(getSelectedRawLayers)[0]?.keymap;
  const savedKeys = useRef<number[]>([]);
  const brush = useRef<{add: boolean; data: number[]; x: number; y: number}>();
  const selected = positions.filter((i) => hasBit(data, 1, i));
  const all = selected.length === 48;
  const legend = (index: number) => {
    const code = base?.[index];
    if (!code) return '';
    return code === 0x7e00
      ? 'SWM'
      : getLabelForByte(code, 100, basicKeyToByte, byteToKey) || '';
  };
  const replace = (chosen: number[]) => {
    const next = [...data];
    next.fill(0, 1, 7);
    chosen.forEach((i) => {
      next[1 + (i >> 3)] |= 1 << (i % 8);
    });
    update(next);
  };
  const choose = (i: number) => {
    if (all) replace([i]);
    else update(changeBit(data, 1, i, !selected.includes(i)));
  };
  function start(event: React.PointerEvent<HTMLButtonElement>, i: number) {
    if (event.button !== 0) return;
    const next = [...data];
    if (all) next.fill(0, 1, 7);
    const add = all || !selected.includes(i);
    const first = changeBit(next, 1, i, add);
    brush.current = {add, data: first, x: event.clientX, y: event.clientY};
    event.currentTarget.setPointerCapture(event.pointerId);
    update(first);
  }
  function drag(event: React.PointerEvent<HTMLButtonElement>) {
    const stroke = brush.current;
    if (!stroke || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const dx = event.clientX - stroke.x,
      dy = event.clientY - stroke.y;
    const steps = Math.ceil(Math.hypot(dx, dy) / (event.currentTarget.offsetWidth / 2));
    for (let j = 1; j <= steps; j++) {
      const hit = document.elementFromPoint(
        stroke.x + (dx * j) / steps,
        stroke.y + (dy * j) / steps,
      );
      const i = hit?.closest<HTMLElement>('[data-indicator]')?.dataset.indicator;
      if (i !== undefined) stroke.data = changeBit(stroke.data, 1, Number(i), stroke.add);
    }
    stroke.x = event.clientX;
    stroke.y = event.clientY;
    update(stroke.data);
  }
  return (
    <Preview data-o2-preview>
      <div className="case">
        {[0, 1].map((side) => (
          <div className="half" key={side}>
            {positions.slice(side * 24, side * 24 + 24).map((i) => {
              const name = legend(side * 30 + (i % 24));
              const marked = selected.includes(i);
              const glow = brightness ? (marked ? color : underglow) : undefined;
              const intensity = Math.round((brightness / 255) * (marked ? 58 : 18));
              return (
                <button
                  key={i}
                  data-indicator={i}
                  className={'cap' + (marked && !all ? ' marked' : '')}
                  aria-label={name + ' · ' + (i + 1)}
                  aria-pressed={marked}
                  style={{
                    borderColor: glow,
                    background: glow
                      ? `linear-gradient(#0003,#0007),color-mix(in srgb, ${glow} ${intensity}%, #383535)`
                      : undefined,
                    boxShadow: glow
                      ? `inset 0 -3px ${glow}, 0 0 6px ${glow}70`
                      : undefined,
                  }}
                  onPointerDown={(e) => start(e, i)}
                  onPointerMove={drag}
                  onLostPointerCapture={() => {
                    brush.current = undefined;
                  }}
                  onClick={(e) => {
                    if (e.detail === 0) choose(i);
                  }}
                >
                  {name}
                </button>
              );
            })}
            {thumbs[side].map((col, i) => (
              <span
                key={i}
                className="cap thumb"
                style={{gridColumn: col + 1, gridRow: rows[i]}}
              >
                {legend(side * 30 + 24 + i)}
              </span>
            ))}
          </div>
        ))}
      </div>
      <div className="bar">
        <strong>{t('Indicator keys')}</strong>
        <button
          aria-pressed={all}
          onClick={() => {
            if (!all) savedKeys.current = selected;
            replace(positions);
          }}
        >
          {t('All keys')}
        </button>
        <button
          aria-pressed={!all}
          onClick={() => {
            if (all) replace(savedKeys.current);
          }}
        >
          {t('Selected keys')}
        </button>
        <output>{selected.length} / 48</output>
        <button onClick={() => replace([])}>{t('Clear')}</button>
        <small>
          {t('Click or drag to select indicator keys. All layers share these positions.')}
        </small>
      </div>
    </Preview>
  );
}

// The palette uses QMK hue and saturation. Brightness stays with Underglow.
export function O2LayerColors({onUnderglow}: {onUnderglow: () => void}) {
  const {t} = useTranslation();
  const dispatch = useAppDispatch();
  const api = useAppSelector(getSelectedKeyboardAPI);
  const layer = useAppSelector(getSelectedLayerIndex);
  const menu = useAppSelector(getSelectedCustomMenuData) || undefined;
  const [data, setData] = useState(defaultLayerColors);
  const [status, setStatus] = useState<
    'loading' | 'preview' | 'ready' | 'saving' | 'saved' | 'error' | 'readError'
  >('loading');
  const [dirty, setDirty] = useState(false);
  const [compare, setCompare] = useState(false);
  const [hex, setHex] = useState<string>();
  const target = document.getElementById('o2-layer-preview');

  useEffect(() => {
    if (!api) return;
    let active = true;
    api
      .getCustomMenuValue([0, LAYER_COLORS_ID])
      .then(readLayerColors)
      .then((config) => {
        if (!active) return;
        if (config) setData(config);
        setStatus(config ? 'ready' : 'preview');
      })
      .catch(() => {
        if (active) setStatus('readError');
      });
    return () => {
      active = false;
    };
  }, [api]);

  const update = (next: number[]) => {
    if (status === 'saving') return;
    setData(next);
    setDirty(true);
    if (status === 'saved') setStatus('ready');
  };

  // Confirm the keyboard applied the exact mask and palette before announcing success.
  async function save() {
    if (!api) return;
    setStatus('saving');
    try {
      await api.setCustomMenuValue(0, LAYER_COLORS_ID, ...data);
      const applied = readLayerColors(await api.getCustomMenuValue([0, LAYER_COLORS_ID]));
      if (!applied || applied.some((v, i) => v !== data[i])) {
        throw new Error('Layer color readback differs');
      }
      setStatus('saved');
      setDirty(false);
    } catch {
      setStatus('error');
    }
  }

  const brightness = Number(menu?.id_qmk_rgblight_brightness?.[0] ?? 255);
  const baseOff = !Number(menu?.id_qmk_rgblight_effect?.[0]);
  const [h, s] = menu?.id_qmk_rgblight_color ?? [0, 0];
  const base = getHex({hue: Number(h), sat: Number(s)});
  const underglow = baseOff ? undefined : base;
  const inherits = (n: number) => n === 0 || hasBit(data, 7, n - 1);
  const index = 9 + (layer - 1) * 2;
  const layerColor = (n: number) =>
    inherits(n) ? base : getHex({hue: data[7 + 2 * n], sat: data[8 + 2 * n]});
  const activeColor = layerColor(layer);
  const enabled = data[0] === 2;
  const locked = status === 'loading' || status === 'saving';
  const label = (n: number) => {
    if (n === 0) return '0 · ' + t('Base layer');
    if (n === 9) return '9 · ' + t('Auto Mouse');
    if (n === 10) return '10 · ' + t('Controller');
    return t('Layer') + ' ' + n;
  };

  function changeColor(hue: number, sat: number) {
    const next = changeBit(data, 7, layer - 1, false);
    next[index] = hue;
    next[index + 1] = sat;
    setHex(undefined);
    update(next);
  }

  function point(event: React.PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const byte = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 255);
    changeColor(
      byte((event.clientX - rect.left) / rect.width),
      byte((rect.bottom - event.clientY) / rect.height),
    );
  }

  if (status === 'loading') return <p>{t('Reading layer colors…')}</p>;
  return (
    <Editor data-o2-layer-colors>
      {target &&
        createPortal(
          <IndicatorBoard
            data={data}
            update={update}
            color={enabled && !compare && !inherits(layer) ? activeColor : underglow}
            underglow={underglow}
            brightness={brightness}
          />,
          target,
        )}
      <div className="line">
        <strong>{t('Layer colors')}</strong>
        <AccentSlider
          aria-label={t('Layer colors')}
          isChecked={enabled}
          onChange={(value) => update([value ? 2 : 1, ...data.slice(1)])}
        />
      </div>
      {status === 'preview' && (
        <div className="note" role="status">
          {t('Preview only. Update both halves to save layer colors.')}
        </div>
      )}
      {status === 'readError' && (
        <div className="note" role="alert">
          {t('Could not read layer colors. Reconnect the keyboard to retry.')}
        </div>
      )}
      {!brightness ? (
        <button className="link" onClick={onUnderglow}>
          {t('Brightness is zero. Open Underglow to raise it.')}
        </button>
      ) : baseOff && enabled ? (
        <div className="note">
          {t('With All Off, only indicator keys on layers with a custom color light up.')}
        </div>
      ) : null}
      {!enabled && (
        <div className="note">{t('All layers use underglow. Your colors are kept.')}</div>
      )}
      <div className="chips">
        {Array.from({length: 11}, (_, i) => (
          <button
            key={i}
            title={label(i)}
            aria-label={label(i)}
            aria-pressed={i === layer}
            onClick={() => {
              setHex(undefined);
              dispatch(setLayer(i));
            }}
          >
            <i
              style={{
                background: inherits(i)
                  ? `repeating-linear-gradient(135deg,${base} 0 3px,#555 3px 6px)`
                  : layerColor(i),
              }}
            />
            {i}
          </button>
        ))}
      </div>
      {layer === 0 ? (
        <div className="line">
          <span>
            {t('Layer 0 uses underglow. Pick a layer from 1 to 10 to edit its color.')}
          </span>
          <AccentButton onClick={onUnderglow}>{t('Underglow')}</AccentButton>
        </div>
      ) : (
        <div className="tools">
          <div>
            <div
              className="spectrum"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                point(e);
              }}
              onPointerMove={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) point(e);
              }}
            >
              {!inherits(layer) && (
                <i
                  style={{
                    left: data[index] / 2.55 + '%',
                    top: (255 - data[index + 1]) / 2.55 + '%',
                  }}
                />
              )}
            </div>
            <div className="presets">
              {DEFAULT_COLORS.map(([hue, sat]) => {
                const color = getHex({hue, sat});
                return (
                  <button
                    key={color}
                    aria-label={color}
                    title={color}
                    style={{background: color}}
                    onClick={() => changeColor(hue, sat)}
                  />
                );
              })}
            </div>
          </div>
          <div>
            <div className="line">
              <strong>{label(layer)}</strong>
              <input
                className="hex"
                aria-label={t('Hex color')}
                spellCheck={false}
                value={hex ?? activeColor.toUpperCase()}
                pattern="#?[a-fA-F0-9]{6}"
                onChange={(e) => setHex(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                  if (e.key === 'Escape') setHex(undefined);
                }}
                onBlur={(e) => {
                  if (hex && e.target.validity.valid) {
                    const [hue, sat] = get256HSV(hex);
                    changeColor(hue, sat);
                  }
                  setHex(undefined);
                }}
              />
            </div>
            <div className="line">
              <label>
                <input
                  type="checkbox"
                  checked={inherits(layer)}
                  onChange={(e) => update(changeBit(data, 7, layer - 1, e.target.checked))}
                />
                {t('Use underglow')}
              </label>
              <button
                className="link"
                onClick={() =>
                  changeColor(DEFAULT_COLORS[layer - 1][0], DEFAULT_COLORS[layer - 1][1])
                }
              >
                {t('Reset color')}
              </button>
            </div>
            <div className="line">
              <button
                className="link"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setCompare(true);
                }}
                onLostPointerCapture={() => setCompare(false)}
                onBlur={() => setCompare(false)}
                onKeyDown={(e) => {
                  if (['Enter', ' '].includes(e.key)) setCompare(true);
                }}
                onKeyUp={() => setCompare(false)}
              >
                {t('Hold for base')}
              </button>
            </div>
          </div>
        </div>
      )}
      <div className="line">
        <span role="status">
          {status === 'error'
            ? t('Save failed. Check the connection and try again.')
            : status === 'saved'
              ? t('Saved!')
              : dirty && status !== 'preview'
                ? t('Unsaved changes')
                : ''}
        </span>
        <AccentButton
          disabled={!dirty || locked || status === 'preview' || status === 'readError'}
          onClick={save}
        >
          {status === 'saving' ? t('Saving...') : t('Save to keyboard')}
        </AccentButton>
      </div>
    </Editor>
  );
}
