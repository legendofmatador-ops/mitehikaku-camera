import type { GridDivisions, GuideMode, ViewSettings } from '../types/app';
import {
  formatGridDimensions,
  GRID_DIVISION_OPTIONS,
  GUIDE_OPTIONS,
} from './guides';
import { createIcon } from './icons';

export interface GuideSheetCallbacks {
  onSelectGuide(mode: GuideMode): void;
  onSelectDivisions(divisions: GridDivisions): void;
  onToggleReduceTransparency(): void;
  onClose(): void;
}

export interface GuideSheetHandle {
  update(settings: ViewSettings): void;
  close(): void;
}

/**
 * ガイド選択・グリッド分割選択・透明度を下げる切替のアプリ内シート（--z-sheet）
 */
export function openGuideSheet(
  container: HTMLElement,
  initialSettings: ViewSettings,
  callbacks: GuideSheetCallbacks,
): GuideSheetHandle {
  const backdrop = document.createElement('div');
  backdrop.className = 'sheet-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-label', 'ガイドと表示の設定');

  const panel = document.createElement('div');
  panel.className = 'glass glass-card sheet-panel';

  const header = document.createElement('div');
  header.className = 'sheet-header';

  const title = document.createElement('h2');
  title.className = 'sheet-title';
  title.textContent = 'ガイド・表示設定';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'pill-btn icon-only subtle-fill';
  closeBtn.setAttribute('aria-label', '閉じる');
  closeBtn.appendChild(createIcon('close'));

  header.append(title, closeBtn);

  // ガイド種別（6択）
  const guideSection = document.createElement('div');
  guideSection.className = 'sheet-section';
  const guideHeading = document.createElement('p');
  guideHeading.className = 'sheet-section-label';
  guideHeading.textContent = 'ガイドの種類';

  const guideGrid = document.createElement('div');
  guideGrid.className = 'sheet-grid-3';

  const guideButtons = new Map<GuideMode, HTMLButtonElement>();
  for (const option of GUIDE_OPTIONS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sheet-option-btn';
    btn.textContent = option.label;
    btn.addEventListener('click', () => {
      callbacks.onSelectGuide(option.mode);
    });
    guideButtons.set(option.mode, btn);
    guideGrid.appendChild(btn);
  }
  guideSection.append(guideHeading, guideGrid);

  // グリッド分割（guide === 'grid' の間だけ表示）
  const divSection = document.createElement('div');
  divSection.className = 'sheet-section';
  const divHeading = document.createElement('p');
  divHeading.className = 'sheet-section-label';
  divHeading.textContent = 'グリッドの分割';

  const divGrid = document.createElement('div');
  divGrid.className = 'sheet-grid-4';

  const divButtons = new Map<GridDivisions, HTMLButtonElement>();
  for (const div of GRID_DIVISION_OPTIONS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sheet-option-btn';
    btn.textContent = formatGridDimensions(div);
    btn.addEventListener('click', () => {
      callbacks.onSelectDivisions(div);
    });
    divButtons.set(div, btn);
    divGrid.appendChild(btn);
  }
  divSection.append(divHeading, divGrid);

  // 透明度を下げる（iOS Safari 向けアクセシビリティ設定）
  const a11ySection = document.createElement('div');
  a11ySection.className = 'sheet-section';
  const a11yHeading = document.createElement('p');
  a11yHeading.className = 'sheet-section-label';
  a11yHeading.textContent = '見やすさ';

  const reduceBtn = document.createElement('button');
  reduceBtn.type = 'button';
  reduceBtn.className = 'sheet-toggle-row';
  const reduceText = document.createElement('span');
  reduceText.className = 'sheet-toggle-text';
  const reduceTitle = document.createElement('span');
  reduceTitle.className = 'sheet-toggle-title';
  reduceTitle.textContent = '透明度を下げる';
  const reduceDesc = document.createElement('span');
  reduceDesc.className = 'sheet-toggle-desc';
  reduceDesc.textContent = 'ボタン背景を不透明にして読みやすくします';
  reduceText.append(reduceTitle, reduceDesc);

  const reducePill = document.createElement('span');
  reducePill.className = 'sheet-toggle-pill';

  reduceBtn.append(reduceText, reducePill);
  reduceBtn.addEventListener('click', () => {
    callbacks.onToggleReduceTransparency();
  });
  a11ySection.append(a11yHeading, reduceBtn);

  panel.append(header, guideSection, divSection, a11ySection);
  backdrop.appendChild(panel);
  container.appendChild(backdrop);

  const update = (settings: ViewSettings): void => {
    for (const [mode, btn] of guideButtons) {
      btn.setAttribute('aria-pressed', String(settings.guide === mode));
    }
    divSection.hidden = settings.guide !== 'grid';
    for (const [div, btn] of divButtons) {
      btn.setAttribute('aria-pressed', String(settings.gridDivisions === div));
    }
    reduceBtn.setAttribute('aria-pressed', String(settings.reduceTransparency));
    reducePill.textContent = settings.reduceTransparency ? 'ON' : 'OFF';
  };

  update(initialSettings);

  let closed = false;
  const close = (): void => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKeyDown);
    backdrop.remove();
    callbacks.onClose();
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    }
  };

  closeBtn.addEventListener('click', close);
  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) close();
  });
  document.addEventListener('keydown', onKeyDown);
  closeBtn.focus();

  return { update, close };
}

export interface ConfirmSheetOptions {
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm(): void;
  onClose(): void;
}

/**
 * window.confirm の代替となるアプリ内確認シート（DESIGN_IOS27 6章）
 */
export function openConfirmSheet(
  container: HTMLElement,
  options: ConfirmSheetOptions,
): () => void {
  const backdrop = document.createElement('div');
  backdrop.className = 'sheet-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-label', options.title);

  const panel = document.createElement('div');
  panel.className = 'glass glass-card sheet-panel';

  const title = document.createElement('h2');
  title.className = 'sheet-title';
  title.textContent = options.title;

  const body = document.createElement('p');
  body.className = 'confirm-body';
  body.textContent = options.body;

  const actions = document.createElement('div');
  actions.className = 'confirm-actions';

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'pill-btn subtle-fill';
  cancelBtn.textContent = options.cancelLabel ?? 'キャンセル';

  const confirmBtn = document.createElement('button');
  confirmBtn.type = 'button';
  confirmBtn.className = options.danger ? 'pill-btn danger-btn' : 'pill-btn accent-btn';
  confirmBtn.textContent = options.confirmLabel;

  actions.append(cancelBtn, confirmBtn);
  panel.append(title, body, actions);
  backdrop.appendChild(panel);
  container.appendChild(backdrop);

  let closed = false;
  const close = (): void => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKeyDown);
    backdrop.remove();
    options.onClose();
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    }
  };

  cancelBtn.addEventListener('click', close);
  confirmBtn.addEventListener('click', () => {
    close();
    options.onConfirm();
  });
  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) close();
  });
  document.addEventListener('keydown', onKeyDown);
  cancelBtn.focus();

  return close;
}
