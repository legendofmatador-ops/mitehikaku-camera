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

  const icon = document.createElement('img');
  icon.className = 'splash-icon';
  icon.src = './icons/icon-192.png';
  icon.alt = '';
  icon.width = 88;
  icon.height = 88;
  icon.decoding = 'async';
  mark.appendChild(icon);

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
