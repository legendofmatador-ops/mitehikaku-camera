// 写真の取り込み（SPEC.md「4.2」「5.2 の fromVideo」）。できる Photo は常に正像。
import type { Framing, Photo, PhotoService } from '../types/app';
import { geometry } from './geometry';
import { ASPECT, MAX_LONG_EDGE, drawToJpeg, withImage } from './image';

/** fromVideo の出力は 3k × 4k。k の上限 */
const MAX_VIDEO_UNIT = 512;

const defaultFraming = (): Framing => ({ scale: 1, offsetX: 0, offsetY: 0, flipX: false });

// randomUUID は安全でない接続（LAN の http）にはないので代わりを用意する
const newId = (): string =>
  crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

/** 端末ローカル日付 YYYY-MM-DD（toISOString は UTC になるので使わない） */
function localDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export const photoService: PhotoService = {
  fromFile(file, origin) {
    return withImage(file, async (image): Promise<Photo> => {
      const { naturalWidth, naturalHeight } = image;
      if (!naturalWidth || !naturalHeight) throw new Error('画像を読み込めませんでした');

      const longEdge = Math.max(naturalWidth, naturalHeight);
      // 掛けてから割る。先に比率を作ると長辺が 2047 になることがある
      const fit = (side: number) =>
        longEdge > MAX_LONG_EDGE
          ? Math.max(1, Math.floor((side * MAX_LONG_EDGE) / longEdge))
          : side;
      const size = { width: fit(naturalWidth), height: fit(naturalHeight) };

      const blob = await drawToJpeg(size, (context) => {
        context.drawImage(image, 0, 0, size.width, size.height);
      });
      return {
        id: newId(),
        blob,
        ...size,
        origin,
        facing: null,
        takenOn: null,
        framing: defaultFraming(),
      };
    });
  },

  async fromVideo(video, facing) {
    const source = { width: video.videoWidth, height: video.videoHeight };
    if (!source.width || !source.height) throw new Error('カメラの映像がまだ準備できていません');

    const crop = geometry.coverCrop(source, ASPECT, defaultFraming());
    const k = Math.min(crop.width / ASPECT.w, MAX_VIDEO_UNIT);
    const size = { width: ASPECT.w * k, height: ASPECT.h * k };
    const takenOn = localDate(new Date());

    const blob = await drawToJpeg(size, (context) => {
      context.drawImage(
        video,
        crop.x,
        crop.y,
        crop.width,
        crop.height,
        0,
        0,
        size.width,
        size.height,
      );
    });
    return {
      id: newId(),
      blob,
      ...size,
      origin: 'camera',
      facing,
      takenOn,
      framing: defaultFraming(),
    };
  },
};
