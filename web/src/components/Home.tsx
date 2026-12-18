import type { ReactNode } from 'react';
import { Link } from '../router';

/** 範例關鍵字：寫死的示範，不是統計出來的熱門排行（同意前不能呼叫 API） */
export const EXAMPLE_QUERIES = ['Canon in D', 'River Flows in You', 'Für Elise', 'Clair de Lune', 'Merry Christmas Mr. Lawrence'];

/**
 * 首頁上半部。練習是正門；搜尋與轉譜是還沒有曲子時的下一步。
 * - 第一次來（尚未同意）：完整介紹三個功能與使用步驟，全部是靜態內容。
 * - 已經用過（已同意）：精簡版，只留練習入口和找曲子，下面接著顯示推薦影片。
 */
export function Hero({
  compact,
  ready,
  search,
  onExample,
  top,
}: {
  /** 放在主標題上方的內容（第一次來的「你彈什麼？」） */
  top?: ReactNode;
  compact: boolean;
  ready: boolean;
  search: ReactNode;
  onExample: (q: string) => void;
}) {
  return (
    <>
      <section className={`hero${compact ? ' compact' : ''}`}>
        {top}
        <h1>
          打開琴，<em>跟著彈</em>
        </h1>
        <p className="lead">
          看著瀑布音符，用螢幕鍵盤、電腦鍵盤、麥克風或 MIDI 琴跟著彈。沒有檔案也能先練示範曲「歡樂頌」。
        </p>
        <div className="hero-actions">
          <Link to="/midi" className="btn primary lg">
            開始練習
          </Link>
          <Link to="/practice" className="btn lg">
            練習紀錄
          </Link>
        </div>
        <div className="get-song">
          <h2>還沒有曲子？</h2>
          <p>
            用歌名找 MIDI，或<Link to="/transcribe">把音檔轉成 MIDI</Link>。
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
        </div>
      </section>

      {ready && !compact && (
        <>
          <div className="features">
            <div className="feature">
              <div className="feature-icon" aria-hidden>
                🎹
              </div>
              <h2>練習</h2>
              <p>看著瀑布音符或五線譜，用螢幕鍵盤、電腦鍵盤、麥克風或 MIDI 琴跟著彈，彈對彈錯直接標在譜上。沒有檔案也能先練示範曲「歡樂頌」，並記下每次的正確率。</p>
              <Link to="/midi" className="btn">
                開始練習 →
              </Link>
            </div>
            <div className="feature">
              <div className="feature-icon" aria-hidden>
                🔍
              </div>
              <h2>yt2MIDI 找曲子</h2>
              <p>
                搜尋 Synthesia、鋼琴教學等影片，標出說明裡有 MIDI 下載連結的影片，並提示授權資訊。本站只做搜尋與導連，不儲存任何檔案。
              </p>
            </div>
            <div className="feature">
              <div className="feature-icon green" aria-hidden>
                🎙
              </div>
              <h2>音檔轉 MIDI</h2>
              <p>上傳你有權使用的音檔，或錄下 YouTube 影片的聲音（Beta），用 AI 在瀏覽器裡轉成 MIDI，可以試聽、比對原音再下載。聲音不會上傳到伺服器。</p>
              <Link to="/transcribe" className="btn">
                開始轉譜 →
              </Link>
            </div>
          </div>

          <h2 className="section-title">怎麼用</h2>
          <ol className="steps">
            <li>
              <div>
                <strong>開始練習</strong>
                <span>沒有檔案就先練示範曲</span>
              </div>
            </li>
            <li>
              <div>
                <strong>換一首</strong>
                <span>用 yt2MIDI 找，或把音檔轉成 MIDI</span>
              </div>
            </li>
            <li>
              <div>
                <strong>看進步</strong>
                <span>練完的正確率在練習紀錄</span>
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
