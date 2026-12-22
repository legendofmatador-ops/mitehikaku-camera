// scripts/icon.svg を public/icons/ の PNG に書き出す（macOS 標準の sips を使う）。
//   node scripts/make-icons.mjs
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('./icon.svg', import.meta.url));
const directory = new URL('../public/icons/', import.meta.url);
mkdirSync(directory, { recursive: true });

for (const [name, size] of [['apple-touch-icon.png', 180], ['icon-192.png', 192], ['icon-512.png', 512]]) {
  const out = fileURLToPath(new URL(name, directory));
  execFileSync('sips', ['-s', 'format', 'png', '-z', `${size}`, `${size}`, source, '--out', out], {
    stdio: 'ignore',
  });
}
