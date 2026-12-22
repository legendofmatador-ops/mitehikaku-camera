const SVG_NS = 'http://www.w3.org/2000/svg';

function createSplashBrandMark(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 64 64');
  svg.setAttribute('width', '46');
  svg.setAttribute('height', '46');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');

  // 左右分割の3:4比較フレームを象徴するシンプルなマーク
  const frame = document.createElementNS(SVG_NS, 'rect');
  frame.setAttribute('x', '8');
  frame.setAttribute('y', '10');
  frame.setAttribute('width', '48');
  frame.setAttribute('height', '44');
  frame.setAttribute('rx', '9');
  frame.setAttribute('stroke', '#ffffff');
  frame.setAttribute('stroke-width', '3');

  const divider = document.createElementNS(SVG_NS, 'line');
  divider.setAttribute('x1', '32');
  divider.setAttribute('y1', '10');
  divider.setAttribute('x2', '32');
  divider.setAttribute('y2', '54');
  divider.setAttribute('stroke', '#ffd60a');
  divider.setAttribute('stroke-width', '3');

  const leftCircle = document.createElementNS(SVG_NS, 'circle');
  leftCircle.setAttribute('cx', '20');
  leftCircle.setAttribute('cy', '32');
  leftCircle.setAttribute('r', '5.5');
  leftCircle.setAttribute('stroke', 'rgba(255,255,255,0.75)');
  leftCircle.setAttribute('stroke-width', '2.5');

  const rightCircle = document.createElementNS(SVG_NS, 'circle');
  rightCircle.setAttribute('cx', '44');
  rightCircle.setAttribute('cy', '32');
  rightCircle.setAttribute('r', '5.5');
  rightCircle.setAttribute('fill', '#ffd60a');

  svg.append(frame, divider, leftCircle, rightCircle);
  return svg;
}

/**
 * SPEC 8章：起動直後にフル名称とサブキャッチを重ねて表示し、約1.5秒かタップで消す。
 * 裏でのカメラ起動は待たせない。
 */
export function mountSplash(container: HTMLElement): () => void {
  const overlay = document.createElement('div');
  overlay.className = 'splash-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-label', 'ミテヒカク・カメラ 起動画面');
  overlay.tabIndex = 0;

  const mark = document.createElement('div');
  mark.className = 'splash-mark';
  mark.appendChild(createSplashBrandMark());

  const title = document.createElement('h1');
  title.className = 'splash-title';
  title.textContent = 'ミテヒカク・カメラ';

  const tagline = document.createElement('p');
  tagline.className = 'splash-tagline';
  tagline.textContent = '見て、重ねて、比べる。顔・全身ビフォーアフター比較カメラ';

  const skip = document.createElement('span');
  skip.className = 'splash-skip';
  skip.textContent = 'タップで閉じる';

  overlay.append(mark, title, tagline, skip);
  container.appendChild(overlay);

  let closed = false;
  let fadeTimer: number | null = null;

  const close = (): void => {
    if (closed) return;
    closed = true;
    window.clearTimeout(autoTimer);
    overlay.dataset.closing = 'true';
    fadeTimer = window.setTimeout(() => {
      overlay.remove();
    }, 280);
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Enter' || event.key === ' ' || event.key === 'Escape') {
      event.preventDefault();
      close();
    }
  };

  overlay.addEventListener('click', close);
  overlay.addEventListener('keydown', onKeyDown);

  const autoTimer = window.setTimeout(close, 1500);

  return () => {
    closed = true;
    window.clearTimeout(autoTimer);
    if (fadeTimer !== null) {
      window.clearTimeout(fadeTimer);
    }
    overlay.removeEventListener('click', close);
    overlay.removeEventListener('keydown', onKeyDown);
    overlay.remove();
  };
}
