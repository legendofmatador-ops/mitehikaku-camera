// Before（左）と After（右）の比較画像（SPEC.md「3.3」「5.4」「5.5」）。
import type { ComposeService, ExportOptions, Photo, Rect } from '../types/app';
import { geometry } from './geometry';
import { ASPECT, MAX_LONG_EDGE, drawToJpeg, withImage } from './image';

const DIVIDER_COLOR = '#fff';

function drawPanel(
  context: CanvasRenderingContext2D,
  image: HTMLImageElement,
  crop: Rect,
  panel: Rect,
  flip: boolean,
): void {
  context.save();
  context.translate(flip ? panel.x + panel.width : panel.x, panel.y);
  if (flip) context.scale(-1, 1);
  context.drawImage(
    image,
    crop.x,
    crop.y,
    crop.width,
    crop.height,
    0,
    0,
    panel.width,
    panel.height,
  );
  context.restore();
}

function labelText(name: string, takenOn: string | null, options: ExportOptions): string {
  const date = options.showDate && takenOn ? takenOn.replaceAll('-', '.') : '';
  return [options.showLabels ? name : '', date].filter(Boolean).join('  ');
}

/** パネルの左下に、角丸の背景つきで描く */
function drawLabel(context: CanvasRenderingContext2D, panel: Rect, text: string): void {
  if (!text) return;
  const margin = Math.round(panel.width * 0.03);
  const fontSize = Math.round(panel.width * 0.045);
  const padX = Math.round(fontSize * 0.5);
  const padY = Math.round(fontSize * 0.35);

  context.font = `bold ${fontSize}px -apple-system, sans-serif`;
  const width = Math.ceil(context.measureText(text).width) + padX * 2;
  const height = fontSize + padY * 2;
  const x = panel.x + margin;
  const y = panel.y + panel.height - margin - height;

  context.fillStyle = 'rgb(0 0 0 / 0.6)';
  context.beginPath();
  context.roundRect(x, y, width, height, padY);
  context.fill();

  context.fillStyle = '#fff';
  context.textBaseline = 'middle';
  context.fillText(text, x + padX, y + height / 2);
}

/** 撮影画面のガイドと同じ見え方で、n×n の線を描く */
function drawGrid(context: CanvasRenderingContext2D, panel: Rect, divisions: number): void {
  if (!divisions) return;
  const base = Math.max(1, Math.round(panel.width / 390));
  context.save();
  // 白い背景でも線が消えないように影をつける
  context.shadowColor = 'rgb(0 0 0 / 0.5)';
  context.shadowBlur = base;
  for (let i = 1; i < divisions; i += 1) {
    const isThird = (i * 3) % divisions === 0;
    const line = isThird ? Math.round(base * 1.5) : base;
    context.fillStyle = `rgb(255 255 255 / ${isThird ? 0.8 : 0.45})`;
    const x = panel.x + Math.round((panel.width * i) / divisions - line / 2);
    const y = panel.y + Math.round((panel.height * i) / divisions - line / 2);
    context.fillRect(x, panel.y, line, panel.height);
    context.fillRect(panel.x, y, panel.width, line);
  }
  context.restore();
}

/** beforeafter_YYYYMMDD-HHmmss.jpg（ローカル時刻） */
function fileName(now: Date): string {
  const two = (value: number) => String(value).padStart(2, '0');
  const date = `${now.getFullYear()}${two(now.getMonth() + 1)}${two(now.getDate())}`;
  const time = `${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}`;
  return `beforeafter_${date}-${time}.jpg`;
}

async function render(before: Photo, after: Photo, options: ExportOptions): Promise<File> {
  // プレビューと同じ coverCrop で切り抜く
  const cropOf = (photo: Photo) =>
    geometry.coverCrop(
      { width: photo.width, height: photo.height },
      ASPECT,
      photo.framing,
    );
  const beforeCrop = cropOf(before);
  const afterCrop = cropOf(after);
  const panel = geometry.panelSize(beforeCrop, afterCrop, ASPECT, MAX_LONG_EDGE);
  const layout = geometry.compositeLayout(panel, options.showDivider);
  // 反転はパネルごとに flipX XOR mirrorOutput。ラベルは反転しない
  const flipOf = (photo: Photo) => photo.framing.flipX !== options.mirrorOutput;

  const blob = await withImage(before.blob, (beforeImage) =>
    withImage(after.blob, (afterImage) =>
      drawToJpeg(layout.canvas, (context) => {
        drawPanel(context, beforeImage, beforeCrop, layout.before, flipOf(before));
        drawPanel(context, afterImage, afterCrop, layout.after, flipOf(after));
        if (layout.divider) {
          const { x, y, width, height } = layout.divider;
          context.fillStyle = DIVIDER_COLOR;
          context.fillRect(x, y, width, height);
        }
        drawGrid(context, layout.before, options.gridLines);
        drawGrid(context, layout.after, options.gridLines);
        drawLabel(context, layout.before, labelText('Before', before.takenOn, options));
        drawLabel(context, layout.after, labelText('After', after.takenOn, options));
      }),
    ),
  );
  return new File([blob], fileName(new Date()), { type: 'image/jpeg' });
}

// 大きい canvas が同時に複数できると iOS のメモリが足りなくなるので、順番に作る
let queue: Promise<unknown> = Promise.resolve();

export const composeService: ComposeService = {
  compose(before, after, options) {
    const result = queue.then(() => render(before, after, options));
    queue = result.catch(() => undefined);
    return result;
  },
};
