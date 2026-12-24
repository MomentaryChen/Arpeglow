/**
 * 「改指法」：看哪裡不好按（檢查結果），換一個音彈的弦與格。
 * 電腦、平板從右邊、手機直放從下面打開（跟「換一首」選單一樣），弦留在旁邊看得到。
 * 用原生 dialog 的 showModal：Esc 先關這裡（從檢查結果點進來的先回檢查結果），其他 Esc 的處理看到 dialog[open] 會讓開（escape.tsx）。
 */
import { useContext, useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { stringInstrument } from '@arpeglow/midi-core/instrument'; // pragma: allowlist secret
import type { Note } from '../transcribe/engine';
import { pitchName } from '../transcribe/Fretboard';
import { Icon } from '../components/Icon';
import { LaneBars } from './laneBars';
import type { Finding } from './playCheck';
import type { StringKind } from './tabFingering';
import type { PlaceOption } from './tabPlaces';
import type { TabPlaces } from './useTabPlaces';
import './placeEditor.css';

/** 打開著什麼：檢查結果，或某一組裡的某個音。back：關掉時先回檢查結果 */
export type PlaceView = { view: 'list' } | { view: 'edit'; group: number; note: Note; back: boolean };

interface Props {
  state: TabPlaces;
  view: PlaceView | null;
  setView: (v: PlaceView | null) => void;
  instrument: StringKind;
  open?: readonly number[];
  capo: number;
  fmtTime: (sec: number) => string;
  /** 練習暫停中：從這一組接著練（會重新計算成績）。沒在練習時是 null */
  onPlayFrom: ((sec: number) => void) | null;
}

export function PlaceEditor(props: Props) {
  const { view, setView } = props;
  const ref = useRef<HTMLDialogElement>(null);
  const isOpen = view !== null;
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (isOpen && !d.open) d.showModal();
    else if (!isOpen && d.open) d.close();
  }, [isOpen]);
  const back = () => setView(view?.view === 'edit' && view.back ? { view: 'list' } : null);
  return (
    <dialog
      ref={ref}
      className="tab-places"
      aria-label={view?.view === 'list' ? '檢查結果' : '改指法'}
      data-testid="tab-places-dialog"
      onClose={(e) => e.target === ref.current && isOpen && setView(null)}
      onClick={(e) => e.target === ref.current && setView(null)}
      onKeyDown={(e) => {
        // 自己處理 Esc：一次只退一層，按著不放不會連關兩層
        if (e.key !== 'Escape') return;
        e.preventDefault();
        if (!e.repeat && !e.nativeEvent.isComposing) back();
      }}
      onCancel={(e) => {
        // 手機的返回手勢
        e.preventDefault();
        back();
      }}
    >
      {view?.view === 'list' && <FindingList {...props} />}
      {view?.view === 'edit' && <Editor {...props} view={view} onBack={back} />}
    </dialog>
  );
}

function Head({ title, onClose, before }: { title: string; onClose: () => void; before?: ReactNode }) {
  return (
    <header className="tp-head">
      {before}
      <h2>{title}</h2>
      <button type="button" className="tp-icon" onClick={onClose} aria-label="關閉">
        <Icon name="close" />
      </button>
    </header>
  );
}

/** 秒數 → 「第 3 小節」；不知道小節在哪就寫時間 */
function useWhere(fmtTime: (sec: number) => string) {
  const bars = useContext(LaneBars);
  return (sec: number) => {
    const bar = bars ? bars.filter((t) => t <= sec + 1e-3).length : 0;
    return bar ? `第 ${bar} 小節` : fmtTime(sec);
  };
}

function FindingList({ state, setView, fmtTime }: Props) {
  const where = useWhere(fmtTime);
  const total = state.findings.length;
  return (
    <>
      <Head title="檢查結果" onClose={() => setView(null)} />
      <div className="tp-body">
        <p className="tp-lead">{total ? `有 ${total} 處可能不好按。點小節就到那裡，可以換位置。` : '沒有發現不好按的地方。'}</p>
        {state.grouped.map((g) => (
          <section key={g.kind} className="tp-kind">
            <h3>
              <Icon name="warn" size={18} />
              {g.title}（{g.count} 處）
            </h3>
            <p className="tp-note">{g.advice}</p>
            <ul>
              {g.items.map((item) => (
                <FindingRow key={item.text} text={item.text}>
                  {byPlace(item.at, (f) => where(f.start)).map(([label, [f, ...more]]) => (
                    <button key={f.group} type="button" className="tp-btn" onClick={() => setView({ view: 'edit', group: f.group, note: f.note, back: true })}>
                      {label}
                      {more.length > 0 && `（${more.length + 1} 處）`}
                    </button>
                  ))}
                </FindingRow>
              ))}
            </ul>
          </section>
        ))}
        {state.count > 0 && (
          <div className="tp-foot">
            <p>你改過 {state.count} 個音的位置。</p>
            <button type="button" className="tp-btn" onClick={state.resetAll}>
              全部還原
            </button>
          </div>
        )}
      </div>
    </>
  );
}

/** 同一小節的收成一顆按鈕，點了到第一處 */
function byPlace(at: Finding[], label: (f: Finding) => string): [string, Finding[]][] {
  const out = new Map<string, Finding[]>();
  for (const f of at) out.set(label(f), [...(out.get(label(f)) ?? []), f]);
  return [...out];
}

/** 同一個說明出現很多次時先列幾處，其他的收起來 */
const SHOWN = 6;
function FindingRow({ text, children }: { text: string; children: ReactNode[] }) {
  return (
    <li>
      <span>{text}</span>
      <div className="tp-places">{children.slice(0, SHOWN)}</div>
      {children.length > SHOWN && (
        <details>
          <summary>還有 {children.length - SHOWN} 處</summary>
          <div className="tp-places">{children.slice(SHOWN)}</div>
        </details>
      )}
    </li>
  );
}

function Editor({ state, view, setView, instrument, open, capo, fmtTime, onPlayFrom, onBack }: Props & { view: Extract<PlaceView, { view: 'edit' }>; onBack: () => void }) {
  const where = useWhere(fmtTime);
  const inst = stringInstrument(instrument, open)!;
  const strings = inst.open.length;
  const { note } = view;
  const group = state.groups[view.group];
  const options = state.options(note);
  const now = options.find((o) => o.current);
  const spotOf = (n: Note) => state.fingering?.spots.get(n);
  const say = (p: { string: number; fret: number }) => `${strings - p.string} 弦${p.fret === 0 ? '空弦' : ` ${p.fret} 格`}`;
  const edited = !!state.fingering?.edited?.has(note);
  const problems = state.findings.filter((f) => f.group === view.group);
  const go = (i: number) => {
    const next = state.groups[i];
    // 換組時選最高的音（旋律）
    if (next) setView({ ...view, group: i, note: next.reduce((a, b) => (b.pitch > a.pitch ? b : a)) });
  };
  const status = state.result === 'full' ? '這首改過的音已經到上限，這次沒有改。先還原幾個再改。' : state.result === 'memory' ? '這個瀏覽器不能儲存，重新整理後會回到原本的位置。' : '改過的位置只存在這台裝置，不會同步到其他裝置。';

  return (
    <>
      <Head
        title={where(group[0].start)}
        onClose={() => setView(null)}
        before={
          view.back && (
            <button type="button" className="tp-icon" onClick={onBack} aria-label="回檢查結果">
              <Icon name="back" />
            </button>
          )
        }
      />
      <div className="tp-body">
        <div className="tp-step">
          <button type="button" className="tp-btn" disabled={view.group === 0} onClick={() => go(view.group - 1)}>
            前一個
          </button>
          <span>
            第 {view.group + 1} / {state.groups.length} 個
          </span>
          <button type="button" className="tp-btn" disabled={view.group >= state.groups.length - 1} onClick={() => go(view.group + 1)}>
            後一個
          </button>
        </div>

        {problems.map((f) => (
          <p key={`${f.kind}${f.note.pitch}`} className="tp-problem" role="note">
            <Icon name="warn" size={18} />
            {f.text}
          </p>
        ))}

        {group.length > 1 && (
          <div className="tp-notes" role="group" aria-label="同時彈的音，選一個來改">
            {[...group]
              .sort((a, b) => b.pitch - a.pitch)
              .map((n) => {
                const spot = spotOf(n);
                return (
                  <button key={n.pitch} type="button" className="tp-btn" aria-pressed={n === note} onClick={() => setView({ ...view, note: n })}>
                    <b>{pitchName(n.pitch)}</b> {spot ? say(spot) : '沒有位置'}
                    {state.fingering?.edited?.has(n) && <em>已改</em>}
                  </button>
                );
              })}
          </div>
        )}

        <h3 className="tp-now" data-testid="tab-place-now">
          <b>{pitchName(note.pitch)}</b> {now ? `現在彈 ${say(now)}` : '現在沒有位置'}
          {edited && (
            <em>
              <i className="tp-diamond" aria-hidden="true" />
              已改
            </em>
          )}
        </h3>

        <Board strings={strings} frets={Math.max(inst.frets, now?.fret ?? 0)} options={options} others={group.flatMap((n) => (n !== note && spotOf(n)) || [])} onPick={(o) => state.choose(note, o)} openNames={inst.open.map(pitchName)} />

        <fieldset className="tp-options">
          <legend>同一個音可以彈在</legend>
          {options.map((o) => (
            <label key={o.string} data-testid="tab-place-option">
              <input type="radio" name="tab-place" checked={o.current} onChange={() => state.choose(note, o)} />
              <span>
                <b>{say(o)}</b>
                <small>
                  {[
                    o.current ? '現在的位置' : null,
                    o.original && !o.current ? '原本的位置' : null,
                    o.problem,
                    o.swap ? `${pitchName(o.swap.note.pitch)} 會一起從 ${say(o.swap.from)}換到 ${say(o.swap.to)}` : null,
                    !o.problem && !o.current ? (o.fret === 0 ? '不用按' : o.fret === capo ? '移調夾的位置，不用按' : o.move === null ? '手不用移' : `手移到第 ${o.move} 格附近`) : null,
                  ]
                    .filter(Boolean)
                    .join('，')}
                </small>
              </span>
              {o.problem && <Icon name="warn" size={18} />}
            </label>
          ))}
        </fieldset>
        {options.length < 2 && <p className="tp-note">這個音在這裡沒有別的位置可以換。</p>}

        <div className="tp-actions">
          <button type="button" className="tp-btn" onClick={state.undo} disabled={!state.canUndo}>
            復原
          </button>
          <button type="button" className="tp-btn" onClick={() => state.reset(view.group, note)} disabled={!edited}>
            還原這個音
          </button>
          <button type="button" className="tp-btn" onClick={state.resetAll} disabled={!state.count}>
            全部還原{state.count > 0 && `（${state.count}）`}
          </button>
          {onPlayFrom && (
            <button
              type="button"
              className="tp-btn"
              onClick={() => {
                setView(null);
                onPlayFrom(group[0].start);
              }}
            >
              移到這裡練
            </button>
          )}
        </div>
        <p className="tp-note" role="status">
          {status}
          {state.others > 0 && `另外在其他練法或移調改過 ${state.others} 個，切回去就會出現。`}
        </p>
      </div>
    </>
  );
}

/** 指板圖：每根弦最多一個位置，所以整條弦都是同一個按鈕。下面的清單才是主要的選法，這裡對讀螢幕的軟體隱藏 */
function Board({ strings, frets, options, others, onPick, openNames }: { strings: number; frets: number; options: PlaceOption[]; others: { string: number; fret: number }[]; onPick: (o: PlaceOption) => void; openNames: string[] }) {
  const at = (fret: number) => ({ '--at': (fret + 0.5) / (frets + 1) }) as CSSProperties;
  return (
    <div className="tp-board" style={{ '--frets': frets + 1 } as CSSProperties} aria-hidden="true">
      {Array.from({ length: strings }, (_, k) => strings - 1 - k).map((s) => {
        const o = options.find((x) => x.string === s);
        const other = others.find((x) => x.string === s);
        return (
          <div key={s} className={`tp-string${o && !o.current ? ' is-pick' : ''}`} onClick={() => o && onPick(o)}>
            <span className="tp-string-name">{openNames[s].replace(/-?\d+$/, '')}</span>
            <div className="tp-neck">
              {other && (
                <i className="tp-dot is-other" style={at(other.fret)}>
                  {other.fret}
                </i>
              )}
              {o && (
                <i className={`tp-dot${o.current ? ' is-now' : ''}${o.problem ? ' is-hard' : ''}`} style={at(o.fret)}>
                  {o.fret}
                </i>
              )}
            </div>
          </div>
        );
      })}
      <div className="tp-fretnums">
        {[0, 3, 5, 7, 9, 12, 15].filter((f) => f <= frets).map((f) => (
          <span key={f} style={at(f)}>
            {f === 0 ? '空' : f}
          </span>
        ))}
      </div>
      <p className="tp-legend">
        <i className="tp-dot is-now" /> 現在
        <i className="tp-dot" /> 可以換
        {options.some((o) => o.problem && !o.current) && (
          <>
            <i className="tp-dot is-hard" /> 不好按
          </>
        )}
        {others.length > 0 && (
          <>
            <i className="tp-dot is-other" /> 同時的音
          </>
        )}
      </p>
    </div>
  );
}
