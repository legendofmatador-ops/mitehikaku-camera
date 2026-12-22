// モジュール間の契約。変更できるのは Claude Code のみ（AGENTS.md 参照）。
// SPEC.md の「9. インターフェース定義」と一字一句同じにする（scripts/check-harness.mjs が検査）。

export type Facing = 'user' | 'environment';
export type GuideMode = 'none' | 'grid' | 'cross' | 'face' | 'portrait' | 'fullbody';
/** グリッドの横のマス数。マスは正方形で、3:4 の枠では縦が 4n/3 になる */
export type GridDivisions = 3 | 6 | 9 | 12;
export type PhotoOrigin = 'camera' | 'library' | 'sample';

export interface Size {
  width: number;
  height: number;
}

export interface Rect extends Size {
  x: number;
  y: number;
}

/** 整数比。v1 は { w: 3, h: 4 } 固定 */
export interface AspectRatio {
  w: number;
  h: number;
}

/** 元画像のどこを使うか */
export interface Framing {
  /** 1 以上。1 = 指定比率で取れる最大範囲 */
  scale: number;
  /** -1..1。0 = 中央。元画像（反転前）の座標系 */
  offsetX: number;
  offsetY: number;
  /** この写真を左右反転して使う */
  flipX: boolean;
}

/** 指やスライダーの操作1回分。値は画面の撮影枠を基準にする */
export interface FramingChange {
  /** 今の拡大率に掛ける値。1 = 変えない */
  zoom: number;
  /** 写真を動かす量（CSS px、画面で見た向き） */
  dx: number;
  dy: number;
  /** 拡大の中心（枠の左上からの CSS px）。省略時は枠の中央 */
  anchor?: { x: number; y: number };
  /** その写真を画面で左右反転して表示している */
  flipped: boolean;
}

export interface Photo {
  id: string;
  /** 正像（鏡像にしていない）の JPEG。EXIF の向きは適用済み */
  blob: Blob;
  width: number;
  height: number;
  origin: PhotoOrigin;
  facing: Facing | null;
  /** 端末ローカル日付 YYYY-MM-DD。不明なら null */
  takenOn: string | null;
  framing: Framing;
}

export interface ViewSettings {
  guide: GuideMode;
  /** guide が 'grid' のときに使う。他のガイドに切り替えても保持する */
  gridDivisions: GridDivisions;
  overlayVisible: boolean;
  /** 0..1 */
  overlayOpacity: number;
  facing: Facing;
  reduceTransparency: boolean;
}

export interface ExportOptions {
  showLabels: boolean;
  showDate: boolean;
  /** 白い外枠と中央の区切り */
  showDivider: boolean;
  /** 書き出し画像に描くグリッドの横のマス数。0 = 描かない */
  gridLines: GridDivisions | 0;
  /** true = Before / After の両方を左右反転して書き出す */
  mirrorOutput: boolean;
}

export type Session =
  | { screen: 'before-capture' }
  | { screen: 'before-review'; before: Photo }
  | { screen: 'after-capture'; before: Photo }
  | { screen: 'compare'; before: Photo; after: Photo };

export interface AppState {
  session: Session;
  settings: ViewSettings;
  exportOptions: ExportOptions;
}

export type AppAction =
  | { type: 'before/acquired'; photo: Photo }
  | { type: 'before/framed'; framing: Framing }
  | { type: 'before/dated'; takenOn: string | null }
  | { type: 'before/confirmed' }
  | { type: 'before/discarded' }
  | { type: 'after/acquired'; photo: Photo }
  | { type: 'after/framed'; framing: Framing }
  | { type: 'after/dated'; takenOn: string | null }
  | { type: 'after/discarded' }
  | { type: 'session/reset' }
  | { type: 'session/restored'; session: Session }
  | { type: 'settings/changed'; patch: Partial<ViewSettings> }
  | { type: 'export/changed'; patch: Partial<ExportOptions> };

export type Reducer = (state: AppState, action: AppAction) => AppState;

export interface AppStore {
  getState(): AppState;
  dispatch(action: AppAction): void;
  /** 戻り値を呼ぶと購読解除 */
  subscribe(listener: (state: AppState) => void): () => void;
}

/** 実カメラとモックの差し替え口 */
export interface CameraProvider {
  /** 呼ぶたびに新しい MediaStream を返す。停止は呼び出し側の責任 */
  open(facing: Facing): Promise<MediaStream>;
}

export type CameraErrorKind = 'denied' | 'not-found' | 'busy' | 'insecure' | 'unknown';

export interface CameraSession {
  /** 属性設定済みの新しい video。UI は DOM に入れてから play() を呼ぶ */
  video: HTMLVideoElement;
  facing: Facing;
  play(): Promise<void>;
}

export type CameraResult =
  | { ok: true; session: CameraSession }
  /** superseded = 開いている途中で別の open / close が呼ばれた。UI は何もしない */
  | { ok: false; error: CameraErrorKind | 'superseded' };

export interface CameraController {
  /** 前のトラックをすべて停止してから、新しい video 要素で開く */
  open(facing: Facing): Promise<CameraResult>;
  close(): void;
}

export interface CompositeLayout {
  canvas: Size;
  before: Rect;
  after: Rect;
  divider: Rect | null;
}

/** すべて副作用なしの純関数（SPEC.md「5. 座標計算」） */
export interface GeometryApi {
  coverCrop(source: Size, aspect: AspectRatio, framing: Framing): Rect;
  frameSize(available: Size, aspect: AspectRatio, devicePixelRatio: number): Size;
  /** frame に対する元画像要素の配置（CSS px） */
  placement(source: Size, crop: Rect, frame: Size): Rect;
  panelSize(before: Rect, after: Rect, aspect: AspectRatio, maxLongEdge: number): Size;
  compositeLayout(panel: Size, showDivider: boolean): CompositeLayout;
  /** framing.scale の上限 */
  readonly maxScale: number;
  /** 拡大・移動の操作を反映した Framing を返す。flipX は変えない */
  reframe(
    source: Size,
    aspect: AspectRatio,
    framing: Framing,
    frame: Size,
    change: FramingChange,
  ): Framing;
}

export interface PhotoService {
  /** 向き適用と長辺 2048px への縮小を行う。デコードできなければ reject */
  fromFile(file: Blob, origin: 'library' | 'sample'): Promise<Photo>;
  /** coverCrop の範囲だけを切り出して Photo にする（正像） */
  fromVideo(video: HTMLVideoElement, facing: Facing): Promise<Photo>;
}

export interface ComposeService {
  compose(before: Photo, after: Photo, options: ExportOptions): Promise<File>;
}

export type SaveResult = 'shared' | 'downloaded' | 'cancelled' | 'failed';

export interface SaveService {
  /** ユーザー操作のハンドラから直接呼ぶ（呼ぶ前に await を挟まない） */
  save(file: File): Promise<SaveResult>;
}

export interface SessionRepository {
  load(): Promise<Session | null>;
  save(session: Session): Promise<void>;
  clear(): Promise<void>;
}

/** UI が受け取る依存の一式。UI は core / mock を直接 import しない */
export interface AppServices {
  aspect: AspectRatio;
  store: AppStore;
  camera: CameraController;
  geometry: GeometryApi;
  photos: PhotoService;
  composer: ComposeService;
  saver: SaveService;
}

/** src/ui/index.ts が `mountUi` として export する。戻り値は後片付け関数 */
export type MountUi = (root: HTMLElement, services: AppServices) => () => void;

/** src/mock/index.ts が export する形 */
export interface MockModule {
  createMockCameraProvider(): CameraProvider;
  createSampleBefore(): Promise<Blob>;
}
