const size = (width: number, height: number) => ({ width, height });
const rect = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });
const framing = (scale = 1, offsetX = 0, offsetY = 0) => ({ scale, offsetX, offsetY, flipX: false });

export const aspect = { w: 3, h: 4 };
export const coverCrop = [
  [size(1440,1920), framing(), rect(0,0,1440,1920)],
  [size(1920,1440), framing(), rect(420,0,1080,1440)],
  [size(1080,1920), framing(), rect(0,240,1080,1440)],
  [size(2048,1536), framing(), rect(448,0,1152,1536)],
  [size(1001,1001), framing(), rect(125,0,750,1000)],
  [size(1440,1920), framing(2), rect(360,480,720,960)],
  [size(1920,1440), framing(1,1), rect(840,0,1080,1440)],
] as const;

export const frameSize = [
  [size(390,844), 3, size(390,520)],
  [size(393,700), 3, size(393,524)],
  [size(400,500), 3, size(375,500)],
] as const;

export const placement = {
  source: size(1080,1920), crop: rect(0,240,1080,1440), frame: size(390,520),
  expected: rect(0,-86.667,390,693.333), tolerance: 0.001,
};

export const maxLongEdge = 2048;
// Before, After, panel, 白枠ありの canvas, 枠の太さ b, 白枠なしの canvas
export const panels = [
  [rect(0,0,1080,1440), rect(0,0,1440,1920), size(1080,1440), size(2250,1500), 30, size(2160,1440)],
  [rect(0,0,2268,3024), rect(0,0,2268,3024), size(1536,2048), size(3201,2134), 43, size(3072,2048)],
  [rect(0,0,750,1000), rect(0,0,1440,1920), size(750,1000), size(1563,1042), 21, size(1500,1000)],
] as const;

export const frame = size(360, 480);
const portrait = size(1440, 1920);
export const reframe = [
  [portrait, framing(), { zoom: 2 }, framing(2)],
  [portrait, framing(), { zoom: 2, anchor: { x: 0, y: 0 } }, framing(2, -1, -1)],
  [portrait, framing(2), { dx: 90 }, framing(2, -0.5)],
  [portrait, framing(2), { dx: 90, flipped: true }, framing(2, 0.5)],
  [portrait, framing(), { dx: 90, dy: 90 }, framing()],
  [portrait, framing(), { zoom: 10 }, framing(4)],
  [portrait, framing(2), { zoom: 0.1 }, framing()],
  [size(1920, 1440), framing(), { dx: 70 }, framing(1, -0.5)],
] as const;
