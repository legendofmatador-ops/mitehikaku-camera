import { expect, test } from 'vitest';
import { pose } from '../src/mock/pose';
import { createMockCameraProvider } from '../src/mock';
import { vi } from 'vitest';

test.each([1080, 1440])('幅 %i の振幅5%、周期4秒', width => {
  [0.5, 0.55, 0.5, 0.45, 0.5].forEach((ratio, second) => {
    expect(pose(width, second * 1000).centerX).toBeCloseTo(width * ratio);
  });
  expect(pose(width, 4500).centerX).toBeCloseTo(pose(width, 500).centerX);
});

test('Before は静止し、位置と腕の角度が異なる', () => {
  const sample = pose(1440, 0, true);
  expect(sample).toEqual(pose(1440, 1000, true));
  expect(sample.centerX).not.toBe(pose(1440, 0).centerX);
  expect(sample.handY).not.toBe(pose(1440, 0).handY);
});

test('拒否時は描画開始前に NotAllowedError を返す', async () => {
  vi.stubGlobal('location', { search: '?mock=1&mockError=denied' });
  try {
    await expect(createMockCameraProvider().open('user')).rejects.toMatchObject({
      name: 'NotAllowedError',
    });
  } finally {
    vi.unstubAllGlobals();
  }
});
