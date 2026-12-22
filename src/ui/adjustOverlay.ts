import type {
  AspectRatio,
  ExportOptions,
  Framing,
  GeometryApi,
  GridDivisions,
  Photo,
  Size,
} from '../types/app';
import { attachFramingGestures } from './gestures';
import { renderGuideSvg } from './guides';
import { createIcon } from './icons';

export type AdjustTarget = 'before' | 'after';

export interface AdjustOverlayResult {
  beforeFraming: Framing;
  afterFraming: Framing;
  beforeTakenOn: string | null;
  afterTakenOn: string | null;
}

export interface OpenAdjustOverlayOptions {
  container: HTMLElement;
  before: Photo;
  after: Photo;
  aspect: AspectRatio;
  geometry: GeometryApi;
  exportOptions: ExportOptions;
  fallbackGridDivisions: GridDivisions;
  initialTarget: AdjustTarget;
  onApply(result: AdjustOverlayResult): void;
  onClose(): void;
}

export interface AdjustOverlayHandle {
  close(): void;
}

function isDefaultTransform(framing: Framing): boolean {
  return framing.scale === 1 && framing.offsetX === 0 && framing.offsetY === 0;
}

/**
 * compare 画面の「位置・大きさを調整」重ね表示（SPEC 3.5）。
 * URL・ハッシュは変えず、操作中は下書きのみ更新し、「完了」でのみ呼び出し元へ返す。
 */
export function openAdjustOverlay(
  options: OpenAdjustOverlayOptions,
): AdjustOverlayHandle {
  const {
    container,
    before,
    after,
    aspect,
    geometry,
    exportOptions,
    fallbackGridDivisions,
    onApply,
    onClose,
  } = options;

  let activeTarget: AdjustTarget = options.initialTarget;
  let draftBeforeFraming: Framing = { ...before.framing };
  let draftAfterFraming: Framing = { ...after.framing };
  let draftBeforeDate: string | null = before.takenOn;
  let draftAfterDate: string | null = after.takenOn;

  let ghostVisible = true;
  let ghostOpacity = 0.4;
  let currentFrame: Size = { width: 0, height: 0 };

  const beforeUrl = URL.createObjectURL(before.blob);
  const afterUrl = URL.createObjectURL(after.blob);

  // =========================================================================
  // DOM Construction
  // =========================================================================

  const overlay = document.createElement('div');
  overlay.className = 'adjust-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', '位置・大きさを調整');

  // --- Interactive Stage (touch-action: none) ---
  const stage = document.createElement('div');
  stage.className = 'adjust-stage';

  const frameAnchor = document.createElement('div');
  frameAnchor.className = 'frame-anchor adjust-frame-anchor';

  // Active photo layer
  const activeLayer = document.createElement('div');
  activeLayer.className = 'adjust-photo-layer adjust-active-layer';
  const activeFlipLayer = document.createElement('div');
  activeFlipLayer.className = 'photo-flip-layer';
  activeFlipLayer.dataset.flipX = 'false';
  const activeImg = document.createElement('img');
  activeImg.alt = '調整中の写真';
  activeFlipLayer.appendChild(activeImg);
  activeLayer.appendChild(activeFlipLayer);

  // Ghost (other photo) overlay layer
  const ghostLayer = document.createElement('div');
  ghostLayer.className = 'adjust-photo-layer adjust-ghost-layer';
  ghostLayer.style.opacity = String(ghostOpacity);
  const ghostFlipLayer = document.createElement('div');
  ghostFlipLayer.className = 'photo-flip-layer';
  ghostFlipLayer.dataset.flipX = 'false';
  const ghostImg = document.createElement('img');
  ghostImg.alt = '';
  ghostImg.setAttribute('aria-hidden', 'true');
  ghostFlipLayer.appendChild(ghostImg);
  ghostLayer.appendChild(ghostFlipLayer);

  // Square grid guide layer
  const gridLayer = document.createElement('div');
  gridLayer.className = 'guide-layer';
  const gridSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  gridSvg.classList.add('guide-svg');
  const gridDivisions: GridDivisions =
    exportOptions.gridLines !== 0 ? exportOptions.gridLines : fallbackGridDivisions;
  renderGuideSvg(gridSvg, 'grid', gridDivisions);
  gridLayer.appendChild(gridSvg);

  const frameScrim = document.createElement('div');
  frameScrim.className = 'frame-scrim';

  frameAnchor.append(activeLayer, ghostLayer, gridLayer, frameScrim);
  stage.appendChild(frameAnchor);

  // --- Top Bar ---
  const topBar = document.createElement('header');
  topBar.className = 'adjust-top-bar';

  const cancelGroup = document.createElement('div');
  cancelGroup.className = 'glass pill-group';
  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'pill-btn';
  cancelBtn.textContent = 'キャンセル';
  cancelGroup.appendChild(cancelBtn);

  const segmentGroup = document.createElement('div');
  segmentGroup.className = 'glass pill-group adjust-segment';
  segmentGroup.setAttribute('role', 'group');
  segmentGroup.setAttribute('aria-label', '調整する写真を選択');

  const beforeTabBtn = document.createElement('button');
  beforeTabBtn.type = 'button';
  beforeTabBtn.className = 'pill-btn adjust-tab-btn';
  beforeTabBtn.textContent = 'Before';

  const afterTabBtn = document.createElement('button');
  afterTabBtn.type = 'button';
  afterTabBtn.className = 'pill-btn adjust-tab-btn';
  afterTabBtn.textContent = 'After';

  segmentGroup.append(beforeTabBtn, afterTabBtn);

  const doneGroup = document.createElement('div');
  doneGroup.className = 'glass pill-group';
  const doneBtn = document.createElement('button');
  doneBtn.type = 'button';
  doneBtn.className = 'pill-btn accent-btn';
  doneBtn.textContent = '完了';
  doneGroup.appendChild(doneBtn);

  topBar.append(cancelGroup, segmentGroup, doneGroup);

  // --- Bottom Dock ---
  const bottomDock = document.createElement('footer');
  bottomDock.className = 'adjust-bottom-dock';

  const dockCard = document.createElement('div');
  dockCard.className = 'glass glass-card adjust-dock-card';

  // Row 1: Zoom slider + Reset
  const zoomRow = document.createElement('div');
  zoomRow.className = 'adjust-control-row';

  const zoomLabel = document.createElement('span');
  zoomLabel.className = 'adjust-row-label';
  zoomLabel.textContent = '拡大';

  const zoomSlider = document.createElement('input');
  zoomSlider.type = 'range';
  zoomSlider.min = '100';
  zoomSlider.max = String(Math.round(geometry.maxScale * 100));
  zoomSlider.step = '1';
  zoomSlider.className = 'opacity-slider';
  zoomSlider.setAttribute('aria-label', '拡大率');

  const zoomValue = document.createElement('span');
  zoomValue.className = 'opacity-value';
  zoomValue.textContent = '100%';

  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.className = 'pill-btn subtle-fill adjust-reset-btn';
  resetBtn.setAttribute('aria-label', '拡大と位置を元に戻す');
  resetBtn.append(createIcon('undo'));
  const resetLabel = document.createElement('span');
  resetLabel.className = 'btn-label-sm';
  resetLabel.textContent = '元に戻す';
  resetBtn.appendChild(resetLabel);

  zoomRow.append(zoomLabel, zoomSlider, zoomValue, resetBtn);

  // Row 2: Ghost overlay ON/OFF + Opacity slider
  const ghostRow = document.createElement('div');
  ghostRow.className = 'adjust-control-row';

  const ghostToggleBtn = document.createElement('button');
  ghostToggleBtn.type = 'button';
  ghostToggleBtn.className = 'pill-btn subtle-fill adjust-ghost-btn';
  ghostToggleBtn.setAttribute('aria-label', 'もう一方の重ね表示を切り替え');
  const ghostIconSlot = document.createElement('span');
  ghostIconSlot.style.display = 'inline-flex';
  const ghostToggleLabel = document.createElement('span');
  ghostToggleLabel.className = 'btn-label-sm';
  ghostToggleBtn.append(ghostIconSlot, ghostToggleLabel);

  const ghostSlider = document.createElement('input');
  ghostSlider.type = 'range';
  ghostSlider.min = '0';
  ghostSlider.max = '100';
  ghostSlider.step = '1';
  ghostSlider.value = String(Math.round(ghostOpacity * 100));
  ghostSlider.className = 'opacity-slider';
  ghostSlider.setAttribute('aria-label', '重ね写真の透過度');

  const ghostValue = document.createElement('span');
  ghostValue.className = 'opacity-value';
  ghostValue.textContent = `${Math.round(ghostOpacity * 100)}%`;

  ghostRow.append(ghostToggleBtn, ghostSlider, ghostValue);

  // Row 3: Date input + clear
  const dateRow = document.createElement('div');
  dateRow.className = 'adjust-control-row adjust-date-row';

  const dateInputId = `adjust-date-${Math.random().toString(36).slice(2, 8)}`;
  const dateLabel = document.createElement('label');
  dateLabel.className = 'adjust-row-label adjust-date-label';
  dateLabel.htmlFor = dateInputId;

  const dateInput = document.createElement('input');
  dateInput.type = 'date';
  dateInput.id = dateInputId;
  dateInput.className = 'date-input adjust-date-input';

  const dateClearBtn = document.createElement('button');
  dateClearBtn.type = 'button';
  dateClearBtn.className = 'pill-btn icon-only subtle-fill';
  dateClearBtn.setAttribute('aria-label', '撮影日をクリア');
  dateClearBtn.appendChild(createIcon('close'));

  dateRow.append(dateLabel, dateInput, dateClearBtn);

  dockCard.append(zoomRow, ghostRow, dateRow);
  bottomDock.appendChild(dockCard);

  overlay.append(stage, topBar, bottomDock);
  container.appendChild(overlay);

  // =========================================================================
  // Helpers
  // =========================================================================

  const getActivePhoto = (): Photo => (activeTarget === 'before' ? before : after);
  const getGhostPhoto = (): Photo => (activeTarget === 'before' ? after : before);

  const getActiveFraming = (): Framing =>
    activeTarget === 'before' ? draftBeforeFraming : draftAfterFraming;

  const getGhostFraming = (): Framing =>
    activeTarget === 'before' ? draftAfterFraming : draftBeforeFraming;

  const setActiveFraming = (next: Framing): void => {
    if (activeTarget === 'before') {
      draftBeforeFraming = next;
    } else {
      draftAfterFraming = next;
    }
  };

  // 反転表示は各写真の framing.flipX XOR exportOptions.mirrorOutput（SPEC 3.5）
  const isFlippedForDisplay = (framing: Framing): boolean =>
    framing.flipX !== exportOptions.mirrorOutput;

  const placePhoto = (
    img: HTMLImageElement,
    flipLayer: HTMLElement,
    photo: Photo,
    framing: Framing,
  ): void => {
    if (currentFrame.width <= 0 || currentFrame.height <= 0) return;
    const source: Size = { width: photo.width, height: photo.height };
    const crop = geometry.coverCrop(source, aspect, framing);
    const rect = geometry.placement(source, crop, currentFrame);

    img.style.left = `${rect.x}px`;
    img.style.top = `${rect.y}px`;
    img.style.width = `${rect.width}px`;
    img.style.height = `${rect.height}px`;
    flipLayer.dataset.flipX = String(isFlippedForDisplay(framing));
  };

  const syncPhotosPlacement = (): void => {
    const activePhoto = getActivePhoto();
    const ghostPhoto = getGhostPhoto();
    const activeSrc = activeTarget === 'before' ? beforeUrl : afterUrl;
    const ghostSrc = activeTarget === 'before' ? afterUrl : beforeUrl;

    if (activeImg.getAttribute('src') !== activeSrc) {
      activeImg.src = activeSrc;
    }
    if (ghostImg.getAttribute('src') !== ghostSrc) {
      ghostImg.src = ghostSrc;
    }
    placePhoto(activeImg, activeFlipLayer, activePhoto, getActiveFraming());
    placePhoto(ghostImg, ghostFlipLayer, ghostPhoto, getGhostFraming());
  };

  const syncZoomControls = (): void => {
    const framing = getActiveFraming();
    const pct = Math.round(framing.scale * 100);
    const pctStr = String(pct);
    if (zoomSlider.value !== pctStr) {
      zoomSlider.value = pctStr;
    }
    zoomValue.textContent = `${pct}%`;
    resetBtn.disabled = isDefaultTransform(framing);
  };

  const syncGhostControls = (): void => {
    const pct = Math.round(ghostOpacity * 100);
    ghostLayer.style.opacity = String(ghostVisible ? ghostOpacity : 0);
    ghostToggleBtn.setAttribute('aria-pressed', String(ghostVisible));
    ghostIconSlot.replaceChildren(createIcon(ghostVisible ? 'eye' : 'eyeOff'));
    ghostToggleLabel.textContent = ghostVisible ? '重ね ON' : '重ね OFF';
    const pctStr = String(pct);
    if (ghostSlider.value !== pctStr) {
      ghostSlider.value = pctStr;
    }
    ghostValue.textContent = `${pct}%`;
  };

  const syncDateControls = (): void => {
    const isBefore = activeTarget === 'before';
    const val = isBefore ? draftBeforeDate : draftAfterDate;
    dateLabel.textContent = isBefore ? 'Before 撮影日' : 'After 撮影日';
    dateInput.setAttribute(
      'aria-label',
      isBefore ? 'Beforeの撮影日' : 'Afterの撮影日',
    );
    const nextStr = val ?? '';
    if (dateInput.value !== nextStr) {
      dateInput.value = nextStr;
    }
    dateClearBtn.hidden = val === null;
  };

  const syncTabs = (): void => {
    beforeTabBtn.setAttribute('aria-pressed', String(activeTarget === 'before'));
    afterTabBtn.setAttribute('aria-pressed', String(activeTarget === 'after'));
    activeImg.alt =
      activeTarget === 'before' ? '調整中のBefore写真' : '調整中のAfter写真';
  };

  const syncAll = (): void => {
    syncTabs();
    syncPhotosPlacement();
    syncZoomControls();
    syncGhostControls();
    syncDateControls();
  };

  const updateLayout = (): void => {
    if (closed) return;
    const overlayRect = overlay.getBoundingClientRect();
    if (overlayRect.width <= 0 || overlayRect.height <= 0) return;

    const topRect = topBar.getBoundingClientRect();
    const bottomRect = bottomDock.getBoundingClientRect();

    const topOccupied = Math.max(0, topRect.bottom - overlayRect.top) + 8;
    const bottomOccupied = Math.max(0, overlayRect.bottom - bottomRect.top) + 8;

    const topStyle = window.getComputedStyle(topBar);
    const safeLeft = Math.max(0, (parseFloat(topStyle.left) || 0) - 16);
    const safeRight = Math.max(0, (parseFloat(topStyle.right) || 0) - 16);

    const availableWidth = Math.max(120, overlayRect.width - safeLeft - safeRight);
    const availableHeight = Math.max(
      140,
      overlayRect.height - topOccupied - bottomOccupied,
    );

    const frame = geometry.frameSize(
      { width: availableWidth, height: availableHeight },
      aspect,
      window.devicePixelRatio || 1,
    );
    currentFrame = frame;

    const frameLeft = safeLeft + (availableWidth - frame.width) / 2;
    const frameTop = topOccupied + (availableHeight - frame.height) / 2;

    frameAnchor.style.left = `${frameLeft}px`;
    frameAnchor.style.top = `${frameTop}px`;
    frameAnchor.style.width = `${frame.width}px`;
    frameAnchor.style.height = `${frame.height}px`;

    syncPhotosPlacement();
  };

  // =========================================================================
  // Event Wiring
  // =========================================================================

  beforeTabBtn.addEventListener('click', () => {
    if (activeTarget === 'before') return;
    activeTarget = 'before';
    syncAll();
  });

  afterTabBtn.addEventListener('click', () => {
    if (activeTarget === 'after') return;
    activeTarget = 'after';
    syncAll();
  });

  zoomSlider.addEventListener('input', () => {
    if (currentFrame.width <= 0 || currentFrame.height <= 0) return;
    const pct = Math.max(
      100,
      Math.min(Math.round(geometry.maxScale * 100), Math.round(Number(zoomSlider.value))),
    );
    const targetScale = pct / 100;
    const cur = getActiveFraming();
    const zoom = targetScale / Math.max(1, cur.scale);
    const photo = getActivePhoto();
    const next = geometry.reframe(
      { width: photo.width, height: photo.height },
      aspect,
      cur,
      currentFrame,
      {
        zoom,
        dx: 0,
        dy: 0,
        flipped: isFlippedForDisplay(cur),
      },
    );
    setActiveFraming(next);
    placePhoto(activeImg, activeFlipLayer, photo, next);
    syncZoomControls();
  });

  resetBtn.addEventListener('click', () => {
    const cur = getActiveFraming();
    if (isDefaultTransform(cur)) return;
    const next: Framing = {
      ...cur,
      scale: 1,
      offsetX: 0,
      offsetY: 0,
    };
    setActiveFraming(next);
    placePhoto(activeImg, activeFlipLayer, getActivePhoto(), next);
    syncZoomControls();
  });

  ghostToggleBtn.addEventListener('click', () => {
    ghostVisible = !ghostVisible;
    syncGhostControls();
  });

  ghostSlider.addEventListener('input', () => {
    const pct = Math.max(0, Math.min(100, Math.round(Number(ghostSlider.value))));
    ghostOpacity = pct / 100;
    if (!ghostVisible && pct > 0) {
      ghostVisible = true;
    }
    syncGhostControls();
  });

  dateInput.addEventListener('change', () => {
    const val = dateInput.value ? dateInput.value : null;
    if (activeTarget === 'before') {
      draftBeforeDate = val;
    } else {
      draftAfterDate = val;
    }
    syncDateControls();
  });

  dateClearBtn.addEventListener('click', () => {
    if (activeTarget === 'before') {
      draftBeforeDate = null;
    } else {
      draftAfterDate = null;
    }
    syncDateControls();
  });

  const detachGestures = attachFramingGestures(stage, {
    isEnabled: () => !closed && currentFrame.width > 0 && currentFrame.height > 0,
    getFrameElement: () => frameAnchor,
    onChange: (change) => {
      const photo = getActivePhoto();
      const cur = getActiveFraming();
      const next = geometry.reframe(
        { width: photo.width, height: photo.height },
        aspect,
        cur,
        currentFrame,
        {
          ...change,
          flipped: isFlippedForDisplay(cur),
        },
      );
      setActiveFraming(next);
      placePhoto(activeImg, activeFlipLayer, photo, next);
      syncZoomControls();
    },
    onCommit: () => {
      // 調整画面では「完了」押下時にまとめて確定するため、ここでは何もしない
    },
  });

  let closed = false;
  const close = (): void => {
    if (closed) return;
    closed = true;
    detachGestures();
    resizeObserver.disconnect();
    window.removeEventListener('resize', updateLayout);
    window.visualViewport?.removeEventListener('resize', updateLayout);
    document.removeEventListener('keydown', onKeyDown);
    activeImg.removeAttribute('src');
    ghostImg.removeAttribute('src');
    overlay.remove();
    URL.revokeObjectURL(beforeUrl);
    URL.revokeObjectURL(afterUrl);
    onClose();
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    }
  };

  cancelBtn.addEventListener('click', close);
  doneBtn.addEventListener('click', () => {
    const result: AdjustOverlayResult = {
      beforeFraming: { ...draftBeforeFraming },
      afterFraming: { ...draftAfterFraming },
      beforeTakenOn: draftBeforeDate,
      afterTakenOn: draftAfterDate,
    };
    close();
    onApply(result);
  });

  document.addEventListener('keydown', onKeyDown);

  const resizeObserver = new ResizeObserver(() => {
    updateLayout();
  });
  resizeObserver.observe(overlay);
  resizeObserver.observe(topBar);
  resizeObserver.observe(bottomDock);
  window.addEventListener('resize', updateLayout);
  window.visualViewport?.addEventListener('resize', updateLayout);

  syncAll();
  updateLayout();
  doneBtn.focus();

  return { close };
}
