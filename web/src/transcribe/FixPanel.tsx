import { useEffect, useId, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { useMessages } from '../i18n';
import type { NoteParams } from './engine';
import { PianoIcon } from './PianoIcons';
import { SourcePicker } from './SourcePicker';
import type { SourceInstrument } from './sourcePresets';
import type { StringKind } from './stringTranscribe';
import { transcribePageMessages } from './transcribePage.messages';

export type FixTab = 'edit' | 'settings' | 'tempo' | 'ai';
const TABS: FixTab[] = ['edit', 'settings', 'tempo', 'ai'];
export const tabId = (t: FixTab) => `tx-tab-${t}`;
const panelId = (t: FixTab) => `tx-panel-${t}`;

/** 步驟 3「修正」的標題與分頁。吉他、烏克麗麗的 TAB 是編出來的，跟轉譜結果的音對不上，所以沒有「改音符」 */
export function FixHead({ headingRef, hidden, title, count, strings, tab, onTab, onDone }: {
  headingRef: RefObject<HTMLHeadingElement | null>;
  hidden: boolean;
  title: string;
  count: string;
  strings: boolean;
  tab: FixTab;
  onTab: (t: FixTab) => void;
  onDone: () => void;
}) {
  const t = useMessages(transcribePageMessages);
  const tabs = TABS.filter((id) => !strings || id !== 'edit');
  function onKey(e: KeyboardEvent) {
    const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    const next = tabs[(tabs.indexOf(tab) + dir + tabs.length) % tabs.length];
    onTab(next);
    document.getElementById(tabId(next))?.focus();
  }
  return (
    <div className="pf-sheet pf-song-side tx-fix-head" hidden={hidden}>
      <header className="pf-song-head">
        <div className="pf-song-name">
          <h1 ref={headingRef} tabIndex={-1}>
            {t.fix}
          </h1>
          <p>
            {title} · <span className="tx-count">{count}</span>
          </p>
        </div>
        <button type="button" className="pf-btn pf-main" onClick={onDone}>
          {t.done}
        </button>
      </header>
      <div className="tx-tabs" role="tablist" aria-label={t.tabsLabel} onKeyDown={onKey}>
        {tabs.map((id) => (
          <button key={id} id={tabId(id)} type="button" role="tab" aria-selected={tab === id} aria-controls={panelId(id)} tabIndex={tab === id ? 0 : -1} onClick={() => onTab(id)}>
            {t.tabs[id]}
          </button>
        ))}
      </div>
    </div>
  );
}

/** 一個分頁的內容。關著時只是藏起來：AI 校正進行到一半、填到一半的欄位都留著 */
export function FixTabPanel({ id, tab, children }: { id: FixTab; tab: FixTab; children: ReactNode }) {
  return (
    <div className="tx-panel" id={panelId(id)} role="tabpanel" aria-labelledby={tabId(id)} hidden={tab !== id}>
      {children}
    </div>
  );
}

export function EditPanel({ empty }: { empty: boolean }) {
  const t = useMessages(transcribePageMessages);
  return (
    <>
      <p>{empty ? t.editEmpty : t.editHelp}</p>
      <p className="tx-hint">{t.editHint}</p>
    </>
  );
}

export function SettingsPanel({ source, stringKind, onSource, params, onParams, onReset, dirty }: {
  source: SourceInstrument;
  stringKind: StringKind | null;
  onSource: (s: SourceInstrument) => void;
  params: NoteParams;
  onParams: (p: NoteParams) => void;
  onReset: () => void;
  /** 改過音：重算會把改過的蓋掉 */
  dirty: boolean;
}) {
  const t = useMessages(transcribePageMessages);
  return (
    <>
      <p>{t.settingsHelp}</p>
      {dirty && (
        <p className="tx-warn" role="note">
          {t.settingsOverwrite}
        </p>
      )}
      <SourcePicker source={source} stringKind={stringKind} onChange={onSource} />
      <Slider label={t.onset} hint={t.onsetHint} min={0.1} max={0.9} step={0.05} value={params.onsetThreshold} onChange={(v) => onParams({ ...params, onsetThreshold: v })} />
      <Slider label={t.frame} hint={t.frameHint} min={0.1} max={0.9} step={0.05} value={params.frameThreshold} onChange={(v) => onParams({ ...params, frameThreshold: v })} />
      <Slider label={t.minLength} hint={t.minLengthHint} min={20} max={400} step={10} value={params.minNoteMs} onChange={(v) => onParams({ ...params, minNoteMs: v })} format={t.ms} />
      <label className="tx-check">
        <input type="checkbox" checked={params.melodiaTrick} onChange={(e) => onParams({ ...params, melodiaTrick: e.target.checked })} />
        <span>
          {t.melodia}
          <span className="tx-hint">{t.melodiaHint}</span>
        </span>
      </label>
      <label className="tx-check">
        <input type="checkbox" checked={params.suppressHarmonics} onChange={(e) => onParams({ ...params, suppressHarmonics: e.target.checked })} />
        <span>
          {t.harmonics}
          <span className="tx-hint">{t.harmonicsHint}</span>
        </span>
      </label>
      <button type="button" className="pf-btn" onClick={onReset}>
        {t.reset}
      </button>
    </>
  );
}

const MIN_BPM = 30;
const MAX_BPM = 260;

export function TempoPanel({ bpm, autoBpm, manual, onBpm, onAuto, quantize, onQuantize, drifting }: {
  bpm: number;
  /** 偵測到的速度；null = 偵測不到穩定的速度 */
  autoBpm: number | null;
  /** 使用者自己設的 */
  manual: boolean;
  onBpm: (bpm: number) => void;
  onAuto: () => void;
  quantize: boolean;
  onQuantize: (on: boolean) => void;
  /** 量化了，但這首的速度有漂移 */
  drifting: boolean;
}) {
  const t = useMessages(transcribePageMessages);
  const id = useId();
  const shown = Math.round(bpm);
  const [text, setText] = useState(String(shown));
  useEffect(() => setText(String(shown)), [shown]);
  const commit = (v: number) => {
    const next = Number.isFinite(v) ? Math.max(MIN_BPM, Math.min(MAX_BPM, Math.round(v))) : shown;
    setText(String(next));
    onBpm(next);
  };
  return (
    <>
      <p>{t.tempoHelp(manual ? 'manual' : autoBpm !== null ? 'detected' : 'default')}</p>
      <div className="tx-bpm">
        <label htmlFor={id}>{t.tempoLabel}</label>
        <span className="pf-stepper">
          <button type="button" aria-label={t.slower} disabled={shown <= MIN_BPM} onClick={() => commit(shown - 1)}>
            −
          </button>
          <input
            id={id}
            type="number"
            inputMode="numeric"
            min={MIN_BPM}
            max={MAX_BPM}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onBlur={(e) => commit(e.target.valueAsNumber)}
            onKeyDown={(e) => e.key === 'Enter' && commit(e.currentTarget.valueAsNumber)}
          />
          <button type="button" aria-label={t.faster} disabled={shown >= MAX_BPM} onClick={() => commit(shown + 1)}>
            +
          </button>
        </span>
      </div>
      {manual && autoBpm !== null && (
        <button type="button" className="pf-btn" onClick={onAuto}>
          <PianoIcon name="again" /> {t.tempoAuto(Math.round(autoBpm))}
        </button>
      )}
      <label className="tx-check">
        <input type="checkbox" checked={quantize} onChange={(e) => onQuantize(e.target.checked)} />
        <span>
          {t.quantize}
          <span className="tx-hint">{t.quantizeHint}</span>
        </span>
      </label>
      {drifting && <p className="tx-warn">{t.drifting}</p>}
    </>
  );
}

function Slider(props: { label: string; hint: string; min: number; max: number; step: number; value: number; onChange: (v: number) => void; format?: (v: number) => string }) {
  return (
    <label className="slider">
      <span className="slider-label">{props.label}</span>
      <span className="slider-value">{props.format ? props.format(props.value) : props.value.toFixed(2)}</span>
      <input type="range" min={props.min} max={props.max} step={props.step} value={props.value} onChange={(e) => props.onChange(Number(e.target.value))} />
      <span className="tx-hint">{props.hint}</span>
    </label>
  );
}
