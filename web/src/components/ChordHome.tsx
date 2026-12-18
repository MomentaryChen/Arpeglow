import { Suspense, type ReactNode } from 'react';
import type { InstrumentProfile } from '@arpeglow/midi-core/instrumentProfiles';
import { Link } from '../router';
import { chordShape, type ChordShape } from '@arpeglow/midi-core/chordShapes';
import { ChordDiagram } from './ChordDiagram';
import { InstrumentIcon } from './InstrumentIcon';

/** 首頁示範的三個入門和弦；吉他 F 用簡單按法（xx3211） */
function starterShapes(instrument: 'guitar' | 'ukulele'): ChordShape[] {
  return ['C', 'F', 'G']
    .map((name) => chordShape(name, instrument, { easy: instrument === 'guitar' && name === 'F' }))
    .filter((s): s is ChordShape => s !== null);
}

/**
 * 和弦模式（吉他、烏克麗麗）的首頁：取代 MIDI 的主視覺與搜尋。
 * 不呼叫任何 API，不需要先同意；不出現找 MIDI、YouTube 影片與 MIDI 相關卡片。
 */
/** recent：「最近看過」（App 傳進來，放在第一屏下面） */
export function ChordHome({ profile, recent }: { profile: InstrumentProfile; recent?: ReactNode }) {
  const kind = profile.id === 'ukulele' ? 'ukulele' : 'guitar';
  const shapes = starterShapes(kind);
  return (
    <>
      <section className="hero chord-hero">
        <h1>
          拿起{profile.label}，<em>跟著刷</em>
        </h1>
        <p className="lead">看著和弦圖按好，跟著節拍刷。先從最常用的三個和弦開始。</p>
        <div className="chord-row" aria-label={`${profile.label}入門和弦`} role="group">
          {shapes.map((s) => (
            <ChordDiagram key={s.chord} shape={s} instrumentLabel={profile.label} instrument={kind} />
          ))}
        </div>
        <div className="hero-actions">
          <Link to="/chords/play?demo=twinkle" className="btn primary lg">
            開始練示範曲〈小星星〉
          </Link>
          <Link to="/chords/edit" className="btn lg">
            貼上和弦譜
          </Link>
        </div>
        <p className="chord-tuner-line">
          第一次彈？先用<Link to="/tuner">調音器</Link>把弦調準。
        </p>
      </section>

      {recent && <Suspense fallback={null}>{recent}</Suspense>}

      <div className="features chord-features">
        <div className="feature">
          <div className="feature-icon" aria-hidden>
            <InstrumentIcon id={profile.id} fallback={profile.icon} />
          </div>
          <h2>和弦跟彈</h2>
          <p>和弦譜跟著節拍往前走，換和弦前先提示下一個按法，還會照刷法刷給你聽，照著刷就好。</p>
          <Link to="/chords" className="btn">
            開始跟彈 →
          </Link>
        </div>
        <div className="feature">
          <div className="feature-icon" aria-hidden>
            📝
          </div>
          <h2>我的和弦譜</h2>
          <p>貼上網路上或自己寫的和弦譜，存在這台裝置上，下次打開就能接著練。</p>
          <Link to="/chords/edit" className="btn">
            貼上和弦譜 →
          </Link>
        </div>
        <div className="feature">
          <div className="feature-icon" aria-hidden>
            🎼
          </div>
          <h2>TAB 指彈</h2>
          <p>TAB 節奏遊戲：音符沿著弦飛向判定線，彈中就點亮光軌。先玩內建示範曲，也能開 TAB 譜（Guitar Pro、MusicXML）、我的曲子，或把錄音轉成譜。</p>
          <Link to="/tab?demo=1" className="btn">
            先玩示範曲 →
          </Link>
        </div>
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
          <p>用麥克風聽每一根弦，告訴你要轉緊還是轉鬆，調準了再開始彈。</p>
          <Link to="/tuner" className="btn">
            打開調音器 →
          </Link>
        </div>
      </div>
    </>
  );
}
