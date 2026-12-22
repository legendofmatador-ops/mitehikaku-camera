import { expect, test } from 'vitest';
import { geometry } from '../src/core/geometry';
import { aspect, coverCrop, frame, reframe, frameSize, maxLongEdge, panels, placement } from './fixtures/geometry';

for (const [source, framing, expected] of coverCrop) {
  test(`coverCrop ${source.width}×${source.height} scale=${framing.scale} x=${framing.offsetX}`, () => {
    expect(geometry.coverCrop(source, aspect, framing)).toEqual(expected);
  });
}

for (const [available, dpr, expected] of frameSize) {
  test(`frameSize ${available.width}×${available.height}`, () => {
    expect(geometry.frameSize(available, aspect, dpr)).toEqual(expected);
  });
}

test('placement は SPEC 5.3 の許容差内', () => {
  const { source, crop, frame, expected, tolerance } = placement;
  const actual = geometry.placement(source, crop, frame);
  for (const key of ['x', 'y', 'width', 'height'] as const) {
    expect(Math.abs(actual[key] - expected[key])).toBeLessThanOrEqual(tolerance);
  }
});

for (const [before, after, panel, withBorder, borderWidth, withoutBorder] of panels) {
  test(`panelSize / compositeLayout 幅 ${panel.width}`, () => {
    expect(geometry.panelSize(before, after, aspect, maxLongEdge)).toEqual(panel);
    for (const show of [true, false]) {
      const b = show ? borderWidth : 0;
      expect(geometry.compositeLayout(panel, show)).toEqual({
        canvas: show ? withBorder : withoutBorder,
        before: { x: b, y: b, ...panel },
        after: { x: panel.width + 2 * b, y: b, ...panel },
        divider: show ? { x: panel.width + b, y: b, width: b, height: panel.height } : null,
      });
    }
  });
}

const idle = { zoom: 1, dx: 0, dy: 0, flipped: false };
for (const [source, start, change, expected] of reframe) {
  test(`reframe ${source.width} scale=${start.scale} ${JSON.stringify(change)}`, () => {
    expect(geometry.reframe(source, aspect, start, frame, { ...idle, ...change })).toEqual(expected);
  });
}

const source = { width: 1440, height: 1920 };
const start = { scale: 2, offsetX: 0.25, offsetY: -0.25, flipX: true };
for (const flipped of [false, true]) {
  test(`拡大後も flipX と指の下の元画像座標を保つ flipped=${flipped}`, () => {
    const anchor = { x: 72, y: 144 };
    const point = (value: typeof start) => {
      const crop = geometry.coverCrop(source, aspect, value);
      return {
        x: (source.width - crop.width) * (1 + value.offsetX) / 2 + (flipped ? frame.width - anchor.x : anchor.x) * crop.width / frame.width,
        y: (source.height - crop.height) * (1 + value.offsetY) / 2 + anchor.y * crop.height / frame.height,
      };
    };
    const original = point(start);
    const result = geometry.reframe(source, aspect, start, frame, { ...idle, zoom: 2, anchor, flipped });
    expect(result.scale).toBe(4);
    expect(result.flipX).toBe(true);
    // SPEC 5.2 の連続座標で検査する。描画時の crop.x, y は整数に切り捨てられる。
    expect(point(result).x).toBeCloseTo(original.x, 10);
    expect(point(result).y).toBeCloseTo(original.y, 10);
  });
}

test('小さな移動を100回重ねても一度に移動した結果と一致する', () => {
  let current = start;
  for (let i = 0; i < 100; i++) {
    current = geometry.reframe(source, aspect, current, frame, { ...idle, dx: 0.1, dy: -0.2 });
  }
  const once = geometry.reframe(source, aspect, start, frame, { ...idle, dx: 10, dy: -20 });
  expect(current.offsetX).toBeCloseTo(once.offsetX, 10);
  expect(current.offsetY).toBeCloseTo(once.offsetY, 10);
});
