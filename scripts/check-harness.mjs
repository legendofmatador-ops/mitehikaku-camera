// 並列開発のルール違反を機械的に検出する。
//   node scripts/check-harness.mjs <claude|antigravity|codex>
// 1) 担当外ファイルを変更していないか  2) import の境界  3) SPEC.md と型定義の一致
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';

const OWNERSHIP = {
  claude: [
    'src/core/', 'src/types/', 'src/main.ts', 'public/', 'scripts/',
    'package.json', 'package-lock.json', 'tsconfig.json', 'vite.config.ts', '.gitignore',
    'README.md', 'SPEC.md', 'DESIGN_IOS27.md', 'AGENTS.md', 'CLAUDE.md', 'TASKS.md',
  ],
  antigravity: ['src/ui/', 'src/styles/', 'index.html'],
  codex: ['src/mock/', 'tests/', '.github/workflows/'],
};

// そのディレクトリから import してはいけない場所
const FORBIDDEN_IMPORTS = {
  'src/types/': ['src/core/', 'src/ui/', 'src/mock/', 'src/styles/'],
  'src/core/': ['src/ui/', 'src/mock/', 'src/styles/'],
  'src/ui/': ['src/core/', 'src/mock/'],
  'src/mock/': ['src/core/', 'src/ui/', 'src/styles/'],
};

const agent = process.argv[2];
if (!(agent in OWNERSHIP)) {
  console.error('使い方: node scripts/check-harness.mjs <claude|antigravity|codex>');
  process.exit(2);
}

const git = (...args) =>
  execFileSync('git', ['-c', 'core.quotepath=false', ...args], { encoding: 'utf8' });
const list = (out) => out.split('\0').filter(Boolean);
const problems = [];

// 1) 所有権: main との分岐点からの差分（未コミット含む）＋未追跡ファイル
const base = git('merge-base', 'main', 'HEAD').trim();
const changed = new Set([
  ...list(git('diff', '--name-only', '--no-renames', '-z', base)),
  ...list(git('ls-files', '--others', '--exclude-standard', '-z')),
]);
for (const file of changed) {
  const owned = OWNERSHIP[agent].some((p) => (p.endsWith('/') ? file.startsWith(p) : file === p));
  if (!owned) problems.push(`担当外の変更: ${file}`);
}

// 2) import 境界
const walk = (dir) =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
      )
    : [];
const IMPORT_RE = /(?:\bfrom\s*|\bimport\s*\(?\s*)['"](\.[^'"]+)['"]/g;
for (const file of walk('src').filter((f) => f.endsWith('.ts'))) {
  const rule = Object.entries(FORBIDDEN_IMPORTS).find(([dir]) => file.startsWith(dir));
  if (!rule) continue;
  for (const [, spec] of readFileSync(file, 'utf8').matchAll(IMPORT_RE)) {
    const target = `${posix.join(dirname(file), spec)}/`;
    if (rule[1].some((p) => target.startsWith(p))) {
      problems.push(`禁止された import: ${file} → ${spec}`);
    }
  }
}

// 3) SPEC.md に載せた型定義が実ファイルと一致するか
const spec = readFileSync('SPEC.md', 'utf8');
const block = spec.match(/<!-- types:start -->\n```ts\n([\s\S]*?)```\n<!-- types:end -->/);
if (!block || block[1].trim() !== readFileSync('src/types/app.ts', 'utf8').trim()) {
  problems.push('SPEC.md の型定義が src/types/app.ts と一致しません');
}

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`harness OK (${agent}, 変更 ${changed.size} ファイル)`);
