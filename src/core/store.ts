// 画面の状態遷移（SPEC.md「2. 画面と状態遷移」）。表にない組み合わせは同じオブジェクトを返す。
import type { AppAction, AppState, AppStore, Reducer, Session } from '../types/app';

export const initialState: AppState = {
  session: { screen: 'before-capture' },
  settings: {
    guide: 'grid',
    gridDivisions: 3,
    overlayVisible: true,
    overlayOpacity: 0.5,
    facing: 'environment',
    reduceTransparency: false,
  },
  exportOptions: {
    showLabels: true,
    showDate: true,
    showDivider: true,
    gridLines: 6,
    mirrorOutput: false,
  },
};

type SessionAction = Exclude<AppAction, { type: 'settings/changed' | 'export/changed' }>;

function reduceSession(session: Session, action: SessionAction): Session {
  switch (action.type) {
    case 'before/acquired':
      return session.screen === 'before-capture' || session.screen === 'before-review'
        ? { screen: 'before-review', before: action.photo }
        : session;
    case 'before/framed':
      return session.screen === 'before-review' || session.screen === 'compare'
        ? { ...session, before: { ...session.before, framing: action.framing } }
        : session;
    case 'before/dated':
      return session.screen === 'before-review' || session.screen === 'compare'
        ? { ...session, before: { ...session.before, takenOn: action.takenOn } }
        : session;
    case 'after/framed':
      return session.screen === 'compare'
        ? { ...session, after: { ...session.after, framing: action.framing } }
        : session;
    case 'after/dated':
      return session.screen === 'compare'
        ? { ...session, after: { ...session.after, takenOn: action.takenOn } }
        : session;
    case 'before/confirmed':
      return session.screen === 'before-review'
        ? { screen: 'after-capture', before: session.before }
        : session;
    case 'before/discarded':
      return session.screen === 'before-review' || session.screen === 'after-capture'
        ? { screen: 'before-capture' }
        : session;
    case 'after/acquired':
      return session.screen === 'after-capture'
        ? { screen: 'compare', before: session.before, after: action.photo }
        : session;
    case 'after/discarded':
      return session.screen === 'compare'
        ? { screen: 'after-capture', before: session.before }
        : session;
    case 'session/reset':
      return { screen: 'before-capture' };
    case 'session/restored':
      return session.screen === 'before-capture' ? action.session : session;
  }
}

export const reducer: Reducer = (state, action) => {
  switch (action.type) {
    case 'settings/changed':
      return { ...state, settings: { ...state.settings, ...action.patch } };
    case 'export/changed':
      return { ...state, exportOptions: { ...state.exportOptions, ...action.patch } };
    default: {
      const session = reduceSession(state.session, action);
      return session === state.session ? state : { ...state, session };
    }
  }
};

export function createStore(): AppStore {
  let state = initialState;
  const listeners = new Set<(state: AppState) => void>();

  return {
    getState: () => state,
    dispatch(action) {
      const next = reducer(state, action);
      if (next === state) return;
      state = next;
      // 購読者の中で dispatch されても、後続には常に最新の state を渡す
      for (const listener of [...listeners]) listener(state);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
