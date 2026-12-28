import { useEffect, useState } from 'react';
import type { ChordSheetRecord } from '@arpeglow/midi-core/chordSheetStore';
import { DEMO_CHORD_SONGS } from '@arpeglow/midi-core/demoChordSongs';
import { instrumentName } from '@arpeglow/midi-core/music/messages';
import { sheetName } from '@arpeglow/midi-core/songTitles';
import { summarize } from '@arpeglow/midi-core/sheetText';
import { Icon } from '../components/Icon';
import { SongPicker, type PickerItem } from '../components/SongPicker';
import { useMessages } from '../i18n';
import { Link, navigate } from '../router';
import { onSyncApplied } from '../sync/status';
import { chordSongPickerMessages } from './chordSongPicker.messages';
import type { PlayableSource } from './playSource';
import { sheetStore } from './sheetStore';

const PREVIEW_CHORDS = 5;

/** 第二行：調、移調夾、用到的和弦，看得出難不難 */
function sheetDetail(t: typeof chordSongPickerMessages.source, text: string, lead?: string): string {
  const { meta, chords } = summarize(text);
  const shown = chords.slice(0, PREVIEW_CHORDS).join(' ') + (chords.length > PREVIEW_CHORDS ? ' …' : '');
  return [lead, meta.key && t.keyOf(meta.key), meta.capo ? t.capo(meta.capo) : null, shown || t.noChords].filter(Boolean).join('・');
}

/** 和弦跟彈頁的「換一首」：示範曲與我的和弦譜。清單打開時才讀 */
export function ChordSongPicker({
  open,
  onClose,
  source,
  instrument,
  onSwitch,
}: {
  open: boolean;
  onClose: () => void;
  source: PlayableSource;
  instrument: 'guitar' | 'ukulele';
  onSwitch: () => void;
}) {
  const t = useMessages(chordSongPickerMessages);
  const go = (href: string) => {
    onSwitch();
    navigate(href);
  };
  const [sheets, setSheets] = useState<ChordSheetRecord[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    const load = () =>
      void sheetStore()
        .then((s) => s.list())
        .then((list) => {
          if (!alive) return;
          setSheets(list);
          setFailed(false);
        })
        .catch((e) => {
          console.warn('[chord-sheets] list failed', e);
          if (alive) setFailed(true);
        });
    load();
    const off = onSyncApplied((c) => c === 'chordSheet' && load());
    return () => {
      alive = false;
      off();
    };
  }, [open]);

  const demos: PickerItem[] = DEMO_CHORD_SONGS.map((d) => ({
    id: d.id,
    title: d.title,
    detail: open ? sheetDetail(t, d.sheet) : undefined,
    icon: 'score',
    current: source.kind === 'demo' && source.id === d.id,
    onPick: () => go(`/chords/play?demo=${encodeURIComponent(d.id)}`),
  }));
  const mine: PickerItem[] = (open ? (sheets ?? []) : []).map((s) => ({
    id: s.id,
    title: sheetName(s.title),
    // 譜指定的樂器跟現在拿的不同才寫
    detail: sheetDetail(t, s.text, s.instrument && s.instrument !== instrument ? t.sheetFor(instrumentName(s.instrument)) : undefined),
    icon: 'file',
    current: source.kind === 'sheet' && source.id === s.id,
    onPick: () => go(`/chords/play?id=${encodeURIComponent(s.id)}`),
  }));

  return (
    <SongPicker
      open={open}
      onClose={onClose}
      now={{ title: sheetName(source.title), detail: `${source.kind === 'demo' ? t.demo : t.mine}・${instrumentName(instrument)}` }}
      sections={[
        { id: 'mine', title: t.mine, items: mine, empty: sheets && !failed ? t.mineEmpty : undefined },
        { id: 'demo', title: t.demo, items: demos },
      ]}
      message={failed && <p>{t.readFailed}</p>}
      foot={
        <div className="sp-foot-links">
          <Link to="/chords/edit" className="sp-btn">
            {t.paste}
          </Link>
          <Link to="/chords/find" className="sp-btn">
            <Icon name="search" />
            {t.find}
          </Link>
          <Link to="/chords" className="sp-btn">
            {t.all}
          </Link>
        </div>
      }
    />
  );
}
