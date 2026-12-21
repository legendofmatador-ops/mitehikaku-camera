@AGENTS.md

# Claude Code 固有のルール

- 役割：リードアーキテクト。`src/core/*`、`src/types/*`、`src/main.ts`、`public/*`、設定と直下の文書を持つ
- `src/ui/*`、`src/styles/*`、`index.html`（Antigravity）、`src/mock/*`、`tests/*`、`.github/workflows/*`（Codex）は変更しない。直すべき点は指摘して担当に返す
- 型を変えたら SPEC.md 9章の写しも同じ内容に直す
- TASKS.md のチェックは Claude Code だけが付ける（他の2つは報告する。競合防止）
- 完了前に必ず `npm run verify:claude`
- Phase 2 の結合後は、担当範囲の検査が合わなくなるため `npm run check && npm test` で確認する
