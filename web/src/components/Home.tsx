import { lazy, Suspense, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { rich, useMessages, withMessages } from '../i18n';
import { Link } from '../router';
import { pianoSearchUrl } from '../searchEntry';
import { useMediaQuery } from '../useMediaQuery';
import { pickScoreLayout, scoreHeight, scoreWidth } from './art/scoreLayout';
import { homeMessages } from './home.messages';
import { Icon } from './Icon';

// 大譜表是畫出來的裝飾，不該擋住首頁的入口 JS：另外打包，載好之前先留好一樣高的位置
const PianoScore = lazy(withMessages(() => import('./art/PianoScore')));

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
  const t = useMessages(homeMessages);
  const narrow = useMediaQuery('(max-width: 760px)');
  return (
    <div className="home">
      <div className="desk">
        {top}
        <div className="piano-stack">
          <section className="paper home-sheet">
            <h1 className="home-title">{rich(t.title((text) => <em>{text}</em>))}</h1>
            <p className="home-lead">{t.lead}</p>
            <p className="home-song">
              {t.song} <small>{t.demo}</small>
            </p>
            <HomeScore narrow={narrow} />
          </section>
          <Link to={pianoSearchUrl('')} className="edge">
            {t.find} <small>{t.findBy}</small>
          </Link>
          <Link to="/transcribe" className="edge">
            {t.transcribe}
          </Link>
          <Link to="/intro" className="edge">
            {t.intro}
          </Link>
        </div>
      </div>

      <div className="desk-bar">
        <div className="desk desk-bar-inner">
          <Link to="/midi" className="btn primary">
            <Icon name="play" /> {t.start}
          </Link>
          <Link to="/practice" className="btn">
            {t.history}
          </Link>
          <Link to="/drills" className="btn">
            {t.drills}
          </Link>
          <p className="desk-bar-note">
            <span className="note-text">{t.own}</span>
            <Link to="/transcribe">{t.ownLink}</Link>
          </p>
        </div>
      </div>

      {notes && (
        <div className="desk home-more">
          <section className="home-paper">
            <div className="home-notes">
              <div>
                <h2>{t.noteFollow}</h2>
                <p>{t.noteFollowText}</p>
              </div>
              <div>
                <h2>{t.noteFind}</h2>
                <p>{t.noteFindText}</p>
              </div>
              <div>
                <h2>{t.transcribe}</h2>
                <p>{t.noteTranscribeText}</p>
              </div>
            </div>
            <p className="more-intro">
              <Link to="/intro">{t.more}</Link>
            </p>
          </section>
        </div>
      )}
    </div>
  );
}
