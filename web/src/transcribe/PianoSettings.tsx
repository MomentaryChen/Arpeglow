import { useState } from 'react';
import { PianoTools } from './MidiDevicePanel';
import { PianoDialog } from './PianoDialog';
import './pianoSettings.css';
import type { PianoControls, Stepper, Toggle } from './pianoControls';
import { CoachToggle } from './PracticeLoop';
import { HandPicker, RhythmSettings } from './PracticePanel';

export type SettingsTab = 'sound' | 'view' | 'method' | 'input';
const TABS: { id: SettingsTab; label: string }[] = [
  { id: 'sound', label: '聲音' },
  { id: 'view', label: '畫面' },
  { id: 'method', label: '練法' },
  { id: 'input', label: '琴與麥克風' },
];

function Check({ label, value }: { label: string; value: Toggle }) {
  return (
    <label className="pf-row">
      <span>{label}</span>
      <input type="checkbox" checked={value.on} onChange={(e) => value.set(e.target.checked)} />
    </label>
  );
}

function Step({ label, value, down, up }: { label: string; value: Stepper; down: string; up: string }) {
  return (
    <div className="pf-row" role="group" aria-label={label}>
      <span>{label}</span>
      <span className="pf-stepper">
        <button type="button" onClick={() => value.step(-1)} disabled={!value.canDown} aria-label={down}>
          −
        </button>
        <b>{value.text}</b>
        <button type="button" onClick={() => value.step(1)} disabled={!value.canUp} aria-label={up}>
          +
        </button>
      </span>
    </div>
  );
}

/** 練習設定：聲音、畫面、練法、琴與麥克風四頁。從歌曲頁和暫停選單打開 */
export function PianoSettings({ open, onClose, controls: c }: { open: boolean; onClose: () => void; controls: PianoControls }) {
  const [tab, setTab] = useState<SettingsTab>('sound');
  return (
    <PianoDialog open={open} onClose={onClose} title="練習設定" className="pf-settings">
      <div className="pf-tabs" role="tablist" aria-label="設定分類">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      <div className="pf-rows" role="tabpanel" aria-label={TABS.find((t) => t.id === tab)!.label}>
        {tab === 'sound' && (
          <>
            <label className="pf-row">
              <span>音量</span>
              <input type="range" min={0} max={1} step={0.05} value={c.sound.volume} aria-label="音量" onChange={(e) => c.sound.setVolume(Number(e.target.value))} />
            </label>
            <Check label="節拍器" value={c.sound.metronome} />
            <Check label="預備拍" value={c.sound.countIn} />
            {c.sound.out && (
              <label className="pf-row">
                <span>播放音色</span>
                <select value={c.sound.out.value} onChange={(e) => c.sound.out!.choose(e.target.value)}>
                  {c.sound.out.options.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </>
        )}
        {tab === 'view' && (
          <>
            <div className="pf-row" role="group" aria-label="練習時顯示">
              <span>練習時顯示</span>
              <span className="pf-seg">
                {c.view.practiceView.options.map(([value, label]) => (
                  <button key={value} type="button" aria-pressed={c.view.practiceView.value === value} onClick={() => c.view.practiceView.choose(value)}>
                    {label}
                  </button>
                ))}
              </span>
            </div>
            <div className="pf-row" role="group" aria-label="音名">
              <span>音名</span>
              <span className="pf-seg">
                {c.view.noteNames.options.map(([value, text, label]) => (
                  <button key={value} type="button" aria-pressed={c.view.noteNames.value === value} aria-label={label} onClick={() => c.view.noteNames.choose(value)}>
                    {text}
                  </button>
                ))}
              </span>
            </div>
            <Check label="指法" value={c.view.fingers} />
            <Step label="瀑布落下速度" value={c.view.fallSpeed} down="走慢一點，看得更遠" up="走快一點，看得更細" />
            <Check label="簡潔特效" value={c.view.simpleFx} />
            <div className="pf-row" role="group" aria-label="試聽時顯示">
              <span>試聽時顯示</span>
              <span className="pf-seg">
                {c.view.songViews.map((v) => (
                  <button key={v.id} type="button" aria-pressed={v.on} onClick={v.toggle}>
                    {v.label}
                  </button>
                ))}
              </span>
            </div>
            <Step label="試聽畫面大小" value={c.view.zoom} down="縮小" up="放大" />
          </>
        )}
        {tab === 'method' && (
          <>
            <HandPicker state={c.practice} />
            <Step label="播放速度" value={c.rate} down="放慢" up="加快" />
            <CoachToggle loop={c.coach} />
            <Step label="移調" value={c.method.transpose} down="降一個半音" up="升一個半音" />
            {!c.input.mic && <RhythmSettings state={c.practice} />}
          </>
        )}
        {tab === 'input' && (
          <>
            <button type="button" className="pf-btn" onClick={c.input.change}>
              換輸入
            </button>
            <button type="button" className="pf-btn" onClick={c.input.openDevices}>
              接琴與錄音
            </button>
            {c.input.connected && <PianoTools canMonitor />}
          </>
        )}
      </div>
    </PianoDialog>
  );
}
