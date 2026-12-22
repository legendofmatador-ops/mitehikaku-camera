import type { CameraProvider } from '../types/app';
import { pose } from './pose';

function surface(width: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = 1920;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('描画領域を作れません');
  return ctx;
}

function draw(ctx: CanvasRenderingContext2D, ms: number, sample = false) {
  const { width: w, height: h } = ctx.canvas;
  const { centerX, handX, handY } = pose(w, ms, sample);
  ctx.fillStyle = '#dbece9';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#195565';
  for (let i = 1; i < 10; i++) {
    const length = i === 5 ? 55 : 28;
    for (const x of [0, w - length]) ctx.fillRect(x, h*i/10 - 3, length, 6);
    for (const y of [0, h - length]) ctx.fillRect(w*i/10 - 3, y, 6, length);
  }
  for (const x of [0, w - 72]) {
    for (const y of [0, h - 72]) {
      ctx.fillStyle = x ? '#1264be' : '#c84225';
      ctx.fillRect(x, y, 72, 72);
    }
  }
  ctx.fillStyle = '#132e40';
  ctx.textAlign = 'center';
  ctx.font = 'bold 72px sans-serif';
  ctx.fillText('L', 100, 450);
  ctx.fillText('R', w - 100, 450);
  ctx.fillText(sample ? 'BEFORE' : w === 1080 ? 'FRONT' : 'REAR', w/2, 335);

  ctx.save();
  ctx.translate(centerX, 0);
  ctx.beginPath();
  ctx.ellipse(0, 493, 94, 119, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = ctx.fillStyle;
  ctx.lineCap = 'round';
  function limb(x: number, y: number, endX: number, endY: number, thickness: number) {
    ctx.lineWidth = thickness;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(endX, endY);
    ctx.stroke();
  }
  limb(0, 570, 0, 700, 95);
  limb(0, 740, 0, 995, 270);
  for (const side of [-1, 1]) {
    limb(0, 680, side * 142, 688, 113);
    limb(side * 142, 688, side * handX, handY, 84);
    limb(side * 67, 1040, side * 105, 1545, 118);
    limb(side * 105, 1560, side * 155, 1560, 86);
  }
  ctx.restore();
}

export function createMockCameraProvider(): CameraProvider {
  return {
    async open(facing) {
      if (new URLSearchParams(location.search).get('mockError') === 'denied') {
        throw new DOMException('モックカメラの使用拒否', 'NotAllowedError');
      }
      const ctx = surface(facing === 'user' ? 1080 : 1440);
      const stream = ctx.canvas.captureStream(30);
      const start = performance.now();
      function tick() {
        if (stream.getTracks().every(track => track.readyState === 'ended')) {
          ctx.canvas.width = ctx.canvas.height = 0;
          return;
        }
        draw(ctx, performance.now() - start);
        requestAnimationFrame(tick);
      }
      tick();
      return stream;
    },
  };
}

export async function createSampleBefore(): Promise<Blob> {
  const ctx = surface(1440);
  try {
    draw(ctx, 0, true);
    return await new Promise<Blob>((resolve, reject) => {
      ctx.canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('JPEG生成失敗')),
        'image/jpeg', 0.92);
    });
  } finally {
    ctx.canvas.width = ctx.canvas.height = 0;
  }
}
