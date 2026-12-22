// photos と compose が共有する、画像の読み込みと JPEG 書き出し（SPEC.md「4.2」）。
import type { AspectRatio, Size } from '../types/app';

export const ASPECT: AspectRatio = { w: 3, h: 4 };
export const MAX_LONG_EDGE = 2048;
const JPEG_QUALITY = 0.92;

/**
 * blob を img にして use に渡す。デコードできなければ reject。
 * EXIF の向きはブラウザが適用するので、ここでは回転しない。
 */
export async function withImage<T>(
  blob: Blob,
  use: (image: HTMLImageElement) => Promise<T>,
): Promise<T> {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return await use(image);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** draw は呼び出し直後に同期で実行する（シャッターの瞬間の映像を写すため） */
export async function drawToJpeg(
  size: Size,
  draw: (context: CanvasRenderingContext2D) => void,
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  try {
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('画像を処理できませんでした');
    context.imageSmoothingQuality = 'high';
    draw(context);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('画像を書き出せませんでした'))),
        'image/jpeg',
        JPEG_QUALITY,
      );
    });
  } finally {
    // iOS の canvas メモリを早く返す
    canvas.width = 0;
    canvas.height = 0;
  }
}
