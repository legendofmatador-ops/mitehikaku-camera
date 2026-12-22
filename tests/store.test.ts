import { expect, test } from 'vitest';
import { initialState, reducer } from '../src/core/store';
import type { AppAction, Photo, Session } from '../src/types/app';
import { screens, transitions } from './fixtures/transitions';

const before: Photo = {
  id: 'before', blob: new Blob(), width: 750, height: 1000, origin: 'sample',
  facing: null, takenOn: null, framing: { scale: 1, offsetX: 0, offsetY: 0, flipX: false },
};
const after: Photo = {
  ...before, id: 'after', origin: 'library', blob: new Blob(['after']),
  width: 1920, height: 1440, takenOn: '2026-02-01', framing: { ...before.framing },
};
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
  'after/framed': { type: 'after/framed', framing: { ...after.framing, scale: 3, offsetX: -0.5, offsetY: 0.25 } },
  'after/dated': { type: 'after/dated', takenOn: '2026-03-01' },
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
      const original = structuredClone(state.session);
      const next = reducer(state, action);
      expect(state.session).toEqual(original);
      const target = transitions[action.type][index];
      if (target === undefined) throw new Error("遷移表に画面がありません");
      if (target === null) {
        expect(next).toBe(state);
        return;
      }
      let session: Session = target === 'restored' ? sessions.compare : sessions[target];
      switch (action.type) {
        case 'before/acquired': session = { screen: 'before-review', before: action.photo }; break;
        case 'before/framed':
        case 'before/dated': {
          const patch = action.type === 'before/framed' ? { framing: action.framing } : { takenOn: action.takenOn };
          const updated = { ...before, ...patch };
          session = target === 'compare' ? { screen: 'compare', before: updated, after }
            : { screen: 'before-review', before: updated };
          break;
        }
        case 'after/framed':
        case 'after/dated': {
          const patch = action.type === 'after/framed' ? { framing: action.framing } : { takenOn: action.takenOn };
          session = { screen: 'compare', before, after: { ...after, ...patch } };
          break;
        }
      }
      if (next.session.screen === 'compare') {
        expect(next.session.before.blob).toBe(before.blob);
        expect(next.session.after.blob).toBe(after.blob);
      }
      expect(next).toEqual({
        session,
        settings: action.type === 'settings/changed' ? { ...state.settings, ...action.patch } : state.settings,
        exportOptions: action.type === 'export/changed' ? { ...state.exportOptions, ...action.patch } : state.exportOptions,
      });
    });
  }
});
