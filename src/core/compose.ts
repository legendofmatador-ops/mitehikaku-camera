// Before（左）と After（右）の比較画像（SPEC.md「3.3」「5.4」「5.5」）。
import type { ComposeService, ExportOptions, Photo, Rect } from '../types/app';
import { geometry } from './geometry';
import { ASPECT, MAX_LONG_EDGE, drawToJpeg, withImage } from './image';

const FRAME_COLOR = '#fff';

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

/** 上の中央に、半透明の帯で大きく「Before / After」。撮影日はその下に小さく添える */
function drawLabel(
  context: CanvasRenderingContext2D,
  panel: Rect,
  name: string,
  takenOn: string | null,
  options: ExportOptions,
): void {
  const title = options.showLabels ? name : '';
  const date = options.showDate && takenOn ? takenOn.replaceAll('-', '.') : '';
  if (!title && !date) return;

  const width = Math.round(panel.width * 0.76);
  const height = Math.round(panel.width * 0.23);
  const x = panel.x + Math.round((panel.width - width) / 2);
  const y = panel.y + Math.round(panel.width * 0.03);
  context.fillStyle = 'rgb(0 0 0 / 0.4)';
  context.fillRect(x, y, width, height);

  const center = x + width / 2;
  const both = Boolean(title && date);
  context.fillStyle = '#fff';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  if (title) {
    context.font = `500 ${Math.round(panel.width * 0.09)}px -apple-system, sans-serif`;
    context.fillText(title, center, y + height * (both ? 0.39 : 0.5));
  }
  if (date) {
    context.font = `500 ${Math.round(panel.width * 0.045)}px -apple-system, sans-serif`;
    context.fillText(date, center, y + height * (both ? 0.78 : 0.5));
  }
}

/** 正方形のマスを描く。columns は横のマス数 */
function drawGrid(context: CanvasRenderingContext2D, panel: Rect, columns: number): void {
  if (!columns) return;
  const line = Math.max(1, Math.round(panel.width / 390));
  const cell = panel.width / columns;
  const rows = Math.round(panel.height / cell);
  context.save();
  // 白い背景でも線が消えないように影をつける
  context.shadowColor = 'rgb(0 0 0 / 0.35)';
  context.shadowBlur = line;
  context.fillStyle = 'rgb(255 255 255 / 0.6)';
  for (let i = 1; i < columns; i += 1) {
    context.fillRect(panel.x + Math.round(cell * i - line / 2), panel.y, line, panel.height);
  }
  for (let j = 1; j < rows; j += 1) {
    context.fillRect(panel.x, panel.y + Math.round(cell * j - line / 2), panel.width, line);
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
  // 出力の大きさは拡大前の範囲で決める。写真を拡大しても比較画像が小さくならない
  const fullCropOf = (photo: Photo) =>
    cropOf({ ...photo, framing: { ...photo.framing, scale: 1 } });
  const panel = geometry.panelSize(
    fullCropOf(before),
    fullCropOf(after),
    ASPECT,
    MAX_LONG_EDGE,
  );
  const layout = geometry.compositeLayout(panel, options.showDivider);
  // 反転はパネルごとに flipX XOR mirrorOutput。ラベルは反転しない
  const flipOf = (photo: Photo) => photo.framing.flipX !== options.mirrorOutput;

  const blob = await withImage(before.blob, (beforeImage) =>
    withImage(after.blob, (afterImage) =>
      drawToJpeg(layout.canvas, (context) => {
        // 白枠は下地を白く塗って、その上に2枚を置く
        if (layout.divider) {
          context.fillStyle = FRAME_COLOR;
          context.fillRect(0, 0, layout.canvas.width, layout.canvas.height);
        }
        drawPanel(context, beforeImage, beforeCrop, layout.before, flipOf(before));
        drawPanel(context, afterImage, afterCrop, layout.after, flipOf(after));
        drawGrid(context, layout.before, options.gridLines);
        drawGrid(context, layout.after, options.gridLines);
        drawLabel(context, layout.before, 'Before', before.takenOn, options);
        drawLabel(context, layout.after, 'After', after.takenOn, options);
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
