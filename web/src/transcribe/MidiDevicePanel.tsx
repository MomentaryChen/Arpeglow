import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { getAudioContext } from './audio';
import { KeyState, liveTransitions, type DeviceSnapshot, type HubSnapshot } from '@arpeglow/midi-core/midiDevice';
import { connectMidi, midiErrorText, midiHub } from './midiAccess';
import { setMidiMonitor, useMidiMonitor } from './midiMonitor';
import { MicPitchPanel } from './MicPitchPanel';
import { loadPiano } from './piano';
import { Player } from './player';
import { PedalIndicator } from './TakeCompare';
import { Icon } from '../components/Icon';
import { useMessages } from '../i18n';
import { midiDevicePanelMessages } from './midiDevicePanel.messages';

/** 訂閱全站共用的 MIDI 連線與裝置狀態。不含按鍵，彈琴時不會重畫；要亮鍵、踏板用 useMidiKeys */
export function useMidiDevices(): DeviceSnapshot {
  const hub = midiHub();
  return useSyncExternalStore(hub.subscribe, hub.getDevices, hub.getDevices);
}

/**
 * 訂閱按鍵狀態裡的一項（sounding 或 pedal）。每個音都會變，只用在小元件裡，不要放在整頁的元件。
 * 用 setState 而不是 useSyncExternalStore：後者每則訊息都要當場畫完，和弦後面的音會排在前面那個音的重畫後面。
 */
function useMidiKeys<T>(pick: (s: HubSnapshot) => T): T {
  const [value, setValue] = useState(() => pick(midiHub().getSnapshot()));
  useEffect(() => {
    const hub = midiHub();
    const update = () => {
      const next = pick(hub.getSnapshot());
      setValue(() => next);
    };
    update();
    return hub.subscribe(update);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return value;
}

/** 只有這一塊跟著按鍵重畫：children 拿到目前按著（或被踏板延住）的鍵 */
export function LiveKeys({ children }: { children: (live: Set<number>) => ReactNode }) {
  return children(useMidiKeys((s) => s.sounding));
}

/** 練習列與 ⚙ 設定裡，接上的琴的踏板燈與發聲開關（「接琴與錄音」收起來、滿版時也改得到） */
export function PianoTools({ canMonitor }: { canMonitor: boolean }) {
  const t = useMessages(midiDevicePanelMessages);
  const down = useMidiKeys((s) => s.pedal);
  const monitor = useMidiMonitor();
  return (
    <>
      <PedalIndicator down={down} />
      {canMonitor && (
        <label className="small" title={t.monitorShortHint}>
          <input type="checkbox" checked={monitor} onChange={(e) => setMidiMonitor(e.target.checked)} /> {t.monitorShort}
        </label>
      )}
    </>
  );
}

/** 面板裡「按著幾個鍵、踩著踏板」 */
function LiveStatus() {
  const t = useMessages(midiDevicePanelMessages);
  const count = useMidiKeys((s) => s.sounding).size;
  const pedal = useMidiKeys((s) => s.pedal);
  return (
    <span className="midi-live small">
      <span className={`midi-dot${count > 0 ? ' on' : ''}`} aria-hidden />
      {t.held(count, pedal)}
    </span>
  );
}

/** 實體琴沒有聲音（MIDI 控制器）時，用內建鋼琴音色替它發聲 */
function useLiveMonitor(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const hub = midiHub();
    const player = new Player(getAudioContext());
    let alive = true;
    loadPiano(getAudioContext()).then(
      (p) => alive && player.setPiano(p),
      () => {}, // 載入失敗就用簡易音色
    );
    const keys = new KeyState();
    const offInput = hub.onInput((e, _t, source) => {
      if (source === 'screen' || source === 'mic') return; // 螢幕鍵盤、麥克風自己會發聲
      const { on, off } = liveTransitions(keys, e);
      if (on) player.liveOn(on.pitch, on.velocity);
      for (const p of off) player.liveOff(p);
    });
    // 換裝置或拔掉時 hub 會清空按鍵，這裡也跟著停掉所有聲音
    const offSnap = hub.subscribe(() => {
      if (hub.getSnapshot().sounding.size === 0 && keys.reset()) player.liveAllOff();
    });
    return () => {
      alive = false;
      offInput();
      offSnap();
      player.dispose();
    };
  }, [enabled]);
}

/**
 * 接上的琴的發聲也在這裡（useLiveMonitor），所以面板收起來、滿版時都要掛著，只能藏起來不能拆掉。
 * 「連接鋼琴」面板：要求權限、選擇輸入（從琴彈進來）與輸出（播放到琴）裝置。
 * 不支援 Web MIDI 的瀏覽器只顯示說明，頁面其他功能照常。
 */
export function MidiDevicePanel({ embedded = false }: { embedded?: boolean } = {}) {
  const t = useMessages(midiDevicePanelMessages);
  const s = useMidiDevices();
  const hub = midiHub();
  const monitor = useMidiMonitor();
  useLiveMonitor(monitor && s.status === 'ready' && s.inputId !== null);

  let body;
  switch (s.status) {
    case 'unsupported':
      body = (
        <p className="muted small">
          {t.unsupported}
        </p>
      );
      break;
    case 'insecure':
      body = <p className="muted small">{t.insecure}</p>;
      break;
    case 'idle':
    case 'requesting':
    case 'denied':
      body = (
        <>
          <div className="midi-connect">
            <button className="btn primary" onClick={() => {
                void getAudioContext().resume(); // 預設會用電腦音色發聲：趁這次點擊解除瀏覽器的自動播放限制
                void connectMidi();
              }} disabled={s.status === 'requesting'}>
              {s.status === 'requesting' ? t.waitingPermission : s.status === 'denied' ? t.retry : t.connect}
            </button>
            <span className="muted small">{t.plugInFirst}</span>
          </div>
          {s.error && <div className="error"><Icon name="warn" size={18} /> {midiErrorText() ?? s.error}</div>}
          <p className="muted small">
            {t.permissionNote}
          </p>
        </>
      );
      break;
    case 'ready':
      body = (
        <>
          <div className="midi-ports">
            <label>
              <span className="muted small">{t.input}</span>
              <select value={s.inputId ?? ''} onChange={(e) => hub.selectInput(e.target.value || null)}>
                <option value="">{t.none}</option>
                {s.inputs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="muted small">{t.output}</span>
              <select value={s.outputId ?? ''} onChange={(e) => hub.selectOutput(e.target.value || null)}>
                <option value="">{t.none}</option>
                {s.outputs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            {s.inputId && <LiveStatus />}
          </div>
          {s.inputId && (
            <label className="midi-monitor small">
              <input type="checkbox" checked={monitor} onChange={(e) => setMidiMonitor(e.target.checked)} /> {t.monitor}
            </label>
          )}
          {s.inputs.length === 0 && s.outputs.length === 0 && (
            <p className="muted small">{t.noDevices}</p>
          )}
        </>
      );
      break;
  }

  return (
    <section className={embedded ? 'midi-device embedded' : 'tx-card midi-device'} aria-label={t.title}>
      <h2 className="midi-device-title"><Icon name="piano" /> {t.title}</h2>
      {body}
      <MicPitchPanel />
      <p className="muted small">{t.privacy}</p>
    </section>
  );
}
