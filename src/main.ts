// 組み立て役（composition root）。core / ui / mock を結線する（SPEC.md「7. モックモード」）。
import { browserCameraProvider, createCameraController } from './core/camera';
import { composeService } from './core/compose';
import { geometry } from './core/geometry';
import { ASPECT } from './core/image';
import { photoService } from './core/photos';
import { loadPreferences, savePreferences } from './core/preferences';
import { saveService } from './core/save';
import { sessionRepository } from './core/storage';
import { createStore } from './core/store';
import type { AppStore, MockModule, Session } from './types/app';
import { mountUi } from './ui';

/** 保存の読み込みが返らないときに、起動を止めないための上限 */
const RESTORE_TIMEOUT_MS = 2000;

/** 保存の失敗など、画面側に伝える手段がないものを上部に出す。タップで消える */
function showNotice(message: string): void {
  const notice = document.createElement('button');
  notice.type = 'button';
  notice.setAttribute('role', 'alert');
  notice.textContent = message;
  notice.style.cssText =
    'position:fixed;z-index:400;left:16px;right:16px;top:calc(env(safe-area-inset-top,0px) + 64px);' +
    'padding:12px 16px;border:0;border-radius:16px;background:#1c1c1e;color:#fff;font:14px/1.5 sans-serif';
  notice.addEventListener('click', () => notice.remove());
  document.querySelector('[data-notice]')?.remove();
  notice.dataset.notice = '';
  document.body.append(notice);
}

/** 直近のセッションを戻してから、以後の変化を保存する。順番を逆にすると保存が消える */
async function restoreAndPersist(store: AppStore): Promise<void> {
  const saved = await Promise.race([
    sessionRepository.load(),
    new Promise<never>((_, reject) => {
      setTimeout(reject, RESTORE_TIMEOUT_MS, new Error('読み込みが時間切れです'));
    }),
  ]).catch((error: unknown) => {
    console.warn('前回の写真を読み込めませんでした', error);
    showNotice('前回の写真を読み込めませんでした。');
    return null;
  });

  let latest: Session = store.getState().session;
  if (saved) {
    store.dispatch({ type: 'session/restored', session: saved });
    latest = store.getState().session;
  }

  // 1回だけやり直し、それでも失敗したら知らせる。新しい状態が来ていたら古い方は書かない
  const persist = async (session: Session): Promise<void> => {
    for (let attempt = 1; session === latest; attempt += 1) {
      try {
        await sessionRepository.save(session);
        return;
      } catch (error) {
        console.warn('写真を端末内に保存できませんでした', error);
        if (attempt < 2) continue;
        if (session === latest) {
          showNotice('写真を端末内に自動保存できませんでした。アプリを閉じる前に比較画像を保存してください。');
        }
        return;
      }
    }
  };

  store.subscribe(({ session }) => {
    if (session === latest) return;
    latest = session;
    void persist(session);
  });
}

async function start(): Promise<void> {
  const root = document.querySelector<HTMLElement>('#app');
  if (!root) throw new Error('#app がありません');

  const mock: MockModule | null =
    new URLSearchParams(location.search).get('mock') === '1' ? await import('./mock') : null;
  const store = createStore();

  // モックモードでは何も保存・復元しない
  if (!mock) {
    const { settings, exportOptions } = loadPreferences();
    store.dispatch({ type: 'settings/changed', patch: settings });
    store.dispatch({ type: 'export/changed', patch: exportOptions });
    await restoreAndPersist(store);
    store.subscribe(savePreferences);
  }

  mountUi(root, {
    aspect: ASPECT,
    store,
    camera: createCameraController(
      mock ? mock.createMockCameraProvider() : browserCameraProvider,
    ),
    geometry,
    photos: photoService,
    composer: composeService,
    saver: saveService,
  });

  if (mock) {
    const photo = await photoService.fromFile(await mock.createSampleBefore(), 'sample');
    store.dispatch({ type: 'before/acquired', photo });
  }
}

start().catch((error: unknown) => {
  console.error(error);
  document.body.append('アプリを起動できませんでした。再読み込みしてください。');
});
