// The O2 channel-0 report holds 48 position bits, ten underglow flags and ten HS pairs.
export const LAYER_COLORS_ID = 33;
export const LAYER_COLORS_SIZE = 29;
export const DEFAULT_COLORS = [
  [170, 255],
  [85, 255],
  [21, 255],
  [191, 255],
  [43, 255],
  [213, 255],
  [106, 255],
  [0, 0],
  [128, 255],
  [0, 255],
];
export const defaultLayerColors = () => [
  2,
  ...Array<number>(6).fill(255),
  0,
  0,
  ...DEFAULT_COLORS.flat(),
];

// Keys use row order on each half. Only the firmware translates to strip wiring.
export function hasBit(data: number[], offset: number, bit: number) {
  return Boolean(data[offset + (bit >> 3)] & (1 << (bit % 8)));
}

export function changeBit(data: number[], offset: number, bit: number, on: boolean) {
  const next = [...data];
  const index = offset + (bit >> 3);
  const mask = 1 << (bit % 8);
  next[index] = on ? next[index] | mask : next[index] & ~mask;
  return next;
}

export function readLayerColors(reply: number[]) {
  if (
    reply[0] !== LAYER_COLORS_ID ||
    reply.length !== LAYER_COLORS_SIZE + 1 ||
    ![0, 1, 2].includes(reply[1])
  )
    throw new Error('Invalid O2 layer color report');
  return reply[1] === 0 ? null : reply.slice(1);
}
