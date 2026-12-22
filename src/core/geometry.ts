// 座標計算（SPEC.md「5. 座標計算」）。すべて副作用なしの純関数。
import type { GeometryApi } from '../types/app';

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const MAX_SCALE = 4;

export const geometry: GeometryApi = {
  maxScale: MAX_SCALE,

  reframe(source, aspect, framing, frame, change) {
    if (!(frame.width > 0 && frame.height > 0)) return framing;
    const scale = clamp(Math.max(1, framing.scale) * change.zoom, 1, MAX_SCALE);
    const before = geometry.coverCrop(source, aspect, framing);
    const after = geometry.coverCrop(source, aspect, { ...framing, scale });
    const anchor = change.anchor ?? { x: frame.width / 2, y: frame.height / 2 };

    // 指の下にあった元画像の点が、動かした後も指の下に来るように切り抜きの左上を決める
    const axis = (
      sourceLength: number,
      beforeLength: number,
      afterLength: number,
      frameLength: number,
      offset: number,
      from: number,
      delta: number,
      flipped: boolean,
    ) => {
      const range = sourceLength - afterLength;
      if (range <= 0) return 0;
      // coverCrop の x, y は整数に切り捨てる。細かい移動が消えないように、ここでは切り捨てない
      const start = ((sourceLength - beforeLength) * (clamp(offset, -1, 1) + 1)) / 2;
      const at = (position: number) => (flipped ? frameLength - position : position);
      const point = start + (at(from) * beforeLength) / frameLength;
      const next = point - (at(from + delta) * afterLength) / frameLength;
      return clamp((next / range) * 2 - 1, -1, 1);
    };

    return {
      scale,
      offsetX: axis(
        source.width,
        before.width,
        after.width,
        frame.width,
        framing.offsetX,
        anchor.x,
        change.dx,
        change.flipped,
      ),
      offsetY: axis(
        source.height,
        before.height,
        after.height,
        frame.height,
        framing.offsetY,
        anchor.y,
        change.dy,
        false,
      ),
      flipX: framing.flipX,
    };
  },

  coverCrop(source, aspect, framing) {
    // reframe が作った小数の offset は、整数になるはずの位置が 647.9999999 になることがある
    const position = (range: number, offset: number) =>
      Math.floor((range * (clamp(offset, -1, 1) + 1)) / 2 + 1e-6);
    const k0 = Math.floor(Math.min(source.width / aspect.w, source.height / aspect.h));
    const k = Math.max(1, Math.floor(k0 / Math.max(1, framing.scale)));
    const width = aspect.w * k;
    const height = aspect.h * k;
    return {
      x: position(source.width - width, framing.offsetX),
      y: position(source.height - height, framing.offsetY),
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
