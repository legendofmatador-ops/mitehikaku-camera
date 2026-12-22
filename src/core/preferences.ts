// 表示設定と書き出し設定の保存（SPEC.md「3.4」）。localStorage が使えなくてもアプリは動く。
import type { AppState, ExportOptions, ViewSettings } from '../types/app';

const KEY = 'mitehikaku-camera:preferences';

export interface Preferences {
  settings: Partial<ViewSettings>;
  exportOptions: Partial<ExportOptions>;
}

type Checks<T> = { [K in keyof T]: (value: unknown) => boolean };

const oneOf =
  (...allowed: readonly unknown[]) =>
  (value: unknown) =>
    allowed.includes(value);
const bool = oneOf(true, false);

const SETTINGS: Checks<ViewSettings> = {
  guide: oneOf('none', 'grid', 'cross', 'face', 'portrait', 'fullbody'),
  gridDivisions: oneOf(3, 6, 9, 12),
  overlayVisible: bool,
  overlayOpacity: (v) => typeof v === 'number' && v >= 0 && v <= 1,
  facing: oneOf('user', 'environment'),
  reduceTransparency: bool,
};

const EXPORT_OPTIONS: Checks<ExportOptions> = {
  showLabels: bool,
  showDate: bool,
  showDivider: bool,
  gridLines: oneOf(0, 3, 6, 9, 12),
  mirrorOutput: bool,
};

/** 知らない項目や壊れた値は捨てる（古い版の保存内容でも起動できるように） */
function pick<T>(raw: unknown, checks: Checks<T>): Partial<T> {
  if (typeof raw !== 'object' || raw === null) return {};
  const source = raw as Record<string, unknown>;
  const entries = Object.entries<(value: unknown) => boolean>(checks);
  return Object.fromEntries(
    entries.filter(([key, ok]) => ok(source[key])).map(([key]) => [key, source[key]]),
  ) as Partial<T>;
}

export function parsePreferences(text: string | null): Preferences {
  let raw: Partial<Record<keyof Preferences, unknown>> = {};
  try {
    raw = JSON.parse(text ?? '{}') ?? {};
  } catch {
    // 壊れていたら初期値で始める
  }
  return {
    settings: pick(raw.settings, SETTINGS),
    exportOptions: pick(raw.exportOptions, EXPORT_OPTIONS),
  };
}

export function loadPreferences(): Preferences {
  try {
    return parsePreferences(localStorage.getItem(KEY));
  } catch {
    return parsePreferences(null);
  }
}

export function savePreferences({ settings, exportOptions }: AppState): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ settings, exportOptions }));
  } catch {
    // 保存できなくても撮影は続けられる
  }
}
