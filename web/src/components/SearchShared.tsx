import type { ReactNode } from 'react';
import { instrumentName } from '@arpeglow/midi-core/music/messages';
import { rich, useMessages } from '../i18n';
import { Link } from '../router';
import { otherSearchInstruments, type PracticeTarget, type SearchInstrument } from '../searchEntry';
import { ConsentTerms } from './ConsentTerms';
import { InstrumentIcon } from './InstrumentIcon';
import { searchSharedMessages } from './searchShared.messages';

/**
 * 鋼琴找曲子與吉他、烏克麗麗找譜共用的畫面零件：同意說明、「沒有找到」、「換樂器再找」、外部連結之後的「下載後到練習開啟」。
 * 結果卡片仍然依樂器各自畫（鋼琴：MIDI 連結與授權；吉他、烏克麗麗：拿到譜的難易度）。
 */

/** 搜尋前的同意說明（鋼琴放在視窗裡，找譜頁直接放在頁面上）；lead：條款清單前面的一段，按鈕由外面放 */
export function SearchConsentBody({ query, lead }: { query: string; lead: string }) {
  const t = useMessages(searchSharedMessages);
  return (
    <>
      <h2>{t.consentTitle}</h2>
      <p className="consent-q">{rich(t.consentQuery((text) => <strong>{text}</strong>, query))}</p>
      <p>{lead}</p>
      <ConsentTerms />
    </>
  );
}

/** 一部相關的影片都沒有 */
export function SearchEmpty({ icon, children }: { icon: ReactNode; children?: ReactNode }) {
  const t = useMessages(searchSharedMessages);
  return (
    <div className="empty-state" data-testid="search-empty">
      <div className="big">{icon}</div>
      <strong>{t.emptyTitle}</strong>
      {t.emptyText}
      {children}
    </div>
  );
}

/** 鋼琴找不到 MIDI 時的備案：把音檔轉成 MIDI（Beta） */
export function TranscribeFallback() {
  const t = useMessages(searchSharedMessages);
  return (
    <p className="search-fallback" data-testid="transcribe-fallback">
      {rich(t.fallback((text) => <Link to="/transcribe">{text}</Link>))}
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
  /** 網站目前的樂器（site，樂器 id）跟 current 不同：顯示切換的按鈕 */
  mode?: { site: string; onSwitch: () => void } | null;
}) {
  const t = useMessages(searchSharedMessages);
  return (
    <div className="search-switch" role="group" aria-label={t.switchLabel} data-testid="search-switch">
      <span className="search-switch-label">{t.switchLead}</span>
      {otherSearchInstruments(current).map((id) => (
        <button key={id} type="button" className="btn small" onClick={() => onPick(id)} data-instrument={id}>
          <InstrumentIcon id={id} /> {instrumentName(id)}
        </button>
      ))}
      <span className="search-switch-note muted small">{t.switchNote}</span>
      {mode && (
        <span className="search-switch-mode">
          <span className="muted small">{t.switchModeNote(instrumentName(current), instrumentName(mode.site))}</span>
          <button type="button" className="btn small primary" onClick={mode.onSwitch}>
            {t.switchMode(instrumentName(current))}
          </button>
        </span>
      )}
    </div>
  );
}

/** 從外部連結回來：下載後到哪裡練（本站不替你下載第三方的檔案） */
export function AfterDownloadHint({ target, primary = true }: { target: PracticeTarget; primary?: boolean }) {
  const t = useMessages(searchSharedMessages);
  const { open, hint } = t.practice[target.to];
  return (
    <div className="side-card after-download" role="status" data-testid="after-download">
      <h3>{t.afterTitle}</h3>
      <p className="desc">{hint}</p>
      <Link to={target.href} className={`btn${primary ? ' primary' : ''}`}>
        {open}
      </Link>
    </div>
  );
}
