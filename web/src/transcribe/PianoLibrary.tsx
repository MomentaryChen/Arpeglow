import { useRef, useState } from 'react';
import type { SongMeta } from '@arpeglow/midi-core/songLibrary';
import { MAX_MIDI_BYTES } from '@arpeglow/midi-core/midiFile';
import { Link } from '../router';
import { pianoSearchUrl } from '../searchEntry';
import { MySongs } from './MySongs';
import './pianoLibrary.css';
import { PianoIcon } from './PianoIcons';

export interface PianoLibraryProps {
  /** 接著練的那一首（最近開過的，沒有就是示範曲）；還在準備是 null */
  current: { title: string; info: string } | null;
  /** 正在準備曲子 */
  loading: boolean;
  songs: SongMeta[];
  /** 這個瀏覽器能不能用「我的曲子」；null = 還在確認 */
  available: boolean | null;
  currentKey: string | null;
  /** 登入並同步到帳號 */
  synced: boolean;
  error: string | null;
  notice: string | null;
  onContinue: () => void;
  onOpen: (key: string) => void;
  onPin: (s: SongMeta) => void;
  onDelete: (s: SongMeta) => void;
  onFile: (f: File) => void;
  /** 打開「接琴與錄音」 */
  onDevices: () => void;
  recording: boolean;
}

/** 曲庫：接著練、我的曲子、開 MIDI 檔、錄音 */
export function PianoLibrary(p: PianoLibraryProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <div
      className={`pf-library${over ? ' over' : ''}`}
      data-testid="piano-library"
      onDragOver={(e) => (e.preventDefault(), setOver(true))}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const f = e.dataTransfer.files?.[0];
        if (f) p.onFile(f);
      }}
    >
      <h1>練習</h1>
      {p.loading && !p.current && <p role="status">正在準備曲子…</p>}
      {p.current && (
        <button type="button" className="pf-continue" onClick={p.onContinue} data-testid="continue-song">
          <strong>{p.current.title}</strong>
          <span>{p.current.info}</span>
          <span className="pf-continue-go">
            <PianoIcon name="play" /> 練這首
          </span>
        </button>
      )}
      <div className="pf-library-actions">
        <button type="button" className="pf-btn" onClick={() => fileRef.current?.click()}>
          <PianoIcon name="file" /> 開 MIDI 檔
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".mid,.midi,audio/midi,audio/x-midi"
          hidden
          data-testid="midi-file"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) p.onFile(f);
          }}
        />
        <button type="button" className="pf-btn" onClick={p.onDevices}>
          <PianoIcon name="record" /> 接琴與錄音
          {p.recording && <span className="rec-dot" aria-label="錄音中" />}
        </button>
        <Link className="pf-btn" to={pianoSearchUrl('')}>
          <PianoIcon name="search" /> 找曲子
        </Link>
      </div>
      {p.error && <div className="error">{p.error}</div>}
      {p.notice && <p className="my-songs-notice small">{p.notice}</p>}
      {p.available && <MySongs songs={p.songs} currentKey={p.currentKey} onOpen={p.onOpen} onDelete={p.onDelete} onPin={p.onPin} />}
      <p className="pf-note">
        {p.synced ? '曲子在你的瀏覽器裡讀取，私人同步到你的帳號，只有你看得到。' : '曲子只在這個瀏覽器裡讀取與儲存，不會上傳。'}
        MIDI 檔最大 {MAX_MIDI_BYTES / 1024 / 1024} MB。想把錄音轉成 MIDI，用<Link to="/transcribe">音檔轉 MIDI</Link>。鋼琴音色：Salamander Grand Piano（Alexander Holm，CC BY 3.0）。
      </p>
    </div>
  );
}
