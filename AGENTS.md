# AGENTS：3エージェント共通の運用ルール

「ミテヒカク・カメラ」：人物の Before / After 比較撮影PWA。最初に [SPEC.md](SPEC.md)、UI担当は [DESIGN_IOS27.md](DESIGN_IOS27.md) も読む。進み具合は [TASKS.md](TASKS.md)。

## 所有ディレクトリ（担当外は変更しない）

| エージェント | 変更してよい場所 |
|---|---|
| **Claude Code**（リード） | `src/core/*`, `src/types/*`, `public/*`（`manifest.webmanifest` を含む）, `src/main.ts`, `scripts/*`, `package.json`, `package-lock.json`, `tsconfig.json`, `vite.config.ts`, `.gitignore`, `*.md`（直下） |
| **Antigravity** | `src/ui/*`, `src/styles/*`, `index.html` |
| **Codex** | `src/mock/*`, `tests/*`, `.github/workflows/*` |

`node scripts/check-harness.mjs <名前>` が、担当外の変更と禁止 import を検出する。

## 境界

- `src/ui` は `src/core` と `src/mock` を import しない（依存は `AppServices` で受け取る）
- `src/core` は `src/ui` と `src/mock` を import しない
- `src/mock` が import するのは `src/types` と自分だけ
- 型（`src/types/app.ts`）、依存パッケージ、設定ファイルの変更は Claude Code だけが行う。必要なら自分では直さず、完了報告に「変更依頼：何を・なぜ」を書く

## 並列作業の進め方

同じフォルダで同時に作業しない。エージェントごとに worktree とブランチを分ける（ハーネス一式が `main` にコミット済みであること）。

```sh
git worktree add ../mitehikaku-camera-claude      -b agent/claude
git worktree add ../mitehikaku-camera-antigravity -b agent/antigravity
git worktree add ../mitehikaku-camera-codex       -b agent/codex
```

各 worktree で最初に `npm ci`。`main` へのマージは Claude Code が Phase 2 で行う。

### 相手の実装がまだないとき

- **Antigravity**：`src/ui/dev/` に仮の `AppServices`（偽ストア・偽カメラ・簡易座標計算）と `index.html` を置き、`http://localhost:5173/src/ui/dev/` で作る。本番ビルドには含めない
- **Codex**：`src/mock/dev/` に確認用の `index.html` を置く。`src/core` に依存するテストは Phase 2 で書き、Phase 1 では SPEC 5.3 の値を `tests/fixtures/` にデータとして用意する
- **Claude Code**：UI なしで進め、純関数は Codex のテスト値で確かめる

## 守ること

- 実行時の依存ライブラリを追加しない。React などのフレームワークを使わない
- 画像や個人情報を外部に送る処理、外部 CDN・解析タグを入れない
- 有料サービスを使わない
- APIキーや認証情報をコードに書かない（`.env` に分ける。`.env` は Git に入れない）
- このリポジトリは公開する可能性がある。氏名・連絡先・実在の人物の写真をコミットしない
- 次は実行前に必ずユーザーに確認する：ファイルの削除・上書き（自分の担当内の通常の編集は除く）、`git push`、公開・デプロイ、外部への送信、購入・課金
- 報告は日本語で、結論から短く。確かめていないことは「未確認」と書く

## iOS の必須事項（詳細は SPEC 4・5章）

1. `video` は `autoplay muted playsinline`
2. カメラを開き直すときは、全トラック停止 → **新しい `video` 要素**
3. プレビューと書き出しは同じ `coverCrop`。`object-fit: cover` に任せない
4. 保存ボタンでは `await` を挟まず `share` を呼ぶ
5. 保存データは正像。反転は表示と書き出し時にだけ行う

## 完了条件（Definition of Done）

作業を終える前に、自分のコマンドを実行して成功させる。失敗したまま完了と報告しない。

| エージェント | コマンド | 追加の条件 |
|---|---|---|
| Claude Code | `npm run verify:claude` | 公開する型と export が SPEC 6章・9章どおり |
| Antigravity | `npm run verify:antigravity` | 開発ページで 390×844 と 375×667 を確認。操作がセーフエリアと撮影枠に重ならない。白背景で文字が読める。「透明度を下げる」が効く |
| Codex | `npm run verify:codex` | SPEC 7章のモック要件を満たす。テストは Node で通る |

`verify:*` の中身は、型チェック＋ビルド（`npm run check`）、テスト（`npm test`）、ハーネス検査。

完了報告の形式：

1. 結論（完了／未完了）
2. 変更ファイル
3. `verify` の結果（失敗したら出力をそのまま）
4. 未確認のこと・変更依頼
