import { useRef, useState, type DragEvent } from 'react';
import { MAX_SONGS, type SongMeta } from '@arpeglow/midi-core/songLibrary';
import { MAX_MIDI_BYTES } from '@arpeglow/midi-core/midiFile';
import type { Lesson } from '@arpeglow/midi-core/course';
import type { ShelfCard } from '../components/songShelf/cardParts';
import { EmptyShelf } from '../components/songShelf/EmptyShelf';
import { SongShelf } from '../components/songShelf/SongShelf';
import { CourseSection } from '../course/CourseSection';
import type { PracticeSpot } from '../practiceSpot';
import { Link } from '../router';
import { pianoSearchUrl } from '../searchEntry';
import { SongBackupActions } from './MySongs';
import './pianoLibrary.css';
import { PianoIcon } from './PianoIcons';
import { rich, useMessages } from '../i18n';
import { pianoLibraryMessages } from './pianoLibrary.messages';
import { usePianoShelf } from './pianoShelf';

export interface PianoLibraryProps {
  /** 開著、但不在「我的曲子」裡的那一首（存不進去，或還在存）；沒有是 null */
  unsaved: { title: string; info: string } | null;
  /** 開著的入門課程 */
  lessonId: string | undefined;
  songs: SongMeta[];
  /** 這個瀏覽器能不能用「我的曲子」；null = 還在確認 */
  available: boolean | null;
  /** 登入並同步到帳號 */
  synced: boolean;
  error: string | null;
  notice: string | null;
  /** 回到 unsaved 那一首 */
  onContinue: () => void;
  onDemo: () => void;
  /** spot：直接到要接著練的那一段 */
  onOpen: (key: string, spot?: PracticeSpot) => void;
  onPin: (s: SongMeta) => void;
  onDelete: (s: SongMeta) => void;
  onFile: (f: File) => void;
  /** 打開入門課程的一課 */
  onLesson: (l: Lesson, spot?: PracticeSpot) => void;
  /** 打開「接琴與錄音」 */
  onDevices: () => void;
  recording: boolean;
}

/** 自己的曲子超過這麼多首才出現「找我的曲子」 */
const FILTER_FROM = 12;
const UNSAVED = 'unsaved';

const hasFile = (e: DragEvent) => e.dataTransfer.types.includes('Files');

/** 曲庫：接著練的一疊、全部的一條，以及開 MIDI 檔、接琴與錄音、找曲子。檔案拖到畫面上任何地方都能開 */
export function PianoLibrary(p: PianoLibraryProps) {
  const T = useMessages(pianoLibraryMessages);
  const [over, setOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const { cards, demo, nextId, started, togglePin } = usePianoShelf(p.songs, p.available !== null, p);
  const ready = cards !== null;
  const unsaved: ShelfCard | null = p.unsaved && {
    id: UNSAVED,
    title: p.unsaved.title,
    status: 'new',
    source: 'file',
    last: Date.now(),
    pinnedAt: null,
    facts: [T.notSaved],
    carry: null,
    onOpen: p.onContinue,
  };
  const actions = <LibraryActions onPick={() => fileRef.current?.click()} onDevices={p.onDevices} recording={p.recording} />;
  const lesson = cards?.find((c) => c.id === nextId);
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
      <h1 className="pf-sr">{T.title}</h1>
      {/* 放在最外層：曲庫讀好換畫面時，開著的選檔視窗才不會失效 */}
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

      {!ready ? (
        // 頁面動作先出來：讀清單的時候也能開檔
        <div className="shelf">
          <div className="shelf-head">
            <p className="pf-reading" role="status">
              {T.reading}
            </p>
            {actions}
          </div>
        </div>
      ) : started || unsaved ? (
        <SongShelf
          instrument="piano"
          cards={unsaved ? [unsaved, ...cards] : cards}
          nextId={nextId}
          firstId={unsaved ? UNSAVED : p.lessonId}
          filterable={p.songs.length > FILTER_FROM}
          actions={actions}
          onPin={(c) => {
            const song = p.songs.find((s) => s.key === c.id);
            if (song) p.onPin(song);
            else togglePin(c.id);
          }}
          onRemove={(c) => {
            const song = p.songs.find((s) => s.key === c.id);
            if (song) p.onDelete(song);
          }}
        />
      ) : (
        <EmptyShelf instrument="piano" demo={demo} demoText={T.demoText} lesson={lesson} lessonText={lesson?.teaches} actions={actions} />
      )}

      <div className="pf-library-more">
        {p.available === false && <p>{T.unavailable}</p>}
        {ready && p.available && p.songs.length === 0 && <p>{T.noSongs}</p>}
        {p.songs.length >= MAX_SONGS && <p className="strong">{T.full(MAX_SONGS)}</p>}
        <p>{rich(T.storage(p.synced, MAX_MIDI_BYTES / 1024 / 1024, (text) => <Link to="/transcribe">{text}</Link>))}</p>
        {p.available && (
          <details>
            <summary>{T.more}</summary>
            <p>{T.backup}</p>
            <SongBackupActions />
          </details>
        )}
      </div>

      <CourseSection instrument="piano" onOpen={p.onLesson} />

      {over && (
        <div className="pf-drop" aria-hidden="true">
          <span>{T.drop}</span>
        </div>
      )}
    </div>
  );
}

function LibraryActions({ onPick, onDevices, recording }: Pick<PianoLibraryProps, 'onDevices' | 'recording'> & { onPick: () => void }) {
  const T = useMessages(pianoLibraryMessages);
  return (
    <div className="shelf-actions">
      <button type="button" onClick={onPick}>
        <PianoIcon name="file" /> {T.openMidi}
      </button>
      <button type="button" onClick={onDevices}>
        <PianoIcon name="piano" /> {T.devices}
        {recording && <b className="pf-recording">{T.recording}</b>}
      </button>
      <Link to={pianoSearchUrl('')}>
        <PianoIcon name="search" /> {T.find}
      </Link>
    </div>
  );
}

