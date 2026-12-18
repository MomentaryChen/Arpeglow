import type { ReactNode } from 'react';
import { Link } from '../router';
import { otherSearchInstruments, SEARCH_INSTRUMENT_LABEL, type PracticeTarget, type SearchInstrument } from '../searchEntry';
import { ConsentTerms } from './ConsentTerms';
import { InstrumentIcon } from './InstrumentIcon';

/**
 * 鋼琴找曲子與吉他、烏克麗麗找譜共用的畫面零件：同意說明、「沒有找到」、「換樂器再找」、外部連結之後的「下載後到練習開啟」。
 * 結果卡片仍然依樂器各自畫（鋼琴：MIDI 連結與授權；吉他、烏克麗麗：拿到譜的難易度）。
 */

/** 搜尋前的同意說明（鋼琴放在視窗裡，找譜頁直接放在頁面上）；按鈕由外面放 */
export function SearchConsentBody({ query, lead }: { query: string; lead: string }) {
  return (
    <>
      <h2>開始搜尋前，請先同意</h2>
      <p className="consent-q">
        即將搜尋：<strong>{query}</strong>
      </p>
      <p>{lead}開始使用前，請閱讀並同意：</p>
      <ConsentTerms />
    </>
  );
}

/** 一部相關的影片都沒有 */
export function SearchEmpty({ icon, children }: { icon: ReactNode; children?: ReactNode }) {
  return (
    <div className="empty-state" data-testid="search-empty">
      <div className="big">{icon}</div>
      <strong>沒有找到相關影片</strong>
      試試英文歌名、原曲名稱，或加上作曲者 / 歌手名字。
      {children}
    </div>
  );
}

/** 鋼琴找不到 MIDI 時的備案：把音檔轉成 MIDI（Beta） */
export function TranscribeFallback() {
  return (
    <p className="search-fallback" data-testid="transcribe-fallback">
      找不到 MIDI？<Link to="/transcribe">把音檔轉成 MIDI</Link>（Beta，準確度有限）
    </p>
  );
}

/**
 * 換樂器再找：同一個歌名，按了才用那個樂器搜尋一次（每次搜尋都會用到本站的配額，所以不會自動搜）。
 * 不切換網站的樂器模式；mode 有給時（結果的樂器跟網站的樂器不同）另外提供「切換到 X 模式」。
 */
export function SearchSwitchRow({
  current,
  onPick,
  mode,
}: {
  /** 這次結果是用哪個樂器搜的 */
  current: SearchInstrument;
  onPick: (id: SearchInstrument) => void;
  /** 網站目前的樂器跟 current 不同：顯示切換的按鈕 */
  mode?: { siteLabel: string; onSwitch: () => void } | null;
}) {
  const label = SEARCH_INSTRUMENT_LABEL[current];
  return (
    <div className="search-switch" role="group" aria-label="換樂器再找" data-testid="search-switch">
      <span className="search-switch-label">換樂器再找：</span>
      {otherSearchInstruments(current).map((id) => (
        <button key={id} type="button" className="btn small" onClick={() => onPick(id)} data-instrument={id}>
          <InstrumentIcon id={id} /> {SEARCH_INSTRUMENT_LABEL[id]}
        </button>
      ))}
      <span className="search-switch-note muted small">按了才會用那個樂器搜尋同一個歌名</span>
      {mode && (
        <span className="search-switch-mode">
          <span className="muted small">
            這些是{label}的結果，網站還是{mode.siteLabel}模式。
          </span>
          <button type="button" className="btn small primary" onClick={mode.onSwitch}>
            切換到{label}模式
          </button>
        </span>
      )}
    </div>
  );
}

/** 從外部連結回來：下載後到哪裡練（本站不替你下載第三方的檔案） */
export function AfterDownloadHint({ target, primary = true }: { target: PracticeTarget; primary?: boolean }) {
  return (
    <div className="side-card after-download" role="status" data-testid="after-download">
      <h3>下載後到練習開啟</h3>
      <p className="desc">{target.hint}</p>
      <Link to={target.href} className={`btn${primary ? ' primary' : ''}`}>
        {target.label} →
      </Link>
    </div>
  );
}
