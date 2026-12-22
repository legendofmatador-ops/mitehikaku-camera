# DESIGN_IOS27：Liquid Glass 親和のUI仕様

担当は Antigravity（`src/styles/*`, `src/ui/*`, `index.html`）。挙動は [SPEC.md](SPEC.md)。

iOS ネイティブの Liquid Glass は Web から使えない。`backdrop-filter` と縁・ハイライトで**近づける**もので、屈折などは再現しない。

## 1. 原則

1. 主役はビューファインダー。画面全体（`position: fixed; inset: 0`、高さ `100dvh`）を使う
2. 操作は浮いたカプセル（ピル）。面で画面を区切らない
3. 親指で使う操作（シャッター、透過スライダー、切替、保存）は下部に集める
4. 文字とアイコンは、背景が真っ白でも読める
5. ダーク固定（`color-scheme: dark`）

## 2. CSS トークン（`src/styles/tokens.css`）

```css
:root {
  color-scheme: dark;

  /* Liquid Glass */
  --glass-tint-rgb: 28 28 30;
  --glass-alpha: 0.68;            /* 0.65 未満にしない（5章） */
  --glass-bg: rgb(var(--glass-tint-rgb) / var(--glass-alpha));
  --glass-blur: 20px;
  --glass-saturate: 180%;
  --glass-border: 1px solid rgb(255 255 255 / 0.18);
  --glass-highlight: inset 0 1px 0 rgb(255 255 255 / 0.32), inset 0 -1px 0 rgb(255 255 255 / 0.08);
  --glass-shadow: 0 8px 28px rgb(0 0 0 / 0.35);
  --glass-solid: #1c1c1e;

  /* 色 */
  --bg: #000;
  --text-primary: #fff;
  --text-secondary: rgb(255 255 255 / 0.9);
  --accent: #ffd60a;              /* アイコンと選択中の塗り。小さい文字には使わない */
  --on-accent: #000;
  --danger: #ff6961;
  --scrim-outside: rgb(0 0 0 / 0.55);   /* 撮影枠の外 */
  --guide-line: rgb(255 255 255 / 0.7);
  --guide-shadow: rgb(0 0 0 / 0.5);

  /* 余白（4px 基準） */
  --space-1: 4px;  --space-2: 8px;  --space-3: 12px;
  --space-4: 16px; --space-5: 24px; --space-6: 32px;

  /* 角丸 */
  --radius-pill: 999px;
  --radius-card: 24px;
  --radius-inner: 16px;

  /* 大きさ */
  --tap-min: 44px;
  --shutter-size: 72px;
  --icon-size: 24px;

  /* 重なり順 */
  --z-video: 0;
  --z-onion: 10;
  --z-guide: 20;
  --z-scrim: 30;
  --z-controls: 100;
  --z-sheet: 200;
  --z-toast: 300;

  /* セーフエリア */
  --safe-top: env(safe-area-inset-top, 0px);
  --safe-right: env(safe-area-inset-right, 0px);
  --safe-bottom: env(safe-area-inset-bottom, 0px);
  --safe-left: env(safe-area-inset-left, 0px);

  /* 動き */
  --ease-glass: cubic-bezier(0.32, 0.72, 0, 1);
  --duration-fast: 160ms;
  --duration: 280ms;

  --font: -apple-system, BlinkMacSystemFont, "Hiragino Sans", sans-serif;
}
```

## 3. ガラス面

```css
.glass {
  background: var(--glass-bg);
  -webkit-backdrop-filter: blur(20px) saturate(180%);
  backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-saturate));
  border: var(--glass-border);
  border-radius: var(--radius-pill);
  box-shadow: var(--glass-highlight), var(--glass-shadow);
  color: var(--text-primary);
}
```

- ガラスの中にガラスを入れない（内側がぼけず、重くなる）。内側のボタンは透明か半透明の塗り
- 映像の上のガラス面は同時に4枚まで（描画負荷）
- `-webkit-` の行は CSS 変数を使わず実値で書く（古い Safari で変数が効かないため）

## 4. レイアウト

```text
┌─────────────────────────┐ ← safe-top（Dynamic Island）には何も置かない
│   [ガイド]      [カメラ切替]   │  上部ピル：たまに使う操作だけ
│ ┌─────────────────────┐ │
│ │                     │ │
│ │     撮影枠 3:4        │ │  枠の中＝保存される範囲
│ │                     │ │  枠の外は --scrim-outside
│ └─────────────────────┘ │
│  ( 透過 ◯━━━●━━━ 50% )    │  After のみ
│ [ライブラリ]   ◎    [透過ON]   │  下部ドック
└─────────────────────────┘ ← safe-bottom（ホームインジケーター）より上
```

```css
.top-bar     { top:    calc(var(--safe-top)    + var(--space-2)); }
.bottom-dock { bottom: calc(var(--safe-bottom) + var(--space-3)); }
.top-bar, .bottom-dock {
  left:  calc(var(--safe-left)  + var(--space-4));
  right: calc(var(--safe-right) + var(--space-4));
}
```

- 撮影枠に使える領域 = 画面 −（safe-top + 上部バー）−（下部ドック + safe-bottom）。大きさは `geometry.frameSize` で決める
- 小さい画面では、枠を縮めてでも操作を重ねない
- `viewport-fit=cover` がないと `env()` が 0 になる
- ホーム画面版の `100dvh` とセーフエリアは実機で確認する

| 画面 | 上部 | 下部 |
|---|---|---|
| Before 撮影 | ガイド、カメラ切替 | ライブラリ、シャッター |
| Before 確認 | 撮影日 | 撮り直す、左右反転、**この写真で決定** |
| After 撮影 | Before を変更、ガイド、カメラ切替 | 透過スライダー、シャッター、透過 ON/OFF |
| 比較 | 新しく始める | ラベル・日付・白枠・グリッド・反転の切替、撮り直し、**保存** |

## 5. コントラストの保護

背景が真っ白でも成り立つ値（計算値）。

| ガラスの濃さ | 白文字 | 副文字（白90%） | accent |
|---|---|---|---|
| 0.55（不可） | 3.83 | 3.44 | 2.71 |
| 0.65（下限） | 5.29 | 4.65 | 3.74 |
| 0.68（標準） | 5.85 | 5.12 | 4.15 |

- 文字は 4.5:1 以上、アイコン・操作部品の境界は 3:1 以上
- accent の塗りの上は黒文字（14.88:1）
- ガラスの外で映像に直接重なるもの（シャッター、ガイド線、スライダーのつまみ）は、白＋暗い縁取り（`drop-shadow`）の二重にする
- 状態は色だけで示さない（ON/OFF はアイコンの形か文字も変える）

## 6. アクセシビリティ

**iOS の Safari は `prefers-reduced-transparency` に対応していない**（MDN 互換データ 8.1.14、2026-12-17 版で確認）。そのため、アプリ内の「透明度を下げる」切替を必ず用意する。

```css
:root[data-reduce-transparency="true"] .glass {
  background: var(--glass-solid);
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
}
@media (prefers-reduced-transparency: reduce), (prefers-contrast: more) {
  .glass {
    background: var(--glass-solid);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { transition-duration: 0.01ms !important; animation-duration: 0.01ms !important; }
}
```

- タップ領域は 44×44px 以上
- アイコンだけのボタンには `aria-label`（日本語）
- スライダーは `<input type="range">`。高さ 44px、`aria-label="Beforeの透過度"`
- `:focus-visible` の枠を消さない
- エラーと完了の通知は `role="status"`
- 操作面は `user-select: none; -webkit-touch-callout: none; touch-action: manipulation`。完成画像の `<img>` だけは長押し保存を許可する
- `window.alert / confirm / prompt` は使わず、アプリ内のシートで確認する

## 7. ガイドの形

撮影枠に重ねる SVG（`viewBox="0 0 300 400"`、`pointer-events: none`、線は `vector-effect: non-scaling-stroke`）。

| モード | 内容 |
|---|---|
| `grid` | n = `gridDivisions`（3・6・9・12）= 横のマス数。cell = 300/n の正方形。x = cell·i（i = 1〜n−1）、y = cell·j（j = 1〜4n/3−1） |
| `cross` | x = 150 と y = 200 |
| `face` | 顔：楕円 cx 150, cy 190, rx 95, ry 128／目線：y = 172（x 55〜245）／中心線：x = 150（y 40〜360） |
| `portrait` | 頭：楕円 cx 150, cy 130, rx 58, ry 74／目線：y = 122（x 70〜230）／肩：`M40 360 C40 270 90 232 150 232 C210 232 260 270 260 360` |
| `fullbody` | 頭：楕円 cx 150, cy 52, rx 22, ry 28／肩線：y = 100（x 100〜200）／腰線：y = 196（x 112〜188）／足元線：y = 376（x 80〜220）／中心線：x = 150（y 24〜376） |

切替ボタンは一覧（`--z-sheet`）を開き、「なし／グリッド／十字／顔／上半身／全身」から選ぶ。グリッドを選んでいる間は「3×4／6×8／9×12／12×16」の切替も出す。

グリッドのマスは正方形にする。線はすべて同じ太さ（幅 1px、不透明度 0.6、暗い影つき）。比較画像の線（SPEC 3.3）と同じ位置になる。
`face`・`portrait`・`fullbody` の数値は初期案。実機で人物を撮って調整する。
