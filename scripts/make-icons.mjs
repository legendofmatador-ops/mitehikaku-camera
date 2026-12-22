// アプリのアイコン（自作の図柄）を public/icons/ に書き出す。Node の標準機能だけを使う。
//   node scripts/make-icons.mjs
// 図柄：黒地に2枚の 3:4 パネル。左が Before（灰）、右が After（黄）の人物。
import { mkdirSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';

const BLACK = [0, 0, 0];
const PANEL = [28, 28, 30];
const BEFORE = [142, 142, 147];
const AFTER = [255, 214, 10];
const WHITE = [255, 255, 255];

// 座標は 512×512 の図面上
const inRoundRect = (x, y, left, top, width, height, radius) => {
  const dx = Math.max(left + radius - x, 0, x - (left + width - radius));
  const dy = Math.max(top + radius - y, 0, y - (top + height - radius));
  return x >= left && x <= left + width && y >= top && y <= top + height &&
    dx * dx + dy * dy <= radius * radius;
};

const inPerson = (x, y, center) => {
  const head = (x - center) ** 2 / 40 ** 2 + (y - 206) ** 2 / 48 ** 2 <= 1;
  const shoulders = y <= 374 && (x - center) ** 2 / 72 ** 2 + (y - 374) ** 2 / 106 ** 2 <= 1;
  return head || shoulders;
};

function colorAt(x, y) {
  if (inRoundRect(x, y, 253, 96, 6, 320, 3)) return WHITE;
  for (const [left, color] of [[60, BEFORE], [274, AFTER]]) {
    if (!inRoundRect(x, y, left, 112, 178, 288, 28)) continue;
    return inPerson(x, y, left + 89) ? color : PANEL;
  }
  return BLACK;
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

function png(size) {
  const samples = 4; // 1画素を 4×4 点で平均して縁を滑らかにする
  const rows = Buffer.alloc(size * (size * 3 + 1));
  for (let py = 0; py < size; py += 1) {
    for (let px = 0; px < size; px += 1) {
      const sum = [0, 0, 0];
      for (let sy = 0; sy < samples; sy += 1) {
        for (let sx = 0; sx < samples; sx += 1) {
          const color = colorAt(
            ((px + (sx + 0.5) / samples) * 512) / size,
            ((py + (sy + 0.5) / samples) * 512) / size,
          );
          for (let c = 0; c < 3; c += 1) sum[c] += color[c];
        }
      }
      const offset = py * (size * 3 + 1) + 1 + px * 3; // 各行の先頭はフィルター種別 0
      for (let c = 0; c < 3; c += 1) rows[offset + c] = Math.round(sum[c] / samples ** 2);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2, 0, 0, 0], 8); // 8bit RGB（iOS のアイコンは透過なし）
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const directory = new URL('../public/icons/', import.meta.url);
mkdirSync(directory, { recursive: true });
for (const [name, size] of [['apple-touch-icon.png', 180], ['icon-192.png', 192], ['icon-512.png', 512]]) {
  writeFileSync(new URL(name, directory), png(size));
}
