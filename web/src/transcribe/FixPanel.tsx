import { useEffect, useId, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import type { NoteParams } from './engine';
import { PianoIcon } from './PianoIcons';
import { SourcePicker } from './SourcePicker';
import type { SourceInstrument } from './sourcePresets';
import type { StringKind } from './stringTranscribe';

export type FixTab = 'edit' | 'settings' | 'tempo' | 'ai';
const TABS: { id: FixTab; label: string }[] = [
  { id: 'edit', label: '改音符' },
  { id: 'settings', label: '轉譜設定' },
  { id: 'tempo', label: '速度' },
  { id: 'ai', label: 'AI 校正' },
];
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
  const tabs = TABS.filter((t) => !strings || t.id !== 'edit');
  function onKey(e: KeyboardEvent) {
    const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    const next = tabs[(tabs.findIndex((t) => t.id === tab) + dir + tabs.length) % tabs.length].id;
    onTab(next);
    document.getElementById(tabId(next))?.focus();
  }
  return (
    <div className="pf-sheet pf-song-side tx-fix-head" hidden={hidden}>
      <header className="pf-song-head">
        <div className="pf-song-name">
          <h1 ref={headingRef} tabIndex={-1}>
            修正
          </h1>
          <p>
            {title} · <span className="tx-count">{count}</span>
          </p>
        </div>
        <button type="button" className="pf-btn pf-main" onClick={onDone}>
          完成
        </button>
      </header>
      <div className="tx-tabs" role="tablist" aria-label="要修正什麼" onKeyDown={onKey}>
        {tabs.map((t) => (
          <button key={t.id} id={tabId(t.id)} type="button" role="tab" aria-selected={tab === t.id} aria-controls={panelId(t.id)} tabIndex={tab === t.id ? 0 : -1} onClick={() => onTab(t.id)}>
            {t.label}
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
  return (
    <>
      <p>{empty ? '音符都刪掉了。按卷簾上的「還原」可以全部拿回來。' : '在卷簾上點一個音：上下拖可以改音高，按「刪除」（或鍵盤的 Delete）拿掉它。'}</p>
      <p className="tx-hint">點空白的地方會跳到那裡，按播放就聽得到改過的樣子。</p>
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
  return (
    <>
      <p>音符太多或漏音時調整，馬上重算，不用重跑模型。</p>
      {dirty && (
        <p className="tx-warn" role="note">
          你改過音符（或套用過 AI 校正）。這裡一調整就會全部重新計算，改過的地方會不見。
        </p>
      )}
      <SourcePicker source={source} stringKind={stringKind} onChange={onSource} />
      <Slider label="音符起始門檻" hint="越高越保守：漏音變多、雜音變少" min={0.1} max={0.9} step={0.05} value={params.onsetThreshold} onChange={(v) => onParams({ ...params, onsetThreshold: v })} />
      <Slider label="音符持續門檻" hint="越高音符越短、越乾淨" min={0.1} max={0.9} step={0.05} value={params.frameThreshold} onChange={(v) => onParams({ ...params, frameThreshold: v })} />
      <Slider label="最短音長" hint="過濾掉比這更短的音符（毫秒）" min={20} max={400} step={10} value={params.minNoteMs} onChange={(v) => onParams({ ...params, minNoteMs: v })} format={(v) => `${v} ms`} />
      <label className="tx-check">
        <input type="checkbox" checked={params.melodiaTrick} onChange={(e) => onParams({ ...params, melodiaTrick: e.target.checked })} />
        <span>
          補抓沒有明顯起音的音
          <span className="tx-hint">關掉可減少多餘的泛音，但可能漏掉輕柔的音</span>
        </span>
      </label>
      <label className="tx-check">
        <input type="checkbox" checked={params.suppressHarmonics} onChange={(e) => onParams({ ...params, suppressHarmonics: e.target.checked })} />
        <span>
          移除疑似泛音
          <span className="tx-hint">同時響起、高八度或十二度且明顯較弱的音當成泛音移除；真的八度也可能被拿掉</span>
        </span>
      </label>
      <button type="button" className="pf-btn" onClick={onReset}>
        恢復預設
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
      <p>
        {manual ? '這是你設定的速度。' : autoBpm !== null ? '這是自動偵測的速度。' : '偵測不到穩定的速度，先用預設值。'}
        速度不對時，譜上的拍子和小節也會不對；改了不影響播放的快慢。
      </p>
      <div className="tx-bpm">
        <label htmlFor={id}>速度（♩ =）</label>
        <span className="pf-stepper">
          <button type="button" aria-label="慢一點" disabled={shown <= MIN_BPM} onClick={() => commit(shown - 1)}>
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
          <button type="button" aria-label="快一點" disabled={shown >= MAX_BPM} onClick={() => commit(shown + 1)}>
            +
          </button>
        </span>
      </div>
      {manual && autoBpm !== null && (
        <button type="button" className="pf-btn" onClick={onAuto}>
          <PianoIcon name="again" /> 改回自動偵測（♩ = {Math.round(autoBpm)}）
        </button>
      )}
      <label className="tx-check">
        <input type="checkbox" checked={quantize} onChange={(e) => onQuantize(e.target.checked)} />
        <span>
          對齊節拍（量化）
          <span className="tx-hint">每個音的開始與結束對齊到十六分音符，試聽、存檔、下載都一樣。速度不對時節奏會被弄亂</span>
        </span>
      </label>
      {drifting && <p className="tx-warn">這首的速度有些漂移，量化後越到後面可能越對不準。</p>}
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
