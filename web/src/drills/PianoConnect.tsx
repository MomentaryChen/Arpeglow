/** 小練習用的「接琴」一行：連接 MIDI 琴、顯示裝置，或說明可以用螢幕鍵盤／電腦鍵盤 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { KeyState, liveTransitions } from '@arpeglow/midi-core/midiDevice';
import { Icon } from '../components/Icon';
import { useMessages } from '../i18n';
import { getAudioContext } from '../transcribe/audio';
import { connectMidi, midiErrorText, midiHub } from '../transcribe/midiAccess';
import { setMidiMonitor, useMidiMonitor } from '../transcribe/midiMonitor';
import { loadPiano } from '../transcribe/piano';
import { Player } from '../transcribe/player';
import { pianoConnectMessages } from './pianoConnect.messages';

export function PianoConnect({ fallback }: { /** 沒接琴時可以用什麼（完整的一句） */ fallback: string }) {
  const t = useMessages(pianoConnectMessages);
  const hub = midiHub();
  const s = useSyncExternalStore(hub.subscribe, hub.getDevices, hub.getDevices);
  const monitor = useMidiMonitor();
  const device = s.inputs.find((p) => p.id === s.inputId);
  const can = s.status === 'idle' || s.status === 'requesting' || s.status === 'denied';
  return (
    <div className="drill-input">
      {device ? (
        <>
          <span className="drill-input-on">
            <Icon name="piano" /> {device.name}
          </span>
          <label>
            <input type="checkbox" checked={monitor} onChange={(e) => setMidiMonitor(e.target.checked)} /> {t.monitor}
          </label>
        </>
      ) : (
        <>
          {can && (
            <button
              type="button"
              className="btn"
              disabled={s.status === 'requesting'}
              onClick={() => {
                void getAudioContext().resume();
                void connectMidi();
              }}
            >
              <Icon name="piano" /> {s.status === 'requesting' ? t.waiting : t.connect}
            </button>
          )}
          {s.status === 'ready' && s.inputs.length > 0 && (
            <label>
              {t.which}{' '}
              <select value="" onChange={(e) => hub.selectInput(e.target.value || null)}>
                <option value="">{t.choose}</option>
                {s.inputs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <span>
            {s.status === 'ready' && s.inputs.length === 0
              ? t.notFound(fallback)
              : s.status === 'unsupported' || s.status === 'insecure'
                ? t.unsupported(fallback)
                : fallback}
          </span>
          {s.error && <span role="alert">{midiErrorText() ?? s.error}</span>}
        </>
      )}
    </div>
  );
}

/** 按著的鍵（實體琴、螢幕鍵盤、電腦鍵盤），給鍵盤亮鍵 */
export function useSounding(): Set<number> {
  const [set, setSet] = useState(() => midiHub().getSnapshot().sounding);
  useEffect(() => {
    const hub = midiHub();
    const update = () => setSet(hub.getSnapshot().sounding);
    update();
    return hub.subscribe(update);
  }, []);
  return set;
}

/**
 * 接上的琴自己沒有聲音時，用內建鋼琴音色替它發聲。
 * 跟 transcribe/MidiDevicePanel.tsx 的 useLiveMonitor 同一個做法（那邊沒有匯出，整個面板還會帶進麥克風的程式）。
 */
export function useDeviceSound() {
  const hub = midiHub();
  const s = useSyncExternalStore(hub.subscribe, hub.getDevices, hub.getDevices);
  const enabled = useMidiMonitor() && s.status === 'ready' && s.inputId !== null;
  useEffect(() => {
    if (!enabled) return;
    const player = new Player(getAudioContext());
    let alive = true;
    loadPiano(getAudioContext()).then(
      (p) => alive && player.setPiano(p),
      () => {}, // 載入失敗就用簡易音色
    );
    const keys = new KeyState();
    const offInput = midiHub().onInput((e, _t, source) => {
      if (source !== 'device') return;
      const { on, off } = liveTransitions(keys, e);
      if (on) player.liveOn(on.pitch, on.velocity);
      for (const p of off) player.liveOff(p);
    });
    return () => {
      alive = false;
      offInput();
      player.dispose();
    };
  }, [enabled]);
}
