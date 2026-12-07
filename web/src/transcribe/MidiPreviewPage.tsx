import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { Link } from '../router';
import { MidiDevicePanel, useMidiHub } from './MidiDevicePanel';
import { PianoKeyboard } from './PianoKeyboard';
import { MAX_MIDI_BYTES, parseMidiFile, type ParsedMidi } from './midiFile';
import { fmtTime, MidiPreview } from './MidiPreview';

interface Loaded extends ParsedMidi {
  name: string;
  /** 每次載入都換一個，讓試聽元件重新掛載、從頭開始 */
  id: number;
}

const NO_NOTES: ParsedMidi['notes'] = [];
const noop = () => {};

/** MIDI 試聽：上傳自己的 MIDI 檔，用鋼琴音色播放，邊聽邊看鍵盤。檔案只在瀏覽器裡讀取，不會上傳 */
export default function MidiPreviewPage() {
  const [midi, setMidi] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const seq = useRef(0);
  const hub = useMidiHub();

  async function open(f: File) {
    setError(null);
    try {
      const parsed = await parseMidiFile(f);
      setMidi({ ...parsed, name: f.name, id: ++seq.current });
    } catch (e) {
      setError((e as Error).message);
    }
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
        <p>選一個 MIDI 檔，用鋼琴音色播放，同時用瀑布或五線譜看曲子，鍵盤上會亮起正在按的鍵。</p>
        <span className="privacy-pill">🔒 檔案只在你的瀏覽器裡讀取，不會上傳到伺服器</span>
        <p className="cross">
          想把錄音轉成 MIDI？請用 <Link to="/transcribe">音檔轉 MIDI</Link>。
        </p>
      </div>

      <section className="tx-card">
        <div
          className={`dropzone${dragging ? ' over' : ''}${midi ? ' has-file' : ''}`}
          onDragOver={(e) => (e.preventDefault(), setDragging(true))}
          onDragLeave={() => setDragging(false)}
          onDrop={drop}
          onClick={() => inputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && inputRef.current?.click()}
        >
          <input ref={inputRef} type="file" accept=".mid,.midi,audio/midi,audio/x-midi" hidden onChange={pick} />
          {midi ? (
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
      </section>

      <MidiDevicePanel />

      {!midi && hub.inputId && (
        <section className="tx-card" aria-label="即時鍵盤">
          <p className="muted small">在琴上彈，下面的鍵盤會跟著亮。載入 MIDI 檔之後，也會疊在瀑布和鍵盤上。</p>
          <PianoKeyboard notes={NO_NOTES} position={0} onKey={noop} live={hub.sounding} />
        </section>
      )}

      {midi && (
        <section className="tx-card">
          <div className="midi-info">
            <div>
              <div className="count">
                {midi.notes.length.toLocaleString()} 個音符 · {fmtTime(midi.duration)}
              </div>
              <div className="muted small">
                {midi.tracks} 軌{midi.drumNotes > 0 && `，略過鼓組 ${midi.drumNotes.toLocaleString()} 個音`}
              </div>
            </div>
          </div>
          <MidiPreview key={midi.id} notes={midi.notes} duration={midi.duration} timing={midi.timing} title={midi.name.replace(/\.midi?$/i, '')} />
        </section>
      )}

      <p className="muted small credits">
        所有樂器都用鋼琴音色播放；延音踏板目前不會播放，音會照 MIDI 記錄的長度結束。鋼琴音色：Salamander Grand Piano（Alexander
        Holm，CC BY 3.0）。
      </p>
    </div>
  );
}
