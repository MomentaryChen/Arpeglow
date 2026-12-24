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
import { useMessages } from '../i18n';
import { LaneBars } from './laneBars';
import { findingText, placeEditorMessages } from './placeEditor.messages';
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
  const t = useMessages(placeEditorMessages);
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
      aria-label={view?.view === 'list' ? t.findingsTitle : t.title}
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
  const t = useMessages(placeEditorMessages);
  return (
    <header className="tp-head">
      {before}
      <h2>{title}</h2>
      <button type="button" className="tp-icon" onClick={onClose} aria-label={t.close}>
        <Icon name="close" />
      </button>
    </header>
  );
}

/** 秒數 → 「第 3 小節」；不知道小節在哪就寫時間 */
function useWhere(fmtTime: (sec: number) => string) {
  const bars = useContext(LaneBars);
  const t = useMessages(placeEditorMessages);
  return (sec: number) => {
    const bar = bars ? bars.filter((at) => at <= sec + 1e-3).length : 0;
    return bar ? t.bar(bar) : fmtTime(sec);
  };
}

function FindingList({ state, setView, fmtTime }: Props) {
  const t = useMessages(placeEditorMessages);
  const where = useWhere(fmtTime);
  const total = state.findings.length;
  return (
    <>
      <Head title={t.findingsTitle} onClose={() => setView(null)} />
      <div className="tp-body">
        <p className="tp-lead">{t.lead(total)}</p>
        {state.grouped.map((g) => (
          <section key={g.kind} className="tp-kind">
            <h3>
              <Icon name="warn" size={18} />
              {t.kinds[g.kind].title(g.count)}
            </h3>
            <p className="tp-note">{t.kinds[g.kind].advice}</p>
            <ul>
              {g.items.map((item) => (
                <FindingRow key={item.key} text={findingText(item.at[0], t)}>
                  {byPlace(item.at, (f) => where(f.start)).map(([label, [f, ...more]]) => (
                    <button key={f.group} type="button" className="tp-btn" onClick={() => setView({ view: 'edit', group: f.group, note: f.note, back: true })}>
                      {t.findingAt(label, more.length + 1)}
                    </button>
                  ))}
                </FindingRow>
              ))}
            </ul>
          </section>
        ))}
        {state.count > 0 && (
          <div className="tp-foot">
            <p>{t.edited(state.count)}</p>
            <button type="button" className="tp-btn" onClick={state.resetAll}>
              {t.resetAll(0)}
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
  const t = useMessages(placeEditorMessages);
  return (
    <li>
      <span>{text}</span>
      <div className="tp-places">{children.slice(0, SHOWN)}</div>
      {children.length > SHOWN && (
        <details>
          <summary>{t.more(children.length - SHOWN)}</summary>
          <div className="tp-places">{children.slice(SHOWN)}</div>
        </details>
      )}
    </li>
  );
}

function Editor({ state, view, setView, instrument, open, capo, fmtTime, onPlayFrom, onBack }: Props & { view: Extract<PlaceView, { view: 'edit' }>; onBack: () => void }) {
  const t = useMessages(placeEditorMessages);
  const where = useWhere(fmtTime);
  const inst = stringInstrument(instrument, open)!;
  const strings = inst.open.length;
  const { note } = view;
  const group = state.groups[view.group];
  const options = state.options(note);
  const now = options.find((o) => o.current);
  const spotOf = (n: Note) => state.fingering?.spots.get(n);
  /** 弦的編號 → 第幾弦（1 = 最細） */
  const no = (p: { string: number; fret: number }) => ({ string: strings - p.string, fret: p.fret });
  const say = (p: { string: number; fret: number }) => t.place(strings - p.string, p.fret);
  const edited = !!state.fingering?.edited?.has(note);
  const problems = state.findings.filter((f) => f.group === view.group);
  const go = (i: number) => {
    const next = state.groups[i];
    // 換組時選最高的音（旋律）
    if (next) setView({ ...view, group: i, note: next.reduce((a, b) => (b.pitch > a.pitch ? b : a)) });
  };
  /** 一個選擇的說明 */
  const facts = (o: PlaceOption) =>
    t.facts(
      [
        o.current && t.current,
        o.original && !o.current && t.original,
        o.problem && t.problems[o.problem],
        o.swap && t.swap(pitchName(o.swap.note.pitch), no(o.swap.from), no(o.swap.to)),
        !o.problem && !o.current && (o.fret === 0 ? t.noPress : o.fret === capo ? t.atCapo : o.move === null ? t.handStays : t.handMoves(o.move)),
      ].filter((s) => typeof s === 'string'),
    );

  return (
    <>
      <Head
        title={where(group[0].start)}
        onClose={() => setView(null)}
        before={
          view.back && (
            <button type="button" className="tp-icon" onClick={onBack} aria-label={t.backToFindings}>
              <Icon name="back" />
            </button>
          )
        }
      />
      <div className="tp-body">
        <div className="tp-step">
          <button type="button" className="tp-btn" disabled={view.group === 0} onClick={() => go(view.group - 1)}>
            {t.previous}
          </button>
          <span>{t.step(view.group + 1, state.groups.length)}</span>
          <button type="button" className="tp-btn" disabled={view.group >= state.groups.length - 1} onClick={() => go(view.group + 1)}>
            {t.next}
          </button>
        </div>

        {problems.map((f) => (
          <p key={`${f.issue.kind}${f.note.pitch}`} className="tp-problem" role="note">
            <Icon name="warn" size={18} />
            {findingText(f, t)}
          </p>
        ))}

        {group.length > 1 && (
          <div className="tp-notes" role="group" aria-label={t.chooseNote}>
            {[...group]
              .sort((a, b) => b.pitch - a.pitch)
              .map((n) => {
                const spot = spotOf(n);
                return (
                  <button key={n.pitch} type="button" className="tp-btn" aria-pressed={n === note} onClick={() => setView({ ...view, note: n })}>
                    <b>{pitchName(n.pitch)}</b> {spot ? say(spot) : t.noPlace}
                    {state.fingering?.edited?.has(n) && <em>{t.changed}</em>}
                  </button>
                );
              })}
          </div>
        )}

        <h3 className="tp-now" data-testid="tab-place-now">
          <b>{pitchName(note.pitch)}</b> {now ? t.now(strings - now.string, now.fret) : t.nowNoPlace}
          {edited && (
            <em>
              <i className="tp-diamond" aria-hidden="true" />
              {t.changed}
            </em>
          )}
        </h3>

        <Board strings={strings} frets={Math.max(inst.frets, now?.fret ?? 0)} options={options} others={group.flatMap((n) => (n !== note && spotOf(n)) || [])} onPick={(o) => state.choose(note, o)} openNames={inst.open.map(pitchName)} />

        <fieldset className="tp-options">
          <legend>{t.options}</legend>
          {options.map((o) => (
            <label key={o.string} data-testid="tab-place-option">
              <input type="radio" name="tab-place" checked={o.current} onChange={() => state.choose(note, o)} />
              <span>
                <b>{say(o)}</b>
                <small>{facts(o)}</small>
              </span>
              {o.problem && <Icon name="warn" size={18} />}
            </label>
          ))}
        </fieldset>
        {options.length < 2 && <p className="tp-note">{t.onlyPlace}</p>}

        <div className="tp-actions">
          <button type="button" className="tp-btn" onClick={state.undo} disabled={!state.canUndo}>
            {t.undo}
          </button>
          <button type="button" className="tp-btn" onClick={() => state.reset(view.group, note)} disabled={!edited}>
            {t.reset}
          </button>
          <button type="button" className="tp-btn" onClick={state.resetAll} disabled={!state.count}>
            {t.resetAll(state.count)}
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
              {t.playFrom}
            </button>
          )}
        </div>
        <p className="tp-note" role="status">
          {t.status(state.result, state.others)}
        </p>
      </div>
    </>
  );
}

/** 指板圖：每根弦最多一個位置，所以整條弦都是同一個按鈕。下面的清單才是主要的選法，這裡對讀螢幕的軟體隱藏 */
function Board({ strings, frets, options, others, onPick, openNames }: { strings: number; frets: number; options: PlaceOption[]; others: { string: number; fret: number }[]; onPick: (o: PlaceOption) => void; openNames: string[] }) {
  const t = useMessages(placeEditorMessages);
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
            {f === 0 ? t.open : f}
          </span>
        ))}
      </div>
      <p className="tp-legend">
        <i className="tp-dot is-now" /> {t.legendNow}
        <i className="tp-dot" /> {t.legendOption}
        {options.some((o) => o.problem && !o.current) && (
          <>
            <i className="tp-dot is-hard" /> {t.legendHard}
          </>
        )}
        {others.length > 0 && (
          <>
            <i className="tp-dot is-other" /> {t.legendOther}
          </>
        )}
      </p>
    </div>
  );
}
