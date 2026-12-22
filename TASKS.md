# TASKS

チェックは Claude Code（リード）だけが付ける。他のエージェントは完了を報告する。

## Phase 0：ハーネス

- [x] 最小プロジェクト構成（`npm run check` が通る）
- [x] 型の契約 `src/types/app.ts`
- [x] SPEC / DESIGN_IOS27 / AGENTS / CLAUDE / TASKS
- [x] ハーネス検査 `scripts/check-harness.mjs`
- [x] `main` にコミット
- [x] worktree を3つ作る（AGENTS.md）

## Phase 1：並列実装

### A. Claude Code（`src/core`, `public`）

- [x] A1 `geometry.ts`（SPEC 5章）
- [x] A2 `store.ts`（SPEC 2章の遷移表）
- [x] A3 `camera.ts`（SPEC 4.1）
- [x] A4 `photos.ts`（SPEC 4.2、`fromVideo`）
- [x] A5 `compose.ts`（SPEC 3.3、5.4、5.5）
- [x] A6 `save.ts`（SPEC 4.3）
- [x] A7 `storage.ts`（SPEC 3.4）
- [x] A8 `manifest.webmanifest` とアイコン 180 / 192 / 512
- [x] `npm run verify:claude`

### B. Antigravity（`src/ui`, `src/styles`, `index.html`）

- [x] B1 `tokens.css` と `.glass`（DESIGN 2・3章）
- [x] B2 全画面ビューファインダー、3:4 撮影枠、セーフエリア（DESIGN 4章）
- [x] B3 4画面の UI と `mountUi`
- [x] B4 ガイド SVG（6択、グリッドは 3・6・9・12 分割を切替）、透過スライダー、透過 ON/OFF、カメラ切替
- [x] B5 比較画面（完成画像の事前生成、切替、保存）
- [x] B6 アクセシビリティと「透明度を下げる」（DESIGN 5・6章）
- [x] B7 `index.html`（SPEC 8章、CSP）
- [x] B8 `src/ui/dev/` の開発ページ
- [x] B9 起動画面（名称とサブキャッチ、SPEC 8章）
- [x] `npm run verify:antigravity`

### C. Codex（`src/mock`, `tests`, `.github/workflows`）

- [x] C1 モックカメラとサンプル Before（SPEC 7章）
- [x] C2 `src/mock/dev/` の確認ページ
- [x] C3 ポーズ計算の単体テスト
- [x] C4 `tests/fixtures/` に SPEC 5.3 の値と遷移表
- [x] C5 CI ワークフロー（push / PR で `npm ci && npm run check && npm test`）
- [x] C6 Pages デプロイのワークフロー（**`workflow_dispatch` の手動実行のみ**）
- [x] `npm run verify:codex`

## Phase 2：結合と実機テスト

### 結合

- [x] D1 マージ：claude → codex → antigravity（Claude Code）
- [x] D2 `main.ts` の結線、`?mock=1` の分岐、復元と保存
- [x] D3 core のテストを 5.3 の値と遷移表につなぐ（Codex）
- [x] D4 core のコードレビュー（Codex。指摘のみで、直すのは Claude Code）
- [x] D5 PC で `?mock=1` の通し確認、`?mock=1&mockError=denied`
- [ ] D6（任意）オフライン起動用の Service Worker

### 公開（ユーザーの確認が必要）

- [x] E1 GitHub リポジトリ作成。無料プランの GitHub Pages は**公開リポジトリのみ**
- [x] E2 Pages に手動デプロイ

### 実機（iPhone / iOS 27、Safari とホーム画面版の両方）

- [ ] F1 ホーム画面に追加して全画面で起動、セーフエリア
- [ ] F2 カメラ許可・拒否、再起動時の挙動
- [ ] F3 撮影枠と保存画像の範囲が一致（目盛りや定規を写す）
- [ ] F4 内カメラ：文字を写して、プレビューは鏡像・保存は正像
- [ ] F5 内外カメラを10回切替（縮み・固まりがない）
- [ ] F6 ライブラリ写真：縦・横・上下逆、HEIC、大きい画像
- [ ] F7 共有シート →「画像を保存」、キャンセル時の挙動
- [ ] F8 アプリ切替・終了のあと Before が復元される
- [ ] F9 屋外の明るい場所で操作が見える
- [ ] F10 通信がアプリ自身のファイルだけ
- [ ] SPEC 10章の受け入れ基準をすべて満たす

## 追加機能（2026-12-22）

- [ ] G1 After もライブラリから取り込める
- [ ] G2 撮影後の写真を拡大縮小・位置合わせできる（SPEC 3.5）
- [ ] G3 実機で G1・G2 を確認する

## 要件外の候補（やるかはユーザーが決める）

- Before 写真の拡大・移動で位置合わせ（型 `Framing` は対応済み。操作UIのみ）
- 読み込み写真の EXIF から撮影日を自動入力
- 複数セッションの履歴
