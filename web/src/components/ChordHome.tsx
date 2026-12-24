import { Suspense, type ReactNode } from 'react';
import type { InstrumentProfile } from '@arpeglow/midi-core/instrumentProfiles';
import { chordShape, type ChordShape } from '@arpeglow/midi-core/chordShapes';
import { Link } from '../router';
import { useMediaQuery } from '../useMediaQuery';
import { ChordDiagram } from './ChordDiagram';
import { Icon } from './Icon';
import { ChordChart, SongLines } from './art/StringArt';

/** 首頁示範的三個入門和弦（〈小星星〉用到的）；吉他 F 用簡單按法（xx3211） */
function starterShapes(instrument: 'guitar' | 'ukulele'): ChordShape[] {
  return ['C', 'F', 'G']
    .map((name) => chordShape(name, instrument, { easy: instrument === 'guitar' && name === 'F' }))
    .filter((s): s is ChordShape => s !== null);
}

const DEMO_HREF = '/chords/play?demo=twinkle';
const TAB_DEMO_HREF = '/tab?demo=1';

/**
 * 和弦模式（吉他、烏克麗麗）的首頁：桌面上的紙，兩種樂器攤開的是不同的譜。
 * 不呼叫任何 API，不需要先同意；不出現找 MIDI、YouTube 影片與 MIDI 相關內容。
 * - 吉他：一張和弦譜（和弦圖一排＋小節與刷弦記號），後面疊著 TAB 與找譜兩張；主要按鈕「開始練習」到練習頁挑一種
 * - 烏克麗麗：歌本的一頁，歌詞最大、和弦寫在字上面；主要按鈕直接開示範曲，TAB 指彈是夾在旁邊的一張
 * recent：「最近看過」（App 傳進來，放在第一張紙下面）
 */
export function ChordHome({ profile, recent }: { profile: InstrumentProfile; recent?: ReactNode }) {
  const kind = profile.id === 'ukulele' ? 'ukulele' : 'guitar';
  const ukulele = kind === 'ukulele';
  const narrow = useMediaQuery('(max-width: 760px)');
  const chords = (
    <div className="chord-row" aria-label={`${profile.label}入門和弦`} role="group">
      {starterShapes(kind).map((s) => (
        <ChordDiagram key={s.chord} shape={s} instrumentLabel={profile.label} instrument={kind} />
      ))}
    </div>
  );
  return (
    <div className="home" data-instrument={kind}>
      {ukulele ? (
        <div className="desk ukulele-stack">
          <section className="paper home-sheet">
            <h1 className="home-title">
              拿起烏克麗麗，<em>邊彈邊唱</em>
            </h1>
            <p className="home-lead">四根弦、和弦好按：看著和弦圖按好，跟著刷法換和弦，邊彈邊唱。</p>
            <p className="home-song">
              小星星 <small>示範曲</small>
            </p>
            <div className="ukulele-page">
              <SongLines max={narrow ? 3 : 4} />
              {chords}
            </div>
          </section>
          <Link to={TAB_DEMO_HREF} className="tab-slip">
            <strong>也想彈旋律？</strong>
            <span>試試 TAB 指彈 →</span>
          </Link>
        </div>
      ) : (
        <div className="desk guitar-stack">
          <Link to={TAB_DEMO_HREF} className="edge far">
            歡樂頌 <small>TAB 指彈的示範曲</small>
          </Link>
          <Link to="/chords/find" className="edge">
            找譜 <small>用歌名找和弦譜或 TAB</small>
          </Link>
          <section className="paper home-sheet">
            <div className="guitar-head">
              <div>
                <h1 className="home-title">
                  拿起{profile.label}，<em>跟著刷</em>
                </h1>
                <p className="home-lead">看著和弦圖按好，跟著節拍刷；想彈旋律就照 TAB 譜指彈。先從最常用的三個和弦開始。</p>
                <p className="home-song">
                  小星星 <small>示範曲</small>
                </p>
              </div>
              {chords}
            </div>
            <ChordChart perLine={narrow ? 2 : 4} maxLines={narrow ? 3 : undefined} />
          </section>
        </div>
      )}

      <div className="desk-bar">
        <div className={`desk desk-bar-inner${ukulele ? ' ukulele-bar' : ''}`}>
          {ukulele ? (
            <>
              <Link to={DEMO_HREF} className="btn primary">
                <Icon name="play" /> 開始練示範曲〈小星星〉
              </Link>
              <Link to="/chords" className="btn">
                開始練習
              </Link>
            </>
          ) : (
            <>
              <Link to="/chords" className="btn primary">
                <Icon name="play" /> 開始練習
              </Link>
              <Link to={DEMO_HREF} className="btn">
                開始練示範曲〈小星星〉
              </Link>
            </>
          )}
          <p className="desk-bar-note">
            <span className="note-text">{ukulele ? '弦很容易跑音，每次彈之前' : '第一次？把 6 根弦調準再開始，'}</span>
            <Link to="/tuner">先調音</Link>
          </p>
        </div>
      </div>

      <div className="desk home-more">
        {recent && (
          <div className="home-paper">
            <Suspense fallback={null}>{recent}</Suspense>
          </div>
        )}
        <section className="home-paper home-notes">
          <div>
            <h2>入門課程</h2>
            <p>{ukulele ? '從 C、G7 兩個和弦開始，一課唱會一首歌。' : '從 Em、D 兩個和弦開始，刷和弦和 TAB 旋律各有一條路。'}</p>
            <Link to="/chords#course">從第一課開始 →</Link>
          </div>
          <div>
            <h2>小練習</h2>
            <p>不用選曲子，每個約兩分鐘：練刷弦的拍子，或在指板上找音。</p>
            <Link to="/drills">去小練習 →</Link>
          </div>
          {ukulele && (
            <div>
              <h2>和弦與刷法</h2>
              <p>和弦譜跟著節拍往前走，換和弦前先提示下一個按法，還會照刷法刷給你聽。貼上歌詞和弦譜，就能邊彈邊唱。</p>
              <Link to="/chords">去練習 →</Link>
            </div>
          )}
          <div>
            <h2>找譜</h2>
            <p>還沒有和弦譜？用歌名找一份，帶回來就能跟著彈。</p>
            <Link to="/chords/find">去找譜 →</Link>
          </div>
          <div>
            <h2>調音器</h2>
            <p>
              {ukulele
                ? '用麥克風聽每一根弦，告訴你要轉緊還是轉鬆；4 弦是高音 G 或低音 G 都可以選。'
                : '用麥克風聽每一根弦，告訴你要轉緊還是轉鬆，調準了再開始彈。'}
            </p>
            <Link to="/tuner">打開調音器 →</Link>
          </div>
          <div>
            <h2>練習紀錄</h2>
            <p>每次跟彈都記在這台裝置上：練了幾次、換和弦準不準，看得到自己的進步。</p>
            <Link to="/practice">看紀錄 →</Link>
          </div>
        </section>
      </div>
    </div>
  );
}
