# SPEC：ミテヒカク・カメラ（Before / After 比較撮影PWA）

画面と見た目は [DESIGN_IOS27.md](DESIGN_IOS27.md)、担当分けは [AGENTS.md](AGENTS.md) を参照。

## 1. 目的と前提

- 人物の Before / After を同じ構図で撮り、左右に並べた1枚にする
- 対象は iPhone（iOS 27 Safari / ホーム画面に追加したPWA）。PC ブラウザは開発用
- サーバーなし。画像は端末の外に送らない。実行時の依存ライブラリはゼロ
- Vite + TypeScript + Vanilla CSS。公開先は GitHub Pages（HTTPS）
- 対象外（v1）：アカウント、クラウド同期、複数セッションの履歴、横向き専用レイアウト、自動の顔・姿勢合わせ

## 2. 画面と状態遷移

```mermaid
stateDiagram-v2
  [*] --> before_capture
  before_capture --> before_review : before/acquired
  before_review --> after_capture : before/confirmed
  before_review --> before_capture : before/discarded
  after_capture --> compare : after/acquired
  after_capture --> before_capture : before/discarded
  compare --> after_capture : after/discarded
  compare --> before_capture : session/reset
  compare --> compare : before/framed, after/framed
```

| アクション | 受け付ける画面 | 遷移先 |
|---|---|---|
| `before/acquired` | before-capture, before-review | before-review |
| `before/framed`, `before/dated` | before-review, compare | 同じ（写真を更新） |
| `after/framed`, `after/dated` | compare | 同じ（写真を更新） |
| `before/confirmed` | before-review | after-capture |
| `before/discarded` | before-review, after-capture | before-capture |
| `after/acquired` | after-capture | compare |
| `after/discarded` | compare | after-capture |
| `session/reset` | すべて | before-capture（設定は残す） |
| `session/restored` | before-capture | 保存されていた画面 |
| `settings/changed`, `export/changed` | すべて | 同じ |

表にない組み合わせは状態を変えない（同じオブジェクトを返す）。画面遷移で URL・ハッシュを変えない（[WebKit 215884](https://bugs.webkit.org/show_bug.cgi?id=215884)：カメラ許可が再度出る原因になる）。

初期値：`guide: 'grid'`、`gridDivisions: 3`、`overlayVisible: true`、`overlayOpacity: 0.5`、`facing: 'environment'`、`reduceTransparency: false`、`showLabels / showDate / showDivider: true`、`gridLines: 6`、`mirrorOutput: false`

## 3. 機能仕様

### 3.1 Before 準備

- カメラ撮影、または `<input type="file" accept="image/*">` で写真ライブラリから読み込む（`capture` 属性は付けない）
- ガイドは `none / grid（正方形のマス。3×4・6×8・9×12・12×16） / cross（中心十字） / face（顔） / portrait（頭と肩） / fullbody（全身）` を切替。形は DESIGN_IOS27.md 7章。撮影時のガイドは写真そのものには焼き込まない（グリッドは比較画像に描ける。3.3）
- 確認画面で、撮り直し・左右反転（`framing.flipX`）・撮影日の入力・決定ができる
  - 左右反転は、標準カメラで鏡像保存した自撮りを正像に直すためのもの
- 確認画面の撮影枠は、指で広げる・ドラッグするで拡大と位置合わせができる（3.5）
- 撮影日：アプリで撮った写真は端末のローカル日付。読み込んだ写真は `null`（画面で手入力）。`toISOString()` は UTC になり日本時間とずれるので使わない

### 3.2 After 撮影（オニオンスキン）

- ライブ映像の上に Before を重ねる。透過度スライダー 0〜100%（`input` イベントで CSS の `opacity` だけを変え、再描画しない）
- ワンタップで、透過 ON/OFF と内カメラ／外カメラ切替
- After もライブラリから読み込める（Before と同じ入力）。読み込んだら compare へ進み、位置合わせの画面（3.5）を開く
- シャッター直後に compare へ進む。撮り直しは compare から

### 3.3 比較画像と保存

- Before（左）と After（右）を同じ比率・同じ画素サイズで結合した JPEG（品質 0.92）
- 切替：ラベル、撮影日、白枠（`showDivider`。外枠と中央の区切り）、グリッド、左右反転して書き出し
- グリッド（`gridLines`）：比較画面で「OFF → 3×4 → 6×8 → 9×12 → 12×16 → OFF」と切り替える。初期値は 6×8。撮影時のガイド設定とは独立。値 n は横のマス数で、マスは正方形（`panel.width / n`）。両パネルの同じ位置に白線（不透明度 0.6、太さ `max(1, round(panel.width / 390))`、薄い影）を描き、ラベルはその上に描く。`Photo` は変更しないので、後からいつでも外せる
- ファイル名：`beforeafter_YYYYMMDD-HHmmss.jpg`（ローカル時刻）
- 画面に表示する完成画像は、保存するファイルそのもの（`<img>` なので長押し保存もできる）

### 3.4 中断からの復帰

Before と After の撮影は時間が空くため、直近の1セッションを IndexedDB に保存し、次の起動で復元する（要件への追加）。設定（`settings` と `exportOptions`）は `localStorage`。読み書きは `main.ts` が行う。起動時は読み込みが終わってから自動保存を始める（逆にすると保存が消える）。

- ホーム画面版と Safari のタブは保存領域が別。ホーム画面版で使う
- 端末の空き容量や iOS の都合で消える可能性はある。長期保管は写真アプリで行う
- モックモードでは保存も復元もしない

### 3.5 拡大縮小と位置合わせ

撮影・読み込みの後で、Before と After を1枚ずつ拡大・移動して構図をそろえる。`Photo.blob` は変えず `framing`（`scale`・`offsetX`・`offsetY`）だけを変えるので、いつでも元に戻せる。結果は重ね表示と比較画像の両方に反映する。

- 拡大率は 1〜`geometry.maxScale`（4）。1（撮影枠いっぱい）より小さくはしない（余白は作らない）
- 操作：2本指で広げる・つまむ、1本指でドラッグ。指が使えない場合のために拡大率のスライダーと「元に戻す」（`scale 1, offset 0`。`flipX` は保つ）を置く
- 計算は `geometry.reframe` を使う。`flipped` は、その写真を画面で反転して表示しているかどうか
- 操作中は画面の下書きだけを動かし、確定したとき（指を離す、または「完了」）に `*/framed` を1回送る。操作の途中で送ると、比較画像の作り直しと端末への保存が何度も走る
- 使える場所：before-review の撮影枠と、compare の「位置・大きさを調整」画面
- 調整画面：調整する写真（Before / After を切替）を撮影枠に表示し、もう一方を半透明で重ね、正方形のグリッドを出す。撮影日もここで入力できる。「キャンセル」で変更を捨て、「完了」で反映する
- 反転表示は比較画像と同じ `framing.flipX XOR mirrorOutput`

## 4. iOS Safari のガードレール（必須）

### 4.1 カメラ

担当：ストリームの取得・停止と `video` の生成は `core/camera.ts`。開閉のタイミング、`ended`・`resize`・`play()` 拒否への対応は `ui`。

- `video` は `autoplay` `muted` `playsInline` を属性とプロパティの両方で設定してから `srcObject` を入れる
- **ストリームを開くたびに新しい `video` 要素を作る。先に全トラックを `stop()` する**
  - iOS 27 では、表示中の `video` に2本目のストリームを入れるとプレビューが約56%に縮む（[WebKit 330932](https://bugs.webkit.org/show_bug.cgi?id=330932)。修正は入ったが、配信される iOS 版は未確認）
- 制約：`{ audio: false, video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1440 } } }`
- 寸法は必ず `video.videoWidth / videoHeight` を使う（`getSettings()` は端末の向きと一致しないことがある）。`resize` イベントで再計算する
- カメラを開くのは before-capture / after-capture で画面が表示中のときだけ。`visibilitychange` で非表示になったら閉じ、戻ったら開き直す。トラックの `ended` でも開き直す
- 連打対策：`open` のたびに世代番号を増やし、古い結果はトラックを止めて `superseded` を返す
- `play()` が拒否されたら「タップして開始」を出す
- エラー対応：`NotAllowedError`→`denied`、`NotFoundError` / `OverconstrainedError`→`not-found`、`NotReadableError`→`busy`、`navigator.mediaDevices` なし→`insecure`。`denied` でもライブラリ読み込みは使える

### 4.2 画像の読み込み（EXIF とメモリ）

- `URL.createObjectURL` → `img.decode()` → `naturalWidth / naturalHeight` を使って canvas に描く。Safari は EXIF の向きを適用して描くので、**自分で回転しない**（二重回転になる）。`createImageBitmap` の向き指定には頼らない
- 長辺が 2048px を超えたら `s = 2048 / 長辺`、各辺 `floor(辺 × s)` に縮小する
- 使い終わった object URL は `revokeObjectURL`、作業用 canvas は `width = height = 0` にする
- `Photo` は Blob で持つ。デコード済みの画像や canvas を状態に入れない
- デコードできない形式は reject し、画面にメッセージを出す

### 4.3 Web Share で保存

- `navigator.share` はタップ直後でないと失敗する。**完成画像の `File` は compare 画面に入った時点と設定変更のたびに先に作っておき**、保存ボタンのハンドラでは `await` を挟まず `save(file)` を呼ぶ
- `navigator.canShare?.({ files: [file] })` が true なら `share({ files: [file] })`。`title` `text` `url` は渡さない
- `AbortError` は `cancelled`（ダウンロードに切り替えない）。その他の失敗は `failed`
- 非対応環境は `<a download>`
- Web から写真アプリへ直接は保存できない。共有シートで「画像を保存」を選ぶ。画面に一言案内を出す

### 4.4 外部に送らないことの担保

本番の `index.html` に次の CSP を入れる。外部フォント・CDN・解析タグは使わない。

```html
<meta http-equiv="Content-Security-Policy"
  content="default-src 'self'; img-src 'self' blob: data:; media-src 'self' blob: mediastream:; style-src 'self' 'unsafe-inline'; connect-src 'self'; object-src 'none'; base-uri 'self'">
```

## 5. 座標計算（プレビューと書き出しを一致させる）

### 5.1 原則

1. 切り抜き範囲は**元画像の整数ピクセル**で決め、プレビューも書き出しも同じ `coverCrop` の結果を使う
2. CSS の `object-fit: cover` に切り抜きを任せない。`placement` の結果で `video` / `img` の位置と大きさを指定する
3. 切り抜きの大きさは必ず `3k × 4k`（整数）。比率の丸め誤差が出ない
4. 全画面ビューファインダーの中に 3:4 の「撮影枠」を置く。**枠の中が保存される範囲**で、枠の外は暗くする

書き出しは整数ピクセルで完全に一致する。画面表示は同じ矩形を拡大縮小したもので、誤差は端末の1物理ピクセル未満になる。

### 5.2 式（`aspect = {w: aw, h: ah}`）

```text
coverCrop(source, aspect, framing)
  k0 = floor(min(source.width / aw, source.height / ah))
  k  = max(1, floor(k0 / max(1, framing.scale)))
  width = aw * k,  height = ah * k
  x = floor((source.width  - width)  * (clamp(offsetX, -1, 1) + 1) / 2 + 1e-6)
  y = floor((source.height - height) * (clamp(offsetY, -1, 1) + 1) / 2 + 1e-6)

frameSize(available, aspect, dpr)          // CSS px
  u = floor(min(available.width / aw, available.height / ah) * dpr) / dpr
  width = aw * u,  height = ah * u

placement(source, crop, frame)             // frame 基準の CSS px
  s = frame.width / crop.width
  x = -crop.x * s,  y = -crop.y * s,  width = source.width * s,  height = source.height * s

panelSize(before, after, aspect, maxLongEdge)
  k = max(1, min(before.width / aw, after.width / aw, floor(maxLongEdge / max(aw, ah))))
  width = aw * k,  height = ah * k
  // 比較画像では scale を 1 にした crop を渡す（拡大しても出力が小さくならない）

reframe(source, aspect, framing, frame, {zoom, dx, dy, anchor, flipped})
  scale = clamp(max(1, framing.scale) * zoom, 1, 4)
  c0 = 今の crop の大きさ、c1 = scale を適用した crop の大きさ、anchor の省略時は枠の中央
  at(p) = flipped ? frame.width - p : p          // x だけ。y は反転しない
  point = (source.width - c0.width) * (offsetX + 1) / 2 + at(anchor.x) * c0.width / frame.width
  x1 = point - at(anchor.x + dx) * c1.width / frame.width
  offsetX = source.width > c1.width ? clamp(x1 / (source.width - c1.width) * 2 - 1, -1, 1) : 0
  // offsetY も同じ式（高さと anchor.y、dy を使う）

compositeLayout(panel, showDivider)      // showDivider = 白枠
  b = showDivider ? max(2, round(panel.width × 0.028)) : 0
  canvas = (2 × panel.width + 3b) × (panel.height + 2b)
  before = (b, b),  after = (panel.width + 2b, b),  divider = (panel.width + b, b, b, panel.height) または null
```

合成は `drawImage(img, crop.x, crop.y, crop.width, crop.height, dx, 0, panel.width, panel.height)`。`maxLongEdge` は 2048（1パネル最大 1536×2048、結合後最大 3201×2134）。

`fromVideo` は `coverCrop` の範囲だけを `3k × 4k`（k は最大 512）の canvas に描いて `Photo` にする。`framing` は初期値なので、後段の `coverCrop` は全体を返す。

### 5.3 テスト値（`tests/` はこの表を使う）

`coverCrop`（3:4）

| source | framing（scale, offsetX, offsetY） | 結果（x, y, width, height） |
|---|---|---|
| 1440×1920 | 1, 0, 0 | 0, 0, 1440, 1920 |
| 1920×1440 | 1, 0, 0 | 420, 0, 1080, 1440 |
| 1080×1920 | 1, 0, 0 | 0, 240, 1080, 1440 |
| 2048×1536 | 1, 0, 0 | 448, 0, 1152, 1536 |
| 1001×1001 | 1, 0, 0 | 125, 0, 750, 1000 |
| 1440×1920 | 2, 0, 0 | 360, 480, 720, 960 |
| 1920×1440 | 1, 1, 0 | 840, 0, 1080, 1440 |

`frameSize`（dpr 3）：390×844 → 390×520、393×700 → 393×524、400×500 → 375×500

`reframe`（3:4、frame 360×480、flipX false。結果は scale, offsetX, offsetY）

| source | 元の framing（scale, offsetX, offsetY） | 操作 | 結果 |
|---|---|---|---|
| 1440×1920 | 1, 0, 0 | zoom 2 | 2, 0, 0 |
| 1440×1920 | 1, 0, 0 | zoom 2、anchor (0, 0) | 2, -1, -1 |
| 1440×1920 | 2, 0, 0 | dx 90 | 2, -0.5, 0 |
| 1440×1920 | 2, 0, 0 | dx 90、flipped | 2, 0.5, 0 |
| 1440×1920 | 1, 0, 0 | dx 90、dy 90 | 1, 0, 0 |
| 1440×1920 | 1, 0, 0 | zoom 10 | 4, 0, 0 |
| 1440×1920 | 2, 0, 0 | zoom 0.1 | 1, 0, 0 |
| 1920×1440 | 1, 0, 0 | dx 70 | 1, -0.5, 0 |

`placement`：source 1080×1920、crop (0, 240, 1080, 1440)、frame 390×520 → x 0、y -86.667、390×693.333（小数は許容差 0.001）

`panelSize` と `compositeLayout`

| before / after の crop | panel | 白枠あり | なし |
|---|---|---|---|
| 1080×1440 / 1440×1920 | 1080×1440 | 2250×1500（b=30） | 2160×1440 |
| 2268×3024 / 2268×3024 | 1536×2048 | 3201×2134（b=43） | 3072×2048 |
| 750×1000 / 1440×1920 | 750×1000 | 1563×1042（b=21） | 1500×1000 |

### 5.4 内カメラの左右反転

| 対象 | 扱い |
|---|---|
| `Photo.blob` | 常に正像（反転しない） |
| 内カメラのプレビュー | 撮影枠の中身を `scaleX(-1)`（鏡と同じ見え方） |
| Before の重ね表示 | **映像と同じ反転レイヤーに入れる**（内カメラ中は一緒に反転し、位置がずれない） |
| `framing.flipX` | その写真だけを反転（重ね表示と書き出しの両方） |
| ガイド・文字 | 反転しない |
| 書き出し | パネルごとに `framing.flipX XOR mirrorOutput` |

`mirrorOutput` は Before と After の両方にかかる。片方だけ反転して比較が狂うことを防ぐ。

### 5.5 ラベル

各パネルの上の中央。帯の幅 `round(panel.width × 0.76)`、高さ `round(panel.width × 0.23)`、上の余白 `round(panel.width × 0.03)`、色 `rgb(0 0 0 / 0.4)` の四角。文字は白の `-apple-system, sans-serif`（太さ500）で中央揃え。`Before` / `After` は `round(panel.width × 0.09)`px、撮影日 `YYYY.MM.DD` はその下に `round(panel.width × 0.045)`px。片方だけなら帯の中央に置く。両方ないときは帯も描かない。撮影日が `null` なら省く。

## 6. モジュール構成

| ファイル | export | 担当 |
|---|---|---|
| `src/types/app.ts` | 契約の型 | Claude Code |
| `src/core/geometry.ts` | `geometry: GeometryApi` | Claude Code |
| `src/core/store.ts` | `initialState: AppState`, `reducer: Reducer`, `createStore(): AppStore` | Claude Code |
| `src/core/camera.ts` | `browserCameraProvider: CameraProvider`, `createCameraController(provider): CameraController` | Claude Code |
| `src/core/photos.ts` | `photoService: PhotoService` | Claude Code |
| `src/core/compose.ts` | `composeService: ComposeService` | Claude Code |
| `src/core/save.ts` | `saveService: SaveService` | Claude Code |
| `src/core/storage.ts` | `sessionRepository: SessionRepository` | Claude Code |
| `src/core/preferences.ts` | `loadPreferences()`, `savePreferences(state)`, `parsePreferences(text)` | Claude Code |
| `src/core/image.ts` | 画像の読み込みと JPEG 書き出し（core 内部用） | Claude Code |
| `src/main.ts` | 上記と UI の結線 | Claude Code |
| `src/ui/index.ts` | `mountUi: MountUi` | Antigravity |
| `src/mock/index.ts` | `MockModule` の2関数 | Codex |

依存の向き：`ui` → `types` ← `core`、`mock` → `types`。`ui` は `core` を import せず、`AppServices` 経由で使う。

## 7. モックモード（`?mock=1`）

`main.ts` が `await import('./mock')` で読み込み、次を差し替える。

- カメラ：`createMockCameraProvider()`
- 起動時に `createSampleBefore()` を `fromFile(blob, 'sample')` に通して `before/acquired` を送る

モックの要件

- `canvas.captureStream(30)`。外カメラ 1440×1920、内カメラ 1080×1920（切り抜き計算の両方を通すため）
- 左右に揺れる人物シルエット（振幅 幅の5%、周期4秒）、四隅のマーカー、10%刻みの目盛り、`L` / `R` の文字と `FRONT` / `REAR` 表示（反転と切り抜きを目で確認できる）
- `open` のたびに新しいストリーム。全トラックが `ended` になったら描画ループを止める（`stop()` は `ended` イベントを出さないので `readyState` を見る）
- `?mock=1&mockError=denied` でカメラ拒否を再現（`NotAllowedError` の `DOMException` で reject）
- サンプル Before：1440×1920 の JPEG。シルエットの位置とポーズをライブ映像と少し変える
- ポーズ計算は canvas に依存しない純関数に分ける（Node でテストする）

## 8. PWA と index.html

- `viewport`：`width=device-width, initial-scale=1, viewport-fit=cover`
- `apple-mobile-web-app-capable` / `mobile-web-app-capable`：`yes`、`apple-mobile-web-app-status-bar-style`：`black-translucent`、`theme-color`：`#000000`
- `<link rel="manifest" href="./manifest.webmanifest">`、`<link rel="apple-touch-icon" href="./icons/apple-touch-icon.png">`（180×180）
- manifest（`public/manifest.webmanifest`）：`start_url` と `scope` は `./`、`display: standalone`、背景・テーマ色 `#000000`、アイコンは `icons/icon-192.png` と `icons/icon-512.png`
- 名称：フル名称「ミテヒカク・カメラ」（`<title>`）、ホーム画面名「ミテヒカク」（`<meta name="apple-mobile-web-app-title">`）
- 起動画面（アプリ内）：起動直後にフル名称とサブキャッチ「見て、重ねて、比べる。顔・全身ビフォーアフター比較カメラ」を重ねて表示し、約1.5秒かタップで消す。裏でのカメラ起動は待たせない
- パスはすべて相対（GitHub Pages のサブパス配信のため）
- 4.4 の CSP

## 9. インターフェース定義

正は `src/types/app.ts`。下はその写しで、ずれると `verify:*` が失敗する。

<!-- types:start -->
```ts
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
```
<!-- types:end -->

## 10. 受け入れ基準

- [ ] `?mock=1` で Before → After → 比較 → 保存まで通る
- [ ] 5.3 のテスト値がすべて一致する
- [ ] After をライブラリから読み込んで、比較画像まで作れる
- [ ] 調整した拡大率と位置が、比較画像と重ね表示に反映され、開き直しても残る
- [ ] 実機：撮影枠に見えた範囲と、保存画像の範囲が同じ
- [ ] 実機：内カメラで文字を写すと、プレビューは鏡像、保存画像は正しく読める
- [ ] 実機：内外カメラを10回切り替えても、映像が縮まない・固まらない
- [ ] 実機：縦・横で撮ったライブラリ写真が正しい向きで表示される
- [ ] 実機：アプリを終了して開き直すと Before が残っている
- [ ] 通信の記録に、アプリ自身のファイル以外へのリクエストがない
