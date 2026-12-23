import { lazy, Suspense, type ReactNode } from 'react';
import { Link } from '../router';
import { useMediaQuery } from '../useMediaQuery';
import { Icon } from './Icon';

// 大譜表是畫出來的裝飾，不該擋住首頁的入口 JS：另外打包，載好之前先留好一樣高的位置
const PianoScore = lazy(() => import('./art/PianoScore'));

/** 範例關鍵字：寫死的示範，不是統計出來的熱門排行（同意前不能呼叫 API） */
export const EXAMPLE_QUERIES = ['Canon in D', 'River Flows in You', 'Für Elise', 'Clair de Lune', 'Merry Christmas Mr. Lawrence'];

/**
 * 鋼琴首頁：桌面上攤開的一頁大譜表（示範曲〈歡樂頌〉），右邊露出其他紙的書籤頁（找曲子、音檔轉 MIDI、介紹），
 * 下緣一條樂器色放主要按鈕。練習是正門；搜尋與轉譜是還沒有曲子時的下一步。
 * - 第一次來（尚未同意）：多一張靜態的說明。
 * - 已經用過（已同意）：不放說明，children 接著顯示最近看過與推薦影片。
 */
export function Hero({
  compact,
  ready,
  search,
  onExample,
  onFind,
  top,
  children,
}: {
  /** 放在紙上方的內容（第一次來的「你彈什麼？」） */
  top?: ReactNode;
  compact: boolean;
  ready: boolean;
  search: ReactNode;
  onExample: (q: string) => void;
  /** 「找曲子」書籤：游標放進下面的搜尋框 */
  onFind: () => void;
  /** 放在搜尋下面的其他紙（最近看過、推薦影片） */
  children?: ReactNode;
}) {
  const narrow = useMediaQuery('(max-width: 760px)');
  const barsPerLine = narrow ? 2 : 4;
  return (
    <div className="home">
      <div className="desk">
        {top}
        <div className="piano-stack">
          <section className="paper home-sheet">
            <h1 className="home-title">
              打開琴，<em>跟著彈</em>
            </h1>
            <p className="home-lead">看著瀑布音符或五線譜，用螢幕鍵盤、電腦鍵盤、麥克風或 MIDI 琴跟著彈。沒有檔案，就從這一頁開始。</p>
            <p className="home-song">
              歡樂頌 <small>示範曲</small>
            </p>
            <Suspense fallback={<div style={{ aspectRatio: `${8 + barsPerLine * 21} / 46.8` }} />}>
              <PianoScore barsPerLine={barsPerLine} lines={2} />
            </Suspense>
          </section>
          <button type="button" className="edge" onClick={onFind}>
            找曲子
          </button>
          <Link to="/transcribe" className="edge">
            音檔轉 MIDI
          </Link>
          <Link to="/intro" className="edge">
            功能介紹
          </Link>
        </div>
      </div>

      <div className="desk-bar">
        <div className="desk desk-bar-inner">
          <Link to="/midi" className="btn primary">
            <Icon name="play" /> 開始練習
          </Link>
          <Link to="/practice" className="btn">
            練習紀錄
          </Link>
          <p className="desk-bar-note">
            <span className="note-text">自己的曲子也能練：</span>
            <Link to="/transcribe">把音檔轉成 MIDI</Link>
          </p>
        </div>
      </div>

      <div className="desk home-more">
        <section className="home-paper get-song">
          <h2>還沒有曲子？</h2>
          <p>用歌名找 MIDI：搜尋 Synthesia、鋼琴教學等影片，標出附有 MIDI 下載連結的。</p>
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

        {children}

        {ready && !compact && (
          <section className="home-paper">
            <div className="home-notes">
              <div>
                <h2>跟著彈</h2>
                <p>彈對彈錯直接標在譜上，並記下每次的正確率，練完在練習紀錄看進步。</p>
              </div>
              <div>
                <h2>yt2MIDI 找曲子</h2>
                <p>只做搜尋與導連，不儲存任何檔案，並提示每首的授權資訊。</p>
              </div>
              <div>
                <h2>音檔轉 MIDI</h2>
                <p>上傳你有權使用的音檔，或錄下 YouTube 影片的聲音（Beta），在瀏覽器裡用 AI 轉成 MIDI。聲音不會上傳到伺服器。</p>
              </div>
            </div>
            <p className="more-intro">
              <Link to="/intro">看完整功能介紹與操作說明 →</Link>
            </p>
          </section>
        )}
      </div>
    </div>
  );
}
