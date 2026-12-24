import { useEffect, useState } from 'react';
import type { ChordSheetRecord } from '@arpeglow/midi-core/chordSheetStore';
import { DEMO_CHORD_SONGS } from '@arpeglow/midi-core/demoChordSongs';
import { summarize } from '@arpeglow/midi-core/sheetText';
import { Icon } from '../components/Icon';
import { SongPicker, type PickerItem } from '../components/SongPicker';
import { Link, navigate } from '../router';
import { onSyncApplied } from '../sync/status';
import type { PlayableSource } from './playSource';
import { sheetStore } from './sheetStore';

const LABEL = { guitar: '吉他', ukulele: '烏克麗麗' } as const;
const PREVIEW_CHORDS = 5;

/** 第二行：調、移調夾、用到的和弦，看得出難不難 */
function sheetDetail(text: string, lead?: string): string {
  const { meta, chords } = summarize(text);
  const shown = chords.slice(0, PREVIEW_CHORDS).join(' ') + (chords.length > PREVIEW_CHORDS ? ' …' : '');
  return [lead, meta.key && `${meta.key} 調`, meta.capo ? `移調夾 ${meta.capo}` : null, shown || '還沒有和弦'].filter(Boolean).join('・');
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
    detail: open ? sheetDetail(d.sheet) : undefined,
    icon: 'score',
    current: source.kind === 'demo' && source.id === d.id,
    onPick: () => go(`/chords/play?demo=${encodeURIComponent(d.id)}`),
  }));
  const mine: PickerItem[] = (open ? (sheets ?? []) : []).map((s) => ({
    id: s.id,
    title: s.title || '未命名的和弦譜',
    // 譜指定的樂器跟現在拿的不同才寫
    detail: sheetDetail(s.text, s.instrument && s.instrument !== instrument ? `${LABEL[s.instrument]}譜` : undefined),
    icon: 'file',
    current: source.kind === 'sheet' && source.id === s.id,
    onPick: () => go(`/chords/play?id=${encodeURIComponent(s.id)}`),
  }));

  return (
    <SongPicker
      open={open}
      onClose={onClose}
      now={{ title: source.title || '未命名的和弦譜', detail: `${source.kind === 'demo' ? '示範曲' : '我的和弦譜'}・${LABEL[instrument]}` }}
      sections={[
        { id: 'mine', title: '我的和弦譜', items: mine, empty: sheets && !failed ? '貼上自己的和弦譜，存好就會出現在這裡。' : undefined },
        { id: 'demo', title: '示範曲', items: demos },
      ]}
      message={failed && <p>讀不到這台裝置上的和弦譜。示範曲還是可以彈。</p>}
      foot={
        <div className="sp-foot-links">
          <Link to="/chords/edit" className="sp-btn">
            貼上和弦譜
          </Link>
          <Link to="/chords/find" className="sp-btn">
            <Icon name="search" />
            找譜
          </Link>
          <Link to="/chords" className="sp-btn">
            全部和弦譜
          </Link>
        </div>
      }
    />
  );
}
