import { expect, test } from 'vitest';
import { geometry } from '../src/core/geometry';
import { aspect, coverCrop, frameSize, maxLongEdge, panels, placement } from './fixtures/geometry';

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
