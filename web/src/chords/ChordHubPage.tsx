import { useEffect, useRef, useState } from 'react';
import type { InstrumentProfile } from '@arpeglow/midi-core/instrumentProfiles';
import { Link } from '../router';
import type { ChordSheetRecord, SheetStore } from '@arpeglow/midi-core/chordSheetStore';
import { sheetStore } from './sheetStore';
import { formatEdited, summarize } from '@arpeglow/midi-core/sheetText';
import { PracticeLine, PracticeRecordsFooter, usePracticeSummaries } from './PracticeHistory';
import type { SourceSummary } from './practiceRecords';
import { onSyncApplied } from '../sync/status';
import './chordLibrary.css';

const PREVIEW_CHORDS = 6;
const UNDO_MS = 8000;

/** 跟彈頁的連結（/chords/play 由跟彈頁負責） */
export const playHref = (id: string) => `/chords/play?id=${encodeURIComponent(id)}`;
export const editHref = (id: string) => `/chords/edit?id=${encodeURIComponent(id)}`;
export const DEMO_HREF = '/chords/play?demo=twinkle';
/** 試聽：只聽和弦伴奏，不數預備拍 */
export const listenHref = (href: string) => `${href}&listen=1`;

const INSTRUMENT_LABEL = { guitar: '吉他', ukulele: '烏克麗麗' } as const;

/** /chords：和弦練習的入口——示範曲、我的和弦譜、新增和弦譜 */
export function ChordHubPage({ profile }: { profile: InstrumentProfile }) {
  const chordMode = profile.mode === 'chords';
  const instrumentLabel = chordMode ? profile.label : '吉他、烏克麗麗';
  const [store, setStore] = useState<SheetStore | null>(null);
  const [sheets, setSheets] = useState<ChordSheetRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleted, setDeleted] = useState<ChordSheetRecord | null>(null);
  const undoTimer = useRef<number | undefined>(undefined);
  const practice = usePracticeSummaries();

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

  return (
    <div className="chord-lib">
      <header className="chord-lib-head">
        <h1>和弦練習</h1>
        <p className="chord-lib-lead">
          用{instrumentLabel}跟著和弦譜彈：先練示範曲，或貼上自己的和弦譜，存在這台裝置上隨時回來練。
        </p>
      </header>

      <section className="chord-demo" aria-labelledby="chord-demo-title">
        <div className="chord-demo-body">
          <span className="chord-demo-tag">示範曲</span>
          <h2 id="chord-demo-title">〈小星星〉</h2>
          <p>只用三個和弦，適合第一次跟彈。</p>
          <PracticeLine summary={practice?.get('demo:twinkle')} />
          <ul className="chord-chips" aria-label="用到的和弦">
            {['C', 'F', 'G'].map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </div>
        <div className="chord-demo-actions">
          <Link to={listenHref(DEMO_HREF)} className="btn lg" aria-label="試聽示範曲〈小星星〉">
            🎧 試聽
          </Link>
          <Link to={DEMO_HREF} className="btn primary lg">
            開始練示範曲
          </Link>
        </div>
      </section>

      <section className="chord-demo chord-tab" aria-labelledby="chord-tab-title">
        <div className="chord-demo-body">
          <span className="chord-demo-tag">指彈</span>
          <h2 id="chord-tab-title">TAB 指彈</h2>
          <p>TAB 節奏遊戲：音符沿著弦飛向判定線，看著指板和 TAB 彈，彈中就亮。先玩內建示範曲「歡樂頌」，也能開 TAB 譜（Guitar Pro、MusicXML）或我的曲子。</p>
        </div>
        <div className="chord-demo-actions">
          <Link to="/tab?demo=1" className="btn primary lg">
            先玩示範曲
          </Link>
          <Link to="/tab" className="btn lg">
            開自己的譜
          </Link>
        </div>
      </section>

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
            <div className="chord-empty-icon" aria-hidden>
              📝
            </div>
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

      <PracticeRecordsFooter />
      {/* 吉他、烏克麗麗的練習紀錄（TAB 節奏成績＋和弦跟彈摘要）在 /practice；不另外加導覽列項目 */}
      <p className="muted small chord-hub-records-link">
        <Link to="/practice">練習紀錄 →</Link> 看 TAB 跟彈的節奏成績和這裡的和弦跟彈摘要。
      </p>
    </div>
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
