import type { Session } from '../../types/app';
import { mountUi } from '../index';
import {
  createFakeSamplePhoto,
  createFakeServices,
  type DevFakeOptions,
} from './fakeServices';

const params = new URLSearchParams(window.location.search);

// セーフエリア疑似注入（PC ブラウザで iPhone のセーフエリア確認用）
// ?safe=iphone15 -> top: 59px, bottom: 34px
// ?safe=se       -> top: 20px, bottom: 0px
const safePreset = params.get('safe');
if (safePreset === 'iphone15') {
  document.documentElement.style.setProperty('--safe-top', '59px');
  document.documentElement.style.setProperty('--safe-bottom', '34px');
} else if (safePreset === 'se') {
  document.documentElement.style.setProperty('--safe-top', '20px');
  document.documentElement.style.setProperty('--safe-bottom', '0px');
}

const bgParam = params.get('bg') === 'white' ? 'white' : 'normal';
const errParam = params.get('error');
const cameraError =
  errParam === 'denied' ||
  errParam === 'not-found' ||
  errParam === 'busy' ||
  errParam === 'insecure'
    ? errParam
    : null;

const screenParam = params.get('screen');
const initialScreen: Session['screen'] | null =
  screenParam === 'before-capture' ||
  screenParam === 'before-review' ||
  screenParam === 'after-capture' ||
  screenParam === 'compare'
    ? screenParam
    : null;

const cameraOpenLog: string[] = [];
(
  window as unknown as {
    __devCameraOpenLog?: string[];
  }
).__devCameraOpenLog = cameraOpenLog;

const options: DevFakeOptions = {
  background: bgParam,
  cameraError,
  initialScreen,
  onCameraOpen: (facing) => {
    cameraOpenLog.push(facing);
  },
};

const services = createFakeServices(options);

if (params.get('reduce') === '1') {
  services.store.dispatch({
    type: 'settings/changed',
    patch: { reduceTransparency: true },
  });
}

const appRoot = document.getElementById('app');
if (!appRoot) {
  throw new Error('#app element not found');
}

mountUi(appRoot, services);

// 検証用：?screen=before-review / after-capture / compare で任意画面を即座に開く
if (initialScreen && initialScreen !== 'before-capture') {
  void (async () => {
    const before = await createFakeSamplePhoto('BEFORE', bgParam);
    if (initialScreen === 'before-review') {
      services.store.dispatch({
        type: 'session/restored',
        session: { screen: 'before-review', before },
      });
    } else if (initialScreen === 'after-capture') {
      services.store.dispatch({
        type: 'session/restored',
        session: { screen: 'after-capture', before },
      });
    } else if (initialScreen === 'compare') {
      const after = await createFakeSamplePhoto('AFTER', bgParam);
      services.store.dispatch({
        type: 'session/restored',
        session: { screen: 'compare', before, after },
      });
    }
  })();
}
