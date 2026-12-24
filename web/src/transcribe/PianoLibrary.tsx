import { useRef, useState, type DragEvent } from 'react';
import type { SongMeta } from '@arpeglow/midi-core/songLibrary';
import { MAX_MIDI_BYTES } from '@arpeglow/midi-core/midiFile';
import type { Lesson } from '@arpeglow/midi-core/course';
import { CourseSection } from '../course/CourseSection';
import { Link } from '../router';
import { pianoSearchUrl } from '../searchEntry';
import './pianoLibrary.css';
import { PianoIcon } from './PianoIcons';
import { PianoSongGrid } from './PianoSongGrid';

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
  /** 打開入門課程的一課 */
  onLesson: (l: Lesson) => void;
  /** 打開「接琴與錄音」 */
  onDevices: () => void;
  recording: boolean;
}

const hasFile = (e: DragEvent) => e.dataTransfer.types.includes('Files');

/** 曲庫：接著練的那一首、我的曲子，以及開 MIDI 檔、接琴與錄音、找曲子。檔案拖到畫面上任何地方都能開 */
export function PianoLibrary(p: PianoLibraryProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  // 還沒有自己的曲子：課程排在「我的曲子」前面；有了就放後面，不把曲子擠下去
  const beginner = p.available !== null && p.songs.length === 0;
  const course = <CourseSection key="course" instrument="piano" onOpen={p.onLesson} />;
  return (
    <div
      className={`pf-library${over ? ' over' : ''}`}
      data-testid="piano-library"
      onDragOver={(e) => {
        if (!hasFile(e)) return;
        e.preventDefault();
        setOver(true);
      }}
      // 移到裡面的卡片上也會觸發 dragleave：真的離開曲庫才收起提示
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false)}
      onDrop={(e) => {
        if (!hasFile(e)) return;
        e.preventDefault();
        setOver(false);
        const f = e.dataTransfer.files?.[0];
        if (f) p.onFile(f);
      }}
    >
      <div className="pf-library-head">
        <h1>練習</h1>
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
            {p.recording && <b className="pf-recording">錄音中</b>}
          </button>
          <Link className="pf-btn" to={pianoSearchUrl('')}>
            <PianoIcon name="search" /> 找曲子
          </Link>
        </div>
      </div>

      {p.error && (
        <p className="pf-sheet pf-message pf-message-error" role="alert">
          {p.error}
        </p>
      )}
      {p.notice && (
        <p className="pf-sheet pf-message" role="status">
          {p.notice}
        </p>
      )}

      {p.loading && !p.current && (
        <p className="pf-sheet pf-continue pf-continue-wait" role="status">
          正在準備曲子…
        </p>
      )}
      {p.current && (
        <button type="button" className="pf-sheet pf-continue" onClick={p.onContinue} data-testid="continue-song">
          <span className="pf-continue-text">
            <strong>{p.current.title}</strong>
            <span>{p.current.info}</span>
          </span>
          <span className="pf-continue-go">
            <PianoIcon name="play" /> 練這首
          </span>
        </button>
      )}

      {beginner && course}
      <PianoSongGrid songs={p.songs} available={p.available} currentKey={p.currentKey} onOpen={p.onOpen} onPin={p.onPin} onDelete={p.onDelete} />

      {!beginner && course}

      <p className="pf-library-note">
        {p.synced ? '曲子在你的瀏覽器裡讀取，私人同步到你的帳號，只有你看得到。' : '曲子只在這個瀏覽器裡讀取與儲存，不會上傳；清除瀏覽器資料或換瀏覽器就看不到。'}
        MIDI 檔最大 {MAX_MIDI_BYTES / 1024 / 1024} MB。想把錄音轉成 MIDI，用<Link to="/transcribe">音檔轉 MIDI</Link>。鋼琴音色：Salamander Grand Piano（Alexander Holm，CC BY 3.0）。
      </p>
      {over && (
        <div className="pf-drop" aria-hidden="true">
          <span>放開就開啟這個 MIDI 檔</span>
        </div>
      )}
    </div>
  );
}
