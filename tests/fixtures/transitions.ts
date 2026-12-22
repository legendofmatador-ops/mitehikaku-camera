import type { AppAction, Session } from '../../src/types/app';

type Screen = Session['screen'];
export const screens = ['before-capture', 'before-review', 'after-capture', 'compare'] as const;
// screens 順。null は元の状態と参照一致、restored は action.session.screen。
type Target = Screen | 'restored' | null;
export const transitions = {
  'before/acquired': ['before-review', 'before-review', null, null],
  'before/framed': [null, 'before-review', null, 'compare'],
  'before/dated': [null, 'before-review', null, 'compare'],
  'before/confirmed': [null, 'after-capture', null, null],
  'before/discarded': [null, 'before-capture', 'before-capture', null],
  'after/acquired': [null, null, 'compare', null],
  'after/framed': [null, null, null, 'compare'],
  'after/dated': [null, null, null, 'compare'],
  'after/discarded': [null, null, null, 'after-capture'],
  'session/reset': ['before-capture', 'before-capture', 'before-capture', 'before-capture'],
  'session/restored': ['restored', null, null, null],
  'settings/changed': screens,
  'export/changed': screens,
} as const satisfies Record<AppAction['type'], readonly [Target, Target, Target, Target]>;
