import type { ReactNode } from 'react';
import { Link } from '../router';

/** 範例關鍵字：寫死的示範，不是統計出來的熱門排行（同意前不能呼叫 API） */
export const EXAMPLE_QUERIES = ['Canon in D', 'River Flows in You', 'Für Elise', 'Clair de Lune', 'Merry Christmas Mr. Lawrence'];

/**
 * 首頁上半部。
 * - 第一次來（尚未同意）：完整介紹兩個功能與使用步驟，全部是靜態內容。
 * - 已經用過（已同意）：精簡版，下面接著顯示推薦影片。
 */
export function Hero({
  compact,
  ready,
  search,
  onExample,
}: {
  compact: boolean;
  ready: boolean;
  search: ReactNode;
  onExample: (q: string) => void;
}) {
  return (
    <>
      <section className={`hero${compact ? ' compact' : ''}`}>
        <h1>
          找到創作者分享的 <em>MIDI</em>
        </h1>
        <p className="lead">
          輸入歌名，搜尋 YouTube 上的 MIDI 與鋼琴教學影片，並自動整理影片說明裡作者附上的下載連結。
        </p>
        {search}
        <div className="chips">
          <span className="chips-label">試試看：</span>
          {EXAMPLE_QUERIES.map((q) => (
            <button key={q} type="button" className="chip" onClick={() => onExample(q)}>
              {q}
            </button>
          ))}
        </div>
      </section>

      {!ready ? null : compact ? (
        <Link to="/transcribe" className="promo">
          <span aria-hidden>🎙</span>
          <span>
            <strong>手上有音檔？</strong>
            <span className="muted"> 用 AI 在瀏覽器裡直接轉成 MIDI，檔案不會上傳。</span>
          </span>
          <span className="arrow">音檔轉 MIDI →</span>
        </Link>
      ) : (
        <>
          <div className="features">
            <div className="feature">
              <div className="feature-icon" aria-hidden>
                🔍
              </div>
              <h2>從 YouTube 找 MIDI</h2>
              <p>
                搜尋 Synthesia、鋼琴教學等影片，標出說明裡有 MIDI 下載連結的影片，並提示授權資訊。本站只做搜尋與導連，不儲存任何檔案。
              </p>
            </div>
            <div className="feature">
              <div className="feature-icon green" aria-hidden>
                🎙
              </div>
              <h2>音檔轉 MIDI</h2>
              <p>上傳你有權使用的音檔，用 AI 在瀏覽器裡轉成 MIDI，可以試聽、比對原音再下載。檔案不會上傳到伺服器。</p>
              <Link to="/transcribe" className="btn">
                開始轉譜 →
              </Link>
            </div>
          </div>

          <h2 className="section-title">怎麼用</h2>
          <ol className="steps">
            <li>
              <div>
                <strong>輸入歌名搜尋</strong>
                <span>標出哪些影片附 MIDI 下載連結</span>
              </div>
            </li>
            <li>
              <div>
                <strong>點開影片</strong>
                <span>邊看邊聽，右側整理好作者附的連結</span>
              </div>
            </li>
            <li>
              <div>
                <strong>前往下載</strong>
                <span>本站先做安全檢查，再帶你到原始網站</span>
              </div>
            </li>
          </ol>
          <p className="more-intro">
            <Link to="/intro">看完整功能介紹與操作說明 →</Link>
          </p>
        </>
      )}
    </>
  );
}
