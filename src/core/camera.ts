// カメラの開閉（SPEC.md「4.1 カメラ」）。
// visibilitychange・トラックの ended・video の resize・play() の拒否は、画面を持つ側（UI）が扱う。
import type {
  CameraController,
  CameraErrorKind,
  CameraProvider,
  CameraResult,
  Facing,
} from '../types/app';

const INSECURE_ERROR = 'InsecureContextError';

export const browserCameraProvider: CameraProvider = {
  async open(facing) {
    // 安全でない接続（LAN の http など）では mediaDevices 自体がない
    const devices = navigator.mediaDevices as MediaDevices | undefined;
    if (!devices?.getUserMedia) {
      throw new DOMException('カメラを使うには HTTPS が必要です', INSECURE_ERROR);
    }
    return devices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: facing },
        width: { ideal: 1920 },
        height: { ideal: 1440 },
      },
    });
  },
};

function errorKind(error: unknown): CameraErrorKind {
  // OverconstrainedError は DOMException でないことがあるので name だけを見る
  switch ((error as { name?: unknown } | null)?.name) {
    case 'NotAllowedError':
      return 'denied';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'not-found';
    case 'NotReadableError':
      return 'busy';
    case INSECURE_ERROR:
      return 'insecure';
    default:
      return 'unknown';
  }
}

function stopTracks(stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop();
}

/** ideal 指定は別のカメラが選ばれることがある。端末が向きを返せば、そちらに合わせる */
function actualFacing(stream: MediaStream, requested: Facing): Facing {
  const actual = stream.getVideoTracks?.()[0]?.getSettings?.().facingMode;
  return actual === 'user' || actual === 'environment' ? actual : requested;
}

function createVideo(stream: MediaStream): HTMLVideoElement {
  const video = document.createElement('video');
  // iOS のため、属性とプロパティの両方を srcObject より先に設定する
  video.setAttribute('autoplay', '');
  video.setAttribute('muted', '');
  video.setAttribute('playsinline', '');
  video.autoplay = true;
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  return video;
}

export function createCameraController(provider: CameraProvider): CameraController {
  let generation = 0;
  let current: { stream: MediaStream; video: HTMLVideoElement } | null = null;

  const release = () => {
    if (!current) return;
    stopTracks(current.stream);
    current.video.srcObject = null;
    current = null;
  };

  return {
    async open(facing): Promise<CameraResult> {
      const mine = ++generation;
      release();

      let stream: MediaStream;
      try {
        stream = await provider.open(facing);
      } catch (error) {
        return { ok: false, error: mine === generation ? errorKind(error) : 'superseded' };
      }
      if (mine !== generation) {
        stopTracks(stream);
        return { ok: false, error: 'superseded' };
      }

      const video = createVideo(stream);
      current = { stream, video };
      return {
        ok: true,
        session: { video, facing: actualFacing(stream, facing), play: () => video.play() },
      };
    },

    close() {
      generation += 1;
      release();
    },
  };
}
