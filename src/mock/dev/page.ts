import { createMockCameraProvider, createSampleBefore } from '../index';
import type { Facing } from '../../types/app';

const provider = createMockCameraProvider();
const preview = document.querySelector('div')!;
const status = document.querySelector('p')!;
let stream: MediaStream | undefined;
let generation = 0;

function stop() {
  generation++;
  stream?.getTracks().forEach(track => track.stop());
  stream = undefined;
  preview.replaceChildren();
  status.textContent = '停止中';
}

async function open(facing: Facing) {
  stop();
  const id = generation;
  try {
    const next = await provider.open(facing);
    if (id !== generation) return next.getTracks().forEach(track => track.stop());
    stream = next;
    const video = document.createElement('video');
    for (const attr of ['autoplay', 'muted', 'playsinline']) video.setAttribute(attr, '');
    video.autoplay = video.muted = video.playsInline = true;
    video.style.transform = facing === 'user' ? 'scaleX(-1)' : '';
    preview.append(video);
    video.srcObject = stream;
    await video.play();
    if (id === generation) status.textContent = video.videoWidth + ' × ' + video.videoHeight;
  } catch (error) {
    if (id === generation) {
      stop();
      status.textContent = String(error);
    }
  }
}

document.querySelector('#rear')!.addEventListener('click', () => open('environment'));
document.querySelector('#front')!.addEventListener('click', () => open('user'));
document.querySelector('#stop')!.addEventListener('click', stop);
window.addEventListener('pagehide', stop);
const img = document.querySelector('img')!;
createSampleBefore().then(blob => {
  const url = URL.createObjectURL(blob);
  img.onload = img.onerror = () => URL.revokeObjectURL(url);
  img.src = url;
}).catch(error => { img.alt = String(error); });
void open('environment');
