import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { Link } from '../router';
import { MAX_MIDI_BYTES, parseMidiFile, type ParsedMidi } from './midiFile';
import { fmtTime, MidiPreview } from './MidiPreview';

interface Loaded extends ParsedMidi {
  name: string;
  /** 每次載入都換一個，讓試聽元件重新掛載、從頭開始 */
  id: number;
}

/** MIDI 試聽：上傳自己的 MIDI 檔，用鋼琴音色播放，邊聽邊看鍵盤。檔案只在瀏覽器裡讀取，不會上傳 */
export default function MidiPreviewPage() {
  const [midi, setMidi] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const seq = useRef(0);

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
    <main className="transcribe">
      <h2>MIDI 試聽</h2>
      <p className="muted">
        選一個 MIDI 檔，用鋼琴音色播放，同時看卷簾和鍵盤上按了哪些鍵。檔案只在你的瀏覽器裡讀取，
        <strong>不會上傳到伺服器</strong>。想把錄音轉成 MIDI，請用 <Link to="/transcribe">音檔轉 MIDI</Link>。
      </p>

      <div
        className={`dropzone${dragging ? ' over' : ''}`}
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
            🎹 <strong>{midi.name}</strong>
            <div className="muted small">點這裡或拖曳換一個檔案</div>
          </div>
        ) : (
          <div>
            <div>拖曳 MIDI 檔到這裡，或<u>點此選擇檔案</u></div>
            <div className="muted small">.mid / .midi，最大 {MAX_MIDI_BYTES / 1024 / 1024} MB</div>
          </div>
        )}
      </div>

      {error && <div className="error">⚠️ {error}</div>}

      {midi && (
        <>
          <div className="midi-info">
            <span>
              {fmtTime(midi.duration)} · {midi.notes.length.toLocaleString()} 個音符 · {midi.tracks} 軌
              {midi.drumNotes > 0 && <span className="muted">（略過鼓組 {midi.drumNotes.toLocaleString()} 個音）</span>}
            </span>
          </div>
          <MidiPreview key={midi.id} notes={midi.notes} duration={midi.duration} />
        </>
      )}

      <p className="muted small credits">
        所有樂器都用鋼琴音色播放；延音踏板目前不會播放，音會照 MIDI 記錄的長度結束。鋼琴音色：Salamander Grand Piano（Alexander
        Holm，CC BY 3.0）。
      </p>
    </main>
  );
}
