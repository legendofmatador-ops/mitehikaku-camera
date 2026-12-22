import { expect, test } from 'vitest';
import { initialState, reducer } from '../src/core/store';
import type { AppAction, Photo, Session } from '../src/types/app';
import { screens, transitions } from './fixtures/transitions';

const before: Photo = {
  id: 'before', blob: new Blob(), width: 750, height: 1000, origin: 'sample',
  facing: null, takenOn: null, framing: { scale: 1, offsetX: 0, offsetY: 0, flipX: false },
};
const after = { ...before, id: 'after' };
const sessions = {
  'before-capture': { screen: 'before-capture' },
  'before-review': { screen: 'before-review', before },
  'after-capture': { screen: 'after-capture', before },
  compare: { screen: 'compare', before, after },
} satisfies Record<Session['screen'], Session>;

const actions = {
  'before/acquired': { type: 'before/acquired', photo: { ...before, id: 'new' } },
  'before/framed': { type: 'before/framed', framing: { ...before.framing, scale: 2 } },
  'before/dated': { type: 'before/dated', takenOn: '2026-01-01' },
  'before/confirmed': { type: 'before/confirmed' },
  'before/discarded': { type: 'before/discarded' },
  'after/acquired': { type: 'after/acquired', photo: after },
  'after/discarded': { type: 'after/discarded' },
  'session/reset': { type: 'session/reset' },
  'session/restored': { type: 'session/restored', session: sessions.compare },
  'settings/changed': { type: 'settings/changed', patch: { guide: 'face' } },
  'export/changed': { type: 'export/changed', patch: { showDate: false } },
} satisfies { [K in AppAction['type']]: Extract<AppAction, { type: K }> };

screens.forEach((screen, index) => {
  for (const action of Object.values(actions)) {
    test(`${screen} → ${action.type}`, () => {
      const state = {
        session: sessions[screen],
        settings: { ...initialState.settings, overlayOpacity: 0.8 },
        exportOptions: { ...initialState.exportOptions, mirrorOutput: true },
      };
      const next = reducer(state, action);
      const target = transitions[action.type][index];
      if (target === undefined) throw new Error("遷移表に画面がありません");
      if (target === null) {
        expect(next).toBe(state);
        return;
      }
      let session: Session = target === 'restored' ? sessions.compare : sessions[target];
      switch (action.type) {
        case 'before/acquired': session = { screen: 'before-review', before: action.photo }; break;
        case 'before/framed': session = { screen: 'before-review', before: { ...before, framing: action.framing } }; break;
        case 'before/dated': session = { screen: 'before-review', before: { ...before, takenOn: action.takenOn } }; break;
      }
      expect(next).toEqual({
        session,
        settings: action.type === 'settings/changed' ? { ...state.settings, ...action.patch } : state.settings,
        exportOptions: action.type === 'export/changed' ? { ...state.exportOptions, ...action.patch } : state.exportOptions,
      });
    });
  }
});
