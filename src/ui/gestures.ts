import type { FramingChange } from '../types/app';

export interface FramingGestureCallbacks {
  /** 現在操作を受け付けるかどうか */
  isEnabled(): boolean;
  /** 3:4 枠の要素（anchor の基準矩形を取得する） */
  getFrameElement(): HTMLElement;
  /** 操作中（1本指移動・2本指ピンチ）の増分。flipped は呼び出し側で補う */
  onChange(change: Omit<FramingChange, 'flipped'>): void;
  /** すべての指が離れたときに、変更があった場合のみ 1 回呼ばれる */
  onCommit(): void;
}

interface Point {
  x: number;
  y: number;
}

interface PinchState {
  midX: number;
  midY: number;
  dist: number;
}

const MIN_PINCH_DIST = 8;

function computePinch(p1: Point, p2: Point): PinchState {
  return {
    midX: (p1.x + p2.x) / 2,
    midY: (p1.y + p2.y) / 2,
    dist: Math.hypot(p2.x - p1.x, p2.y - p1.y),
  };
}

/**
 * Pointer Events による 1本指ドラッグ + 2本指ピンチ（指の中心基準）ハンドラ。
 * - touch-action: none の要素にアタッチする
 * - pointercancel / lostpointercapture に対応
 * - 2本指 → 1本指への遷移時に基準点をリセットし、位置の飛びを防ぐ
 * - iOS Safari のページ拡大ジェスチャを抑止する
 */
export function attachFramingGestures(
  target: HTMLElement,
  callbacks: FramingGestureCallbacks,
): () => void {
  const pointers = new Map<number, Point>();
  let prevSingle: Point | null = null;
  let prevPinch: PinchState | null = null;
  let hasChanged = false;

  const syncBaseline = (): void => {
    if (pointers.size === 1) {
      const [only] = pointers.values();
      prevSingle = only ? { x: only.x, y: only.y } : null;
      prevPinch = null;
    } else if (pointers.size >= 2) {
      const iter = pointers.values();
      const p1 = iter.next().value as Point | undefined;
      const p2 = iter.next().value as Point | undefined;
      prevSingle = null;
      prevPinch = p1 && p2 ? computePinch(p1, p2) : null;
    } else {
      prevSingle = null;
      prevPinch = null;
    }
  };

  const endPointer = (pointerId: number): void => {
    if (!pointers.has(pointerId)) return;
    pointers.delete(pointerId);
    try {
      if (target.hasPointerCapture(pointerId)) {
        target.releasePointerCapture(pointerId);
      }
    } catch {
      // 合成イベント等で capture 未保持の場合は無視
    }

    if (pointers.size === 0) {
      prevSingle = null;
      prevPinch = null;
      if (hasChanged) {
        hasChanged = false;
        callbacks.onCommit();
      }
    } else {
      // 2本指 → 1本指（または 3本指 → 2本指）で基準点を引き継ぎ直して飛びを防ぐ
      syncBaseline();
    }
  };

  const onPointerDown = (event: PointerEvent): void => {
    if (!callbacks.isEnabled()) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;

    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    try {
      target.setPointerCapture(event.pointerId);
    } catch {
      // 非対応・合成イベント環境ではキャプチャなしで続行
    }
    syncBaseline();
  };

  const onPointerMove = (event: PointerEvent): void => {
    if (!pointers.has(event.pointerId)) return;
    if (!callbacks.isEnabled()) {
      pointers.clear();
      prevSingle = null;
      prevPinch = null;
      hasChanged = false;
      return;
    }

    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

    const frameRect = callbacks.getFrameElement().getBoundingClientRect();
    if (frameRect.width <= 0 || frameRect.height <= 0) return;

    if (pointers.size === 1) {
      const cur = pointers.get(event.pointerId);
      if (!cur) return;
      if (prevSingle) {
        const dx = cur.x - prevSingle.x;
        const dy = cur.y - prevSingle.y;
        if (dx !== 0 || dy !== 0) {
          hasChanged = true;
          callbacks.onChange({
            zoom: 1,
            dx,
            dy,
            anchor: {
              x: prevSingle.x - frameRect.left,
              y: prevSingle.y - frameRect.top,
            },
          });
        }
      }
      prevSingle = { x: cur.x, y: cur.y };
      return;
    }

    if (pointers.size >= 2) {
      const iter = pointers.values();
      const p1 = iter.next().value as Point | undefined;
      const p2 = iter.next().value as Point | undefined;
      if (!p1 || !p2) return;

      const cur = computePinch(p1, p2);
      if (prevPinch) {
        const dx = cur.midX - prevPinch.midX;
        const dy = cur.midY - prevPinch.midY;
        const zoom =
          prevPinch.dist >= MIN_PINCH_DIST && cur.dist >= MIN_PINCH_DIST
            ? cur.dist / prevPinch.dist
            : 1;
        if (zoom !== 1 || dx !== 0 || dy !== 0) {
          hasChanged = true;
          callbacks.onChange({
            zoom,
            dx,
            dy,
            anchor: {
              x: prevPinch.midX - frameRect.left,
              y: prevPinch.midY - frameRect.top,
            },
          });
        }
      }
      prevPinch = cur;
    }
  };

  const onPointerUp = (event: PointerEvent): void => {
    endPointer(event.pointerId);
  };

  const onPointerCancel = (event: PointerEvent): void => {
    endPointer(event.pointerId);
  };

  const onLostPointerCapture = (event: PointerEvent): void => {
    endPointer(event.pointerId);
  };

  // iOS Safari の独自ジェスチャによるページ拡大を抑止
  const preventSafariGesture = (event: Event): void => {
    if (!callbacks.isEnabled()) return;
    event.preventDefault();
  };

  target.addEventListener('pointerdown', onPointerDown);
  target.addEventListener('pointermove', onPointerMove);
  target.addEventListener('pointerup', onPointerUp);
  target.addEventListener('pointercancel', onPointerCancel);
  target.addEventListener('lostpointercapture', onLostPointerCapture);
  target.addEventListener('gesturestart', preventSafariGesture, { passive: false });
  target.addEventListener('gesturechange', preventSafariGesture, { passive: false });

  return () => {
    pointers.clear();
    prevSingle = null;
    prevPinch = null;
    hasChanged = false;
    target.removeEventListener('pointerdown', onPointerDown);
    target.removeEventListener('pointermove', onPointerMove);
    target.removeEventListener('pointerup', onPointerUp);
    target.removeEventListener('pointercancel', onPointerCancel);
    target.removeEventListener('lostpointercapture', onLostPointerCapture);
    target.removeEventListener('gesturestart', preventSafariGesture);
    target.removeEventListener('gesturechange', preventSafariGesture);
  };
}
