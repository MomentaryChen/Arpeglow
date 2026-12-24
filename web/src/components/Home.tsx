import { lazy, Suspense, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from '../router';
import { pianoSearchUrl } from '../searchEntry';
import { useMediaQuery } from '../useMediaQuery';
import { pickScoreLayout, scoreHeight, scoreWidth } from './art/scoreLayout';
import { Icon } from './Icon';

// 大譜表是畫出來的裝飾，不該擋住首頁的入口 JS：另外打包，載好之前先留好一樣高的位置
const PianoScore = lazy(() => import('./art/PianoScore'));

/**
 * 首頁的大譜表：第一個畫面還有空的高度就多排幾行、放大音符（同一首示範曲），
 * 紙和下緣的「開始練習」都留在第一個畫面裡；放不下就是平常的兩行。
 */
function HomeScore({ narrow }: { narrow: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState(() => pickScoreLayout(narrow, 0, 0));
  // 每次重畫都量一次（上面的「你彈什麼？」收起來時位置會變）；結果一樣就不再重畫
  useLayoutEffect(() => {
    const measure = () => {
      const box = ref.current?.getBoundingClientRect();
      const bar = document.querySelector('.desk-bar')?.getBoundingClientRect();
      if (!box || !bar) return;
      const next = pickScoreLayout(narrow, box.width, innerHeight - (box.top + scrollY) - bar.height);
      setLayout((cur) => (cur.barsPerLine === next.barsPerLine && cur.lines === next.lines ? cur : next));
    };
    measure();
    addEventListener('resize', measure);
    return () => removeEventListener('resize', measure);
  });
  const { barsPerLine, lines } = layout;
  return (
    <div ref={ref}>
      <Suspense fallback={<div style={{ aspectRatio: `${scoreWidth(barsPerLine)} / ${scoreHeight(lines)}` }} />}>
        <PianoScore barsPerLine={barsPerLine} lines={lines} />
      </Suspense>
    </div>
  );
}

/**
 * 鋼琴首頁：桌面上攤開的一頁大譜表（示範曲〈歡樂頌〉），右邊露出其他紙的書籤頁（找曲子、音檔轉 MIDI、介紹），
 * 下緣一條樂器色放主要按鈕。練習是正門；還沒有曲子就翻到「找曲子」那一頁（/find），首頁不搜尋。
 * 第一次來（尚未同意）下面多一張靜態的說明。
 */
export function Hero({
  notes,
  top,
}: {
  /** 顯示靜態的說明 */
  notes: boolean;
  /** 放在紙上方的內容（第一次來的「你彈什麼？」） */
  top?: ReactNode;
}) {
  const narrow = useMediaQuery('(max-width: 760px)');
  return (
    <div className="home">
      <div className="desk">
        {top}
        <div className="piano-stack">
          <section className="paper home-sheet">
            <h1 className="home-title">
              打開琴，<em>跟著彈</em>
            </h1>
            <p className="home-lead">看著五線譜或瀑布音符，用螢幕鍵盤、電腦鍵盤、麥克風或 MIDI 琴跟著彈。沒有檔案，就從這一頁開始。</p>
            <p className="home-song">
              歡樂頌 <small>示範曲</small>
            </p>
            <HomeScore narrow={narrow} />
          </section>
          <Link to={pianoSearchUrl('')} className="edge">
            找曲子 <small>用歌名找 MIDI</small>
          </Link>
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
          <Link to="/drills" className="btn">
            小練習
          </Link>
          <p className="desk-bar-note">
            <span className="note-text">自己的曲子也能練：</span>
            <Link to="/transcribe">把音檔轉成 MIDI</Link>
          </p>
        </div>
      </div>

      {notes && (
        <div className="desk home-more">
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
        </div>
      )}
    </div>
  );
}
