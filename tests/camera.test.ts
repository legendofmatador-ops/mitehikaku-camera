import { expect, test, vi } from 'vitest';
import { createMockCameraProvider, createSampleBefore } from '../src/mock';

test('開くたびに独立した映像を作り、全トラック停止後は再描画しない', async () => {
  const frames = new Set<() => void>();
  const capture = vi.fn(() => {
    const tracks = [{ readyState: 'live' }, { readyState: 'live' }];
    return { getTracks: () => tracks };
  });
  const canvases: { width: number; height: number }[] = [];
  function createElement() {
    const canvas = {
      width: 0, height: 0, captureStream: capture,
      getContext: () => new Proxy({ canvas }, {
        get: (target, key) => Reflect.get(target, key) ?? (() => {}),
      }),
      toBlob(callback: (blob: Blob) => void, type: string) {
        expect([canvas.width, canvas.height]).toEqual([1440, 1920]);
        callback(new Blob([], { type }));
      },
    };
    canvases.push(canvas);
    return canvas;
  }
  vi.stubGlobal('location', { search: '?mock=1' });
  vi.stubGlobal('document', { createElement });
  vi.stubGlobal('requestAnimationFrame', (callback: () => void) => frames.add(callback));
  function advance() {
    const pending = [...frames];
    frames.clear();
    pending.forEach(callback => callback());
  }
  try {
    const camera = createMockCameraProvider();
    const rear = await camera.open('environment');
    const front = await camera.open('user');
    expect(front).not.toBe(rear);
    expect(capture.mock.calls).toEqual([[30], [30]]);
    expect(canvases.map(c => [c.width, c.height])).toEqual([[1440, 1920], [1080, 1920]]);
    Object.assign(rear.getTracks()[0]!, { readyState: 'ended' });
    advance();
    expect(frames.size).toBe(2);
    Object.assign(rear.getTracks()[1]!, { readyState: 'ended' });
    advance();
    expect(frames.size).toBe(1);
    front.getTracks().forEach(track => Object.assign(track, { readyState: 'ended' }));
    advance();
    expect(frames.size).toBe(0);
    expect((await createSampleBefore()).type).toBe('image/jpeg');
    expect(canvases.every(c => !c.width && !c.height)).toBe(true);
  } finally {
    vi.unstubAllGlobals();
  }
});
