import { Suspense, type ReactNode } from 'react';
import type { InstrumentProfile } from '@arpeglow/midi-core/instrumentProfiles';
import { instrumentName } from '@arpeglow/midi-core/music/messages';
import { chordShape, type ChordShape } from '@arpeglow/midi-core/chordShapes';
import { rich, useMessages } from '../i18n';
import { Link } from '../router';
import { useMediaQuery } from '../useMediaQuery';
import { ChordDiagram } from './ChordDiagram';
import { Icon } from './Icon';
import { ChordChart, SongLines } from './art/StringArt';
import { chordHomeMessages } from './chordHome.messages';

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
  const t = useMessages(chordHomeMessages);
  const kind = profile.id === 'ukulele' ? 'ukulele' : 'guitar';
  const ukulele = kind === 'ukulele';
  const narrow = useMediaQuery('(max-width: 760px)');
  const name = instrumentName(kind);
  const em = (text: string) => <em>{text}</em>;
  const note = (text: string) => <span className="note-text">{text}</span>;
  const tuner = (text: string) => <Link to="/tuner">{text}</Link>;
  const chords = (
    <div className="chord-row" aria-label={t.starterChords(name)} role="group">
      {starterShapes(kind).map((s) => (
        <ChordDiagram key={s.chord} shape={s} instrumentLabel={name} instrument={kind} />
      ))}
    </div>
  );
  return (
    <div className="home" data-instrument={kind}>
      {ukulele ? (
        <div className="desk ukulele-stack">
          <section className="paper home-sheet">
            <h1 className="home-title">{rich(t.ukuleleTitle(em))}</h1>
            <p className="home-lead">{t.ukuleleLead}</p>
            <p className="home-song">
              {t.twinkle} <small>{t.demoSong}</small>
            </p>
            <div className="ukulele-page">
              <SongLines max={narrow ? 3 : 4} />
              {chords}
            </div>
          </section>
          <Link to={TAB_DEMO_HREF} className="tab-slip">
            <strong>{t.melodyAsk}</strong>
            <span>{t.melodyTry}</span>
          </Link>
        </div>
      ) : (
        <div className="desk guitar-stack">
          <Link to={TAB_DEMO_HREF} className="edge far">
            {t.odeToJoy} <small>{t.tabDemoSong}</small>
          </Link>
          <Link to="/chords/find" className="edge">
            {t.findSheets} <small>{t.findSheetsHint}</small>
          </Link>
          <section className="paper home-sheet">
            <div className="guitar-head">
              <div>
                <h1 className="home-title">{rich(t.guitarTitle(name, em))}</h1>
                <p className="home-lead">{t.guitarLead}</p>
                <p className="home-song">
                  {t.twinkle} <small>{t.demoSong}</small>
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
                <Icon name="play" /> {t.startDemo}
              </Link>
              <Link to="/chords" className="btn">
                {t.start}
              </Link>
            </>
          ) : (
            <>
              <Link to="/chords" className="btn primary">
                <Icon name="play" /> {t.start}
              </Link>
              <Link to={DEMO_HREF} className="btn">
                {t.startDemo}
              </Link>
            </>
          )}
          <p className="desk-bar-note">{rich(ukulele ? t.tuneUkulele(note, tuner) : t.tuneGuitar(note, tuner))}</p>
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
            <h2>{t.course.title}</h2>
            <p>{ukulele ? t.course.ukulele : t.course.guitar}</p>
            <Link to="/chords#course">{t.course.link}</Link>
          </div>
          <div>
            <h2>{t.drills.title}</h2>
            <p>{t.drills.text}</p>
            <Link to="/drills">{t.drills.link}</Link>
          </div>
          {ukulele && (
            <div>
              <h2>{t.chords.title}</h2>
              <p>{t.chords.text}</p>
              <Link to="/chords">{t.chords.link}</Link>
            </div>
          )}
          <div>
            <h2>{t.find.title}</h2>
            <p>{t.find.text}</p>
            <Link to="/chords/find">{t.find.link}</Link>
          </div>
          <div>
            <h2>{t.tuner.title}</h2>
            <p>{ukulele ? t.tuner.ukulele : t.tuner.guitar}</p>
            <Link to="/tuner">{t.tuner.link}</Link>
          </div>
          <div>
            <h2>{t.history.title}</h2>
            <p>{t.history.text}</p>
            <Link to="/practice">{t.history.link}</Link>
          </div>
        </section>
      </div>
    </div>
  );
}
