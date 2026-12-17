import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  DEFAULT_PROFILE_ID,
  INSTRUMENT_FAMILIES,
  INSTRUMENT_PROFILES,
  getProfile,
  isProfileId,
  profilesByFamily,
  type InstrumentProfile,
} from './instrumentProfiles.ts';
import { GUITAR, UKULELE } from './instrument.ts';

describe('樂器設定檔', () => {
  test('預設是鋼琴，跟著音符彈、用 MIDI', () => {
    const p = getProfile(DEFAULT_PROFILE_ID);
    assert.equal(p.id, 'piano');
    assert.equal(p.mode, 'notes');
    assert.equal(p.usesMidi, true);
  });

  test('吉他與烏克麗麗是和弦模式，不用 MIDI，有調弦', () => {
    for (const id of ['guitar', 'ukulele'] as const) {
      const p = getProfile(id);
      assert.equal(p.mode, 'chords');
      assert.equal(p.family, 'fretted');
      assert.equal(p.usesMidi, false);
    }
    assert.deepEqual(getProfile('guitar').tuning, [40, 45, 50, 55, 59, 64]);
    assert.deepEqual(getProfile('ukulele').tuning, [67, 60, 64, 69]);
    assert.equal(getProfile('ukulele').label, '烏克麗麗');
  });

  test('設定檔的調弦和 instrument.ts 的指板是同一份資料（openStrings.ts）', () => {
    assert.equal(getProfile('guitar').tuning, GUITAR.open);
    assert.equal(getProfile('ukulele').tuning, UKULELE.open);
  });

  test('id 不重複，家族都有定義', () => {
    const ids = INSTRUMENT_PROFILES.map((p) => p.id);
    assert.equal(new Set(ids).size, ids.length);
    const families = new Set(INSTRUMENT_FAMILIES.map((f) => f.id));
    for (const p of INSTRUMENT_PROFILES) assert.ok(families.has(p.family), p.id);
  });

  test('isProfileId 只認得表上的 id', () => {
    assert.equal(isProfileId('guitar'), true);
    assert.equal(isProfileId('violin'), false);
    assert.equal(isProfileId(''), false);
    assert.equal(isProfileId(null), false);
    assert.equal(getProfile('violin'), undefined);
  });

  test('依家族分組，空的家族不出現', () => {
    const groups = profilesByFamily();
    assert.deepEqual(
      groups.map((g) => [g.family, g.profiles.map((p) => p.id)]),
      [
        ['keyboard', ['piano']],
        ['fretted', ['guitar', 'ukulele']],
      ],
    );
  });

  test('新增一個樂器只要多一筆：小提琴會出現在旋律樂器組', () => {
    const violin: InstrumentProfile = { id: 'violin', label: '小提琴', icon: '🎻', family: 'melodic', mode: 'notes', usesMidi: true };
    const groups = profilesByFamily([...INSTRUMENT_PROFILES, violin]);
    assert.deepEqual(
      groups.map((g) => g.family),
      ['keyboard', 'fretted', 'melodic'],
    );
    assert.equal(groups[2].profiles[0].label, '小提琴');
  });
});
