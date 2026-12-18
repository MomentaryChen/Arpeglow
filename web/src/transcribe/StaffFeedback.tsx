/**
 * 五線譜的跟彈回饋層（等待模式）：回饋直接落在符頭上，不必往下看瀑布、鍵盤。
 * - 這一組還沒彈的符頭：一圈會呼吸的光圈＋音名（例如 G3）
 * - 已經彈對的符頭：立刻變綠（一個一個符頭，不必等整組彈完）
 * - 按錯的鍵：在那個音的位置、這一組右邊畫一個紅色的「幽靈符頭」和「F3 ✕」，放開或換下一組就消失
 * - 這一輪彈過的音：留下淡淡的綠色
 * 符頭變色是直接改 VexFlow 畫好的 <g class="vf-notehead"> 的 class；光圈、音名、幽靈符頭畫在蓋在譜上的一層 SVG。
 */
import { useEffect, useRef } from 'react';
import type { Practice } from '@arpeglow/midi-core/practice';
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
  /** 等待模式而且播放線停在這一組（節奏模式不畫光圈、音名、幽靈符頭） */
  waiting: boolean;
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

/** 符頭的 class：彈對了（綠）、還沒彈（等你彈）、這一輪彈過（淡綠） */
type HeadClass = 'hd-hit' | 'hd-pending' | 'hd-played';

export default function StaffFeedback({ practice, match, waiting, left, width, height, gap, stepX, fifths, nameStyle, lineY, colors: c }: Props) {
  const idx = practice.idx;
  const current = match.stepHeads[idx] ?? [];

  // 錯音記下是在第幾組按的：換下一組時還按著的錯音不再畫（Practice 只在放開時才拿掉 wrong）
  const wrongAt = useRef({ practice, at: new Map<number, number>() });
  if (wrongAt.current.practice !== practice) wrongAt.current = { practice, at: new Map() };
  const at = wrongAt.current.at;
  for (const p of [...at.keys()]) if (!practice.wrong.has(p)) at.delete(p);
  for (const p of practice.wrong) if (!at.has(p)) at.set(p, idx);
  const wrong = waiting ? [...practice.wrong].filter((p) => at.get(p) === idx).sort((a, b) => a - b) : [];

  // 符頭變色：Practice 的 hit / wrong 是原地修改的，每次 render 都重新比對
  const applied = useRef({ match, classes: new Map<SVGElement, HeadClass>(), playedKey: '', played: [] as StaffHead[] });
  useEffect(() => {
    const st = applied.current;
    if (st.match !== match) {
      for (const [el, cls] of st.classes) el.classList.remove(cls);
      applied.current = { match, classes: new Map(), playedKey: '', played: [] };
    }
    const s = applied.current;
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
    const want = new Map<SVGElement, HeadClass>();
    for (const h of s.played) if (h.el) want.set(h.el, 'hd-played');
    for (const h of current) {
      if (!h.el) continue;
      if (practice.hit.has(h.pitch)) want.set(h.el, 'hd-hit');
      else if (waiting) want.set(h.el, 'hd-pending');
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

  if (!waiting) return null;

  const r = gap * 0.95;
  const font = Math.max(11, gap * 1.05);
  // 還沒彈的符頭：音名放在左邊（播放線左邊是空的），上下太擠就換到右邊
  const pending = current.filter((h) => !practice.hit.has(h.pitch)).sort((a, b) => a.y - b.y);
  let lastLeft = -Infinity;
  const labels = pending.map((h) => {
    const onLeft = h.y - lastLeft >= font * 0.95;
    if (onLeft) lastLeft = h.y;
    return { h, onLeft };
  });

  const colX = current.length ? Math.max(...current.map((h) => h.x)) : stepX;
  const ghostX = colX + gap * 2.6;

  return (
    <svg className="staff-feedback" style={{ left, width, height }} aria-hidden>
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
      {wrong.map((p) => {
        const staff = staffForWrong(p, practice.hand, current);
        const line = staffLine(p, staff, fifths);
        const y = Math.max(gap, Math.min(height - gap, lineY(staff, line)));
        return (
          <g key={`w${p}`} className="staff-ghost" data-pitch={p} data-staff={staff}>
            {ledgerLines(line).map((l) => (
              <line key={l} x1={ghostX - gap * 1.05} x2={ghostX + gap * 1.05} y1={lineY(staff, l)} y2={lineY(staff, l)} stroke={c.wrong} strokeOpacity={0.6} strokeWidth={1.4} />
            ))}
            <ellipse cx={ghostX} cy={y} rx={gap * 0.66} ry={gap * 0.5} transform={`rotate(-20 ${ghostX} ${y})`} fill={c.wrong} fillOpacity={0.9} />
            <text x={ghostX + gap * 1.1} y={y} dominantBaseline="central" fontSize={font} fill={c.wrong} stroke={c.nameHalo}>
              {staffNoteName(p, fifths, nameStyle)} ✕
            </text>
          </g>
        );
      })}
    </svg>
  );
}
