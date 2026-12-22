import '../styles/tokens.css';
import '../styles/app.css';

import type {
  AppState,
  CameraErrorKind,
  CameraSession,
  ExportOptions,
  Facing,
  Framing,
  GridDivisions,
  GuideMode,
  MountUi,
  Photo,
  Size,
} from '../types/app';
import {
  openAdjustOverlay,
  type AdjustOverlayHandle,
  type AdjustTarget,
} from './adjustOverlay';
import { attachFramingGestures } from './gestures';
import {
  formatGridDimensions,
  guideShortLabel,
  renderGuideSvg,
} from './guides';
import { createIcon } from './icons';
import {
  openConfirmSheet,
  openGuideSheet,
  type GuideSheetHandle,
} from './sheets';
import { mountSplash } from './splash';

const IDENTITY_FRAMING: Framing = {
  scale: 1,
  offsetX: 0,
  offsetY: 0,
  flipX: false,
};

function framingEquals(a: Framing, b: Framing): boolean {
  return (
    a.scale === b.scale &&
    a.offsetX === b.offsetX &&
    a.offsetY === b.offsetY &&
    a.flipX === b.flipX
  );
}

function isDefaultTransform(framing: Framing): boolean {
  return framing.scale === 1 && framing.offsetX === 0 && framing.offsetY === 0;
}

function getCameraErrorCopy(
  kind: CameraErrorKind,
  screen: AppState['session']['screen'],
): { title: string; body: string } {
  const photoLabel = screen === 'after-capture' ? 'After写真' : 'Before写真';
  switch (kind) {
    case 'denied':
      return {
        title: 'カメラのアクセスが許可されていません',
        body: `設定でカメラを許可して再試行するか、写真ライブラリから${photoLabel}を選んでください。`,
      };
    case 'not-found':
      return {
        title: 'カメラが見つかりませんでした',
        body: `この端末で利用できるカメラを検出できませんでした。写真ライブラリから${photoLabel}を選べます。`,
      };
    case 'busy':
      return {
        title: 'カメラが他のアプリで使用中です',
        body: `他のアプリやタブを閉じてから再試行するか、写真ライブラリから${photoLabel}を選んでください。`,
      };
    case 'insecure':
      return {
        title: '安全な接続（HTTPS）が必要です',
        body: `カメラ撮影は HTTPS または localhost で利用できます。写真ライブラリから${photoLabel}を選べます。`,
      };
    case 'unknown':
      return {
        title: 'カメラを起動できませんでした',
        body: `一時的なエラーが発生しました。再試行するか、写真ライブラリから${photoLabel}を選んでください。`,
      };
  }
}

function isCaptureScreen(screen: AppState['session']['screen']): boolean {
  return screen === 'before-capture' || screen === 'after-capture';
}

const GRID_LINE_CYCLE: readonly (GridDivisions | 0)[] = [0, 3, 6, 9, 12];

function nextGridLines(current: GridDivisions | 0): GridDivisions | 0 {
  const idx = GRID_LINE_CYCLE.indexOf(current);
  return GRID_LINE_CYCLE[(idx + 1) % GRID_LINE_CYCLE.length] ?? 0;
}

function formatGridLines(value: GridDivisions | 0): string {
  return value === 0 ? 'OFF' : formatGridDimensions(value);
}

function makeCompositeKey(
  before: Photo,
  after: Photo,
  options: ExportOptions,
): string {
  return [
    before.id,
    before.takenOn ?? '',
    before.framing.scale,
    before.framing.offsetX,
    before.framing.offsetY,
    before.framing.flipX ? '1' : '0',
    after.id,
    after.takenOn ?? '',
    after.framing.scale,
    after.framing.offsetX,
    after.framing.offsetY,
    after.framing.flipX ? '1' : '0',
    options.showLabels ? '1' : '0',
    options.showDate ? '1' : '0',
    options.showDivider ? '1' : '0',
    String(options.gridLines),
    options.mirrorOutput ? '1' : '0',
  ].join('|');
}

export const mountUi: MountUi = (root, services) => {
  root.replaceChildren();

  let unmounted = false;
  let currentFrame: Size = { width: 0, height: 0 };

  // Camera state
  let activeSession: CameraSession | null = null;
  let activeRequestedFacing: Facing | null = null;
  let openingFacing: Facing | null = null;
  let failedFacing: Facing | null = null;
  let lastCameraError: CameraErrorKind | null = null;
  let cameraRequestSeq = 0;
  let isCapturing = false;
  let videoCleanup: (() => void) | null = null;

  // Incremental DOM sync caches (不要な DOM 再描画を避ける)
  let lastReduceTransparency: boolean | null = null;
  let lastMirrored: boolean | null = null;
  let lastOverlayVisible: boolean | null = null;
  let lastOnionOpacity: string | null = null;
  let lastBeforePlacementKey = '';
  let lastReviewFlipX: boolean | null = null;
  let lastExportOptionsKey = '';
  let lastCameraSyncFacing: Facing | null = null;

  // Photo object URL state (Before preview / onion skin)
  let beforeUrlBlob: Blob | null = null;
  let beforeUrl: string | null = null;

  // Compare composite state (SPEC 4.3: File は事前に生成しておく)
  let compositeKey: string | null = null;
  let compositeSeq = 0;
  let compositeScheduled = false;
  let readyFile: File | null = null;
  let compositeUrl: string | null = null;
  let isComposing = false;
  let composeFailed = false;
  let isSaving = false;

  // Library picker target (before-capture / after-capture 共用)
  let pendingLibraryTarget: 'before' | 'after' = 'before';

  // Before-review framing draft (指の操作中・スライダー操作中は下書きのみ更新)
  let reviewDraftPhotoId: string | null = null;
  let reviewDraftFraming: Framing | null = null;
  let lastSyncedReviewFraming: Framing | null = null;

  // Guide / Confirm / Adjust overlay state
  let guideSheet: GuideSheetHandle | null = null;
  let confirmClose: (() => void) | null = null;
  let adjustOverlay: AdjustOverlayHandle | null = null;
  let lastGuideKey = '';

  // Toast timer
  let toastTimer: number | null = null;
  let flashTimer: number | null = null;

  // =========================================================================
  // DOM Construction
  // =========================================================================

  const shell = document.createElement('div');
  shell.className = 'app-shell';

  // --- Viewfinder (before-capture, before-review, after-capture) ---
  const viewfinder = document.createElement('div');
  viewfinder.className = 'viewfinder';

  const frameAnchor = document.createElement('div');
  frameAnchor.className = 'frame-anchor';

  const mirrorLayer = document.createElement('div');
  mirrorLayer.className = 'mirror-layer';
  mirrorLayer.dataset.mirrored = 'false';

  const videoLayer = document.createElement('div');
  videoLayer.className = 'video-layer';

  const onionLayer = document.createElement('div');
  onionLayer.className = 'onion-layer';
  onionLayer.hidden = true;

  const photoFlipLayer = document.createElement('div');
  photoFlipLayer.className = 'photo-flip-layer';
  photoFlipLayer.dataset.flipX = 'false';

  const beforeImg = document.createElement('img');
  beforeImg.alt = 'Before 写真';
  photoFlipLayer.appendChild(beforeImg);
  onionLayer.appendChild(photoFlipLayer);

  mirrorLayer.append(videoLayer, onionLayer);

  const guideLayer = document.createElement('div');
  guideLayer.className = 'guide-layer';
  const guideSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  guideSvg.classList.add('guide-svg');
  guideLayer.appendChild(guideSvg);

  const frameScrim = document.createElement('div');
  frameScrim.className = 'frame-scrim';

  const shutterFlash = document.createElement('div');
  shutterFlash.className = 'shutter-flash';

  const cameraOverlayMsg = document.createElement('div');
  cameraOverlayMsg.className = 'camera-overlay-msg';
  cameraOverlayMsg.hidden = true;

  frameAnchor.append(
    mirrorLayer,
    guideLayer,
    frameScrim,
    shutterFlash,
    cameraOverlayMsg,
  );
  viewfinder.appendChild(frameAnchor);

  // --- Compare Stage ---
  const compareStage = document.createElement('div');
  compareStage.className = 'compare-stage';
  compareStage.hidden = true;

  const compareImageWrap = document.createElement('div');
  compareImageWrap.className = 'compare-image-wrap';

  const compareImg = document.createElement('img');
  compareImg.className = 'compare-image';
  compareImg.alt = 'Before と After の比較画像';
  compareImg.hidden = true;

  const compareStatus = document.createElement('div');
  compareStatus.className = 'compare-status';
  compareStatus.hidden = true;

  compareImageWrap.append(compareImg, compareStatus);
  compareStage.appendChild(compareImageWrap);

  // --- Hidden File Input (SPEC 3.1: capture 属性は付けない) ---
  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = 'image/*';
  fileInput.className = 'sr-only-input';
  fileInput.tabIndex = -1;
  fileInput.setAttribute('aria-hidden', 'true');

  // --- Toast Region (role="status") ---
  const toastRegion = document.createElement('div');
  toastRegion.className = 'toast-region';
  const toastPill = document.createElement('div');
  toastPill.className = 'glass toast-pill';
  toastPill.setAttribute('role', 'status');
  toastPill.setAttribute('aria-live', 'polite');
  toastPill.dataset.visible = 'false';
  toastRegion.appendChild(toastPill);

  // =========================================================================
  // Helper: Button Factories
  // =========================================================================

  const createReduceTransparencyButton = (): HTMLButtonElement => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pill-btn icon-only';
    btn.setAttribute('aria-label', '透明度を下げる');
    btn.setAttribute('title', '透明度を下げる');
    btn.appendChild(createIcon('contrast'));
    btn.addEventListener('click', () => {
      const next = !services.store.getState().settings.reduceTransparency;
      services.store.dispatch({
        type: 'settings/changed',
        patch: { reduceTransparency: next },
      });
      showToast(next ? '透明度を下げる：ON' : '透明度を下げる：OFF');
    });
    return btn;
  };

  const createCameraSwitchButton = (): HTMLButtonElement => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pill-btn icon-only';
    btn.setAttribute('aria-label', '内カメラと外カメラを切り替え');
    btn.appendChild(createIcon('cameraSwitch'));
    btn.addEventListener('click', () => {
      const cur = services.store.getState().settings.facing;
      const next: Facing = cur === 'environment' ? 'user' : 'environment';
      services.store.dispatch({
        type: 'settings/changed',
        patch: { facing: next },
      });
      showToast(next === 'user' ? '内カメラに切り替えました' : '外カメラに切り替えました');
    });
    return btn;
  };

  const createGuideButton = (): {
    btn: HTMLButtonElement;
    labelEl: HTMLSpanElement;
  } => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pill-btn';
    btn.setAttribute('aria-label', 'ガイドと表示の設定を開く');
    btn.appendChild(createIcon('grid'));
    const labelEl = document.createElement('span');
    labelEl.className = 'btn-label';
    btn.appendChild(labelEl);
    btn.addEventListener('click', () => {
      toggleGuideSheet();
    });
    return { btn, labelEl };
  };

  const createDivider = (): HTMLSpanElement => {
    const div = document.createElement('span');
    div.className = 'pill-divider';
    div.setAttribute('aria-hidden', 'true');
    return div;
  };

  // =========================================================================
  // Top Bar (4 screen layouts)
  // =========================================================================

  const topBar = document.createElement('header');
  topBar.className = 'top-bar';

  const reduceButtons: HTMLButtonElement[] = [];

  // 1) Before Capture Top Bar
  const topBeforeCaptureLeft = document.createElement('div');
  topBeforeCaptureLeft.className = 'glass pill-group';
  const beforeGuideBtn = createGuideButton();
  topBeforeCaptureLeft.appendChild(beforeGuideBtn.btn);

  const topBeforeCaptureRight = document.createElement('div');
  topBeforeCaptureRight.className = 'glass pill-group';
  const beforeSwitchBtn = createCameraSwitchButton();
  const beforeReduceBtn = createReduceTransparencyButton();
  reduceButtons.push(beforeReduceBtn);
  topBeforeCaptureRight.append(
    beforeSwitchBtn,
    createDivider(),
    beforeReduceBtn,
  );

  // 2) Before Review Top Bar
  const topReviewLeft = document.createElement('div');
  topReviewLeft.className = 'glass date-pill';
  const dateLabel = document.createElement('label');
  dateLabel.className = 'date-pill-label';
  dateLabel.textContent = '撮影日';
  const dateInputId = `taken-on-${Math.random().toString(36).slice(2, 8)}`;
  dateLabel.htmlFor = dateInputId;

  const dateInput = document.createElement('input');
  dateInput.type = 'date';
  dateInput.id = dateInputId;
  dateInput.className = 'date-input';
  dateInput.setAttribute('aria-label', 'Beforeの撮影日');
  dateInput.addEventListener('change', () => {
    services.store.dispatch({
      type: 'before/dated',
      takenOn: dateInput.value ? dateInput.value : null,
    });
  });

  const dateClearBtn = document.createElement('button');
  dateClearBtn.type = 'button';
  dateClearBtn.className = 'pill-btn icon-only';
  dateClearBtn.setAttribute('aria-label', '撮影日をクリア');
  dateClearBtn.appendChild(createIcon('close'));
  dateClearBtn.addEventListener('click', () => {
    services.store.dispatch({ type: 'before/dated', takenOn: null });
  });

  topReviewLeft.append(dateLabel, dateInput, dateClearBtn);

  const topReviewRight = document.createElement('div');
  topReviewRight.className = 'glass pill-group';
  const reviewReduceBtn = createReduceTransparencyButton();
  reduceButtons.push(reviewReduceBtn);
  topReviewRight.appendChild(reviewReduceBtn);

  // 3) After Capture Top Bar
  const topAfterLeft = document.createElement('div');
  topAfterLeft.className = 'glass pill-group';
  const changeBeforeBtn = document.createElement('button');
  changeBeforeBtn.type = 'button';
  changeBeforeBtn.className = 'pill-btn';
  changeBeforeBtn.setAttribute('aria-label', 'Beforeを変更');
  changeBeforeBtn.append(createIcon('chevronLeft'));
  const changeBeforeLabel = document.createElement('span');
  changeBeforeLabel.className = 'btn-label';
  changeBeforeLabel.textContent = 'Before変更';
  changeBeforeBtn.appendChild(changeBeforeLabel);
  changeBeforeBtn.addEventListener('click', () => {
    openConfirm({
      title: 'Beforeを変更しますか？',
      body: '現在のBefore写真は破棄され、Before撮影画面に戻ります。',
      confirmLabel: '変更する',
      danger: true,
      onConfirm: () => {
        services.store.dispatch({ type: 'before/discarded' });
      },
    });
  });
  topAfterLeft.appendChild(changeBeforeBtn);

  const topAfterRight = document.createElement('div');
  topAfterRight.className = 'glass pill-group';
  const afterGuideBtn = createGuideButton();
  const afterSwitchBtn = createCameraSwitchButton();
  const afterReduceBtn = createReduceTransparencyButton();
  reduceButtons.push(afterReduceBtn);
  topAfterRight.append(
    afterGuideBtn.btn,
    createDivider(),
    afterSwitchBtn,
    createDivider(),
    afterReduceBtn,
  );

  // 4) Compare Top Bar
  const topCompareLeft = document.createElement('div');
  topCompareLeft.className = 'glass pill-group';
  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.className = 'pill-btn';
  resetBtn.append(createIcon('refresh'));
  const resetLabel = document.createElement('span');
  resetLabel.className = 'btn-label';
  resetLabel.textContent = '新しく始める';
  resetBtn.appendChild(resetLabel);
  resetBtn.addEventListener('click', () => {
    openConfirm({
      title: '新しく始めますか？',
      body: '現在のBeforeとAfterの写真は破棄されます。保存していない場合は先に保存してください。',
      confirmLabel: '新しく始める',
      danger: true,
      onConfirm: () => {
        services.store.dispatch({ type: 'session/reset' });
      },
    });
  });
  topCompareLeft.appendChild(resetBtn);

  const topCompareRight = document.createElement('div');
  topCompareRight.className = 'glass pill-group';
  const compareReduceBtn = createReduceTransparencyButton();
  reduceButtons.push(compareReduceBtn);
  topCompareRight.appendChild(compareReduceBtn);

  topBar.append(
    topBeforeCaptureLeft,
    topBeforeCaptureRight,
    topReviewLeft,
    topReviewRight,
    topAfterLeft,
    topAfterRight,
    topCompareLeft,
    topCompareRight,
  );

  // =========================================================================
  // Bottom Dock (4 screen layouts)
  // =========================================================================

  const bottomDock = document.createElement('footer');
  bottomDock.className = 'bottom-dock';

  // 1) Before Capture Bottom Dock
  const dockBeforeCapture = document.createElement('div');
  dockBeforeCapture.className = 'capture-dock-row';

  const beforeLeftSlot = document.createElement('div');
  beforeLeftSlot.className = 'dock-slot-left';
  const libraryPill = document.createElement('div');
  libraryPill.className = 'glass pill-group';
  const libraryBtn = document.createElement('button');
  libraryBtn.type = 'button';
  libraryBtn.className = 'pill-btn';
  libraryBtn.setAttribute('aria-label', '写真ライブラリから読み込む');
  libraryBtn.append(createIcon('library'));
  const libraryLabel = document.createElement('span');
  libraryLabel.className = 'btn-label';
  libraryLabel.textContent = 'ライブラリ';
  libraryBtn.appendChild(libraryLabel);
  libraryBtn.addEventListener('click', () => {
    openLibraryPicker('before');
  });
  libraryPill.appendChild(libraryBtn);
  beforeLeftSlot.appendChild(libraryPill);

  const beforeCenterSlot = document.createElement('div');
  beforeCenterSlot.className = 'dock-slot-center';
  const beforeShutterBtn = document.createElement('button');
  beforeShutterBtn.type = 'button';
  beforeShutterBtn.className = 'shutter-btn';
  beforeShutterBtn.setAttribute('aria-label', 'Beforeを撮影');
  beforeShutterBtn.addEventListener('click', () => {
    void captureCurrentFrame('before');
  });
  beforeCenterSlot.appendChild(beforeShutterBtn);

  const beforeRightSlot = document.createElement('div');
  beforeRightSlot.className = 'dock-slot-right';
  dockBeforeCapture.append(beforeLeftSlot, beforeCenterSlot, beforeRightSlot);

  // 2) Before Review Bottom Dock (拡大・元に戻す + 決定アクション)
  const dockReviewZoom = document.createElement('div');
  dockReviewZoom.className = 'glass zoom-pill';

  const reviewZoomLabel = document.createElement('span');
  reviewZoomLabel.className = 'opacity-label';
  reviewZoomLabel.textContent = '拡大';

  const reviewZoomSlider = document.createElement('input');
  reviewZoomSlider.type = 'range';
  reviewZoomSlider.min = '100';
  reviewZoomSlider.max = String(Math.round(services.geometry.maxScale * 100));
  reviewZoomSlider.step = '1';
  reviewZoomSlider.value = '100';
  reviewZoomSlider.className = 'opacity-slider';
  reviewZoomSlider.setAttribute('aria-label', 'Beforeの拡大率');

  const reviewZoomValue = document.createElement('span');
  reviewZoomValue.className = 'opacity-value';
  reviewZoomValue.textContent = '100%';

  const reviewResetBtn = document.createElement('button');
  reviewResetBtn.type = 'button';
  reviewResetBtn.className = 'pill-btn subtle-fill zoom-reset-btn';
  reviewResetBtn.setAttribute('aria-label', '拡大と位置を元に戻す');
  reviewResetBtn.append(createIcon('undo'));
  const reviewResetLabel = document.createElement('span');
  reviewResetLabel.className = 'btn-label-sm';
  reviewResetLabel.textContent = '元に戻す';
  reviewResetBtn.appendChild(reviewResetLabel);

  reviewZoomSlider.addEventListener('input', () => {
    const sess = services.store.getState().session;
    if (
      sess.screen !== 'before-review' ||
      currentFrame.width <= 0 ||
      currentFrame.height <= 0
    ) {
      return;
    }
    const pct = Math.max(
      100,
      Math.min(
        Math.round(services.geometry.maxScale * 100),
        Math.round(Number(reviewZoomSlider.value)),
      ),
    );
    const cur = getReviewFraming(sess.before);
    const zoom = pct / 100 / Math.max(1, cur.scale);
    const next = services.geometry.reframe(
      { width: sess.before.width, height: sess.before.height },
      services.aspect,
      cur,
      currentFrame,
      {
        zoom,
        dx: 0,
        dy: 0,
        flipped: cur.flipX,
      },
    );
    reviewDraftFraming = next;
    updateBeforePhotoPlacement();
    syncReviewZoomUi(next);
  });

  reviewZoomSlider.addEventListener('change', () => {
    commitReviewDraftFraming();
  });

  reviewResetBtn.addEventListener('click', () => {
    const sess = services.store.getState().session;
    if (sess.screen !== 'before-review') return;
    const cur = getReviewFraming(sess.before);
    if (isDefaultTransform(cur)) return;
    const next: Framing = {
      ...cur,
      scale: 1,
      offsetX: 0,
      offsetY: 0,
    };
    reviewDraftFraming = next;
    updateBeforePhotoPlacement();
    syncReviewZoomUi(next);
    commitReviewDraftFraming();
  });

  dockReviewZoom.append(
    reviewZoomLabel,
    reviewZoomSlider,
    reviewZoomValue,
    reviewResetBtn,
  );

  const dockBeforeReview = document.createElement('div');
  dockBeforeReview.className = 'glass review-actions-pill';

  const retakeBeforeBtn = document.createElement('button');
  retakeBeforeBtn.type = 'button';
  retakeBeforeBtn.className = 'pill-btn';
  retakeBeforeBtn.textContent = '撮り直す';
  retakeBeforeBtn.addEventListener('click', () => {
    services.store.dispatch({ type: 'before/discarded' });
  });

  const flipBeforeBtn = document.createElement('button');
  flipBeforeBtn.type = 'button';
  flipBeforeBtn.className = 'pill-btn';
  flipBeforeBtn.append(createIcon('flip'));
  const flipBeforeLabel = document.createElement('span');
  flipBeforeLabel.className = 'btn-label';
  flipBeforeLabel.textContent = '左右反転';
  flipBeforeBtn.appendChild(flipBeforeLabel);
  flipBeforeBtn.addEventListener('click', () => {
    const sess = services.store.getState().session;
    if (sess.screen !== 'before-review') return;
    const cur = getReviewFraming(sess.before);
    const next: Framing = {
      ...cur,
      flipX: !cur.flipX,
    };
    reviewDraftFraming = next;
    services.store.dispatch({
      type: 'before/framed',
      framing: next,
    });
  });

  const confirmBeforeBtn = document.createElement('button');
  confirmBeforeBtn.type = 'button';
  confirmBeforeBtn.className = 'pill-btn accent-btn';
  confirmBeforeBtn.append(createIcon('check'));
  const confirmBeforeLabel = document.createElement('span');
  confirmBeforeLabel.className = 'btn-label';
  confirmBeforeLabel.textContent = 'この写真で決定';
  confirmBeforeBtn.appendChild(confirmBeforeLabel);
  confirmBeforeBtn.addEventListener('click', () => {
    commitReviewDraftFraming();
    services.store.dispatch({ type: 'before/confirmed' });
  });

  dockBeforeReview.append(retakeBeforeBtn, flipBeforeBtn, confirmBeforeBtn);

  // 3) After Capture Bottom Dock (Opacity Slider + Shutter + Overlay ON/OFF)
  const dockAfterSlider = document.createElement('div');
  dockAfterSlider.className = 'glass opacity-pill';

  const opacityLabel = document.createElement('span');
  opacityLabel.className = 'opacity-label';
  opacityLabel.textContent = '透過';

  const opacitySlider = document.createElement('input');
  opacitySlider.type = 'range';
  opacitySlider.min = '0';
  opacitySlider.max = '100';
  opacitySlider.step = '1';
  opacitySlider.className = 'opacity-slider';
  opacitySlider.setAttribute('aria-label', 'Beforeの透過度');

  const opacityValue = document.createElement('span');
  opacityValue.className = 'opacity-value';
  opacityValue.textContent = '50%';

  // SPEC 3.2: input イベントで CSS の opacity だけを変え、再描画しない
  opacitySlider.addEventListener('input', () => {
    const percent = Math.max(
      0,
      Math.min(100, Math.round(Number(opacitySlider.value))),
    );
    const nextOpacity = percent / 100;
    const opacityStr = String(nextOpacity);
    if (lastOnionOpacity !== opacityStr) {
      onionLayer.style.opacity = opacityStr;
      lastOnionOpacity = opacityStr;
    }
    const labelText = `${percent}%`;
    if (opacityValue.textContent !== labelText) {
      opacityValue.textContent = labelText;
    }
    const cur = services.store.getState().settings;
    if (cur.overlayOpacity !== nextOpacity || !cur.overlayVisible) {
      services.store.dispatch({
        type: 'settings/changed',
        patch: { overlayOpacity: nextOpacity, overlayVisible: true },
      });
    }
  });

  dockAfterSlider.append(opacityLabel, opacitySlider, opacityValue);

  const dockAfterRow = document.createElement('div');
  dockAfterRow.className = 'capture-dock-row';

  const afterLeftSlot = document.createElement('div');
  afterLeftSlot.className = 'dock-slot-left';
  const afterLibraryPill = document.createElement('div');
  afterLibraryPill.className = 'glass pill-group';
  const afterLibraryBtn = document.createElement('button');
  afterLibraryBtn.type = 'button';
  afterLibraryBtn.className = 'pill-btn';
  afterLibraryBtn.setAttribute('aria-label', '写真ライブラリからAfterを読み込む');
  afterLibraryBtn.append(createIcon('library'));
  const afterLibraryLabel = document.createElement('span');
  afterLibraryLabel.className = 'btn-label-sm';
  afterLibraryLabel.textContent = 'ライブラリ';
  afterLibraryBtn.appendChild(afterLibraryLabel);
  afterLibraryBtn.addEventListener('click', () => {
    openLibraryPicker('after');
  });
  afterLibraryPill.appendChild(afterLibraryBtn);
  afterLeftSlot.appendChild(afterLibraryPill);

  const afterCenterSlot = document.createElement('div');
  afterCenterSlot.className = 'dock-slot-center';
  const afterShutterBtn = document.createElement('button');
  afterShutterBtn.type = 'button';
  afterShutterBtn.className = 'shutter-btn';
  afterShutterBtn.setAttribute('aria-label', 'Afterを撮影');
  afterShutterBtn.addEventListener('click', () => {
    void captureCurrentFrame('after');
  });
  afterCenterSlot.appendChild(afterShutterBtn);

  const afterRightSlot = document.createElement('div');
  afterRightSlot.className = 'dock-slot-right';
  const overlayTogglePill = document.createElement('div');
  overlayTogglePill.className = 'glass pill-group';
  const overlayToggleBtn = document.createElement('button');
  overlayToggleBtn.type = 'button';
  overlayToggleBtn.className = 'pill-btn';
  overlayToggleBtn.setAttribute('aria-label', 'Beforeの重ね表示を切り替え');
  const overlayToggleIconSlot = document.createElement('span');
  overlayToggleIconSlot.style.display = 'inline-flex';
  const overlayToggleLabel = document.createElement('span');
  overlayToggleLabel.className = 'btn-label-sm';
  overlayToggleBtn.append(overlayToggleIconSlot, overlayToggleLabel);
  overlayToggleBtn.addEventListener('click', () => {
    const visible = !services.store.getState().settings.overlayVisible;
    services.store.dispatch({
      type: 'settings/changed',
      patch: { overlayVisible: visible },
    });
  });
  overlayTogglePill.appendChild(overlayToggleBtn);
  afterRightSlot.appendChild(overlayTogglePill);

  dockAfterRow.append(afterLeftSlot, afterCenterSlot, afterRightSlot);

  // 4) Compare Bottom Dock
  const dockCompare = document.createElement('div');
  dockCompare.className = 'glass glass-card compare-dock-card';

  const compareOptionsRow = document.createElement('div');
  compareOptionsRow.className = 'compare-options-row';

  type BooleanExportKey =
    | 'showLabels'
    | 'showDate'
    | 'showDivider'
    | 'mirrorOutput';

  type ExportChipKey = keyof ExportOptions;
  const EXPORT_CHIPS: ReadonlyArray<{ key: ExportChipKey; label: string }> = [
    { key: 'showLabels', label: 'ラベル' },
    { key: 'showDate', label: '撮影日' },
    { key: 'showDivider', label: '白枠' },
    { key: 'gridLines', label: 'グリッド' },
    { key: 'mirrorOutput', label: '左右反転' },
  ];

  const exportOptionButtons = new Map<
    ExportChipKey,
    { btn: HTMLButtonElement; stateEl: HTMLSpanElement }
  >();

  for (const item of EXPORT_CHIPS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'option-chip';
    const titleEl = document.createElement('span');
    titleEl.textContent = item.label;
    const stateEl = document.createElement('span');
    stateEl.className = 'chip-state';
    btn.append(titleEl, stateEl);
    btn.addEventListener('click', () => {
      const opts = services.store.getState().exportOptions;
      if (item.key === 'gridLines') {
        services.store.dispatch({
          type: 'export/changed',
          patch: { gridLines: nextGridLines(opts.gridLines) },
        });
      } else {
        const key: BooleanExportKey = item.key;
        services.store.dispatch({
          type: 'export/changed',
          patch: { [key]: !opts[key] },
        });
      }
    });
    exportOptionButtons.set(item.key, { btn, stateEl });
    compareOptionsRow.appendChild(btn);
  }

  const adjustCompareBtn = document.createElement('button');
  adjustCompareBtn.type = 'button';
  adjustCompareBtn.className = 'pill-btn subtle-fill compare-adjust-btn';
  adjustCompareBtn.append(createIcon('adjust'));
  const adjustCompareLabel = document.createElement('span');
  adjustCompareLabel.className = 'btn-label';
  adjustCompareLabel.textContent = '位置・大きさを調整';
  adjustCompareBtn.appendChild(adjustCompareLabel);
  adjustCompareBtn.addEventListener('click', () => {
    openCompareAdjustOverlay('after');
  });

  const compareActionsRow = document.createElement('div');
  compareActionsRow.className = 'compare-actions-row';

  const retakeAfterBtn = document.createElement('button');
  retakeAfterBtn.type = 'button';
  retakeAfterBtn.className = 'pill-btn retake-btn';
  retakeAfterBtn.textContent = 'After撮り直し';
  retakeAfterBtn.addEventListener('click', () => {
    services.store.dispatch({ type: 'after/discarded' });
  });

  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.className = 'pill-btn accent-btn save-btn';
  saveBtn.append(createIcon('share'));
  const saveBtnLabel = document.createElement('span');
  saveBtnLabel.className = 'btn-label';
  saveBtnLabel.textContent = '保存';
  saveBtn.appendChild(saveBtnLabel);

  // SPEC 4.3: 保存ボタンのハンドラでは await を挟まず同期的に save(file) を呼ぶ
  saveBtn.addEventListener('click', () => {
    if (!readyFile || isComposing || isSaving) return;
    const fileToSave = readyFile;
    isSaving = true;
    updateSaveButtonState();

    services.saver.save(fileToSave).then(
      (result) => {
        if (unmounted) return;
        isSaving = false;
        updateSaveButtonState();
        switch (result) {
          case 'shared':
            showToast('共有シートを開きました');
            break;
          case 'downloaded':
            showToast('画像を保存しました');
            break;
          case 'cancelled':
            showToast('保存をキャンセルしました');
            break;
          case 'failed':
            showToast('保存できませんでした。画像を長押しして保存してください。');
            break;
        }
      },
      () => {
        if (unmounted) return;
        isSaving = false;
        updateSaveButtonState();
        showToast('保存できませんでした。画像を長押しして保存してください。');
      },
    );
  });

  compareActionsRow.append(retakeAfterBtn, saveBtn);

  const compareHint = document.createElement('p');
  compareHint.className = 'compare-hint';
  compareHint.textContent =
    '共有シートで「画像を保存」を選ぶと写真アプリに保存されます（長押し保存も可）';

  dockCompare.append(
    compareOptionsRow,
    adjustCompareBtn,
    compareActionsRow,
    compareHint,
  );

  bottomDock.append(
    dockBeforeCapture,
    dockReviewZoom,
    dockBeforeReview,
    dockAfterSlider,
    dockAfterRow,
    dockCompare,
  );

  shell.append(
    viewfinder,
    compareStage,
    topBar,
    bottomDock,
    toastRegion,
    fileInput,
  );
  root.appendChild(shell);

  // =========================================================================
  // File Input Handler (Library Import: Before / After 共用)
  // =========================================================================

  function openLibraryPicker(target: 'before' | 'after'): void {
    pendingLibraryTarget = target;
    fileInput.value = '';
    fileInput.click();
  }

  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    const target = pendingLibraryTarget;
    void services.photos.fromFile(file, 'library').then(
      (photo) => {
        if (unmounted) return;
        if (target === 'after') {
          if (services.store.getState().session.screen !== 'after-capture') {
            return;
          }
          services.store.dispatch({ type: 'after/acquired', photo });
          if (services.store.getState().session.screen === 'compare') {
            openCompareAdjustOverlay('after');
          }
        } else {
          services.store.dispatch({ type: 'before/acquired', photo });
        }
      },
      () => {
        if (unmounted) return;
        showToast('画像を読み込めませんでした。別の写真をお試しください。');
      },
    );
  });

  // =========================================================================
  // Toast, Sheets, and Shutter Feedback
  // =========================================================================

  function showToast(message: string): void {
    toastPill.textContent = message;
    toastPill.dataset.visible = 'true';
    if (toastTimer !== null) {
      window.clearTimeout(toastTimer);
    }
    toastTimer = window.setTimeout(() => {
      toastPill.dataset.visible = 'false';
      toastTimer = null;
    }, 2600);
  }

  function triggerShutterFlash(): void {
    shutterFlash.dataset.active = 'true';
    if (flashTimer !== null) {
      window.clearTimeout(flashTimer);
    }
    flashTimer = window.setTimeout(() => {
      shutterFlash.dataset.active = 'false';
      flashTimer = null;
    }, 140);
  }

  function closeAllSheets(): void {
    if (guideSheet) {
      guideSheet.close();
      guideSheet = null;
    }
    if (confirmClose) {
      confirmClose();
      confirmClose = null;
    }
    if (adjustOverlay) {
      adjustOverlay.close();
      adjustOverlay = null;
    }
  }

  function openCompareAdjustOverlay(initialTarget: AdjustTarget): void {
    const state = services.store.getState();
    if (state.session.screen !== 'compare') return;
    closeAllSheets();
    adjustOverlay = openAdjustOverlay({
      container: shell,
      before: state.session.before,
      after: state.session.after,
      aspect: services.aspect,
      geometry: services.geometry,
      exportOptions: state.exportOptions,
      fallbackGridDivisions: state.settings.gridDivisions,
      initialTarget,
      onApply: (result) => {
        const latest = services.store.getState();
        if (latest.session.screen !== 'compare') return;
        const { before, after } = latest.session;
        if (!framingEquals(result.beforeFraming, before.framing)) {
          services.store.dispatch({
            type: 'before/framed',
            framing: result.beforeFraming,
          });
        }
        if (!framingEquals(result.afterFraming, after.framing)) {
          services.store.dispatch({
            type: 'after/framed',
            framing: result.afterFraming,
          });
        }
        if (result.beforeTakenOn !== before.takenOn) {
          services.store.dispatch({
            type: 'before/dated',
            takenOn: result.beforeTakenOn,
          });
        }
        if (result.afterTakenOn !== after.takenOn) {
          services.store.dispatch({
            type: 'after/dated',
            takenOn: result.afterTakenOn,
          });
        }
      },
      onClose: () => {
        adjustOverlay = null;
      },
    });
  }

  function toggleGuideSheet(): void {
    if (guideSheet) {
      guideSheet.close();
      guideSheet = null;
      return;
    }
    closeAllSheets();
    guideSheet = openGuideSheet(shell, services.store.getState().settings, {
      onSelectGuide: (mode: GuideMode) => {
        services.store.dispatch({
          type: 'settings/changed',
          patch: { guide: mode },
        });
      },
      onSelectDivisions: (divisions: GridDivisions) => {
        services.store.dispatch({
          type: 'settings/changed',
          patch: { gridDivisions: divisions },
        });
      },
      onToggleReduceTransparency: () => {
        const next = !services.store.getState().settings.reduceTransparency;
        services.store.dispatch({
          type: 'settings/changed',
          patch: { reduceTransparency: next },
        });
      },
      onClose: () => {
        guideSheet = null;
      },
    });
  }

  function openConfirm(opts: {
    title: string;
    body: string;
    confirmLabel: string;
    danger?: boolean;
    onConfirm(): void;
  }): void {
    closeAllSheets();
    confirmClose = openConfirmSheet(shell, {
      title: opts.title,
      body: opts.body,
      confirmLabel: opts.confirmLabel,
      ...(opts.danger !== undefined ? { danger: opts.danger } : {}),
      onConfirm: opts.onConfirm,
      onClose: () => {
        confirmClose = null;
      },
    });
  }

  // =========================================================================
  // Layout & Placement (SPEC 5章, DESIGN_IOS27 4章)
  // =========================================================================

  function updateFrameLayout(): void {
    if (unmounted) return;
    const shellRect = shell.getBoundingClientRect();
    if (shellRect.width <= 0 || shellRect.height <= 0) return;

    const topRect = topBar.getBoundingClientRect();
    const bottomRect = bottomDock.getBoundingClientRect();

    // top-bar / bottom-dock に重ならない利用可能領域を算出
    const topOccupied = Math.max(0, topRect.bottom - shellRect.top) + 8;
    const bottomOccupied = Math.max(0, shellRect.bottom - bottomRect.top) + 8;

    const topStyle = window.getComputedStyle(topBar);
    const safeLeft = Math.max(0, (parseFloat(topStyle.left) || 0) - 16);
    const safeRight = Math.max(0, (parseFloat(topStyle.right) || 0) - 16);

    const availableWidth = Math.max(120, shellRect.width - safeLeft - safeRight);
    const availableHeight = Math.max(
      140,
      shellRect.height - topOccupied - bottomOccupied,
    );

    const frame = services.geometry.frameSize(
      { width: availableWidth, height: availableHeight },
      services.aspect,
      window.devicePixelRatio || 1,
    );
    currentFrame = frame;

    const frameLeft = safeLeft + (availableWidth - frame.width) / 2;
    const frameTop = topOccupied + (availableHeight - frame.height) / 2;

    frameAnchor.style.left = `${frameLeft}px`;
    frameAnchor.style.top = `${frameTop}px`;
    frameAnchor.style.width = `${frame.width}px`;
    frameAnchor.style.height = `${frame.height}px`;

    // 比較画面も上部・下部操作と重ならないように余白を同期
    compareStage.style.paddingTop = `${topOccupied}px`;
    compareStage.style.paddingBottom = `${bottomOccupied}px`;

    updateVideoPlacement();
    updateBeforePhotoPlacement();
  }

  function updateVideoPlacement(): void {
    if (!activeSession || currentFrame.width <= 0 || currentFrame.height <= 0) {
      return;
    }
    const { video } = activeSession;
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (vw <= 0 || vh <= 0) return;

    const source: Size = { width: vw, height: vh };
    const crop = services.geometry.coverCrop(
      source,
      services.aspect,
      IDENTITY_FRAMING,
    );
    const rect = services.geometry.placement(source, crop, currentFrame);

    video.style.left = `${rect.x}px`;
    video.style.top = `${rect.y}px`;
    video.style.width = `${rect.width}px`;
    video.style.height = `${rect.height}px`;
  }

  function getActiveBeforePhoto(state: AppState): Photo | null {
    if (
      state.session.screen === 'before-review' ||
      state.session.screen === 'after-capture'
    ) {
      return state.session.before;
    }
    return null;
  }

  function getReviewFraming(before: Photo): Framing {
    return reviewDraftFraming ?? before.framing;
  }

  function syncReviewZoomUi(framing: Framing): void {
    const pct = Math.round(framing.scale * 100);
    const pctStr = String(pct);
    if (reviewZoomSlider.value !== pctStr) {
      reviewZoomSlider.value = pctStr;
    }
    const pctLabel = `${pct}%`;
    if (reviewZoomValue.textContent !== pctLabel) {
      reviewZoomValue.textContent = pctLabel;
    }
    reviewResetBtn.disabled = isDefaultTransform(framing);
  }

  function commitReviewDraftFraming(): void {
    const sess = services.store.getState().session;
    if (sess.screen !== 'before-review' || !reviewDraftFraming) return;
    if (!framingEquals(reviewDraftFraming, sess.before.framing)) {
      services.store.dispatch({
        type: 'before/framed',
        framing: { ...reviewDraftFraming },
      });
    }
  }

  function updateBeforePhotoPlacement(): void {
    const state = services.store.getState();
    const before = getActiveBeforePhoto(state);
    if (!before || currentFrame.width <= 0 || currentFrame.height <= 0) {
      return;
    }

    const activeFraming =
      state.session.screen === 'before-review'
        ? getReviewFraming(before)
        : before.framing;

    const placementKey = [
      before.id,
      before.width,
      before.height,
      activeFraming.scale,
      activeFraming.offsetX,
      activeFraming.offsetY,
      activeFraming.flipX ? '1' : '0',
      currentFrame.width,
      currentFrame.height,
    ].join('|');
    if (placementKey === lastBeforePlacementKey) {
      return;
    }
    lastBeforePlacementKey = placementKey;

    const source: Size = { width: before.width, height: before.height };
    const crop = services.geometry.coverCrop(
      source,
      services.aspect,
      activeFraming,
    );
    const rect = services.geometry.placement(source, crop, currentFrame);

    beforeImg.style.left = `${rect.x}px`;
    beforeImg.style.top = `${rect.y}px`;
    beforeImg.style.width = `${rect.width}px`;
    beforeImg.style.height = `${rect.height}px`;
    photoFlipLayer.dataset.flipX = String(activeFraming.flipX);
  }

  function syncBeforePhotoUrl(photo: Photo | null): void {
    if (!photo) {
      if (beforeUrl) {
        URL.revokeObjectURL(beforeUrl);
        beforeUrl = null;
        beforeUrlBlob = null;
        beforeImg.removeAttribute('src');
      }
      return;
    }
    if (beforeUrlBlob === photo.blob && beforeUrl) {
      return;
    }
    if (beforeUrl) {
      URL.revokeObjectURL(beforeUrl);
    }
    beforeUrlBlob = photo.blob;
    beforeUrl = URL.createObjectURL(photo.blob);
    beforeImg.src = beforeUrl;
  }

  // =========================================================================
  // Camera Lifecycle (SPEC 4.1)
  // =========================================================================

  function hideCameraOverlay(): void {
    lastCameraError = null;
    cameraOverlayMsg.hidden = true;
    cameraOverlayMsg.replaceChildren();
  }

  function showCameraError(kind: CameraErrorKind): void {
    lastCameraError = kind;
    const screen = services.store.getState().session.screen;
    const copy = getCameraErrorCopy(kind, screen);

    const card = document.createElement('div');
    card.className = 'glass glass-card camera-message-card';
    card.setAttribute('role', 'status');

    const title = document.createElement('h2');
    title.className = 'camera-message-title';
    title.textContent = copy.title;

    const body = document.createElement('p');
    body.className = 'camera-message-body';
    body.textContent = copy.body;

    const actions = document.createElement('div');
    actions.className = 'camera-message-actions';

    const retryBtn = document.createElement('button');
    retryBtn.type = 'button';
    retryBtn.className = 'pill-btn accent-btn';
    retryBtn.textContent = '再試行';
    retryBtn.addEventListener('click', () => {
      void ensureCamera(true);
    });
    actions.appendChild(retryBtn);

    if (isCaptureScreen(screen)) {
      const pickBtn = document.createElement('button');
      pickBtn.type = 'button';
      pickBtn.className = 'pill-btn subtle-fill';
      pickBtn.textContent = '写真から選ぶ';
      pickBtn.addEventListener('click', () => {
        openLibraryPicker(screen === 'after-capture' ? 'after' : 'before');
      });
      actions.appendChild(pickBtn);
    }

    card.append(title, body, actions);
    cameraOverlayMsg.replaceChildren(card);
    cameraOverlayMsg.hidden = false;
  }

  function showPlayPrompt(session: CameraSession): void {
    const card = document.createElement('div');
    card.className = 'glass glass-card camera-message-card';
    card.setAttribute('role', 'status');

    const title = document.createElement('h2');
    title.className = 'camera-message-title';
    title.textContent = 'カメラを開始してください';

    const body = document.createElement('p');
    body.className = 'camera-message-body';
    body.textContent = 'タップしてライブプレビューを再生します。';

    const startBtn = document.createElement('button');
    startBtn.type = 'button';
    startBtn.className = 'pill-btn accent-btn';
    startBtn.textContent = 'タップして開始';
    startBtn.addEventListener('click', () => {
      void session.play().then(
        () => {
          if (activeSession !== session || unmounted) return;
          hideCameraOverlay();
          updateVideoPlacement();
          updateShutterState();
        },
        () => {
          showToast('カメラを再生できませんでした');
        },
      );
    });

    card.append(title, body, startBtn);
    cameraOverlayMsg.replaceChildren(card);
    cameraOverlayMsg.hidden = false;
  }

  function detachVideoListeners(): void {
    if (videoCleanup) {
      videoCleanup();
      videoCleanup = null;
    }
  }

  function syncMirrorLayer(): void {
    const state = services.store.getState();
    const screen = state.session.screen;
    // カメラが開いている間は端末が実際に返した session.facing を正とする（SPEC 5.4）
    const effectiveFacing = activeSession
      ? activeSession.facing
      : state.settings.facing;
    const shouldMirror = isCaptureScreen(screen) && effectiveFacing === 'user';
    if (shouldMirror !== lastMirrored) {
      lastMirrored = shouldMirror;
      mirrorLayer.dataset.mirrored = String(shouldMirror);
    }
  }

  function closeCamera(): void {
    cameraRequestSeq += 1;
    openingFacing = null;
    activeRequestedFacing = null;
    failedFacing = null;
    activeSession = null;
    detachVideoListeners();
    videoLayer.replaceChildren();
    hideCameraOverlay();
    services.camera.close();
    syncMirrorLayer();
    updateShutterState();
  }

  function updateShutterState(): void {
    const ready = Boolean(
      activeSession &&
        activeSession.video.videoWidth > 0 &&
        activeSession.video.videoHeight > 0 &&
        !isCapturing,
    );
    beforeShutterBtn.disabled = !ready;
    afterShutterBtn.disabled = !ready;
  }

  async function ensureCamera(forceReopen = false): Promise<void> {
    if (unmounted) return;
    const state = services.store.getState();
    const shouldBeOpen =
      isCaptureScreen(state.session.screen) &&
      document.visibilityState === 'visible';

    if (!shouldBeOpen) {
      if (activeSession || openingFacing !== null) {
        closeCamera();
      } else {
        failedFacing = null;
        hideCameraOverlay();
      }
      return;
    }

    const desiredFacing = state.settings.facing;
    if (
      !forceReopen &&
      ((activeSession && activeRequestedFacing === desiredFacing) ||
        openingFacing === desiredFacing ||
        failedFacing === desiredFacing)
    ) {
      return;
    }

    const seq = ++cameraRequestSeq;
    openingFacing = desiredFacing;
    failedFacing = null;
    activeSession = null;
    activeRequestedFacing = null;
    detachVideoListeners();
    videoLayer.replaceChildren();
    hideCameraOverlay();
    syncMirrorLayer();
    updateShutterState();

    const result = await services.camera.open(desiredFacing);
    if (unmounted || seq !== cameraRequestSeq) {
      return;
    }
    openingFacing = null;

    if (!result.ok) {
      if (result.error === 'superseded') {
        return;
      }
      const latestOnErr = services.store.getState();
      if (
        !isCaptureScreen(latestOnErr.session.screen) ||
        document.visibilityState !== 'visible'
      ) {
        return;
      }
      failedFacing = desiredFacing;
      showCameraError(result.error);
      updateShutterState();
      return;
    }

    // 開いている間に画面が切り替わったり非表示になった場合
    const latest = services.store.getState();
    if (
      !isCaptureScreen(latest.session.screen) ||
      document.visibilityState !== 'visible'
    ) {
      services.camera.close();
      return;
    }

    const { session } = result;
    activeSession = session;
    activeRequestedFacing = desiredFacing;

    // SPEC 4.1: 新しい video 要素を DOM に入れてから play() を呼ぶ
    videoLayer.replaceChildren(session.video);

    const onVideoMetrics = (): void => {
      if (activeSession !== session || unmounted) return;
      updateVideoPlacement();
      updateShutterState();
    };

    session.video.addEventListener('loadedmetadata', onVideoMetrics);
    session.video.addEventListener('resize', onVideoMetrics);

    // トラックの ended でも開き直す（SPEC 4.1）
    const tracks: MediaStreamTrack[] = [];
    const onTrackEnded = (): void => {
      if (activeSession !== session || unmounted) return;
      const cur = services.store.getState();
      if (
        isCaptureScreen(cur.session.screen) &&
        document.visibilityState === 'visible'
      ) {
        void ensureCamera(true);
      }
    };

    if (session.video.srcObject instanceof MediaStream) {
      for (const track of session.video.srcObject.getVideoTracks()) {
        tracks.push(track);
        track.addEventListener('ended', onTrackEnded);
      }
    }

    videoCleanup = () => {
      session.video.removeEventListener('loadedmetadata', onVideoMetrics);
      session.video.removeEventListener('resize', onVideoMetrics);
      for (const track of tracks) {
        track.removeEventListener('ended', onTrackEnded);
      }
    };

    // 内カメラ反転レイヤーを更新（session.facing を正として lastMirrored と同期）
    syncMirrorLayer();
    updateVideoPlacement();
    updateShutterState();

    try {
      await session.play();
      if (activeSession !== session || unmounted) return;
      hideCameraOverlay();
      updateVideoPlacement();
      updateShutterState();
    } catch {
      if (activeSession !== session || unmounted) return;
      showPlayPrompt(session);
    }
  }

  async function captureCurrentFrame(target: 'before' | 'after'): Promise<void> {
    if (isCapturing || !activeSession) return;
    const { video, facing } = activeSession;
    if (video.videoWidth <= 0 || video.videoHeight <= 0) return;

    isCapturing = true;
    updateShutterState();
    triggerShutterFlash();

    try {
      const photo = await services.photos.fromVideo(video, facing);
      if (unmounted) return;
      if (target === 'before') {
        services.store.dispatch({ type: 'before/acquired', photo });
      } else {
        services.store.dispatch({ type: 'after/acquired', photo });
      }
    } catch {
      if (!unmounted) {
        showToast('撮影に失敗しました。もう一度お試しください。');
      }
    } finally {
      isCapturing = false;
      updateShutterState();
    }
  }

  // =========================================================================
  // Compare Pre-generation (B5, SPEC 3.3 & 4.3)
  // =========================================================================

  function clearComposite(): void {
    compositeSeq += 1;
    compositeKey = null;
    compositeScheduled = false;
    readyFile = null;
    isComposing = false;
    composeFailed = false;
    if (compositeUrl) {
      URL.revokeObjectURL(compositeUrl);
      compositeUrl = null;
    }
    compareImg.removeAttribute('src');
    compareImg.hidden = true;
    compareStatus.hidden = true;
    compareStatus.replaceChildren();
    updateSaveButtonState();
  }

  function updateSaveButtonState(): void {
    if (isSaving) {
      saveBtn.disabled = true;
      saveBtnLabel.textContent = '保存中…';
    } else if (isComposing) {
      saveBtn.disabled = true;
      saveBtnLabel.textContent = '準備中…';
    } else if (!readyFile) {
      saveBtn.disabled = true;
      saveBtnLabel.textContent = '保存';
    } else {
      saveBtn.disabled = false;
      saveBtnLabel.textContent = '保存';
    }
  }

  function renderCompareStatus(): void {
    if (isComposing && !compositeUrl) {
      compareStatus.replaceChildren();
      const msg = document.createElement('p');
      msg.className = 'glass pill-btn';
      msg.textContent = '比較画像を生成中…';
      compareStatus.appendChild(msg);
      compareStatus.hidden = false;
      return;
    }

    if (composeFailed) {
      compareStatus.replaceChildren();
      const card = document.createElement('div');
      card.className = 'glass glass-card camera-message-card';
      card.setAttribute('role', 'status');

      const title = document.createElement('h2');
      title.className = 'camera-message-title';
      title.textContent = '比較画像を作成できませんでした';

      const retryBtn = document.createElement('button');
      retryBtn.type = 'button';
      retryBtn.className = 'pill-btn accent-btn';
      retryBtn.textContent = '再試行';
      retryBtn.addEventListener('click', () => {
        const cur = services.store.getState();
        if (cur.session.screen === 'compare') {
          compositeKey = null;
          void rebuildComposite(
            cur.session.before,
            cur.session.after,
            cur.exportOptions,
          );
        }
      });

      card.append(title, retryBtn);
      compareStatus.appendChild(card);
      compareStatus.hidden = false;
      return;
    }

    compareStatus.hidden = true;
    compareStatus.replaceChildren();
  }

  function scheduleRebuildComposite(
    before: Photo,
    after: Photo,
    options: ExportOptions,
  ): void {
    const key = makeCompositeKey(before, after, options);
    if (key === compositeKey && (readyFile || isComposing)) {
      return;
    }
    compositeKey = null;
    isComposing = true;
    composeFailed = false;
    readyFile = null;
    updateSaveButtonState();
    renderCompareStatus();
    if (compositeScheduled) return;
    compositeScheduled = true;
    queueMicrotask(() => {
      compositeScheduled = false;
      if (unmounted) return;
      const cur = services.store.getState();
      if (cur.session.screen !== 'compare') return;
      void rebuildComposite(
        cur.session.before,
        cur.session.after,
        cur.exportOptions,
      );
    });
  }

  async function rebuildComposite(
    before: Photo,
    after: Photo,
    options: ExportOptions,
  ): Promise<void> {
    const key = makeCompositeKey(before, after, options);
    if (key === compositeKey && (readyFile || isComposing)) {
      return;
    }

    compositeKey = key;
    const seq = ++compositeSeq;
    isComposing = true;
    composeFailed = false;
    readyFile = null;
    updateSaveButtonState();
    renderCompareStatus();

    try {
      const file = await services.composer.compose(before, after, options);
      if (unmounted || seq !== compositeSeq) return;

      const cur = services.store.getState();
      if (cur.session.screen !== 'compare') return;

      if (compositeUrl) {
        URL.revokeObjectURL(compositeUrl);
      }
      compositeUrl = URL.createObjectURL(file);
      readyFile = file;
      isComposing = false;
      composeFailed = false;

      compareImg.src = compositeUrl;
      compareImg.hidden = false;
      renderCompareStatus();
      updateSaveButtonState();
    } catch {
      if (unmounted || seq !== compositeSeq) return;
      isComposing = false;
      composeFailed = true;
      readyFile = null;
      renderCompareStatus();
      updateSaveButtonState();
    }
  }

  // =========================================================================
  // Incremental State Synchronization
  // =========================================================================

  let previousScreen: AppState['session']['screen'] | null = null;

  function syncState(state: AppState): void {
    if (unmounted) return;
    const { session, settings, exportOptions } = state;
    const screen = session.screen;
    const screenChanged = screen !== previousScreen;
    previousScreen = screen;

    if (screenChanged) {
      closeAllSheets();
    }

    // 1. Reduce transparency (DESIGN_IOS27 6章)
    if (settings.reduceTransparency !== lastReduceTransparency) {
      lastReduceTransparency = settings.reduceTransparency;
      document.documentElement.dataset.reduceTransparency = String(
        settings.reduceTransparency,
      );
      for (const btn of reduceButtons) {
        btn.setAttribute('aria-pressed', String(settings.reduceTransparency));
      }
    }

    // 2. Active screen visibility（画面切替時のみ更新）
    if (screenChanged) {
      const inCompare = screen === 'compare';
      viewfinder.hidden = inCompare;
      compareStage.hidden = !inCompare;

      // Top bar slots
      topBeforeCaptureLeft.hidden = screen !== 'before-capture';
      topBeforeCaptureRight.hidden = screen !== 'before-capture';
      topReviewLeft.hidden = screen !== 'before-review';
      topReviewRight.hidden = screen !== 'before-review';
      topAfterLeft.hidden = screen !== 'after-capture';
      topAfterRight.hidden = screen !== 'after-capture';
      topCompareLeft.hidden = screen !== 'compare';
      topCompareRight.hidden = screen !== 'compare';

      // Bottom dock slots
      dockBeforeCapture.hidden = screen !== 'before-capture';
      dockReviewZoom.hidden = screen !== 'before-review';
      dockBeforeReview.hidden = screen !== 'before-review';
      dockAfterSlider.hidden = screen !== 'after-capture';
      dockAfterRow.hidden = screen !== 'after-capture';
      dockCompare.hidden = screen !== 'compare';

      viewfinder.dataset.interactive = String(screen === 'before-review');
      guideLayer.hidden = !isCaptureScreen(screen);

      if (screen !== 'before-review') {
        reviewDraftFraming = null;
        reviewDraftPhotoId = null;
        lastSyncedReviewFraming = null;
      }
      lastBeforePlacementKey = '';
    }

    // 3. Guide SVG & labels（変化時のみ更新）
    const guideKey = `${settings.guide}:${settings.gridDivisions}`;
    if (guideKey !== lastGuideKey) {
      lastGuideKey = guideKey;
      const guideText = guideShortLabel(settings.guide, settings.gridDivisions);
      beforeGuideBtn.labelEl.textContent = guideText;
      afterGuideBtn.labelEl.textContent = guideText;
      renderGuideSvg(guideSvg, settings.guide, settings.gridDivisions);
    }

    if (guideSheet) {
      guideSheet.update(settings);
    }

    // 4. Mirror layer (SPEC 5.4: 内カメラ中のみ反転。開いている間は session.facing を正とする)
    syncMirrorLayer();

    // 5. Before photo layer (before-review & after-capture)
    const activeBefore = getActiveBeforePhoto(state);
    syncBeforePhotoUrl(activeBefore);

    if (screen === 'before-review') {
      if (onionLayer.hidden) onionLayer.hidden = false;
      if (lastOnionOpacity !== '1') {
        onionLayer.style.opacity = '1';
        lastOnionOpacity = '1';
      }
      if (
        reviewDraftPhotoId !== session.before.id ||
        !reviewDraftFraming ||
        !lastSyncedReviewFraming ||
        !framingEquals(session.before.framing, lastSyncedReviewFraming)
      ) {
        reviewDraftPhotoId = session.before.id;
        reviewDraftFraming = { ...session.before.framing };
        lastSyncedReviewFraming = { ...session.before.framing };
      }
      updateBeforePhotoPlacement();
      syncReviewZoomUi(getReviewFraming(session.before));

      // Date input
      const dateVal = session.before.takenOn ?? '';
      if (dateInput.value !== dateVal) {
        dateInput.value = dateVal;
      }
      const clearHidden = session.before.takenOn === null;
      if (dateClearBtn.hidden !== clearHidden) {
        dateClearBtn.hidden = clearHidden;
      }

      // Flip button state (色だけでなく文字でも状態を示す)
      const flipped = session.before.framing.flipX;
      if (flipped !== lastReviewFlipX) {
        lastReviewFlipX = flipped;
        flipBeforeBtn.setAttribute('aria-pressed', String(flipped));
        flipBeforeLabel.textContent = flipped ? '反転中' : '左右反転';
      }
    } else if (screen === 'after-capture') {
      if (onionLayer.hidden) onionLayer.hidden = false;
      const effectiveOpacity = String(
        settings.overlayVisible ? settings.overlayOpacity : 0,
      );
      if (lastOnionOpacity !== effectiveOpacity) {
        onionLayer.style.opacity = effectiveOpacity;
        lastOnionOpacity = effectiveOpacity;
      }
      updateBeforePhotoPlacement();

      // Slider & value sync（変化時のみ更新）
      const pct = Math.round(settings.overlayOpacity * 100);
      const pctStr = String(pct);
      if (opacitySlider.value !== pctStr) {
        opacitySlider.value = pctStr;
      }
      const pctLabel = `${pct}%`;
      if (opacityValue.textContent !== pctLabel) {
        opacityValue.textContent = pctLabel;
      }

      // 透過 ON/OFF ボタン（overlayVisible 変化時のみアイコン・文言を更新）
      if (settings.overlayVisible !== lastOverlayVisible) {
        lastOverlayVisible = settings.overlayVisible;
        overlayToggleBtn.setAttribute(
          'aria-pressed',
          String(settings.overlayVisible),
        );
        overlayToggleIconSlot.replaceChildren(
          createIcon(settings.overlayVisible ? 'eye' : 'eyeOff'),
        );
        overlayToggleLabel.textContent = settings.overlayVisible
          ? '透過 ON'
          : '透過 OFF';
      }
    } else if (!onionLayer.hidden) {
      onionLayer.hidden = true;
    }

    // 6. Compare screen options & composite pre-generation
    if (screen === 'compare') {
      const exportKey = [
        exportOptions.showLabels ? '1' : '0',
        exportOptions.showDate ? '1' : '0',
        exportOptions.showDivider ? '1' : '0',
        String(exportOptions.gridLines),
        exportOptions.mirrorOutput ? '1' : '0',
      ].join('|');
      if (screenChanged || exportKey !== lastExportOptionsKey) {
        lastExportOptionsKey = exportKey;
        for (const item of EXPORT_CHIPS) {
          const entry = exportOptionButtons.get(item.key);
          if (!entry) continue;
          if (item.key === 'gridLines') {
            const on = exportOptions.gridLines !== 0;
            entry.btn.setAttribute('aria-pressed', String(on));
            entry.stateEl.textContent = formatGridLines(
              exportOptions.gridLines,
            );
          } else {
            const key: BooleanExportKey = item.key;
            const on = exportOptions[key];
            entry.btn.setAttribute('aria-pressed', String(on));
            entry.stateEl.textContent = on ? 'ON' : 'OFF';
          }
        }
      }
      scheduleRebuildComposite(session.before, session.after, exportOptions);
    } else if (compositeKey !== null || compositeUrl !== null) {
      clearComposite();
    }

    // 7. Recompute frame layout after DOM visibility updates
    if (screenChanged) {
      updateFrameLayout();
    }

    // 8. Camera open/close management（画面遷移または向き切替時のみ）
    if (screenChanged || settings.facing !== lastCameraSyncFacing) {
      lastCameraSyncFacing = settings.facing;
      // 撮影画面同士の遷移（before-capture <-> after-capture）でエラー表示中なら画面向け文言を更新
      if (screenChanged && isCaptureScreen(screen) && lastCameraError !== null) {
        showCameraError(lastCameraError);
      }
      void ensureCamera(false);
    }
  }

  // =========================================================================
  // Observers, Events, Splash, and Initial Mount
  // =========================================================================

  const onVisibilityChange = (): void => {
    if (document.visibilityState === 'hidden') {
      closeCamera();
    } else {
      void ensureCamera(true);
    }
  };

  const onWindowResize = (): void => {
    updateFrameLayout();
  };

  const detachReviewGestures = attachFramingGestures(viewfinder, {
    isEnabled: () =>
      !unmounted &&
      services.store.getState().session.screen === 'before-review' &&
      currentFrame.width > 0 &&
      currentFrame.height > 0,
    getFrameElement: () => frameAnchor,
    onChange: (change) => {
      const sess = services.store.getState().session;
      if (sess.screen !== 'before-review') return;
      const cur = getReviewFraming(sess.before);
      const next = services.geometry.reframe(
        { width: sess.before.width, height: sess.before.height },
        services.aspect,
        cur,
        currentFrame,
        {
          ...change,
          flipped: cur.flipX,
        },
      );
      reviewDraftFraming = next;
      updateBeforePhotoPlacement();
      syncReviewZoomUi(next);
    },
    onCommit: () => {
      commitReviewDraftFraming();
    },
  });

  const resizeObserver = new ResizeObserver(() => {
    updateFrameLayout();
  });
  resizeObserver.observe(shell);
  resizeObserver.observe(topBar);
  resizeObserver.observe(bottomDock);

  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('resize', onWindowResize);
  window.visualViewport?.addEventListener('resize', onWindowResize);

  const unsubscribeStore = services.store.subscribe(syncState);

  // 初期状態を即時反映（カメラ起動は起動画面を待たせない：SPEC 8章）
  syncState(services.store.getState());
  updateFrameLayout();

  // 起動画面を重ねて表示（約1.5秒かタップで閉じる）
  const unmountSplash = mountSplash(shell);

  // =========================================================================
  // Cleanup Function
  // =========================================================================

  return () => {
    unmounted = true;
    unmountSplash();
    closeAllSheets();
    detachReviewGestures();
    unsubscribeStore();
    resizeObserver.disconnect();
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('resize', onWindowResize);
    window.visualViewport?.removeEventListener('resize', onWindowResize);

    if (toastTimer !== null) {
      window.clearTimeout(toastTimer);
    }
    if (flashTimer !== null) {
      window.clearTimeout(flashTimer);
    }

    closeCamera();
    syncBeforePhotoUrl(null);
    clearComposite();
    root.replaceChildren();
  };
};
