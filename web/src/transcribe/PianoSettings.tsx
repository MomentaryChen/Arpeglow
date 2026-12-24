import { useEffect, useId, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from 'react';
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

export type SettingsTab = 'sound' | 'view' | 'method' | 'input';
const TABS: { id: SettingsTab; label: string }[] = [
  { id: 'sound', label: '聲音' },
  { id: 'view', label: '畫面' },
  { id: 'method', label: '練法' },
  { id: 'input', label: '琴與麥克風' },
];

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
  const outId = useId();
  const { touch, reverb } = useSyncExternalStore(onPianoSound, pianoSound);
  return (
    <>
      <Row label="音量">
        <span className="pf-range">
          <input type="range" min={0} max={1} step={0.05} value={sound.volume} aria-label="音量" onChange={(e) => sound.setVolume(Number(e.target.value))} />
          <b aria-hidden="true">{Math.round(sound.volume * 100)}%</b>
        </span>
      </Row>
      <Check label="節拍器" hint="練習和試聽時，每一拍響一下" value={sound.metronome} />
      <Check label="預備拍" hint="開始前先響一個小節" value={sound.countIn} />
      {sound.out && (
        <div className="pf-row">
          <div className="pf-row-text">
            <label className="pf-row-name" htmlFor={outId}>
              播放音色
            </label>
            <p className="pf-row-hint">播放的聲音從這台裝置出，還是從接上的琴出</p>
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
      <h3 className="pf-set-head">內建鋼琴的音色</h3>
      <Check label="觸鍵音色" hint="輕彈比較暗、重彈比較亮。關掉就只有大小聲的差別" value={{ on: touch, set: (on) => setPianoSound({ touch: on }) }} />
      <Row label="殘響" hint="像在房間或大廳裡彈。接上的琴自己發出的聲音不會變" group>
        <span className="pf-seg">
          {REVERBS.map(([value, text]) => (
            <button key={value} type="button" aria-pressed={reverb === value} onClick={() => setPianoSound({ reverb: value })}>
              {text}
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
  return (
    <>
      <Row label="練習時顯示" hint="練習的整頁畫面看什麼，下次照舊" group>
        <span className="pf-seg">
          {view.practiceView.options.map(([value, text]) => (
            <button key={value} type="button" aria-pressed={view.practiceView.value === value} onClick={() => view.practiceView.choose(value)}>
              {text}
            </button>
          ))}
        </span>
      </Row>
      <Row label="音名" hint="標在琴鍵和瀑布的音符上。移調後標實際要按的鍵" group>
        <span className="pf-seg">
          {view.noteNames.options.map(([value, text, label]) => (
            <button key={value} type="button" aria-pressed={view.noteNames.value === value} aria-label={label} onClick={() => view.noteNames.choose(value)}>
              {text}
            </button>
          ))}
        </span>
      </Row>
      <Check label="指法" hint="標建議的手指：1 拇指到 5 小指，由程式推算" value={view.fingers} />
      <Check label="力度回饋" hint="練完後看彈得多大聲、平不平均。要用接上的琴彈，不影響成績" value={view.dynamics} />
      <Step label="瀑布落下速度" hint="越快看得越細，越慢看得越遠。不改播放快慢" value={view.fallSpeed} down="走慢一點，看得更遠" up="走快一點，看得更細" />
      <Check
        label="簡潔特效"
        hint={view.simpleFx.auto ? '（自動）這台裝置畫瀑布太吃力，已自動打開。關掉可換回完整特效' : '瀑布不放火花和柔光，比較順、比較省電'}
        value={view.simpleFx}
      />
      <h3 className="pf-set-head">歌曲頁試聽</h3>
      <Row label="試聽時顯示" hint="可以選好幾個" group>
        <span className="pf-seg">
          {view.songViews.map((v) => (
            <button key={v.id} type="button" aria-pressed={v.on} onClick={v.toggle}>
              {v.label}
            </button>
          ))}
        </span>
      </Row>
      <Step label="試聽畫面大小" value={view.zoom} down="縮小" up="放大" />
    </>
  );
}

function MethodRows({ controls: c, toInput }: { controls: PianoControls; toInput: () => void }) {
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
      <Step label="播放速度" hint="只改快慢，音高不變" value={c.rate} down="放慢" up="加快" />
      <div className="pf-row pf-row-own">
        <CoachToggle loop={c.coach} />
        <p className="pf-row-hint">循環練習時，連續 {COACH_PASSES} 輪沒錯就快 5%，彈錯一輪慢回 5%</p>
      </div>
      <Step label="移調" hint="整首升降，五線譜的調號一起換" value={c.method.transpose} down="降一個半音" up="升一個半音" />
      {players.consented && players.current && (
        <div className="pf-row pf-row-own">
          <PlayerPicker players={players} />
          <p className="pf-row-hint">好幾個人用這台時，分數分開記</p>
        </div>
      )}
      <h3 className="pf-set-head">考（節奏）</h3>
      {c.input.mic ? (
        <div className="pf-set-note">
          <p>現在用麥克風聽，不能考：麥克風抓不準早晚。接上琴就能考，判定、伴奏和延遲也會出現在這裡。</p>
          <button type="button" className="pf-btn" onClick={toInput}>
            去換輸入
          </button>
        </div>
      ) : (
        <div className="pf-exam" ref={examRef}>
          <RhythmSettings state={practice} />
          <p className="pf-row-hint">和拍子差 {RHYTHM_LEVELS[practice.level].toleranceMs} 毫秒以內算準</p>
          <p className="pf-row-hint">只從這台裝置出聲，不送到接上的琴</p>
          <p className="pf-row-hint">按鍵的時間先扣掉延遲，再跟拍子比。換了喇叭或耳機要重新校準</p>
        </div>
      )}
    </>
  );
}

function InputRows({ input }: { input: PianoControls['input'] }) {
  const [now, hint] = input.mic
    ? ['麥克風', '用聽的判斷彈對沒有。可以學，不能考']
    : input.trial
      ? ['螢幕鍵盤試玩', '可以學也可以考，不計分']
      : input.connected
        ? ['接上的琴', '可以學也可以考，會計分']
        : ['還沒接上琴', '接上琴，或改用麥克風、螢幕鍵盤'];
  return (
    <>
      <Row label="現在用" hint={hint} group>
        <span className="pf-row-end">
          <strong className="pf-input-now">{now}</strong>
          <button type="button" className="pf-btn" onClick={input.change}>
            換輸入
          </button>
        </span>
      </Row>
      <Row label="琴的連線" hint="選要用哪一台琴、測試按鍵，或把彈的錄下來">
        <button type="button" className="pf-btn" onClick={input.openDevices}>
          接琴與錄音
        </button>
      </Row>
      {input.connected && (
        <div className="pf-row pf-row-own pf-row-tools">
          <PianoTools canMonitor />
          <p className="pf-row-hint">用這台裝置的鋼琴音色替琴發聲。琴自己會出聲就關掉，才不會每個音聽到兩次</p>
        </div>
      )}
    </>
  );
}

/** 練習設定：聲音、畫面、練法、琴與麥克風四頁。從歌曲頁和暫停選單打開。平板分頁在左、手機在上，只有右邊的內容會捲 */
export function PianoSettings({ open, onClose, controls: c }: { open: boolean; onClose: () => void; controls: PianoControls }) {
  const [tab, setTab] = useState<SettingsTab>('sound');
  const id = useId();
  const tabsRef = useRef<HTMLDivElement>(null);
  const narrow = useSyncExternalStore(watchNarrow, () => matchMedia(NARROW).matches);

  /** 換頁並把焦點放到那個分頁上 */
  function go(i: number) {
    setTab(TABS[i].id);
    tabsRef.current?.querySelectorAll<HTMLElement>('[role=tab]')[i]?.focus();
  }
  function onTabKey(e: KeyboardEvent) {
    const i = TABS.findIndex((t) => t.id === tab);
    const n = TABS.length;
    const to = { ArrowDown: (i + 1) % n, ArrowRight: (i + 1) % n, ArrowUp: (i + n - 1) % n, ArrowLeft: (i + n - 1) % n, Home: 0, End: n - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    go(to);
  }

  return (
    <PianoDialog open={open} onClose={onClose} title="練習設定" className="pf-settings">
      <div
        className="pf-set-body"
        // 改暱稱時按 Esc 只取消改名，不關掉整個彈窗
        onKeyDown={(e) => {
          if (e.key === 'Escape' && (e.target as HTMLElement).closest('.player-picker input')) e.preventDefault();
        }}
      >
        <div className="pf-tabs" role="tablist" aria-label="設定分類" aria-orientation={narrow ? 'horizontal' : 'vertical'} ref={tabsRef} onKeyDown={onTabKey}>
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`${id}-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls={`${id}-panel`}
              tabIndex={tab === t.id ? 0 : -1}
              onClick={() => setTab(t.id)}
            >
              {t.label}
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
