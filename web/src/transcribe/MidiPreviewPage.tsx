import { Midi } from '@tonejs/midi';
import { useRef, useState, type ChangeEvent, type DragEvent, type KeyboardEvent } from 'react';
import { Link } from '../router';
import { MidiDevicePanel, useMidiHub } from './MidiDevicePanel';
import { PianoKeyboard } from './PianoKeyboard';
import { MAX_MIDI_BYTES, parseMidiFile, type ParsedMidi } from './midiFile';
import { fmtTime, MidiPreview } from './MidiPreview';
import { MidiRecorder } from './MidiRecorder';
import { applySustain, encodeRecording, type Recording } from './recording';
import { fileSongKey, notesSongKey } from './songKey';
import { detectTempo } from './tempo';
import { assumedTiming } from './timing';

interface Loaded extends ParsedMidi {
  name: string;
  /** 每次載入都換一個，讓試聽元件重新掛載、從頭開始 */
  id: number;
  /** 自己錄的彈奏（可以下載 .mid） */
  recording?: { rec: Recording; bpm: number };
  /** 跟彈練習記分數用的曲子識別碼（songKey.ts）；null = 還在算 */
  songKey: string | null;
}

/** 錄音的檔名：yt2MIDI-錄音-20261207-1530 */
function recordingName(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `yt2MIDI-錄音-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

const NO_NOTES: ParsedMidi['notes'] = [];

type Tab = 'file' | 'play';
const TAB_KEY = 'yt2midi.midiTab';
const TABS: { id: Tab; label: string }[] = [
  { id: 'file', label: '📂 開啟檔案' },
  { id: 'play', label: '🎹 彈奏 / 錄音' },
];

function loadTab(): Tab {
  try {
    return localStorage.getItem(TAB_KEY) === 'play' ? 'play' : 'file';
  } catch {
    return 'file';
  }
}

/** MIDI 試聽：上傳自己的 MIDI 檔，用鋼琴音色播放，邊聽邊看鍵盤。檔案只在瀏覽器裡讀取，不會上傳 */
export default function MidiPreviewPage() {
  const [midi, setMidi] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [recording, setRecording] = useState(false);
  const [tab, setTabState] = useState<Tab>(loadTab);
  const inputRef = useRef<HTMLInputElement>(null);
  const seq = useRef(0);
  const hub = useMidiHub();
  const inputName = hub.inputs.find((p) => p.id === hub.inputId)?.name ?? null;

  function setTab(t: Tab) {
    setTabState(t);
    try {
      localStorage.setItem(TAB_KEY, t);
    } catch {}
  }

  /** 方向鍵在兩個分頁之間切換（tablist 的標準操作） */
  function tabKey(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const next = TABS[(TABS.findIndex((t) => t.id === tab) + 1) % TABS.length].id;
    setTab(next);
    document.getElementById(`midi-tab-${next}`)?.focus();
  }

  async function open(f: File) {
    setError(null);
    try {
      const parsed = await parseMidiFile(f);
      const id = ++seq.current;
      setMidi({ ...parsed, name: f.name, id, songKey: null });
      // 雜湊值用檔案內容算（不擋住開檔）；這段期間換了別的曲子就不要蓋掉
      fileSongKey(f)
        .then((songKey) => setMidi((m) => (m && m.id === id ? { ...m, songKey } : m)))
        .catch(() => {});
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function recorded(rec: Recording) {
    // 速度只影響 MIDI 檔裡的拍子格線（樂譜軟體的小節線），偵測不到可信的速度就用 120
    const t = detectTempo(rec.notes);
    const bpm = t?.reliable ? Math.round(t.bpm) : 120;
    setError(null);
    setMidi({
      // 站內播放不會播踏板（CC64），預覽用踏板延長後的音長；下載的檔案保留原本的音長加 CC64
      notes: applySustain(rec.notes, rec.pedal),
      duration: rec.duration,
      tracks: 1,
      drumNotes: 0,
      timing: assumedTiming(bpm),
      name: `${recordingName()}.mid`,
      id: ++seq.current,
      recording: { rec, bpm },
      songKey: notesSongKey(rec.notes),
    });
  }

  function downloadRecording() {
    if (!midi?.recording) return;
    const base = midi.name.replace(/\.midi?$/i, '');
    const bytes = encodeRecording(midi.recording.rec, base, midi.recording.bpm, Midi);
    const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/midi' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${base}.mid`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function pick(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = ''; // 同一個檔案可以再選一次
    if (f) void open(f);
  }

  function drop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f) void open(f);
  }

  return (
    <div className="transcribe">
      <div className="tx-head">
        <h1>MIDI 試聽</h1>
        <p>開啟 MIDI 檔，或接上鋼琴（也可以用電腦鍵盤、滑鼠）彈奏並錄下來，用鋼琴音色播放，同時用瀑布或五線譜看曲子。</p>
        <span className="privacy-pill">🔒 檔案只在你的瀏覽器裡讀取，不會上傳到伺服器</span>
        <p className="cross">
          想把錄音轉成 MIDI？請用 <Link to="/transcribe">音檔轉 MIDI</Link>。
        </p>
      </div>

      <section className="tx-card midi-source">
        <div className="midi-tabs">
          <div className="seg" role="tablist" aria-label="怎麼取得曲子" onKeyDown={tabKey}>
            {TABS.map((t) => (
              <button
                key={t.id}
                id={`midi-tab-${t.id}`}
                role="tab"
                aria-selected={tab === t.id}
                aria-controls={`midi-panel-${t.id}`}
                tabIndex={tab === t.id ? 0 : -1}
                className={tab === t.id ? 'active' : ''}
                onClick={() => setTab(t.id)}
              >
                {t.label}
                {t.id === 'play' && recording && <span className="rec-dot" aria-label="錄音中" />}
              </button>
            ))}
          </div>
          {/* 接琴狀態：兩個分頁都看得到，點了切到「彈奏 / 錄音」 */}
          {hub.status !== 'unsupported' && hub.status !== 'insecure' && (
            <button className={`midi-status-chip${inputName ? ' on' : ''}`} onClick={() => setTab('play')} title="連接鋼琴的設定在「彈奏 / 錄音」">
              <span className={`midi-dot${inputName ? ' on' : ''}`} aria-hidden />
              {inputName ? `已連接：${inputName}` : '未接琴'}
            </button>
          )}
        </div>

        {/* 兩個分頁都保持掛載、只切換顯示：切走時接琴的發聲與進行中的錄音不會中斷 */}
        <div id="midi-panel-file" role="tabpanel" aria-labelledby="midi-tab-file" hidden={tab !== 'file'}>
          <div
            className={`dropzone${dragging ? ' over' : ''}${midi && !midi.recording ? ' has-file' : ''}`}
            onDragOver={(e) => (e.preventDefault(), setDragging(true))}
            onDragLeave={() => setDragging(false)}
            onDrop={drop}
            onClick={() => inputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && inputRef.current?.click()}
          >
            <input ref={inputRef} type="file" accept=".mid,.midi,audio/midi,audio/x-midi" hidden onChange={pick} />
            {midi && !midi.recording ? (
              <div>
                <div className="main">🎹 {midi.name}</div>
                <div className="muted small">點這裡或拖曳換一個檔案</div>
              </div>
            ) : (
              <div>
                <div className="big" aria-hidden>
                  🎹
                </div>
                <div className="main">
                  拖曳 MIDI 檔到這裡，或<u>點此選擇檔案</u>
                </div>
                <div className="muted small">.mid / .midi，最大 {MAX_MIDI_BYTES / 1024 / 1024} MB</div>
              </div>
            )}
          </div>
          {error && <div className="error">⚠️ {error}</div>}
        </div>

        <div id="midi-panel-play" role="tabpanel" aria-labelledby="midi-tab-play" hidden={tab !== 'play'} className="midi-play-panel">
          <MidiDevicePanel embedded />
          <div className="midi-play-rec">
            <MidiRecorder onDone={recorded} onRecordingChange={setRecording} replaces={midi !== null} />
            {/* 還沒有曲子、或錄音中：在這裡顯示即時鍵盤（有曲子時下方預覽也有鍵盤） */}
            {(!midi || recording) && (
              <>
                <p className="muted small">在琴上彈、用電腦鍵盤，或用滑鼠按住下面的琴鍵（可以按著滑過去），鍵盤會跟著亮。</p>
                <PianoKeyboard notes={NO_NOTES} position={0} live={hub.sounding} />
              </>
            )}
          </div>
        </div>
      </section>

      {midi && (
        <section className="tx-card">
          <div className="midi-info">
            <div>
              <div className="count">
                {midi.notes.length.toLocaleString()} 個音符 · {fmtTime(midi.duration)}
              </div>
              <div className="muted small">
                {midi.recording
                  ? `你的錄音 · 速度 ${midi.recording.bpm} BPM（只用在 MIDI 檔的拍子格線）`
                  : `${midi.tracks} 軌${midi.drumNotes > 0 ? `，略過鼓組 ${midi.drumNotes.toLocaleString()} 個音` : ''}`}
              </div>
            </div>
            {midi.recording && (
              <button className="btn primary" onClick={downloadRecording}>
                ⬇ 下載 .mid
              </button>
            )}
          </div>
          <MidiPreview key={midi.id} notes={midi.notes} duration={midi.duration} timing={midi.timing} title={midi.name.replace(/\.midi?$/i, '')} songKey={midi.songKey} />
        </section>
      )}

      <p className="muted small credits">
        所有樂器都用鋼琴音色播放；延音踏板目前不會播放，音會照 MIDI 記錄的長度結束。鋼琴音色：Salamander Grand Piano（Alexander
        Holm，CC BY 3.0）。
      </p>
    </div>
  );
}
