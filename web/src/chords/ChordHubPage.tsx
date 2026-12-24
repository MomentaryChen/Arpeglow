import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import type { InstrumentProfile } from '@arpeglow/midi-core/instrumentProfiles';
import { Link } from '../router';
import type { ChordSheetRecord, SheetStore } from '@arpeglow/midi-core/chordSheetStore';
import { sheetStore } from './sheetStore';
import { formatEdited, summarize } from '@arpeglow/midi-core/sheetText';
import { PracticeLine, PracticeRecordsFooter, useSessions } from './PracticeHistory';
import { summarize as summarizeSessions, type SourceSummary } from './practiceRecords';
import { mixRecentPractice, type RecentPracticeItem } from './recentPractice';
import { tabFileStore, type TabFileMeta } from '../tab/tabFiles';
import { onSyncApplied } from '../sync/status';
import { formatRelative } from '../format';
import { findUrl } from '../searchEntry';
import { Icon } from '../components/Icon';
import { ChordCourseSection } from '../course/ChordCourseSection';
import './chordLibrary.css';

// 紙上的示範譜是裝飾：另外打包，不擋住這一頁
const ChordChart = lazy(() => import('../components/art/StringArt').then((m) => ({ default: m.ChordChart })));
const SongLines = lazy(() => import('../components/art/StringArt').then((m) => ({ default: m.SongLines })));
const TabArt = lazy(() => import('../components/art/StringArt').then((m) => ({ default: m.TabArt })));

const PREVIEW_CHORDS = 6;
const UNDO_MS = 8000;

/** 跟彈頁的連結（/chords/play 由跟彈頁負責） */
export const playHref = (id: string) => `/chords/play?id=${encodeURIComponent(id)}`;
export const editHref = (id: string) => `/chords/edit?id=${encodeURIComponent(id)}`;
export const DEMO_HREF = '/chords/play?demo=twinkle';
/** 試聽：只聽和弦伴奏，不數預備拍 */
export const listenHref = (href: string) => `${href}&listen=1`;
const TAB_DEMO_HREF = '/tab?demo=1';

const INSTRUMENT_LABEL = { guitar: '吉他', ukulele: '烏克麗麗' } as const;

/**
 * /chords：吉他、烏克麗麗的「練習」入口（導覽列的「練習」）。和弦跟彈與 TAB 指彈都從這裡進。
 * 依樂器排版，不是同一個版面換名字：
 * - 吉他：一本攤開的譜，左頁和弦跟彈、右頁 TAB 指彈，兩頁一樣大（手機上上下排）
 * - 烏克麗麗：和弦跟彈是歌本的一整頁；TAB 指彈是下面夾著的一張小紙
 * - 其他（鋼琴模式打開分享的連結）：照吉他的版面
 * 下面是「最近練習」（和弦跟彈的紀錄與 TAB 最近開過的檔案混在一起），再來是「我的和弦譜」。
 */
export function ChordHubPage({ profile }: { profile: InstrumentProfile }) {
  const kind = profile.id === 'ukulele' ? 'ukulele' : profile.id === 'guitar' ? 'guitar' : null;
  const instrumentLabel = kind ? profile.label : '吉他、烏克麗麗';
  const [store, setStore] = useState<SheetStore | null>(null);
  const [sheets, setSheets] = useState<ChordSheetRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleted, setDeleted] = useState<ChordSheetRecord | null>(null);
  const undoTimer = useRef<number | undefined>(undefined);
  const { sessions } = useSessions();
  const practice = useMemo(() => (sessions ? summarizeSessions(sessions) : null), [sessions]);
  const tabFiles = useTabFiles();

  async function reload(s: SheetStore) {
    try {
      setSheets(await s.list());
    } catch (e) {
      console.warn('[chord-sheets] list failed', e);
      setError('讀不到這台裝置上的和弦譜。');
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

  const recent = useMemo(
    () =>
      sessions && sheets && tabFiles
        ? mixRecentPractice({ sessions, instrument: kind, sheetIds: new Set(sheets.map((s) => s.id)), tabFiles })
        : null,
    [sessions, sheets, tabFiles, kind],
  );

  async function remove(sheet: ChordSheetRecord) {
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

  const demoSummary = practice?.get('demo:twinkle');
  /** 「還沒有譜？」帶的歌名：最近練過的一首（示範曲以外；TAB 檔去掉副檔名） */
  const recentTitle = recent?.find((r) => !r.href.includes('demo='))?.title.replace(/\.[a-z0-9]{2,5}$/i, '').trim() || '';

  return (
    <div className="chord-lib practice-hub desk" data-instrument={kind ?? 'other'}>
      <header className="chord-lib-head">
        <h1>練習</h1>
        <p className="chord-lib-lead">
          {kind === 'ukulele'
            ? '拿起烏克麗麗，跟著和弦譜邊彈邊唱：先練示範曲，或貼上自己的和弦譜，存在這台裝置上隨時回來練。'
            : `用${instrumentLabel}跟著和弦譜刷，或照 TAB 譜指彈。和弦譜和 TAB 譜都從這裡開始。`}
        </p>
      </header>

      {kind === 'ukulele' ? (
        <>
          <ChordPathCard variant="main" instrument="ukulele" demoSummary={demoSummary} />
          <TabPathCard variant="mini" />
        </>
      ) : (
        <div className="practice-paths">
          <ChordPathCard variant="pair" instrument="guitar" demoSummary={demoSummary} />
          <TabPathCard variant="pair" />
        </div>
      )}

      {kind && <ChordCourseSection key={kind} instrument={kind} />}

      {kind && <DrillsCard instrument={kind} />}

      {/* 還沒有譜：到找譜用歌名找（有最近練過的曲子就帶它的歌名，例如想找另一個版本或 TAB） */}
      <p className="hub-find-hint" data-testid="hub-find-hint">
        還沒有譜？<Link to={findUrl('')}>用歌名找譜</Link>
        {recentTitle && (
          <>
            ，或<Link to={findUrl(recentTitle)}>找〈{recentTitle}〉的譜</Link>
          </>
        )}
      </p>

      {recent && recent.length > 0 && <RecentPracticeList items={recent} />}

      <section className="chord-mine" aria-labelledby="chord-mine-title">
        <div className="chord-mine-head">
          <h2 id="chord-mine-title">我的和弦譜</h2>
          <Link to="/chords/edit" className="btn primary lg">
            ＋ 新增和弦譜
          </Link>
        </div>

        {store && !store.persistent && (
          <p className="chord-note warn" role="note">
            這個瀏覽器不能把和弦譜存在裝置上（可能是隱私模式），重新整理後就會不見，也不能從清單開始跟彈。
          </p>
        )}
        {error && <p className="chord-note warn">{error}</p>}

        {deleted && (
          <div className="chord-undo" role="status">
            <span>已刪除〈{deleted.title}〉</span>
            <button type="button" className="btn" onClick={undo}>
              復原
            </button>
          </div>
        )}

        {sheets === null ? (
          <p className="empty">讀取中…</p>
        ) : sheets.length === 0 ? (
          <div className="chord-empty">
            <strong>還沒有和弦譜</strong>
            <p>
              和弦譜就是歌詞加上和弦，例如 <code>[C]一閃一閃[F]亮晶晶</code>
              ：和弦寫在它開始的那個字前面。從網路上複製、或自己寫一份貼進來，就能跟著練。
            </p>
            <Link to="/chords/edit" className="btn primary lg">
              新增和弦譜
            </Link>
          </div>
        ) : (
          <ul className="sheet-list">
            {sheets.map((s) => (
              <SheetItem key={s.id} sheet={s} onDelete={() => remove(s)} practice={practice?.get(`sheet:${s.id}`)} />
            ))}
          </ul>
        )}
      </section>

      <div className="hub-foot">
        <PracticeRecordsFooter />
        {/* 吉他、烏克麗麗的練習紀錄（TAB 節奏成績＋和弦跟彈摘要）在 /practice，導覽列的「紀錄」 */}
        <p className="chord-hub-records-link">
          <Link to="/practice">練習紀錄 →</Link> 看 TAB 指彈的成績和這裡的和弦跟彈摘要。
        </p>
      </div>
    </div>
  );
}

/** TAB 指彈最近開過的檔案（只要清單，不讀檔案內容）；讀不到就當作沒有 */
function useTabFiles(): TabFileMeta[] | null {
  const [files, setFiles] = useState<TabFileMeta[] | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      void tabFileStore()
        .then((s) => s.list())
        .then((list) => alive && setFiles(list))
        .catch((e) => {
          console.warn('[tab-files] list failed', e);
          if (alive) setFiles([]);
        });
    load();
    const off = onSyncApplied((c) => c === 'tabFile' && load());
    return () => {
      alive = false;
      off();
    };
  }, []);
  return files;
}

/**
 * 和弦跟彈的卡片。
 * - pair：吉他，跟 TAB 指彈並排、一樣大
 * - main：烏克麗麗，整排的主要卡片，強調刷法和邊彈邊唱
 */
function ChordPathCard({
  variant,
  instrument,
  demoSummary,
}: {
  variant: 'pair' | 'main';
  instrument: 'guitar' | 'ukulele';
  demoSummary: SourceSummary | undefined;
}) {
  return (
    <section className={`chord-demo practice-path practice-path-${variant}`} aria-labelledby="chord-play-title" data-testid="practice-path-chords">
      <div className="chord-demo-body">
        <h2 id="chord-play-title">和弦跟彈</h2>
        <p>
          {instrument === 'ukulele'
            ? '看著四根弦的和弦圖按好，跟著節拍和刷法換和弦，邊彈邊唱。'
            : '看著和弦圖按好，和弦譜跟著節拍往前走，換和弦前先提示下一個，照刷法刷。'}
        </p>
        <div className="practice-path-demo">
          <span className="practice-path-demo-title">示範曲〈小星星〉</span>
          <ul className="chord-chips" aria-label="用到的和弦">
            {['C', 'F', 'G'].map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          <PracticeLine summary={demoSummary} />
        </div>
      </div>
      <div className="practice-path-art">
        <Suspense fallback={null}>{variant === 'main' ? <SongLines max={2} /> : <ChordChart perLine={2} maxLines={2} />}</Suspense>
      </div>
      <div className="chord-demo-actions">
        <Link to={DEMO_HREF} className="btn primary lg">
          開始練示範曲
        </Link>
        <Link to={listenHref(DEMO_HREF)} className="btn lg" aria-label="試聽示範曲〈小星星〉">
          <Icon name="headphones" /> 試聽
        </Link>
      </div>
      <p className="practice-path-more">
        <a href="#chord-mine-title">我的和弦譜 ↓</a>
        <Link to="/chords/edit">貼上和弦譜</Link>
        <Link to="/chords/find">找譜</Link>
      </p>
    </section>
  );
}

/**
 * TAB 指彈的卡片。
 * - pair：吉他，跟和弦跟彈一樣大
 * - mini：烏克麗麗，次要的小卡片（一行說明＋兩個按鈕）
 */
function TabPathCard({ variant }: { variant: 'pair' | 'mini' }) {
  if (variant === 'mini')
    return (
      <section className="practice-tab-mini" aria-labelledby="tab-path-title" data-testid="practice-path-tab">
        <div className="practice-tab-mini-body">
          <h2 id="tab-path-title">TAB 指彈</h2>
          <p>想彈旋律？照 TAB 譜一個音一個音彈，彈中就亮。</p>
        </div>
        <div className="practice-tab-mini-actions">
          <Link to={TAB_DEMO_HREF} className="btn">
            先玩示範曲
          </Link>
          <Link to="/tab" className="btn">
            開自己的譜
          </Link>
        </div>
      </section>
    );
  return (
    <section className="chord-demo practice-path practice-path-pair" aria-labelledby="tab-path-title" data-testid="practice-path-tab">
      <div className="chord-demo-body">
        <h2 id="tab-path-title">TAB 指彈</h2>
        <p>音符沿著弦飛向判定線，看著指板和 TAB 彈，彈中就點亮光軌。先玩內建示範曲，也能開 TAB 譜（Guitar Pro、MusicXML）、我的曲子，或把錄音轉成譜。</p>
        <div className="practice-path-demo">
          <span className="practice-path-demo-title">示範曲〈歡樂頌〉</span>
        </div>
      </div>
      <div className="practice-path-art">
        <Suspense fallback={null}>
          <TabArt instrument="guitar" bars={4} perLine={2} />
        </Suspense>
      </div>
      <div className="chord-demo-actions">
        <Link to={TAB_DEMO_HREF} className="btn primary lg">
          先玩示範曲
        </Link>
        <Link to="/tab" className="btn lg">
          開自己的譜
        </Link>
      </div>
    </section>
  );
}

/** 小練習（/drills）：不用先選歌，兩分鐘練刷法或指板。兩把琴一樣是次要的小紙，內容照樂器 */
function DrillsCard({ instrument }: { instrument: 'guitar' | 'ukulele' }) {
  return (
    <section className="practice-tab-mini" aria-labelledby="drills-title" data-testid="practice-path-drills">
      <div className="practice-tab-mini-body">
        <h2 id="drills-title">小練習</h2>
        <p>{instrument === 'ukulele' ? '唱歌前先練兩分鐘：把刷法拍穩，認四根弦上的音。' : '還沒決定彈哪首？先練兩分鐘的刷弦拍子，或在指板上找音。'}</p>
      </div>
      <div className="practice-tab-mini-actions">
        <Link to="/drills" className="btn">
          選一個練習
        </Link>
      </div>
    </section>
  );
}

const RECENT_KIND_LABEL: Record<RecentPracticeItem['kind'], string> = { chord: '和弦', tab: 'TAB' };

/** 最近練習：和弦跟彈（最後練的時間）與 TAB 指彈（最後開的時間）混在一起 */
function RecentPracticeList({ items }: { items: RecentPracticeItem[] }) {
  return (
    <section className="practice-recent" aria-labelledby="practice-recent-title" data-testid="practice-recent">
      <h2 id="practice-recent-title">最近練習</h2>
      <ul>
        {items.map((i) => (
          <li key={i.key}>
            <Link to={i.href} className="practice-recent-item" data-kind={i.kind}>
              <span className="practice-recent-kind">{RECENT_KIND_LABEL[i.kind]}</span>
              <span className="practice-recent-title">{i.title}</span>
              <span className="practice-recent-time">{formatRelative(new Date(i.at).toISOString())}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function SheetItem({ sheet, onDelete, practice }: { sheet: ChordSheetRecord; onDelete: () => void; practice?: SourceSummary }) {
  const { meta, chords } = summarize(sheet.text);
  const info = [
    meta.key ? `${meta.key} 調` : null,
    meta.capo ? `移調夾 ${meta.capo}` : null,
    sheet.instrument ? INSTRUMENT_LABEL[sheet.instrument] : null,
  ].filter(Boolean);
  const more = chords.length - PREVIEW_CHORDS;
  return (
    <li className="sheet-item" data-testid="sheet-item">
      <Link to={playHref(sheet.id)} className="sheet-main" aria-label={`開始跟彈〈${sheet.title}〉`}>
        <span className="sheet-title">{sheet.title}</span>
        {info.length > 0 && <span className="sheet-info">{info.join(' · ')}</span>}
        <span className="sheet-chords">
          {chords.length ? (
            <>
              {chords.slice(0, PREVIEW_CHORDS).join(' ')}
              {more > 0 && ` …＋${more}`}
            </>
          ) : (
            '（還沒有和弦）'
          )}
        </span>
        <span className="sheet-time">編輯於 {formatEdited(sheet.updatedAt)}</span>
        <PracticeLine summary={practice} />
      </Link>
      <div className="sheet-actions">
        <Link to={playHref(sheet.id)} className="btn primary">
          練習
        </Link>
        <Link to={listenHref(playHref(sheet.id))} className="btn" aria-label={`試聽〈${sheet.title}〉`}>
          試聽
        </Link>
        <Link to={editHref(sheet.id)} className="btn" aria-label={`編輯〈${sheet.title}〉`}>
          編輯
        </Link>
        <button type="button" className="btn danger" onClick={onDelete} aria-label={`刪除〈${sheet.title}〉`}>
          刪除
        </button>
      </div>
    </li>
  );
}
