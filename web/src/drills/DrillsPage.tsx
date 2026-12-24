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
import { useInstrument } from '../instrumentMode';
import { Link } from '../router';
import { drillHref, secText, type DrillNav } from './drillFrame';
import { useDrillRecords } from './drillStore';
import './drills.css';

const NoteDrill = lazy(() => import('./NoteDrill'));
const TapDrill = lazy(() => import('./TapDrill'));
const FretDrill = lazy(() => import('./FretDrill'));

type DrillId = 'notes' | 'tap' | 'frets';

interface DrillInfo {
  id: DrillId;
  title: string;
  lead: string;
  levels: readonly { id: string; label: string; detail: string }[];
}

const DRILLS: Record<ProfileId, { lead: string; drills: DrillInfo[] }> = {
  piano: {
    lead: '不用先找曲子，坐下來兩分鐘就能練一個。',
    drills: [
      { id: 'notes', title: '認音', lead: '譜上出現一個音，在琴上按出來。看錯的音會多出現幾次。', levels: NOTE_LEVELS },
      { id: 'tap', title: '打拍子', lead: '看著音符與休止符，跟節拍器把節奏拍出來。', levels: TAP_LEVELS.piano },
    ],
  },
  guitar: {
    lead: '還沒決定彈哪首，也能先練兩分鐘的右手和指板。',
    drills: [
      { id: 'tap', title: '刷弦拍子', lead: '看著上下刷的箭頭，跟節拍器把刷法拍穩，再拿起吉他刷。', levels: TAP_LEVELS.guitar },
      { id: 'frets', title: '指板找音', lead: '說出哪根弦、哪個音，在指板上按出那一格。', levels: FRET_LEVELS.guitar },
    ],
  },
  ukulele: {
    lead: '唱歌之前，先用兩分鐘把刷法練順。',
    drills: [
      { id: 'tap', title: '刷法拍子', lead: '下、上、切音：跟著節拍器拍出刷法，手穩了就能邊彈邊唱。', levels: TAP_LEVELS.ukulele },
      { id: 'frets', title: '四根弦找音', lead: '想自己找旋律？先記住每根弦上的音在哪一格。', levels: FRET_LEVELS.ukulele },
    ],
  },
};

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
function bestTexts(rec: DrillRecords, inst: ProfileId, drill: DrillId, level: string): string[] {
  const get = (variant = '') => rec.best[drillKey(inst, drill, level, variant)];
  const text = (r: { score: number; avgMs?: number }) => `${r.score} 分${r.avgMs !== undefined ? `・${secText(r.avgMs)}` : ''}`;
  const variants: [string, string][] =
    drill === 'notes'
      ? [['device', '最佳'], ['screen', '試玩最佳']]
      : drill === 'tap'
        ? [['', '最佳'], ['slow', '慢速最佳'], ['fast', '快速最佳']]
        : [['', '最佳']];
  return variants.flatMap(([v, label]) => {
    const r = get(v);
    return r ? [`${label} ${text(r)}`] : [];
  });
}

export default function DrillsPage() {
  const { profile } = useInstrument();
  const inst = profile.id as ProfileId;
  const records = useDrillRecords();
  const q = new URLSearchParams(useSearch());
  const { lead, drills } = DRILLS[inst];
  // 網址裡的練習不屬於現在的樂器（換了樂器、別人分享的連結）時就顯示清單
  const drill = drills.find((d) => d.id === q.get('d'));
  const at = drill ? drill.levels.findIndex((l) => l.id === q.get('l')) : -1;

  if (drill && at >= 0) {
    const level = drill.levels[at];
    const after = drill.levels[at + 1];
    const nav: DrillNav = { next: after ? { href: drillHref(drill.id, after.id), label: after.label } : null };
    const key = `${inst}:${drill.id}:${level.id}`;
    return (
      <Suspense fallback={<div className="empty">載入練習…</div>}>
        {drill.id === 'notes' ? (
          <NoteDrill key={key} levelId={level.id} title={drill.title} nav={nav} />
        ) : drill.id === 'tap' ? (
          <TapDrill key={key} instrument={inst} levelId={level.id} title={drill.title} nav={nav} />
        ) : inst !== 'piano' ? (
          <FretDrill key={key} instrument={inst} levelId={level.id} title={drill.title} nav={nav} />
        ) : null}
      </Suspense>
    );
  }

  return (
    <div className="drills" data-testid="drills-home">
      <header className="drills-head">
        <h1>小練習</h1>
        <p>{lead}</p>
      </header>
      {drills.map((d) => (
        <section key={d.id} className="drills-group" aria-labelledby={`drill-${d.id}`} data-testid={`drills-${d.id}`}>
          <h2 id={`drill-${d.id}`}>{d.title}</h2>
          <p>{d.lead}</p>
          <ol>
            {d.levels.map((l, i) => {
              const bests = bestTexts(records, inst, d.id, l.id);
              return (
                <li key={l.id}>
                  <Link to={drillHref(d.id, l.id)}>
                    <span className="drills-num" aria-hidden="true">
                      {i + 1}
                    </span>
                    <span className="drills-level">
                      <strong>{l.label}</strong>
                      <span>{l.detail}</span>
                    </span>
                    <span className="drills-best">{bests.length ? bests.map((b) => <span key={b}>{b}</span>) : <span className="none">還沒練過</span>}</span>
                  </Link>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
      <p className="drill-note">成績只存在這台裝置的瀏覽器。小練習不會打開麥克風。</p>
    </div>
  );
}
