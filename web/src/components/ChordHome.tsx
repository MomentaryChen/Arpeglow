import { Suspense, type ReactNode } from 'react';
import type { InstrumentProfile } from '@arpeglow/midi-core/instrumentProfiles';
import { Link } from '../router';
import { chordShape, type ChordShape } from '@arpeglow/midi-core/chordShapes';
import { ChordDiagram } from './ChordDiagram';

/** 首頁示範的三個入門和弦；吉他 F 用簡單按法（xx3211） */
function starterShapes(instrument: 'guitar' | 'ukulele'): ChordShape[] {
  return ['C', 'F', 'G']
    .map((name) => chordShape(name, instrument, { easy: instrument === 'guitar' && name === 'F' }))
    .filter((s): s is ChordShape => s !== null);
}

const DEMO_HREF = '/chords/play?demo=twinkle';

/**
 * 和弦模式（吉他、烏克麗麗）的首頁：取代 MIDI 的主視覺與搜尋。
 * 不呼叫任何 API，不需要先同意；不出現找 MIDI、YouTube 影片與 MIDI 相關卡片。
 * 依樂器寫：
 * - 吉他：和弦跟彈與 TAB 指彈一樣重要，主要按鈕「開始練習」到練習頁（/chords）挑一種
 * - 烏克麗麗：和弦與刷法優先、邊彈邊唱，主要按鈕直接開示範曲；TAB 指彈只在下面提一行
 * 練習頁已經有的入口（和弦跟彈、我的和弦譜、TAB 指彈）不在這裡再放一次卡片。
 */
/** recent：「最近看過」（App 傳進來，放在第一屏下面） */
export function ChordHome({ profile, recent }: { profile: InstrumentProfile; recent?: ReactNode }) {
  const kind = profile.id === 'ukulele' ? 'ukulele' : 'guitar';
  const shapes = starterShapes(kind);
  const ukulele = kind === 'ukulele';
  return (
    <>
      <section className="hero chord-hero" data-instrument={kind}>
        {ukulele ? (
          <h1>
            拿起烏克麗麗，<em>邊彈邊唱</em>
          </h1>
        ) : (
          <h1>
            拿起{profile.label}，<em>跟著刷</em>
          </h1>
        )}
        <p className="lead">
          {ukulele
            ? '四根弦、和弦好按：看著和弦圖按好，跟著刷法換和弦，邊彈邊唱。先從最常用的三個和弦開始。'
            : '看著和弦圖按好，跟著節拍刷；想彈旋律就照 TAB 譜指彈。先從最常用的三個和弦開始。'}
        </p>
        <div className="chord-row" aria-label={`${profile.label}入門和弦`} role="group">
          {shapes.map((s) => (
            <ChordDiagram key={s.chord} shape={s} instrumentLabel={profile.label} instrument={kind} />
          ))}
        </div>
        <div className="hero-actions">
          {ukulele ? (
            <>
              <Link to={DEMO_HREF} className="btn primary lg">
                開始練示範曲〈小星星〉
              </Link>
              <Link to="/chords" className="btn lg">
                開始練習
              </Link>
            </>
          ) : (
            <>
              <Link to="/chords" className="btn primary lg">
                開始練習
              </Link>
              <Link to={DEMO_HREF} className="btn lg">
                開始練示範曲〈小星星〉
              </Link>
            </>
          )}
        </div>
        <p className="chord-tuner-line">
          {ukulele ? (
            <>
              烏克麗麗的弦很容易跑音，每次彈之前<Link to="/tuner">先調音</Link>。
            </>
          ) : (
            <>
              第一次？<Link to="/tuner">先調音</Link>，把 6 根弦調準再開始。
            </>
          )}
        </p>
      </section>

      {recent && <Suspense fallback={null}>{recent}</Suspense>}

      <div className="features chord-features">
        {ukulele && (
          <div className="feature">
            <div className="feature-icon" aria-hidden>
              🎤
            </div>
            <h2>和弦與刷法</h2>
            <p>和弦譜跟著節拍往前走，換和弦前先提示下一個按法，還會照刷法刷給你聽。貼上歌詞和弦譜，就能邊彈邊唱。</p>
            <Link to="/chords" className="btn">
              去練習 →
            </Link>
          </div>
        )}
        <div className="feature">
          <div className="feature-icon" aria-hidden>
            🔍
          </div>
          <h2>找譜</h2>
          <p>還沒有和弦譜？用歌名找一份，帶回來就能跟著彈。</p>
          <Link to="/chords/find" className="btn">
            去找譜 →
          </Link>
        </div>
        <div className="feature">
          <div className="feature-icon" aria-hidden>
            🎯
          </div>
          <h2>調音器</h2>
          <p>
            {ukulele
              ? '用麥克風聽每一根弦，告訴你要轉緊還是轉鬆；4 弦是高音 G 或低音 G 都可以選。'
              : '用麥克風聽每一根弦，告訴你要轉緊還是轉鬆，調準了再開始彈。'}
          </p>
          <Link to="/tuner" className="btn">
            打開調音器 →
          </Link>
        </div>
        {ukulele && (
          <div className="feature">
            <div className="feature-icon" aria-hidden>
              📈
            </div>
            <h2>練習紀錄</h2>
            <p>每次跟彈都記在這台裝置上：練了幾次、換和弦準不準，看得到自己的進步。</p>
            <Link to="/practice" className="btn">
              看紀錄 →
            </Link>
          </div>
        )}
      </div>
      {ukulele && (
        <p className="chord-tab-line muted small">
          也想彈旋律？<Link to="/tab?demo=1">試試 TAB 指彈 →</Link>
        </p>
      )}
    </>
  );
}
