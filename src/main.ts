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

/** 直近のセッションを戻してから、以後の変化を保存する。順番を逆にすると保存が消える */
async function restoreAndPersist(store: AppStore): Promise<void> {
  const saved = await Promise.race([
    sessionRepository.load(),
    new Promise<null>((resolve) => setTimeout(resolve, RESTORE_TIMEOUT_MS, null)),
  ]).catch((error: unknown) => {
    console.warn('前回の写真を読み込めませんでした', error);
    return null;
  });

  let persisted: Session = store.getState().session;
  if (saved) {
    store.dispatch({ type: 'session/restored', session: saved });
    persisted = store.getState().session;
  }

  store.subscribe(({ session }) => {
    if (session === persisted) return;
    persisted = session;
    sessionRepository.save(session).catch((error: unknown) => {
      console.warn('写真を端末内に保存できませんでした', error);
    });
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
