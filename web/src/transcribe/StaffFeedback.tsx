/**
 * 五線譜的跟彈回饋層：回饋直接落在符頭上，不必往下看瀑布、鍵盤。
 *
 * 等待模式（播放線停在這一組等你彈）：
 * - 這一組還沒彈的符頭：一圈會呼吸的光圈＋音名（例如 G3）
 * - 已經彈對的符頭：立刻變綠（一個一個符頭，不必等整組彈完）
 * - 按錯的鍵：在那個音的位置、這一組右邊畫一個紅色的「幽靈符頭」和「F3 ✕」，放開或換下一組就消失
 * - 這一輪彈過的音：留下淡淡的綠色
 *
 * 節奏模式（播放不停，不等你）：
 * - 下一組快到播放線時（大約 0.6 秒內）才標光圈和音名，一次只標一組，快的曲子才看得清楚
 * - 一組判完：符頭染成判定的顏色（準綠、早藍、晚橘、漏彈紅；和弦沒彈到的那幾個音是紅的），過一下再變成「彈過」的淡綠
 * - 按錯的鍵：幽靈符頭畫在按下那一刻的位置，跟著譜往左流，過一下就消失（不必等放開）
 *
 * 符頭變色是直接改 VexFlow 畫好的 <g class="vf-notehead"> 的 class；光圈、音名、幽靈符頭畫在蓋在譜上的一層 SVG。
 */
import { useEffect, useRef } from 'react';
import type { Practice } from '@arpeglow/midi-core/practice';
import type { RhythmPractice, TimingVerdict } from '@arpeglow/midi-core/rhythm';
import type { NoteNameStyle } from '@arpeglow/midi-core/noteNames'; // pragma: allowlist secret
import { ledgerLines, staffForWrong, staffLine, staffNoteName, type HeadMatch, type StaffName } from './staffHeadMatch';
import type { StaffHead } from './StaffView';

export interface FeedbackColors {
  ring: string;
  name: string;
  nameHalo: string;
  wrong: string;
}

interface Props {
  practice: Practice;
  match: HeadMatch<StaffHead>;
  /** 等待模式而且播放線停在這一組 */
  waiting: boolean;
  /** 節奏模式時是同一個 practice；等待模式是 null */
  rhythm: RhythmPractice | null;
  /** 播放位置（歌曲秒） */
  position: number;
  /** 歌曲秒 → 譜的 SVG 裡的 x（px）：節奏模式的幽靈符頭畫在按下那一刻的位置 */
  xAt: (sec: number) => number;
  /** 這一層的左邊對齊譜的 SVG（px） */
  left: number;
  width: number;
  height: number;
  /** 譜線間距（px） */
  gap: number;
  /** 這一組在譜上的 x（px，SVG 座標），這一組沒有符頭時用 */
  stepX: number;
  fifths: number;
  /** 音名寫字母還是唱名（跟「音名」設定） */
  nameStyle: NoteNameStyle;
  lineY: (staff: StaffName, line: number) => number;
  colors: FeedbackColors;
}

/** 符頭的 class：彈對了（綠）、還沒彈（等你彈）、這一輪彈過（淡綠）、節奏模式的判定 */
type HeadClass = 'hd-hit' | 'hd-pending' | 'hd-played' | `hd-v-${TimingVerdict}`;

/** 節奏模式：下一組離播放線這麼近（真實秒數）才標光圈和音名 */
export const RHYTHM_AHEAD_SEC = 0.6;
/** 節奏模式：判定的顏色留這麼久（真實秒數，從那一組的拍點算），之後變成「彈過」 */
export const RHYTHM_TINT_SEC = 0.8;
/** 節奏模式：錯音的幽靈符頭留這麼久（真實秒數） */
export const RHYTHM_GHOST_SEC = 1.5;

/** idx 附近時間上離 sec 最近的那一組 */
function nearestStep(practice: Practice, sec: number): number {
  const steps = practice.steps;
  let best = Math.min(practice.idx, steps.length - 1);
  for (let i = Math.max(0, practice.idx - 6); i < Math.min(steps.length, practice.idx + 6); i++)
    if (Math.abs(steps[i].time - sec) < Math.abs(steps[best].time - sec)) best = i;
  return best;
}

export default function StaffFeedback({
  practice,
  match,
  waiting,
  rhythm,
  position,
  xAt,
  left,
  width,
  height,
  gap,
  stepX,
  fifths,
  nameStyle,
  lineY,
  colors: c,
}: Props) {
  const idx = practice.idx;
  const current = match.stepHeads[idx] ?? [];
  const rate = rhythm?.playbackRate ?? 1;
  const step = practice.current;
  /** 節奏模式：下一組快到了、還沒判完，標光圈和音名 */
  const rhythmDue = !!(rhythm && step && !rhythm.result(idx) && step.time - position <= RHYTHM_AHEAD_SEC * rate);
  const showPending = waiting || rhythmDue;

  // 等待模式：錯音記下是在第幾組按的，換下一組時還按著的錯音不再畫（Practice 只在放開時才拿掉 wrong）
  const wrongAt = useRef({ practice, at: new Map<number, number>() });
  if (wrongAt.current.practice !== practice) wrongAt.current = { practice, at: new Map() };
  const at = wrongAt.current.at;
  for (const p of [...at.keys()]) if (!practice.wrong.has(p)) at.delete(p);
  for (const p of practice.wrong) if (!at.has(p)) at.set(p, idx);
  const wrong = waiting && !rhythm ? [...practice.wrong].filter((p) => at.get(p) === idx).sort((a, b) => a - b) : [];
  // 節奏模式：最近的錯音畫在按下的位置（放開了也留著），過一陣子才消失；畫在時間上最近那一組的譜上
  const ghosts = rhythm
    ? rhythm
        .recentWrong()
        .filter((g) => position >= g.sec - 0.05 && position - g.sec <= RHYTHM_GHOST_SEC * rate)
        .map((g) => ({ ...g, staff: staffForWrong(g.pitch, practice.hand, match.stepHeads[nearestStep(practice, g.sec)] ?? []) }))
    : [];

  // 符頭變色：Practice 的 hit / wrong 是原地修改的，每次 render 都重新比對
  const applied = useRef({
    match,
    classes: new Map<SVGElement, HeadClass>(),
    playedKey: '',
    played: [] as StaffHead[],
    /** 節奏模式：判定顏色已經褪掉、整理進 played 的組到哪（不含） */
    traceUpTo: 0,
    lastPos: 0,
  });
  useEffect(() => {
    const st = applied.current;
    if (st.match !== match) {
      for (const [el, cls] of st.classes) el.classList.remove(cls);
      applied.current = { match, classes: new Map(), playedKey: '', played: [], traceUpTo: 0, lastPos: 0 };
    }
    const s = applied.current;
    const want = new Map<SVGElement, HeadClass>();
    if (rhythm) {
      // 換一輪、往回拖：彈過的痕跡從這一輪開始的地方重算
      const key = `r${practice.startStep}`;
      if (key !== s.playedKey || position < s.lastPos - 0.05) {
        s.playedKey = key;
        s.played = [];
        s.traceUpTo = practice.startStep;
      }
      s.lastPos = position;
      const steps = practice.steps;
      const tint = RHYTHM_TINT_SEC * rate;
      // 判定的顏色褪掉的組：彈到的符頭留淡綠
      while (s.traceUpTo < steps.length && steps[s.traceUpTo].time < position - tint) {
        const r = rhythm.result(s.traceUpTo);
        if (!r) break;
        const got = rhythm.playedIn(s.traceUpTo);
        for (const h of match.stepHeads[s.traceUpTo] ?? []) if (got.includes(h.pitch)) s.played.push(h);
        s.traceUpTo++;
      }
      for (const h of s.played) if (h.el) want.set(h.el, 'hd-played');
      // 判完、顏色還沒褪的組（包括提早彈、比 idx 後面先判完的組）
      for (let i = s.traceUpTo; i < steps.length && steps[i].time <= position + RHYTHM_AHEAD_SEC * rate; i++) {
        const r = rhythm.result(i);
        if (!r) continue;
        const got = rhythm.playedIn(i);
        for (const h of match.stepHeads[i] ?? []) if (h.el) want.set(h.el, r.verdict !== 'missed' && got.includes(h.pitch) ? `hd-v-${r.verdict}` : 'hd-v-missed');
      }
      if (rhythmDue) for (const h of current) if (h.el) want.set(h.el, practice.hit.has(h.pitch) ? 'hd-hit' : 'hd-pending');
    } else {
      // 這一輪彈過的組：idx 一前進才重算
      const key = `${practice.startStep}|${idx}`;
      if (key !== s.playedKey) {
        s.playedKey = key;
        s.played = [];
        for (let i = practice.startStep; i < idx; i++) {
          const got = practice.playedIn(i);
          for (const h of match.stepHeads[i] ?? []) if (got.includes(h.pitch)) s.played.push(h);
        }
      }
      for (const h of s.played) if (h.el) want.set(h.el, 'hd-played');
      for (const h of current) {
        if (!h.el) continue;
        if (practice.hit.has(h.pitch)) want.set(h.el, 'hd-hit');
        else if (waiting) want.set(h.el, 'hd-pending');
      }
    }
    for (const [el, cls] of s.classes) if (want.get(el) !== cls) el.classList.remove(cls);
    for (const [el, cls] of want) if (s.classes.get(el) !== cls) el.classList.add(cls);
    s.classes = want;
  });
  useEffect(
    () => () => {
      for (const [el, cls] of applied.current.classes) el.classList.remove(cls);
      applied.current.classes = new Map();
    },
    [],
  );

  if (!showPending && !ghosts.length) return null;

  const r = gap * 0.95;
  const font = Math.max(11, gap * 1.05);
  // 還沒彈的符頭：音名放在左邊（播放線左邊是空的），上下太擠就換到右邊
  const pending = showPending ? current.filter((h) => !practice.hit.has(h.pitch)).sort((a, b) => a.y - b.y) : [];
  let lastLeft = -Infinity;
  const labels = pending.map((h) => {
    const onLeft = h.y - lastLeft >= font * 0.95;
    if (onLeft) lastLeft = h.y;
    return { h, onLeft };
  });

  const colX = current.length ? Math.max(...current.map((h) => h.x)) : stepX;
  const ghostAt: { pitch: number; staff: StaffName; x: number; key: string }[] = rhythm
    ? ghosts.map((g, i) => ({ pitch: g.pitch, staff: g.staff, x: xAt(g.sec), key: `g${i}:${g.pitch}:${g.sec}` }))
    : wrong.map((p) => ({ pitch: p, staff: staffForWrong(p, practice.hand, current), x: colX + gap * 2.6, key: `w${p}` }));

  return (
    <svg className="staff-feedback" style={{ left, width, height }} aria-hidden data-mode={rhythm ? 'rhythm' : 'wait'}>
      {pending.map((h) => (
        <g key={`p${h.staff}${h.pitch}`} className="staff-pending" data-pitch={h.pitch} data-staff={h.staff}>
          <circle cx={h.x} cy={h.y} r={r * 1.45} fill="none" stroke={c.ring} strokeOpacity={0.25} strokeWidth={1} />
          <circle className="staff-pulse" cx={h.x} cy={h.y} r={r} fill="none" stroke={c.ring} strokeWidth={2} />
        </g>
      ))}
      {labels.map(({ h, onLeft }) => (
        <text
          key={`n${h.staff}${h.pitch}`}
          className="staff-name"
          data-pitch={h.pitch}
          x={onLeft ? h.x - r * 1.45 - 3 : h.x + r * 1.45 + 3}
          y={h.y}
          dominantBaseline="central"
          textAnchor={onLeft ? 'end' : 'start'}
          fontSize={font}
          fill={c.name}
          stroke={c.nameHalo}
        >
          {staffNoteName(h.pitch, fifths, nameStyle)}
        </text>
      ))}
      {ghostAt.map(({ pitch: p, staff, x, key }) => {
        const line = staffLine(p, staff, fifths);
        const y = Math.max(gap, Math.min(height - gap, lineY(staff, line)));
        return (
          <g key={key} className="staff-ghost" data-pitch={p} data-staff={staff}>
            {ledgerLines(line).map((l) => (
              <line key={l} x1={x - gap * 1.05} x2={x + gap * 1.05} y1={lineY(staff, l)} y2={lineY(staff, l)} stroke={c.wrong} strokeOpacity={0.6} strokeWidth={1.4} />
            ))}
            <ellipse cx={x} cy={y} rx={gap * 0.66} ry={gap * 0.5} transform={`rotate(-20 ${x} ${y})`} fill={c.wrong} fillOpacity={0.9} />
            <text x={x + gap * 1.1} y={y} dominantBaseline="central" fontSize={font} fill={c.wrong} stroke={c.nameHalo}>
              {staffNoteName(p, fifths, nameStyle)} ✕
            </text>
          </g>
        );
      })}
    </svg>
  );
}
