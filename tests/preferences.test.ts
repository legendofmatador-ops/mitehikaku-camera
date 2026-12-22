import { expect, test } from 'vitest';
import { parsePreferences } from '../src/core/preferences';

test.each([null, '{', 'null', '[]', '{"settings":false,"exportOptions":null}'])(
  '設定がない、または壊れている場合 %j', value => {
    expect(parsePreferences(value)).toEqual({ settings: {}, exportOptions: {} });
  },
);

test.each([-0.1, 1.1, '0.5', null])('不正な値と未知の項目だけを除外 %j', overlayOpacity => {
  const raw = {
    settings: { guide: 'bad', gridDivisions: 4, facing: 'front', overlayOpacity,
      overlayVisible: 'false', reduceTransparency: false, unknown: true },
    exportOptions: { showLabels: 1, showDate: false, showDivider: null, mirrorOutput: 'true', extra: 0 },
    extra: {},
  };
  expect(parsePreferences(JSON.stringify(raw))).toEqual({
    settings: { reduceTransparency: false }, exportOptions: { showDate: false },
  });
});

test.each([0, 1])('透明度の境界値 %i と有効な設定を保持', overlayOpacity => {
  const raw = {
    settings: { guide: 'portrait', gridDivisions: 12, overlayVisible: false,
      overlayOpacity, facing: 'user', reduceTransparency: true },
    exportOptions: { showLabels: false, showDate: true, showDivider: false, mirrorOutput: true },
  };
  expect(parsePreferences(JSON.stringify(raw))).toEqual(raw);
});
