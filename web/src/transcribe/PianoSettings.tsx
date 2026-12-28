import { useEffect, useId, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { RHYTHM_LEVELS } from '@arpeglow/midi-core/rhythm';
import { COACH_PASSES } from '@arpeglow/midi-core/practiceLoop';
import { PianoTools } from './MidiDevicePanel';
import { PianoDialog } from './PianoDialog';
import './pianoSettings.css';
import type { PianoControls, Stepper, Toggle } from './pianoControls';
import { CoachToggle } from './PracticeLoop';
import { HandPicker, RhythmSettings } from './PracticePanel';
import { onPianoSound, pianoSound, REVERBS, setPianoSound } from './pianoSound';
import { PlayerPicker } from './PracticeScores';
import { useMessages } from '../i18n';
import { pianoSettingsMessages } from './pianoSettings.messages';

export type SettingsTab = 'sound' | 'view' | 'method' | 'input';
const TABS: SettingsTab[] = ['sound', 'view', 'method', 'input'];

/** 分頁橫排的寬度（手機）。跟 pianoSettings.css 的斷點一樣 */
const NARROW = '(max-width: 600px)';
const watchNarrow = (cb: () => void) => {
  const m = matchMedia(NARROW);
  m.addEventListener('change', cb);
  return () => m.removeEventListener('change', cb);
};

/** 一列：左邊名字與一句說明，右邊控制項 */
function Row({ label, hint, group = false, children }: { label: string; hint?: ReactNode; group?: boolean; children: ReactNode }) {
  return (
    <div className="pf-row" {...(group ? { role: 'group', 'aria-label': label } : {})}>
      <div className="pf-row-text">
        <span className="pf-row-name">{label}</span>
        {hint && <p className="pf-row-hint">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

/** 開關：整列都能點。說明不算進開關的名字，用 aria-describedby 接上 */
function Check({ label, hint, value }: { label: string; hint?: ReactNode; value: Toggle }) {
  const id = useId();
  return (
    <div className="pf-row pf-row-check">
      <div className="pf-row-text">
        <label className="pf-row-name" htmlFor={id}>
          {label}
        </label>
        {hint && (
          <p className="pf-row-hint" id={`${id}-hint`}>
            {hint}
          </p>
        )}
      </div>
      <input id={id} type="checkbox" checked={value.on} aria-describedby={hint ? `${id}-hint` : undefined} onChange={(e) => value.set(e.target.checked)} />
    </div>
  );
}

function Step({ label, hint, value, down, up }: { label: string; hint?: string; value: Stepper; down: string; up: string }) {
  return (
    <Row label={label} hint={hint} group>
      <span className="pf-stepper">
        <button type="button" onClick={() => value.step(-1)} disabled={!value.canDown} aria-label={down}>
          −
        </button>
        <b aria-live="polite">{value.text}</b>
        <button type="button" onClick={() => value.step(1)} disabled={!value.canUp} aria-label={up}>
          +
        </button>
      </span>
    </Row>
  );
}

function SoundRows({ sound }: { sound: PianoControls['sound'] }) {
  const t = useMessages(pianoSettingsMessages);
  const outId = useId();
  const { touch, reverb } = useSyncExternalStore(onPianoSound, pianoSound);
  return (
    <>
      <Row label={t.volume}>
        <span className="pf-range">
          <input type="range" min={0} max={1} step={0.05} value={sound.volume} aria-label={t.volume} onChange={(e) => sound.setVolume(Number(e.target.value))} />
          <b aria-hidden="true">{Math.round(sound.volume * 100)}%</b>
        </span>
      </Row>
      <Check label={t.metronome} hint={t.metronomeHint} value={sound.metronome} />
      <Check label={t.countIn} hint={t.countInHint} value={sound.countIn} />
      {sound.out && (
        <div className="pf-row">
          <div className="pf-row-text">
            <label className="pf-row-name" htmlFor={outId}>
              {t.output}
            </label>
            <p className="pf-row-hint">{t.outputHint}</p>
          </div>
          <select id={outId} value={sound.out.value} onChange={(e) => sound.out!.choose(e.target.value)}>
            {sound.out.options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      )}
      <h3 className="pf-set-head">{t.builtInPiano}</h3>
      <Check label={t.touch} hint={t.touchHint} value={{ on: touch, set: (on) => setPianoSound({ touch: on }) }} />
      <Row label={t.reverb} hint={t.reverbHint} group>
        <span className="pf-seg">
          {REVERBS.map((value) => (
            <button key={value} type="button" aria-pressed={reverb === value} onClick={() => setPianoSound({ reverb: value })}>
              {t.reverbs[value]}
            </button>
          ))}
        </span>
      </Row>
      {sound.note && (
        <p className="pf-set-note" role="status">
          {sound.note}
        </p>
      )}
    </>
  );
}

function ViewRows({ view }: { view: PianoControls['view'] }) {
  const t = useMessages(pianoSettingsMessages);
  return (
    <>
      <Row label={t.practiceView} hint={t.practiceViewHint} group>
        <span className="pf-seg">
          {view.practiceView.options.map(([value, text]) => (
            <button key={value} type="button" aria-pressed={view.practiceView.value === value} onClick={() => view.practiceView.choose(value)}>
              {text}
            </button>
          ))}
        </span>
      </Row>
      <Row label={t.noteNames} hint={t.noteNamesHint} group>
        <span className="pf-seg">
          {view.noteNames.options.map(([value, text, label]) => (
            <button key={value} type="button" aria-pressed={view.noteNames.value === value} aria-label={label} onClick={() => view.noteNames.choose(value)}>
              {text}
            </button>
          ))}
        </span>
      </Row>
      <Check label={t.fingers} hint={t.fingersHint} value={view.fingers} />
      <Check label={t.dynamics} hint={t.dynamicsHint} value={view.dynamics} />
      <Step label={t.fallSpeed} hint={t.fallSpeedHint} value={view.fallSpeed} down={t.fallSlower} up={t.fallFaster} />
      <Check
        label={t.simpleFx}
        hint={view.simpleFx.auto ? t.simpleFxAuto : t.simpleFxHint}
        value={view.simpleFx}
      />
      <h3 className="pf-set-head">{t.songPage}</h3>
      <Row label={t.songViews} hint={t.songViewsHint} group>
        <span className="pf-seg">
          {view.songViews.map((v) => (
            <button key={v.id} type="button" aria-pressed={v.on} onClick={v.toggle}>
              {v.label}
            </button>
          ))}
        </span>
      </Row>
      <Step label={t.zoom} value={view.zoom} down={t.zoomOut} up={t.zoomIn} />
    </>
  );
}

function MethodRows({ controls: c, toInput }: { controls: PianoControls; toInput: () => void }) {
  const t = useMessages(pianoSettingsMessages);
  const { practice } = c;
  const { players, calibration } = practice;
  const examRef = useRef<HTMLDivElement>(null);

  // 練習人平常在開始練習後才讀；在歌曲頁打開設定時這裡先讀（沒同意隱私權政策就不連伺服器）
  const { consented, refresh } = players;
  useEffect(() => {
    if (consented === null) void refresh();
  }, [consented, refresh]);

  // 校準到一半離開這一頁或關掉彈窗：取消。不然嘀嗒會繼續響，而且校準中按的鍵不算練習
  const latest = useRef(practice);
  latest.current = practice;
  useEffect(
    () => () => {
      if (latest.current.calibration.phase === 'running') latest.current.calibrate();
    },
    [],
  );
  // 校準的說明與結果出現在按鈕下面，矮螢幕要捲到看得見
  useEffect(() => {
    if (calibration.phase !== 'idle') examRef.current?.querySelector('.calibration-status')?.scrollIntoView({ block: 'nearest' });
  }, [calibration.phase]);

  return (
    <>
      {/* 暫停選單也有一份「手」：各自包一個 form，兩組同名的單選鈕才不會互相取消 */}
      <form className="pf-row pf-row-own" onSubmit={(e) => e.preventDefault()}>
        <HandPicker state={practice} />
      </form>
      <Step label={t.rate} hint={t.rateHint} value={c.rate} down={t.slower} up={t.faster} />
      <div className="pf-row pf-row-own">
        <CoachToggle loop={c.coach} />
        <p className="pf-row-hint">{t.coachHint(COACH_PASSES)}</p>
      </div>
      <Step label={t.transpose} hint={t.transposeHint} value={c.method.transpose} down={t.semitoneDown} up={t.semitoneUp} />
      {players.consented && players.current && (
        <div className="pf-row pf-row-own">
          <PlayerPicker players={players} />
          <p className="pf-row-hint">{t.playerHint}</p>
        </div>
      )}
      <h3 className="pf-set-head">{t.test}</h3>
      {c.input.mic ? (
        <div className="pf-set-note">
          <p>{t.testNeedsPiano}</p>
          <button type="button" className="pf-btn" onClick={toInput}>
            {t.toInput}
          </button>
        </div>
      ) : (
        <div className="pf-exam" ref={examRef}>
          <RhythmSettings state={practice} />
          <p className="pf-row-hint">{t.toleranceHint(RHYTHM_LEVELS[practice.level].toleranceMs)}</p>
          <p className="pf-row-hint">{t.backingHint}</p>
          <p className="pf-row-hint">{t.latencyHint}</p>
        </div>
      )}
    </>
  );
}

function InputRows({ input }: { input: PianoControls['input'] }) {
  const t = useMessages(pianoSettingsMessages);
  const now = t.inputs[input.mic ? 'mic' : input.trial ? 'trial' : input.connected ? 'piano' : 'none'];
  return (
    <>
      <Row label={t.inputNow} hint={now.hint} group>
        <span className="pf-row-end">
          <strong className="pf-input-now">{now.name}</strong>
          <button type="button" className="pf-btn" onClick={input.change}>
            {t.changeInput}
          </button>
        </span>
      </Row>
      <Row label={t.connection} hint={t.connectionHint}>
        <button type="button" className="pf-btn" onClick={input.openDevices}>
          {t.devices}
        </button>
      </Row>
      {input.connected && (
        <div className="pf-row pf-row-own pf-row-tools">
          <PianoTools canMonitor />
          <p className="pf-row-hint">{t.monitorHint}</p>
        </div>
      )}
    </>
  );
}

/** 練習設定：聲音、畫面、練法、琴與麥克風四頁。從歌曲頁和暫停選單打開。平板分頁在左、手機在上，只有右邊的內容會捲 */
export function PianoSettings({ open, onClose, controls: c }: { open: boolean; onClose: () => void; controls: PianoControls }) {
  const t = useMessages(pianoSettingsMessages);
  const [tab, setTab] = useState<SettingsTab>('sound');
  const id = useId();
  const tabsRef = useRef<HTMLDivElement>(null);
  const narrow = useSyncExternalStore(watchNarrow, () => matchMedia(NARROW).matches);

  /** 換頁並把焦點放到那個分頁上 */
  function go(i: number) {
    setTab(TABS[i]);
    tabsRef.current?.querySelectorAll<HTMLElement>('[role=tab]')[i]?.focus();
  }
  function onTabKey(e: KeyboardEvent) {
    const i = TABS.indexOf(tab);
    const n = TABS.length;
    const to = { ArrowDown: (i + 1) % n, ArrowRight: (i + 1) % n, ArrowUp: (i + n - 1) % n, ArrowLeft: (i + n - 1) % n, Home: 0, End: n - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    go(to);
  }

  return (
    <PianoDialog open={open} onClose={onClose} title={t.title} className="pf-settings">
      <div
        className="pf-set-body"
        // 開關上的字寫在 CSS 的 content 裡（pianoSettings.css），文字從這裡給
        style={{ '--pf-on': JSON.stringify(t.on), '--pf-off': JSON.stringify(t.off) } as CSSProperties}
        // 改暱稱時按 Esc 只取消改名，不關掉整個彈窗
        onKeyDown={(e) => {
          if (e.key === 'Escape' && (e.target as HTMLElement).closest('.player-picker input')) e.preventDefault();
        }}
      >
        <div className="pf-tabs" role="tablist" aria-label={t.tabList} aria-orientation={narrow ? 'horizontal' : 'vertical'} ref={tabsRef} onKeyDown={onTabKey}>
          {TABS.map((value) => (
            <button
              key={value}
              type="button"
              role="tab"
              id={`${id}-${value}`}
              aria-selected={tab === value}
              aria-controls={`${id}-panel`}
              tabIndex={tab === value ? 0 : -1}
              onClick={() => setTab(value)}
            >
              {t.tabs[value]}
            </button>
          ))}
        </div>
        {/* key：換頁就重新掛一份，捲動位置回到最上面 */}
        <div className="pf-rows" role="tabpanel" key={tab} id={`${id}-panel`} aria-labelledby={`${id}-${tab}`}>
          {tab === 'sound' && <SoundRows sound={c.sound} />}
          {tab === 'view' && <ViewRows view={c.view} />}
          {tab === 'method' && <MethodRows controls={c} toInput={() => go(TABS.length - 1)} />}
          {tab === 'input' && <InputRows input={c.input} />}
        </div>
      </div>
    </PianoDialog>
  );
}
