import React, {
  FC,
  useEffect,
  useRef,
  useState,
  useCallback,
  useMemo,
} from 'react';
import styled from 'styled-components';
import {useTranslation} from 'react-i18next';
import {Pane} from './pane';
import {useAppSelector} from 'src/store/hooks';
import {getSelectedKeyboardAPI} from 'src/store/devicesSlice';
import {SpeedCurveEditor} from './speed-curve-editor';
import {RecenterJoysticks} from './recenter-joysticks';
import type {KeyboardAPI} from 'src/utils/keyboard-api';
import {createMouseResponse, readMouseRadius} from 'src/utils/joystick-mouse';
import type {JoystickSide} from 'src/utils/joystick-mouse';

// Custom menu channel and value IDs (from keyboard definition)
const JOYSTICK_CHANNEL = 0;
const RAW_AXES_ID = 32; // Signed [Lx, Ly, Rx, Ry], then optional tagged radii.
const LEFT_SENS_ID = 17;
const RIGHT_SENS_ID = 18;

type JoystickPosition = {x: number; y: number; radius: number | null};

const JoystickPane = styled(Pane)`
  display: flex;
  height: 100%;
  max-width: 100vw;
  flex-direction: column;
  align-items: center;
  overflow-y: auto;
  padding-bottom: 40px;
`;

const JoystickContainer = styled.div`
  display: flex;
  gap: 80px;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  padding: 16px 24px 24px;
`;

const JoystickWrapper = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
`;

const JoystickLabel = styled.div`
  color: var(--color_label);
  font-size: 18px;
  font-weight: 500;
`;

const CoordLabel = styled.div`
  color: var(--color_label);
  font-size: 13px;
  font-family: monospace;
  opacity: 0.7;
`;

const StatusBar = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px 18px;
  align-items: center;
  justify-content: center;
  padding: 5px 12px;
  color: var(--color_label-highlighted);
  font-size: 14px;
`;

const StatusDot = styled.span<{$connected: boolean}>`
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: ${(p) => (p.$connected ? '#4caf50' : '#f44336')};
  margin-right: 6px;
`;

const Title = styled.h2`
  color: var(--color_label);
  font-size: 24px;
  font-weight: 400;
  margin: 0 0 8px 0;
`;

const Divider = styled.hr`
  width: 80%;
  max-width: 600px;
  border: none;
  border-top: 1px solid var(--color_accent);
  opacity: 0.2;
  margin: 16px 0;
`;

const SensContainer = styled.div`
  display: flex;
  gap: 40px;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  padding: 0 40px;
`;

const SensGroup = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  min-width: 200px;
`;

const SensLabel = styled.div`
  color: var(--color_label);
  font-size: 14px;
  font-weight: 500;
`;

const SensValue = styled.div`
  color: var(--color_label);
  font-size: 13px;
  font-family: monospace;
  opacity: 0.7;
`;

const SensSlider = styled.input`
  width: 200px;
  accent-color: var(--color_accent);
`;

const IndicatorNote = styled.div`
  color: var(--color_label);
  font-size: 13px;
  line-height: 1.5;
  text-align: center;
  max-width: 280px;
`;

const CIRCLE_RADIUS = 120;
const DOT_RADIUS = 10;

// Use the radius measured before the firmware truncates X and Y for display.
// With older firmware the four axis bytes still describe independent cutoffs.
const JoystickCircle: FC<{
  position: JoystickPosition;
  label: string;
  curve: number[] | null;
  sensitivity: number;
}> = ({position, label, curve, sensitivity}) => {
  const {t} = useTranslation();
  const radial = position.radius !== null;
  const response = useMemo(
    () => curve && createMouseResponse(curve, sensitivity, radial),
    [curve, sensitivity, radial],
  );
  const moving =
    response &&
    (position.radius !== null
      ? response.axisOutput(position.radius) !== 0
      : response.axisOutput(Math.round(position.x * 100)) !== 0 ||
        response.axisOutput(Math.round(position.y * 100)) !== 0);
  const size = CIRCLE_RADIUS * 2 + 40;
  const center = size / 2;

  // Map -1..1 to pixel coordinates within the circle
  const dotX = center + position.x * CIRCLE_RADIUS;
  const dotY = center + position.y * CIRCLE_RADIUS;

  return (
    <JoystickWrapper>
      <JoystickLabel>{label}</JoystickLabel>
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        role="img"
        aria-label={t('{{label}} input and no-movement region', {label})}
      >
        {/* Outer circle */}
        <circle
          cx={center}
          cy={center}
          r={CIRCLE_RADIUS}
          fill="none"
          stroke="var(--color_accent)"
          strokeWidth={2}
          opacity={0.5}
        />
        {/* Cross hairs */}
        <line
          x1={center - CIRCLE_RADIUS}
          y1={center}
          x2={center + CIRCLE_RADIUS}
          y2={center}
          stroke="var(--color_accent)"
          strokeWidth={1}
          opacity={0.2}
        />
        <line
          x1={center}
          y1={center - CIRCLE_RADIUS}
          x2={center}
          y2={center + CIRCLE_RADIUS}
          stroke="var(--color_accent)"
          strokeWidth={1}
          opacity={0.2}
        />
        <g aria-label={t('No-movement region')}>
          {radial && response && (
            <>
              {response.noMovementRanges.map(({min, max}) => (
                <circle
                  key={min}
                  cx={center}
                  cy={center}
                  r={((min + max) * CIRCLE_RADIUS) / 200}
                  fill="none"
                  stroke="var(--color_accent)"
                  strokeWidth={((max - min) * CIRCLE_RADIUS) / 100}
                  strokeOpacity={0.14}
                />
              ))}
              <circle
                cx={center}
                cy={center}
                r={CIRCLE_RADIUS * 0.1}
                fill="none"
                stroke="var(--color_accent)"
                strokeDasharray="4 4"
              />
            </>
          )}
          {!radial && response?.noMovementRanges.flatMap((x) =>
            response.noMovementRanges.map((y) => (
              <rect
                key={`${x.min},${y.min}`}
                x={center + (x.min * CIRCLE_RADIUS) / 100}
                y={center + (y.min * CIRCLE_RADIUS) / 100}
                width={((x.max - x.min) * CIRCLE_RADIUS) / 100}
                height={((y.max - y.min) * CIRCLE_RADIUS) / 100}
                fill="var(--color_accent)"
                fillOpacity={0.14}
                stroke="var(--color_accent)"
                strokeWidth={1.5}
                strokeDasharray="4 4"
              />
            )),
          )}
        </g>
        {/* Position trail (faint) */}
        <line
          x1={center}
          y1={center}
          x2={dotX}
          y2={dotY}
          stroke="var(--color_accent)"
          strokeWidth={1}
          opacity={0.3}
        />
        {/* Joystick position dot */}
        <circle
          cx={dotX}
          cy={dotY}
          r={DOT_RADIUS}
          fill="var(--color_accent)"
          opacity={0.9}
        />
        {/* Center dot */}
        <circle
          cx={center}
          cy={center}
          r={3}
          fill="var(--color_accent)"
          opacity={0.4}
        />
      </svg>
      <CoordLabel>
        X: {Math.round(position.x * 100)}% &nbsp; Y:{' '}
        {Math.round(position.y * 100)}%
      </CoordLabel>
      <IndicatorNote>
        {response ? (
          <>
            <div>{t(moving ? 'Pointer movement' : 'No pointer movement')}</div>
            <div>
              {t(
                radial
                  ? 'The dashed ring marks the 10% dead zone. Shading shows where saved settings stop movement.'
                  : 'Shaded area: no pointer movement with saved settings.',
              )}
            </div>
          </>
        ) : (
          t(
            'Movement indicator unavailable. Check the connection and read or save settings again.',
          )
        )}
      </IndicatorNote>
    </JoystickWrapper>
  );
};

// Reset the monitor and its saved settings whenever the selected device changes.
export const Joystick: FC = () => {
  const api = useAppSelector(getSelectedKeyboardAPI);
  return (
    <JoystickControls
      key={api ? api.kbAddr : 'disconnected'}
      api={api || null}
    />
  );
};

export const JoystickControls: FC<{api: KeyboardAPI | null}> = ({api}) => {
  const {t} = useTranslation();
  const [leftPos, setLeftPos] = useState<JoystickPosition>({
    x: 0, y: 0, radius: null,
  });
  const [rightPos, setRightPos] = useState<JoystickPosition>({
    x: 0, y: 0, radius: null,
  });
  const [connected, setConnected] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [leftSens, setLeftSens] = useState(128);
  const [rightSens, setRightSens] = useState(128);
  const [curves, setCurves] = useState<Record<JoystickSide, number[] | null>>({
    left: null,
    right: null,
  });
  const [sensKnown, setSensKnown] = useState({left: false, right: false});
  const [settingsError, setSettingsError] = useState('');
  const [axesAvailable, setAxesAvailable] = useState(false);
  const [axesError, setAxesError] = useState('');
  const onCurveApplied = useCallback(
    (side: JoystickSide, bytes: number[] | null) => {
      setCurves((previous) => ({...previous, [side]: bytes}));
    },
    [],
  );

  const cancelledRef = useRef(false);

  // Reads settings only. O2 firmware saves every mode write immediately, and a
  // reload or unplug skips any cleanup, so a temporary Mouse Mode would stick.
  useEffect(() => {
    if (!api) return;

    cancelledRef.current = false;

    const loadSettings = async () => {
      try {
        // Load current sensitivity values
        const lSensRes = await api.getCustomMenuValue([
          JOYSTICK_CHANNEL,
          LEFT_SENS_ID,
        ]);
        const rSensRes = await api.getCustomMenuValue([
          JOYSTICK_CHANNEL,
          RIGHT_SENS_ID,
        ]);

        if (
          [lSensRes, rSensRes].some(
            (res) => !Number.isInteger(res[1]) || res[1] < 0 || res[1] > 255,
          )
        ) {
          throw new Error('Invalid mouse sensitivity response');
        }
        if (!cancelledRef.current) {
          setLeftSens(lSensRes[1]);
          setRightSens(rSensRes[1]);
          setSensKnown({left: true, right: true});
          setConnected(true);
        }
      } catch (e) {
        console.error('Failed to read joystick settings:', e);
        if (!cancelledRef.current) {
          setLoadError(
            'Failed to read joystick settings. Is a device connected?',
          );
        }
      }
    };

    loadSettings();

    return () => {
      cancelledRef.current = true;
    };
  }, [api]);

  // A lost or malformed raw-axes report invalidates live movement claims.
  useEffect(() => {
    if (!api || !connected) return;
    let active = true;
    const poll = async () => {
      while (active) {
        try {
          const res = await api.getCustomMenuValue([
            JOYSTICK_CHANNEL,
            RAW_AXES_ID,
          ]);
          const axes = res
            .slice(1, 5)
            .map((value) => (value > 127 ? value - 256 : value));
          if (
            res[0] !== RAW_AXES_ID ||
            axes.length !== 4 ||
            axes.some(
              (value) => !Number.isInteger(value) || Math.abs(value) > 100,
            )
          ) {
            throw new Error('Invalid joystick input response');
          }
          if (!active) return;
          setLeftPos({
            x: axes[0] / 100,
            y: axes[1] / 100,
            radius: readMouseRadius(res[5]),
          });
          setRightPos({
            x: axes[2] / 100,
            y: axes[3] / 100,
            radius: readMouseRadius(res[6]),
          });
          setAxesAvailable(true);
          setAxesError('');
        } catch {
          if (!active) return;
          setAxesAvailable(false);
          setAxesError(
            'Joystick input unavailable. Check the keyboard connection.',
          );
        }
        await new Promise((resolve) => setTimeout(resolve, 33));
      }
    };
    void poll();
    return () => {
      active = false;
    };
  }, [api, connected]);

  const handleSensChange = useCallback(
    async (side: JoystickSide, value: number) => {
      if (!api) return;
      setSensKnown((previous) => ({...previous, [side]: false}));
      try {
        const id = side === 'left' ? LEFT_SENS_ID : RIGHT_SENS_ID;
        await api.setCustomMenuValue(JOYSTICK_CHANNEL, id, value);
        if (cancelledRef.current) return;
        if (side === 'left') setLeftSens(value);
        else setRightSens(value);
        setSensKnown((previous) => ({...previous, [side]: true}));
        setSettingsError('');
      } catch (error) {
        console.error(`Failed to set ${side} mouse sensitivity:`, error);
        if (cancelledRef.current) return;
        setSensKnown((previous) => ({...previous, [side]: false}));
        setSettingsError(
          'Sensitivity update failed. Reconnect or retry the slider to restore the movement indicator.',
        );
      }
    },
    [api],
  );

  return (
    <JoystickPane>
      <Title>{t('Mouse Sensitivity')}</Title>
      <StatusBar>
        <span>
          <StatusDot $connected={connected} />
          {t(connected ? 'Connected' : 'Connecting...')}
        </span>
        <RecenterJoysticks key={api?.kbAddr} connected={connected} />
      </StatusBar>
      <StatusBar style={{fontSize: 12, opacity: 0.6}}>
        {t(
          'Only joysticks in Mouse Mode move the pointer. Change modes in Configure > Joysticks > Mode Settings.',
        )}
      </StatusBar>
      {loadError && <StatusBar role="alert">{t(loadError)}</StatusBar>}
      {settingsError && <StatusBar role="alert">{t(settingsError)}</StatusBar>}
      {axesError && <StatusBar role="alert">{t(axesError)}</StatusBar>}
      <JoystickContainer>
        <JoystickCircle
          position={leftPos}
          label={t('Left Joystick')}
          curve={sensKnown.left && axesAvailable ? curves.left : null}
          sensitivity={leftSens}
        />
        <JoystickCircle
          position={rightPos}
          label={t('Right Joystick')}
          curve={sensKnown.right && axesAvailable ? curves.right : null}
          sensitivity={rightSens}
        />
      </JoystickContainer>
      <SensContainer>
        <SensGroup>
          <SensLabel>{t('Left Sensitivity')}</SensLabel>
          <SensSlider
            type="range"
            min={20}
            max={255}
            aria-label={t('Left mouse sensitivity')}
            disabled={!connected}
            value={leftSens}
            onChange={(e) => handleSensChange('left', Number(e.target.value))}
          />
          <SensValue>{leftSens}</SensValue>
        </SensGroup>
        <SensGroup>
          <SensLabel>{t('Right Sensitivity')}</SensLabel>
          <SensSlider
            type="range"
            min={20}
            max={255}
            aria-label={t('Right mouse sensitivity')}
            disabled={!connected}
            value={rightSens}
            onChange={(e) => handleSensChange('right', Number(e.target.value))}
          />
          <SensValue>{rightSens}</SensValue>
        </SensGroup>
      </SensContainer>
      <Divider />
      <SpeedCurveEditor api={api} onCurveApplied={onCurveApplied} />
    </JoystickPane>
  );
};
