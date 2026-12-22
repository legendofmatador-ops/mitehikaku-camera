import type {
  AppAction,
  AppServices,
  AppState,
  AppStore,
  AspectRatio,
  CameraController,
  CameraResult,
  ComposeService,
  CompositeLayout,
  ExportOptions,
  Facing,
  Framing,
  FramingChange,
  GeometryApi,
  Photo,
  PhotoService,
  Rect,
  SaveResult,
  SaveService,
  Session,
  Size,
} from '../../types/app';

export interface DevFakeOptions {
  /** 'normal' | 'white'（白背景でのコントラスト検証用） */
  background: 'normal' | 'white';
  /** カメラエラーを再現する場合 */
  cameraError: 'denied' | 'not-found' | 'busy' | 'insecure' | null;
  /** 起動時の画面を差し替える場合 */
  initialScreen: Session['screen'] | null;
  /** デバッグ用：camera.open 呼び出しの観測フック */
  onCameraOpen?: (facing: Facing) => void;
}

const ASPECT: AspectRatio = { w: 3, h: 4 };

const DEFAULT_FRAMING: Framing = {
  scale: 1,
  offsetX: 0,
  offsetY: 0,
  flipX: false,
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function localDateString(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function localTimestamp(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  return `${y}${m}${d}-${hh}${mm}${ss}`;
}

// =========================================================================
// 1. GeometryApi（SPEC 5.2 の式をそのまま仮実装）
// =========================================================================

const MAX_SCALE = 4;

const fakeGeometry: GeometryApi = {
  maxScale: MAX_SCALE,

  reframe(
    source: Size,
    aspect: AspectRatio,
    framing: Framing,
    frame: Size,
    change: FramingChange,
  ): Framing {
    if (!(frame.width > 0 && frame.height > 0)) return framing;
    const scale = clamp(Math.max(1, framing.scale) * change.zoom, 1, MAX_SCALE);
    const before = fakeGeometry.coverCrop(source, aspect, framing);
    const after = fakeGeometry.coverCrop(source, aspect, { ...framing, scale });
    const anchor = change.anchor ?? { x: frame.width / 2, y: frame.height / 2 };

    const axis = (
      sourceLength: number,
      beforeLength: number,
      afterLength: number,
      frameLength: number,
      offset: number,
      from: number,
      delta: number,
      flipped: boolean,
    ): number => {
      const range = sourceLength - afterLength;
      if (range <= 0) return 0;
      const start =
        ((sourceLength - beforeLength) * (clamp(offset, -1, 1) + 1)) / 2;
      const at = (pos: number) => (flipped ? frameLength - pos : pos);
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

  coverCrop(source: Size, aspect: AspectRatio, framing: Framing): Rect {
    const k0 = Math.floor(
      Math.min(source.width / aspect.w, source.height / aspect.h),
    );
    const k = Math.max(1, Math.floor(k0 / Math.max(1, framing.scale)));
    const width = aspect.w * k;
    const height = aspect.h * k;
    const x = Math.floor(
      ((source.width - width) * (clamp(framing.offsetX, -1, 1) + 1)) / 2,
    );
    const y = Math.floor(
      ((source.height - height) * (clamp(framing.offsetY, -1, 1) + 1)) / 2,
    );
    return { x, y, width, height };
  },

  frameSize(available: Size, aspect: AspectRatio, dpr: number): Size {
    const safeDpr = Math.max(1, dpr);
    const u =
      Math.floor(
        Math.min(available.width / aspect.w, available.height / aspect.h) *
          safeDpr,
      ) / safeDpr;
    return {
      width: aspect.w * u,
      height: aspect.h * u,
    };
  },

  placement(source: Size, crop: Rect, frame: Size): Rect {
    const s = frame.width / crop.width;
    return {
      x: -crop.x * s,
      y: -crop.y * s,
      width: source.width * s,
      height: source.height * s,
    };
  },

  panelSize(
    before: Rect,
    after: Rect,
    aspect: AspectRatio,
    maxLongEdge: number,
  ): Size {
    const k = Math.max(
      1,
      Math.min(
        before.width / aspect.w,
        after.width / aspect.w,
        Math.floor(maxLongEdge / Math.max(aspect.w, aspect.h)),
      ),
    );
    return {
      width: aspect.w * k,
      height: aspect.h * k,
    };
  },

  compositeLayout(panel: Size, showDivider: boolean): CompositeLayout {
    const b = showDivider ? Math.max(2, Math.round(panel.width * 0.028)) : 0;
    return {
      canvas: { width: 2 * panel.width + 3 * b, height: panel.height + 2 * b },
      before: { x: b, y: b, width: panel.width, height: panel.height },
      after: { x: panel.width + 2 * b, y: b, width: panel.width, height: panel.height },
      divider:
        b > 0
          ? { x: panel.width + b, y: b, width: b, height: panel.height }
          : null,
    };
  },
};

// =========================================================================
// 2. AppStore（SPEC 2章の状態遷移表を仮実装）
// =========================================================================

function createInitialState(): AppState {
  return {
    session: { screen: 'before-capture' },
    settings: {
      guide: 'grid',
      gridDivisions: 3,
      overlayVisible: true,
      overlayOpacity: 0.5,
      facing: 'environment',
      reduceTransparency: false,
    },
    exportOptions: {
      showLabels: true,
      showDate: true,
      showDivider: true,
      gridLines: 6,
      mirrorOutput: false,
    },
  };
}

function reduce(state: AppState, action: AppAction): AppState {
  const { session } = state;

  switch (action.type) {
    case 'before/acquired':
      if (
        session.screen === 'before-capture' ||
        session.screen === 'before-review'
      ) {
        return {
          ...state,
          session: { screen: 'before-review', before: action.photo },
        };
      }
      return state;

    case 'before/framed':
      if (session.screen === 'before-review' || session.screen === 'compare') {
        return {
          ...state,
          session: {
            ...session,
            before: { ...session.before, framing: action.framing },
          },
        };
      }
      return state;

    case 'before/dated':
      if (session.screen === 'before-review' || session.screen === 'compare') {
        return {
          ...state,
          session: {
            ...session,
            before: { ...session.before, takenOn: action.takenOn },
          },
        };
      }
      return state;

    case 'after/framed':
      if (session.screen === 'compare') {
        return {
          ...state,
          session: {
            ...session,
            after: { ...session.after, framing: action.framing },
          },
        };
      }
      return state;

    case 'after/dated':
      if (session.screen === 'compare') {
        return {
          ...state,
          session: {
            ...session,
            after: { ...session.after, takenOn: action.takenOn },
          },
        };
      }
      return state;

    case 'before/confirmed':
      if (session.screen === 'before-review') {
        return {
          ...state,
          session: { screen: 'after-capture', before: session.before },
        };
      }
      return state;

    case 'before/discarded':
      if (
        session.screen === 'before-review' ||
        session.screen === 'after-capture'
      ) {
        return { ...state, session: { screen: 'before-capture' } };
      }
      return state;

    case 'after/acquired':
      if (session.screen === 'after-capture') {
        return {
          ...state,
          session: {
            screen: 'compare',
            before: session.before,
            after: action.photo,
          },
        };
      }
      return state;

    case 'after/discarded':
      if (session.screen === 'compare') {
        return {
          ...state,
          session: { screen: 'after-capture', before: session.before },
        };
      }
      return state;

    case 'session/reset':
      return { ...state, session: { screen: 'before-capture' } };

    case 'session/restored':
      if (session.screen === 'before-capture') {
        return { ...state, session: action.session };
      }
      return state;

    case 'settings/changed':
      return {
        ...state,
        settings: { ...state.settings, ...action.patch },
      };

    case 'export/changed':
      return {
        ...state,
        exportOptions: { ...state.exportOptions, ...action.patch },
      };
  }
}

function createFakeStore(): AppStore {
  let state = createInitialState();
  const listeners = new Set<(next: AppState) => void>();

  return {
    getState: () => state,
    dispatch(action) {
      const next = reduce(state, action);
      if (next === state) return;
      state = next;
      for (const listener of listeners) {
        listener(state);
      }
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

// =========================================================================
// 3. Canvas 描画ユーティリティ（偽カメラとサンプル画像）
// =========================================================================

function drawFakeScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  opts: {
    background: 'normal' | 'white';
    label: string;
    phase: number;
    accentColor: string;
  },
): void {
  if (opts.background === 'white') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
  } else {
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, '#1e293b');
    grad.addColorStop(0.55, '#334155');
    grad.addColorStop(1, '#0f172a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }

  const sway = Math.sin(opts.phase) * width * 0.04;
  const cx = width / 2 + sway;

  // 人物シルエット（頭＋肩）
  ctx.fillStyle =
    opts.background === 'white' ? 'rgba(15,23,42,0.12)' : 'rgba(255,255,255,0.22)';
  ctx.beginPath();
  ctx.ellipse(cx, height * 0.33, width * 0.17, height * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(cx - width * 0.34, height * 0.88);
  ctx.quadraticCurveTo(cx - width * 0.3, height * 0.54, cx, height * 0.54);
  ctx.quadraticCurveTo(cx + width * 0.3, height * 0.54, cx + width * 0.34, height * 0.88);
  ctx.closePath();
  ctx.fill();

  // 目盛り線（10%刻み）
  ctx.strokeStyle =
    opts.background === 'white' ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 2;
  for (let i = 1; i < 10; i++) {
    const x = (width * i) / 10;
    const y = (height * i) / 10;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 24);
    ctx.moveTo(0, y);
    ctx.lineTo(24, y);
    ctx.stroke();
  }

  // L / R マーカーとカメラ面表示
  ctx.fillStyle = opts.background === 'white' ? '#111827' : opts.accentColor;
  ctx.font = `700 ${Math.round(width * 0.06)}px -apple-system, sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText('L', width * 0.06, height * 0.5);
  ctx.textAlign = 'right';
  ctx.fillText('R', width * 0.94, height * 0.5);

  ctx.textAlign = 'center';
  ctx.font = `700 ${Math.round(width * 0.05)}px -apple-system, sans-serif`;
  ctx.fillText(opts.label, width / 2, height * 0.14);
}

async function canvasToJpegBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('toBlob failed'));
      },
      'image/jpeg',
      0.92,
    );
  });
}

export async function createFakeSamplePhoto(
  tag: 'BEFORE' | 'AFTER',
  background: 'normal' | 'white',
): Promise<Photo> {
  const width = 900;
  const height = 1200;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2d context unavailable');

  drawFakeScene(ctx, width, height, {
    background,
    label: `SAMPLE ${tag}`,
    phase: tag === 'BEFORE' ? -0.4 : 0.4,
    accentColor: tag === 'BEFORE' ? '#38bdf8' : '#ffd60a',
  });

  const blob = await canvasToJpegBlob(canvas);
  canvas.width = 0;
  canvas.height = 0;

  return {
    id: `dev-${tag.toLowerCase()}-${Date.now()}`,
    blob,
    width,
    height,
    origin: 'sample',
    facing: 'environment',
    takenOn: localDateString(),
    framing: { ...DEFAULT_FRAMING },
  };
}

// =========================================================================
// 4. Fake CameraController（canvas.captureStream で疑似ライブ映像）
// =========================================================================

function createFakeCameraController(options: DevFakeOptions): CameraController {
  let gen = 0;
  let currentStop: (() => void) | null = null;

  const close = (): void => {
    gen += 1;
    if (currentStop) {
      currentStop();
      currentStop = null;
    }
  };

  return {
    async open(facing: Facing): Promise<CameraResult> {
      options.onCameraOpen?.(facing);
      close();
      const myGen = ++gen;

      if (options.cameraError) {
        return { ok: false, error: options.cameraError };
      }

      const width = facing === 'user' ? 720 : 900;
      const height = 1200;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        return { ok: false, error: 'unknown' };
      }

      const start = performance.now();
      let rafId = 0;
      let stopped = false;

      const render = (now: number): void => {
        if (stopped) return;
        const phase = ((now - start) / 4000) * Math.PI * 2;
        drawFakeScene(ctx, width, height, {
          background: options.background,
          label: facing === 'user' ? 'FRONT (DEV)' : 'REAR (DEV)',
          phase,
          accentColor: '#ffd60a',
        });
        rafId = window.requestAnimationFrame(render);
      };
      render(start);

      const stream = canvas.captureStream(30);
      if (myGen !== gen) {
        stopped = true;
        window.cancelAnimationFrame(rafId);
        for (const t of stream.getTracks()) t.stop();
        return { ok: false, error: 'superseded' };
      }

      const video = document.createElement('video');
      video.autoplay = true;
      video.muted = true;
      video.playsInline = true;
      video.setAttribute('autoplay', '');
      video.setAttribute('muted', '');
      video.setAttribute('playsinline', '');
      video.srcObject = stream;

      currentStop = () => {
        stopped = true;
        window.cancelAnimationFrame(rafId);
        for (const t of stream.getTracks()) t.stop();
        video.srcObject = null;
        canvas.width = 0;
        canvas.height = 0;
      };

      return {
        ok: true,
        session: {
          video,
          facing,
          play: () => video.play(),
        },
      };
    },
    close,
  };
}

// =========================================================================
// 5. Fake PhotoService / ComposeService / SaveService
// =========================================================================

async function blobToImage(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.src = url;
  try {
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

const fakePhotoService: PhotoService = {
  async fromFile(file: Blob, origin: 'library' | 'sample'): Promise<Photo> {
    const img = await blobToImage(file);
    const maxEdge = 2048;
    const longEdge = Math.max(img.naturalWidth, img.naturalHeight);
    const scale = longEdge > maxEdge ? maxEdge / longEdge : 1;
    const width = Math.max(1, Math.floor(img.naturalWidth * scale));
    const height = Math.max(1, Math.floor(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2d context unavailable');
    ctx.drawImage(img, 0, 0, width, height);
    const blob = await canvasToJpegBlob(canvas);
    canvas.width = 0;
    canvas.height = 0;

    return {
      id: `photo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      blob,
      width,
      height,
      origin,
      facing: null,
      takenOn: null,
      framing: { ...DEFAULT_FRAMING },
    };
  },

  async fromVideo(video: HTMLVideoElement, facing: Facing): Promise<Photo> {
    const source: Size = { width: video.videoWidth, height: video.videoHeight };
    const crop = fakeGeometry.coverCrop(source, ASPECT, DEFAULT_FRAMING);
    const k = Math.min(512, Math.floor(crop.width / ASPECT.w));
    const width = ASPECT.w * k;
    const height = ASPECT.h * k;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2d context unavailable');
    ctx.drawImage(
      video,
      crop.x,
      crop.y,
      crop.width,
      crop.height,
      0,
      0,
      width,
      height,
    );
    const blob = await canvasToJpegBlob(canvas);
    canvas.width = 0;
    canvas.height = 0;

    return {
      id: `cap-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      blob,
      width,
      height,
      origin: 'camera',
      facing,
      takenOn: localDateString(),
      framing: { ...DEFAULT_FRAMING },
    };
  },
};

function drawPanelLabel(
  ctx: CanvasRenderingContext2D,
  panelRect: Rect,
  title: string,
  takenOn: string | null,
  options: ExportOptions,
): void {
  const parts: string[] = [];
  if (options.showLabels) parts.push(title);
  if (options.showDate && takenOn) parts.push(takenOn.replaceAll('-', '.'));
  if (parts.length === 0) return;

  const text = parts.join(' ');
  const margin = Math.round(panelRect.width * 0.03);
  const fontSize = Math.round(panelRect.width * 0.045);
  ctx.font = `700 ${fontSize}px -apple-system, sans-serif`;
  const metrics = ctx.measureText(text);
  const padX = Math.round(fontSize * 0.55);
  const padY = Math.round(fontSize * 0.35);
  const boxW = metrics.width + padX * 2;
  const boxH = fontSize + padY * 2;
  const x = panelRect.x + margin;
  const y = panelRect.y + panelRect.height - margin - boxH;
  const r = Math.round(fontSize * 0.35);

  ctx.fillStyle = 'rgb(0 0 0 / 0.6)';
  ctx.beginPath();
  ctx.roundRect(x, y, boxW, boxH, r);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(text, x + padX, y + boxH / 2 + 1);
}

const fakeComposeService: ComposeService = {
  async compose(
    before: Photo,
    after: Photo,
    options: ExportOptions,
  ): Promise<File> {
    const [beforeImg, afterImg] = await Promise.all([
      blobToImage(before.blob),
      blobToImage(after.blob),
    ]);

    const bCrop = fakeGeometry.coverCrop(
      { width: before.width, height: before.height },
      ASPECT,
      before.framing,
    );
    const aCrop = fakeGeometry.coverCrop(
      { width: after.width, height: after.height },
      ASPECT,
      after.framing,
    );
    const bFullCrop = fakeGeometry.coverCrop(
      { width: before.width, height: before.height },
      ASPECT,
      { ...before.framing, scale: 1 },
    );
    const aFullCrop = fakeGeometry.coverCrop(
      { width: after.width, height: after.height },
      ASPECT,
      { ...after.framing, scale: 1 },
    );
    const panel = fakeGeometry.panelSize(bFullCrop, aFullCrop, ASPECT, 2048);
    const layout = fakeGeometry.compositeLayout(panel, options.showDivider);

    const canvas = document.createElement('canvas');
    canvas.width = layout.canvas.width;
    canvas.height = layout.canvas.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2d context unavailable');

    ctx.fillStyle = layout.divider ? '#ffffff' : '#000000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const drawSide = (
      img: HTMLImageElement,
      crop: Rect,
      dest: Rect,
      flip: boolean,
    ): void => {
      ctx.save();
      if (flip) {
        ctx.translate(dest.x + dest.width, dest.y);
        ctx.scale(-1, 1);
        ctx.drawImage(
          img,
          crop.x,
          crop.y,
          crop.width,
          crop.height,
          0,
          0,
          dest.width,
          dest.height,
        );
      } else {
        ctx.drawImage(
          img,
          crop.x,
          crop.y,
          crop.width,
          crop.height,
          dest.x,
          dest.y,
          dest.width,
          dest.height,
        );
      }
      ctx.restore();
    };

    const flipBefore = before.framing.flipX !== options.mirrorOutput;
    const flipAfter = after.framing.flipX !== options.mirrorOutput;

    drawSide(beforeImg, bCrop, layout.before, flipBefore);
    drawSide(afterImg, aCrop, layout.after, flipAfter);

    if (layout.divider) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(
        layout.divider.x,
        layout.divider.y,
        layout.divider.width,
        layout.divider.height,
      );
    }

    if (options.gridLines > 0) {
      const cols = options.gridLines;
      const rows = (cols * 4) / 3;
      const lineWidth = Math.max(1, Math.round(panel.width / 390));
      ctx.strokeStyle = 'rgb(255 255 255 / 0.6)';
      ctx.lineWidth = lineWidth;
      for (const rect of [layout.before, layout.after]) {
        const cell = rect.width / cols;
        for (let i = 1; i < cols; i++) {
          const x = rect.x + cell * i;
          ctx.beginPath();
          ctx.moveTo(x, rect.y);
          ctx.lineTo(x, rect.y + rect.height);
          ctx.stroke();
        }
        for (let j = 1; j < rows; j++) {
          const y = rect.y + cell * j;
          ctx.beginPath();
          ctx.moveTo(rect.x, y);
          ctx.lineTo(rect.x + rect.width, y);
          ctx.stroke();
        }
      }
    }

    drawPanelLabel(ctx, layout.before, 'Before', before.takenOn, options);
    drawPanelLabel(ctx, layout.after, 'After', after.takenOn, options);

    const blob = await canvasToJpegBlob(canvas);
    canvas.width = 0;
    canvas.height = 0;

    return new File([blob], `beforeafter_${localTimestamp()}.jpg`, {
      type: 'image/jpeg',
    });
  },
};

const fakeSaveService: SaveService = {
  async save(file: File): Promise<SaveResult> {
    const url = URL.createObjectURL(file);
    try {
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      a.click();
      return 'downloaded';
    } catch {
      return 'failed';
    } finally {
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  },
};

export function createFakeServices(options: DevFakeOptions): AppServices {
  return {
    aspect: ASPECT,
    store: createFakeStore(),
    camera: createFakeCameraController(options),
    geometry: fakeGeometry,
    photos: fakePhotoService,
    composer: fakeComposeService,
    saver: fakeSaveService,
  };
}
