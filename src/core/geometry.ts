// 座標計算（SPEC.md「5. 座標計算」）。すべて副作用なしの純関数。
import type { GeometryApi } from '../types/app';

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export const geometry: GeometryApi = {
  coverCrop(source, aspect, framing) {
    const k0 = Math.floor(Math.min(source.width / aspect.w, source.height / aspect.h));
    const k = Math.max(1, Math.floor(k0 / Math.max(1, framing.scale)));
    const width = aspect.w * k;
    const height = aspect.h * k;
    return {
      x: Math.floor(((source.width - width) * (clamp(framing.offsetX, -1, 1) + 1)) / 2),
      y: Math.floor(((source.height - height) * (clamp(framing.offsetY, -1, 1) + 1)) / 2),
      width,
      height,
    };
  },

  frameSize(available, aspect, devicePixelRatio) {
    const fit = Math.min(available.width / aspect.w, available.height / aspect.h);
    const u = Math.max(0, Math.floor(fit * devicePixelRatio)) / devicePixelRatio;
    return { width: aspect.w * u, height: aspect.h * u };
  },

  placement(source, crop, frame) {
    const s = frame.width / crop.width;
    // 「0 -」にするのは、crop.x が 0 のときに -0 を返さないため
    return {
      x: 0 - crop.x * s,
      y: 0 - crop.y * s,
      width: source.width * s,
      height: source.height * s,
    };
  },

  panelSize(before, after, aspect, maxLongEdge) {
    const limit = Math.floor(maxLongEdge / Math.max(aspect.w, aspect.h));
    const k = Math.max(
      1,
      Math.floor(Math.min(before.width / aspect.w, after.width / aspect.w, limit)),
    );
    return { width: aspect.w * k, height: aspect.h * k };
  },

  compositeLayout(panel, showDivider) {
    // 白枠の太さ。外周と中央を同じ幅にする
    const b = showDivider ? Math.max(2, Math.round(panel.width * 0.028)) : 0;
    const { width, height } = panel;
    return {
      canvas: { width: 2 * width + 3 * b, height: height + 2 * b },
      before: { x: b, y: b, width, height },
      after: { x: width + 2 * b, y: b, width, height },
      divider: showDivider ? { x: width + b, y: b, width: b, height } : null,
    };
  },
};
