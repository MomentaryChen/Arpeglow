import { useCallback, useEffect, useRef, useState } from 'react';
import { fmtTime } from './MidiPreview';
import type { SongMeta, SongSource } from '@arpeglow/midi-core/songLibrary'; // pragma: allowlist secret
import {
  SONG_BACKUP_FILENAME,
  SongBackupError,
  exportSongBackup,
  formatSongImportResult,
  importSongBackup,
  parseSongBackup,
  songBackupToJson,
} from '@arpeglow/midi-core/songBackup'; // pragma: allowlist secret
import { notifySongsChanged, onSongsChanged, songLibrary } from './songStore';
import { useCloudSynced } from '../sync/status';
import { Icon, type IconName } from '../components/Icon';

const SOURCE: Record<SongSource, { icon: IconName; label: string }> = {
  file: { icon: 'file', label: 'MIDI 檔' },
  recording: { icon: 'mic', label: '我的錄音' },
  transcription: { icon: 'headphones', label: '轉譜結果' },
};

function fmtDate(ms: number) {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function downloadText(filename: string, body: string) {
  const url = URL.createObjectURL(new Blob([body], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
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

/** 我的曲子的備份：匯出、匯入與結果。清單在別的地方時（TAB 指彈的「換一首」選單）單獨用 */
export function SongBackupActions() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  async function onExport() {
    setBusy(true);
    setResult(null);
    try {
      const lib = await songLibrary();
      if (!lib) {
        setResult('這個瀏覽器無法使用我的曲子，無法匯出。');
        return;
      }
      const backup = await exportSongBackup(lib);
      downloadText(SONG_BACKUP_FILENAME, songBackupToJson(backup));
      setResult(`已匯出 ${backup.songs.length} 首。`);
    } catch (e) {
      console.warn('[songs] export failed', e);
      setResult('匯出失敗，請稍後再試。');
    } finally {
      setBusy(false);
    }
  }

  async function onImport(file: File) {
    setBusy(true);
    setResult(null);
    let started = false;
    try {
      const backup = parseSongBackup(await file.text());
      const lib = await songLibrary();
      if (!lib) {
        setResult('這個瀏覽器無法使用我的曲子，無法匯入。');
        return;
      }
      started = true;
      const report = await importSongBackup(lib, backup);
      setResult(formatSongImportResult(report));
    } catch (e) {
      console.warn('[songs] import failed', e);
      setResult(e instanceof SongBackupError ? e.message : '匯入失敗，請稍後再試。');
    } finally {
      if (started) notifySongsChanged();
      setBusy(false);
    }
  }

  return (
    <>
      <div className="my-songs-actions">
        <button type="button" className="btn small" onClick={() => void onExport()} disabled={busy} title="下載這個瀏覽器裡的曲子，檔案留在你的裝置上，不會上傳">
          匯出備份
        </button>
        <button type="button" className="btn small" onClick={() => fileRef.current?.click()} disabled={busy} title="從備份檔把曲子放回這個瀏覽器">
          匯入備份
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          hidden
          aria-label="選擇曲子備份檔"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void onImport(f);
          }}
        />
      </div>
      {result && (
        <p className="my-songs-result small" role="status">
          {result}
        </p>
      )}
    </>
  );
}

interface Props {
  songs: SongMeta[];
  /** 目前載入的曲子 */
  currentKey: string | null;
  onOpen: (key: string) => void;
  onDelete: (song: SongMeta) => void;
  onPin: (song: SongMeta) => void;
  /** 清單是空的時候的說明；沒給用鋼琴練習頁的 */
  emptyHint?: string;
}

/** 我的曲子：存在這個瀏覽器裡的曲子，點了直接載入（登入時也私人同步到帳號）。備份檔在裝置上下載與讀取，不會上傳 */
export function MySongs({ songs, currentKey, onOpen, onDelete, onPin, emptyHint }: Props) {
  const synced = useCloudSynced();
  return (
    <aside className="my-songs" aria-labelledby="my-songs-title">
      <div className="my-songs-head">
        <strong id="my-songs-title"><Icon name="score" size={18} /> 我的曲子</strong>
        {songs.length > 0 && <span className="muted small">{songs.length} 首</span>}
      </div>
      <SongBackupActions />
      {songs.length === 0 ? (
        <p className="muted small">{emptyHint ?? '開過的 MIDI 檔和錄音會存在這個瀏覽器裡，下次直接從這裡點開彈奏，不用再選一次檔案。'}</p>
      ) : (
        <ul>
          {songs.map((s) => (
            <li key={s.key} className={[s.key === currentKey ? 'active' : '', s.pinned ? 'pinned' : ''].filter(Boolean).join(' ')}>
              <button className="my-song" onClick={() => onOpen(s.key)} aria-current={s.key === currentKey || undefined} title={`開啟 ${s.name}`}>
                <span className="my-song-name">
                  <span role="img" aria-label={SOURCE[s.source].label} title={SOURCE[s.source].label}>
                    <Icon name={SOURCE[s.source].icon} size={16} />
                  </span>{' '}
                  {s.name.replace(/\.midi?$/i, '')}
                </span>
                <span className="muted small">
                  {s.noteCount.toLocaleString()} 音 · {fmtTime(s.duration)} · {fmtDate(s.openedAt)}
                </span>
              </button>
              <button
                className={s.pinned ? 'my-song-pin on' : 'my-song-pin'}
                onClick={() => onPin(s)}
                aria-pressed={!!s.pinned}
                aria-label={s.pinned ? `取消釘選 ${s.name}` : `釘選 ${s.name}`}
                title={s.pinned ? '取消釘選' : '釘選'}
              >
                <Icon name="pin" size={18} />
              </button>
              <button className="my-song-del" onClick={() => onDelete(s)} aria-label={`刪除 ${s.name}`} title="從我的曲子刪除">
                <Icon name="close" size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="muted small my-songs-note">
        {synced
          ? '存在這個瀏覽器，並私人同步到你的帳號（只有你看得到）；換裝置登入同一個帳號也看得到。'
          : '只存在這個瀏覽器，不會上傳；清除瀏覽器資料或換瀏覽器就看不到。'}
      </p>
    </aside>
  );
}
