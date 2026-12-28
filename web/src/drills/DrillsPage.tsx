/**
 * /drills：小練習。不用先有曲子，每個約兩分鐘，練完有成績，最佳成績留在這台裝置。
 * 依目前的樂器給不同的練習，不是同一組換名字：
 * - 鋼琴：認音（看譜按琴鍵）、打拍子（看音符與休止符）
 * - 吉他：刷弦拍子（上下刷的箭頭）、指板找音（先記 6、5 弦的根音）
 * - 烏克麗麗：刷法拍子（多一級切音）、四根弦找音（先記 1、2 弦的旋律音）
 * 進行中的練習寫在網址（?d=notes&l=treble），瀏覽器的上一頁會回到清單。每個練習另外打包，五線譜（VexFlow）只有鋼琴會下載。
 */
import { lazy, Suspense, useEffect, useState } from 'react';
import { drillKey, type DrillRecords } from '@arpeglow/midi-core/drillRecords';
import { FRET_LEVELS } from '@arpeglow/midi-core/fretDrill';
import type { ProfileId } from '@arpeglow/midi-core/instrumentProfiles';
import { NOTE_LEVELS } from '@arpeglow/midi-core/noteDrill';
import { TAP_LEVELS } from '@arpeglow/midi-core/tapDrill';
import { useMessages, withMessages } from '../i18n';
import { useInstrument } from '../instrumentMode';
import { Link } from '../router';
import { withMusicFont } from '../transcribe/musicFont';
import { drillHref, type DrillNav } from './drillFrame';
import { useDrillRecords } from './drillStore';
import { drillsMessages } from './messages';
import './drills.css';

const NoteDrill = lazy(withMessages(withMusicFont(() => import('./NoteDrill')), 'drills/noteDrill'));
const TapDrill = lazy(withMessages(() => import('./TapDrill'), 'drills/tapDrill'));
const FretDrill = lazy(withMessages(() => import('./FretDrill'), 'drills/fretDrill'));

type DrillId = 'notes' | 'tap' | 'frets';

/** 每種樂器的練習；名稱、說明與等級的文字在 messages.*.ts 的 instruments */
const DRILLS: Record<ProfileId, readonly { id: DrillId; levels: readonly { id: string }[] }[]> = {
  piano: [
    { id: 'notes', levels: NOTE_LEVELS },
    { id: 'tap', levels: TAP_LEVELS.piano },
  ],
  guitar: [
    { id: 'tap', levels: TAP_LEVELS.guitar },
    { id: 'frets', levels: FRET_LEVELS.guitar },
  ],
  ukulele: [
    { id: 'tap', levels: TAP_LEVELS.ukulele },
    { id: 'frets', levels: FRET_LEVELS.ukulele },
  ],
};

interface DrillText {
  title: string;
  lead: string;
  levels: Record<string, { label: string; detail: string }>;
}

function useSearch(): string {
  const [search, setSearch] = useState(location.search);
  useEffect(() => {
    const on = () => setSearch(location.search);
    addEventListener('popstate', on);
    return () => removeEventListener('popstate', on);
  }, []);
  return search;
}

/** 這一級的最佳成績：螢幕鍵盤與調過速度的另外標 */
function bestTexts(t: typeof drillsMessages.source, rec: DrillRecords, inst: ProfileId, drill: DrillId, level: string): string[] {
  const variants: [variant: string, kind: Parameters<typeof t.best>[0]][] =
    drill === 'notes'
      ? [['device', 'best'], ['screen', 'screen']]
      : drill === 'tap'
        ? [['', 'best'], ['slow', 'slow'], ['fast', 'fast']]
        : [['', 'best']];
  return variants.flatMap(([v, kind]) => {
    const r = rec.best[drillKey(inst, drill, level, v)];
    return r ? [t.best(kind, r.score, r.avgMs)] : [];
  });
}

export default function DrillsPage() {
  const t = useMessages(drillsMessages);
  const { profile } = useInstrument();
  const inst = profile.id as ProfileId;
  const records = useDrillRecords();
  const q = new URLSearchParams(useSearch());
  const text: { lead: string } & Partial<Record<DrillId, DrillText>> = t.instruments[inst];
  const drills = DRILLS[inst].map((d) => ({ ...d, text: text[d.id]! }));
  // 網址裡的練習不屬於現在的樂器（換了樂器、別人分享的連結）時就顯示清單
  const drill = drills.find((d) => d.id === q.get('d'));
  const at = drill ? drill.levels.findIndex((l) => l.id === q.get('l')) : -1;

  if (drill && at >= 0) {
    const level = drill.levels[at];
    const after = drill.levels[at + 1];
    const { title, levels } = drill.text;
    const nav: DrillNav = { next: after ? { href: drillHref(drill.id, after.id), label: levels[after.id].label } : null };
    const common = { levelId: level.id, title, levelLabel: levels[level.id].label, nav };
    const key = `${inst}:${drill.id}:${level.id}`;
    return (
      <Suspense fallback={<div className="empty">{t.loading}</div>}>
        {drill.id === 'notes' ? (
          <NoteDrill key={key} {...common} />
        ) : drill.id === 'tap' ? (
          <TapDrill key={key} instrument={inst} {...common} />
        ) : inst !== 'piano' ? (
          <FretDrill key={key} instrument={inst} {...common} />
        ) : null}
      </Suspense>
    );
  }

  return (
    <div className="drills" data-testid="drills-home">
      <header className="drills-head">
        <h1>{t.title}</h1>
        <p>{text.lead}</p>
      </header>
      {drills.map((d) => (
        <section key={d.id} className="drills-group" aria-labelledby={`drill-${d.id}`} data-testid={`drills-${d.id}`}>
          <h2 id={`drill-${d.id}`}>{d.text.title}</h2>
          <p>{d.text.lead}</p>
          <ol>
            {d.levels.map((l, i) => {
              const bests = bestTexts(t, records, inst, d.id, l.id);
              return (
                <li key={l.id}>
                  <Link to={drillHref(d.id, l.id)}>
                    <span className="drills-num" aria-hidden="true">
                      {i + 1}
                    </span>
                    <span className="drills-level">
                      <strong>{d.text.levels[l.id].label}</strong>
                      <span>{d.text.levels[l.id].detail}</span>
                    </span>
                    <span className="drills-best">{bests.length ? bests.map((b) => <span key={b}>{b}</span>) : <span className="none">{t.notYet}</span>}</span>
                  </Link>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
      <p className="drill-note">{t.footnote}</p>
    </div>
  );
}
