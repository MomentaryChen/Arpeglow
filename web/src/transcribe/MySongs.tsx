import { useCallback, useEffect, useState } from 'react';
import { fmtTime } from './MidiPreview';
import type { SongMeta, SongSource } from '@arpeglow/midi-core/songLibrary';
import { onSongsChanged, songLibrary } from './songStore';

const SOURCE: Record<SongSource, { icon: string; label: string }> = {
  file: { icon: '📄', label: 'MIDI 檔' },
  recording: { icon: '🎙️', label: '我的錄音' },
  transcription: { icon: '🎧', label: '轉譜結果' },
};

function fmtDate(ms: number) {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/**
 * 曲庫清單（重新整理用 onSongsChanged）；不支援 IndexedDB 時 available = false。
 * available 離開 null 的那一次渲染，songs 已經是這次 list() 的結果（同一個批次），
 * 呼叫端可以據此決定要開最近一首還是示範曲。
 */
export function useSongList() {
  const [songs, setSongs] = useState<SongMeta[]>([]);
  const [available, setAvailable] = useState<boolean | null>(null);

  const refresh = useCallback(async () => {
    const lib = await songLibrary();
    if (!lib) {
      setSongs([]);
      setAvailable(false);
      return;
    }
    try {
      const list = await lib.list();
      setSongs(list);
      setAvailable(true);
    } catch (e) {
      console.warn('[songs] list failed', e);
      setAvailable(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
    return onSongsChanged(() => void refresh());
  }, [refresh]);

  return { songs, available };
}

interface Props {
  songs: SongMeta[];
  /** 目前載入的曲子 */
  currentKey: string | null;
  onOpen: (key: string) => void;
  onDelete: (song: SongMeta) => void;
}

/** 我的曲子：存在這個瀏覽器裡的曲子，點了直接載入 */
export function MySongs({ songs, currentKey, onOpen, onDelete }: Props) {
  return (
    <aside className="my-songs" aria-labelledby="my-songs-title">
      <div className="my-songs-head">
        <strong id="my-songs-title">🎼 我的曲子</strong>
        {songs.length > 0 && <span className="muted small">{songs.length} 首</span>}
      </div>
      {songs.length === 0 ? (
        <p className="muted small">開過的 MIDI 檔和錄音會存在這個瀏覽器裡，下次直接從這裡點開彈奏，不用再選一次檔案。</p>
      ) : (
        <ul>
          {songs.map((s) => (
            <li key={s.key} className={s.key === currentKey ? 'active' : ''}>
              <button className="my-song" onClick={() => onOpen(s.key)} aria-current={s.key === currentKey || undefined} title={`開啟 ${s.name}`}>
                <span className="my-song-name">
                  <span aria-label={SOURCE[s.source].label} title={SOURCE[s.source].label}>
                    {SOURCE[s.source].icon}
                  </span>{' '}
                  {s.name.replace(/\.midi?$/i, '')}
                </span>
                <span className="muted small">
                  {s.noteCount.toLocaleString()} 音 · {fmtTime(s.duration)} · {fmtDate(s.openedAt)}
                </span>
              </button>
              <button className="my-song-del" onClick={() => onDelete(s)} aria-label={`刪除 ${s.name}`} title="從我的曲子刪除">
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="muted small my-songs-note">只存在這個瀏覽器，不會上傳；清除瀏覽器資料或換瀏覽器就看不到。</p>
    </aside>
  );
}
