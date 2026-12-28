import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { InstrumentProfile } from '@arpeglow/midi-core/instrumentProfiles';
import { Link } from '../router';
import { sheetName } from '@arpeglow/midi-core/songTitles';
import type { ChordSheetRecord, SheetStore } from '@arpeglow/midi-core/chordSheetStore';
import type { ShelfCard } from '../components/songShelf/cardParts';
import { EmptyShelf } from '../components/songShelf/EmptyShelf';
import { useShelfPins } from '../components/songShelf/shelfPins';
import { SongShelf } from '../components/songShelf/SongShelf';
import { sheetStore } from './sheetStore';
import { PracticeLine, PracticeRecordsFooter, useSessions } from './PracticeHistory';
import { summarize as summarizeSessions, type SourceSummary } from './practiceRecords';
import { rich, useMessages } from '../i18n';
import { chordHubMessages } from './chordHub.messages';
import { demoSheet, useStringShelf } from './stringShelf';
import { tabFileStore, type TabFileMeta } from '../tab/tabFiles';
import { useSongList } from '../transcribe/MySongs';
import { notifySongsChanged, songLibrary } from '../transcribe/songStore';
import { onSyncApplied } from '../sync/status';
import { findUrl } from '../searchEntry';
import { Icon } from '../components/Icon';
import { ChordCourseSection } from '../course/ChordCourseSection';
import './chordLibrary.css';

const UNDO_MS = 8000;
/** 自己的譜超過這麼多份才出現「找我的曲子」 */
const FILTER_FROM = 12;

/** 跟彈頁的連結（/chords/play 由跟彈頁負責） */
export const playHref = (id: string) => `/chords/play?id=${encodeURIComponent(id)}`;
export const editHref = (id: string) => `/chords/edit?id=${encodeURIComponent(id)}`;
export const DEMO_HREF = '/chords/play?demo=twinkle';
/** 試聽：只聽和弦伴奏，不數預備拍 */
export const listenHref = (href: string) => `${href}&listen=1`;
const TAB_DEMO_HREF = '/tab?demo=1';

/**
 * /chords：吉他、烏克麗麗的「練習」。上面一疊「接著練」、中間一條「全部」（components/songShelf），內容照樂器：
 * - 吉他：和弦與 TAB 一樣重，疊在一起時第二張一定是另一種
 * - 烏克麗麗：歌本，紙上寫第一句歌詞，和弦譜在前、TAB 小一號
 * - 其他（鋼琴模式打開分享的連結）：照吉他的版面，沒有課程與小練習
 * 下面是照順序的入門課程、兩種練法的示範曲、小練習與練習紀錄。
 */
export function ChordHubPage({ profile }: { profile: InstrumentProfile }) {
  const T = useMessages(chordHubMessages);
  const kind = profile.id === 'ukulele' ? 'ukulele' : profile.id === 'guitar' ? 'guitar' : null;
  const layout = kind ?? 'guitar';
  const [store, setStore] = useState<SheetStore | null>(null);
  const [sheets, setSheets] = useState<ChordSheetRecord[] | null>(null);
  const [error, setError] = useState<'list' | 'remove' | 'pin' | null>(null);
  const [deleted, setDeleted] = useState<ChordSheetRecord | null>(null);
  const undoTimer = useRef<number | undefined>(undefined);
  const { sessions } = useSessions();
  const demoSummary = useMemo(() => (sessions ? summarizeSessions(sessions).get('demo:twinkle') : undefined), [sessions]);
  const { files: tabFiles, reload: reloadFiles } = useTabFiles();
  const { songs, available } = useSongList();
  const { pins, toggle: togglePin } = useShelfPins();
  const { cards, nextId, started } = useStringShelf({ kind, sheets, tabFiles, songs, songsReady: available !== null, sessions, pins });

  async function reload(s: SheetStore) {
    try {
      setSheets(await s.list());
    } catch (e) {
      console.warn('[chord-sheets] list failed', e);
      setError('list');
      setSheets([]);
    }
  }

  useEffect(() => {
    let alive = true;
    sheetStore().then((s) => {
      if (!alive) return;
      setStore(s);
      void reload(s);
    });
    // 雲端同步改了清單：重讀
    const off = onSyncApplied((c) => {
      if (c !== 'chordSheet') return;
      void sheetStore().then((s) => {
        if (alive) void reload(s);
      });
    });
    return () => {
      alive = false;
      off();
      clearTimeout(undoTimer.current);
    };
  }, []);

  async function removeSheet(sheet: ChordSheetRecord) {
    if (!store) return;
    await store.delete(sheet.id);
    setDeleted(sheet);
    clearTimeout(undoTimer.current);
    undoTimer.current = window.setTimeout(() => setDeleted(null), UNDO_MS);
    await reload(store);
  }

  async function undo() {
    if (!store || !deleted) return;
    clearTimeout(undoTimer.current);
    await store.restore(deleted);
    setDeleted(null);
    await reload(store);
  }

  /** 和弦譜刪掉可以復原；檔案與我的曲子先問（跟 /tab、/midi 一樣） */
  async function remove(c: ShelfCard) {
    const [type, id] = splitId(c.id);
    const sheet = type === 'sheet' && sheets?.find((s) => s.id === id);
    try {
      if (sheet) await removeSheet(sheet);
      else if (type === 'file' && window.confirm(T.confirmFile(c.title))) {
        await (await tabFileStore()).delete(id);
        await reloadFiles();
      } else if (type === 'song' && window.confirm(T.confirmSong(c.title))) {
        await (await songLibrary())?.remove(id);
        notifySongsChanged();
      }
    } catch (e) {
      console.warn('[practice] delete failed', e);
      setError('remove');
    }
  }

  async function pin(c: ShelfCard) {
    const [type, id] = splitId(c.id);
    if (type !== 'song') return togglePin(c.id);
    try {
      await (await songLibrary())?.togglePin(id);
      notifySongsChanged();
    } catch (e) {
      console.warn('[songs] pin failed', e);
      setError('pin');
    }
  }

  /** 「還沒有譜？」帶的歌名：最近練過的一首（示範曲以外） */
  const recentTitle = useMemo(() => {
    const played = (cards ?? []).filter((c) => c.last !== null && c.source !== 'demo');
    return played.sort((a, b) => b.last! - a.last!)[0]?.title ?? '';
  }, [cards]);

  const actions = (
    <nav className="shelf-actions" aria-label={T.title}>
      <Link to="/chords/edit">
        <Icon name="score" /> {T.paste}
      </Link>
      <Link to="/tab">
        <Icon name="file" /> {T.openTab}
      </Link>
      <Link to={findUrl('')}>
        <Icon name="search" /> {T.find}
      </Link>
    </nav>
  );
  const lesson = cards?.find((c) => c.id === nextId);

  return (
    <div className="chord-lib practice-hub" data-instrument={kind ?? 'other'}>
      <h1 className="hub-sr">{T.title}</h1>
      {((store && !store.persistent) || error) && (
        <div className="desk">
          {store && !store.persistent && (
            <p className="chord-note warn" role="note">
              {T.notPersistent}
            </p>
          )}
          {error && <p className="chord-note warn">{T.errors[error]}</p>}
        </div>
      )}

      {!cards ? (
        <div className="shelf">
          <div className="shelf-head">
            <p className="hub-reading" role="status">
              {T.reading}
            </p>
            {actions}
          </div>
        </div>
      ) : started ? (
        <SongShelf
          key={layout}
          instrument={layout}
          cards={cards}
          nextId={nextId}
          filterable={cards.filter((c) => c.source !== 'lesson' && c.source !== 'demo').length > FILTER_FROM}
          actions={actions}
          onPin={(c) => void pin(c)}
          onRemove={(c) => void remove(c)}
        />
      ) : (
        <EmptyShelf instrument={layout} demo={demoCard(layout)} demoText={T.demoText[layout]} lesson={lesson} lessonText={lesson?.say?.text} actions={actions} />
      )}

      {deleted && (
        <div className="shelf-toast" role="status">
          <span>{T.deleted(sheetName(deleted.title))}</span>
          <button type="button" onClick={() => void undo()}>
            {T.undo}
          </button>
        </div>
      )}

      <div className="desk hub-below">
        {sheets?.length === 0 && (
          <div className="hub-first-sheet">
            <p>
              <strong>{T.noSheets}</strong>
              {rich(T.whatIsASheet((sheet) => <code>{sheet}</code>))}
            </p>
            <Link to="/chords/edit" className="btn">
              {T.addSheet}
            </Link>
          </div>
        )}

        {/* 還沒有譜：到找譜用歌名找（有最近練過的曲子就帶它的歌名，例如想找另一個版本或 TAB） */}
        <p className="hub-find-hint" data-testid="hub-find-hint">
          {rich(
            T.findHint(
              recentTitle,
              (text) => <Link to={findUrl('')}>{text}</Link>,
              (text) => <Link to={findUrl(recentTitle)}>{text}</Link>,
            ),
          )}
        </p>

        <div className="hub-paths">
          <ChordPath instrument={layout} demoSummary={demoSummary} />
          <TabPath instrument={layout} />
          {kind && <DrillsCard instrument={kind} />}
        </div>

        {kind && <ChordCourseSection key={kind} instrument={kind} />}

        <div className="hub-foot">
          <PracticeRecordsFooter />
          {/* 吉他、烏克麗麗的練習紀錄（TAB 節奏成績＋和弦跟彈摘要）在 /practice，導覽列的「紀錄」 */}
          <p className="chord-hub-records-link">{rich(T.records((text) => <Link to="/practice">{text}</Link>))}</p>
        </div>
      </div>
    </div>
  );
}

/** 卡片的 id：<哪裡來的>:<原來的 id> */
function splitId(id: string): [string, string] {
  const cut = id.indexOf(':');
  return [id.slice(0, cut), id.slice(cut + 1)];
}

const demoCard = (instrument: 'guitar' | 'ukulele'): ShelfCard => ({
  id: 'demo:twinkle',
  title: demoSheet(instrument).title,
  status: 'new',
  source: 'demo',
  kind: 'chords',
  last: null,
  pinnedAt: null,
  facts: [],
  say: demoSheet(instrument).say,
  carry: null,
  href: DEMO_HREF,
});

/** TAB 指彈最近開過的檔案（只要清單，不讀檔案內容）；讀不到就當作沒有 */
function useTabFiles(): { files: TabFileMeta[] | null; reload: () => Promise<void> } {
  const [files, setFiles] = useState<TabFileMeta[] | null>(null);
  const reload = useCallback(async () => {
    try {
      setFiles(await (await tabFileStore()).list());
    } catch (e) {
      console.warn('[tab-files] list failed', e);
      setFiles([]);
    }
  }, []);
  useEffect(() => {
    void reload();
    return onSyncApplied((c) => c === 'tabFile' && void reload());
  }, [reload]);
  return { files, reload };
}

/** 和弦跟彈：吉他跟 TAB 一樣大；烏克麗麗是主要的一張（排版在 chordLibrary.css） */
function ChordPath({ instrument, demoSummary }: { instrument: 'guitar' | 'ukulele'; demoSummary: SourceSummary | undefined }) {
  const T = useMessages(chordHubMessages);
  return (
    <section className="hub-path chord-demo" aria-labelledby="chord-play-title" data-testid="practice-path-chords">
      <h2 id="chord-play-title">{T.chordsTitle}</h2>
      <p>{T.chordsText[instrument]}</p>
      <PracticeLine summary={demoSummary} />
      <div className="hub-path-actions">
        <Link to={DEMO_HREF} className="btn">
          {T.chordsDemo}
        </Link>
        <Link to={listenHref(DEMO_HREF)} className="btn" aria-label={T.listenDemo(demoSheet(instrument).title)}>
          <Icon name="headphones" /> {T.listen}
        </Link>
      </div>
    </section>
  );
}

function TabPath({ instrument }: { instrument: 'guitar' | 'ukulele' }) {
  const T = useMessages(chordHubMessages);
  return (
    <section className="hub-path" aria-labelledby="tab-path-title" data-testid="practice-path-tab">
      <h2 id="tab-path-title">{T.tabTitle}</h2>
      <p>{T.tabText[instrument]}</p>
      <div className="hub-path-actions">
        <Link to={TAB_DEMO_HREF} className="btn">
          {T.tabDemo}
        </Link>
        <Link to="/tab" className="btn">
          {T.tabOpen}
        </Link>
      </div>
    </section>
  );
}

/** 小練習（/drills）：不用先選歌，兩分鐘練刷法或指板 */
function DrillsCard({ instrument }: { instrument: 'guitar' | 'ukulele' }) {
  const T = useMessages(chordHubMessages);
  return (
    <section className="hub-path" aria-labelledby="drills-title" data-testid="practice-path-drills">
      <h2 id="drills-title">{T.drillsTitle}</h2>
      <p>{T.drillsText[instrument]}</p>
      <div className="hub-path-actions">
        <Link to="/drills" className="btn">
          {T.drillsGo}
        </Link>
      </div>
    </section>
  );
}
