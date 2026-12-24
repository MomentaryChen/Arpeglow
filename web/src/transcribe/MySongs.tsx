import { useCallback, useEffect, useRef, useState } from 'react';
import { fmtTime } from './fmtTime';
import { formatDayTime, formatNumber } from '../format';
import { useMessages } from '../i18n';
import { mySongsMessages } from './mySongs.messages';
import type { SongMeta, SongSource } from '@arpeglow/midi-core/songLibrary'; // pragma: allowlist secret
import {
  SongBackupError,
  exportSongBackup,
  formatSongImportResult,
  importSongBackup,
  parseSongBackup,
  songBackupErrorText,
  songBackupFilename,
  songBackupToJson,
  type SongBackupProblem,
  type SongImportResult,
} from '@arpeglow/midi-core/songBackup'; // pragma: allowlist secret
import { notifySongsChanged, onSongsChanged, songLibrary } from './songStore';
import { useCloudSynced } from '../sync/status';
import { Icon, type IconName } from '../components/Icon';

const SOURCE_ICON: Record<SongSource, IconName> = { file: 'file', recording: 'mic', transcription: 'headphones' };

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

/** 備份的結果：存代碼，顯示時才換成文字（換語言會跟著變） */
type BackupResult =
  | 'exportUnavailable'
  | 'exportFailed'
  | 'importUnavailable'
  | 'importFailed'
  | { exported: number }
  | { imported: SongImportResult }
  | { problem: SongBackupProblem };

/** 我的曲子的備份：匯出、匯入與結果。清單在別的地方時（TAB 指彈的「換一首」選單）單獨用 */
export function SongBackupActions() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<BackupResult | null>(null);
  const t = useMessages(mySongsMessages);

  function resultText(r: BackupResult): string {
    if (typeof r === 'string') return t[r];
    if ('exported' in r) return t.exported(r.exported);
    return 'imported' in r ? formatSongImportResult(r.imported) : songBackupErrorText(r.problem);
  }

  async function onExport() {
    setBusy(true);
    setResult(null);
    try {
      const lib = await songLibrary();
      if (!lib) {
        setResult('exportUnavailable');
        return;
      }
      const backup = await exportSongBackup(lib);
      downloadText(songBackupFilename(), songBackupToJson(backup));
      setResult({ exported: backup.songs.length });
    } catch (e) {
      console.warn('[songs] export failed', e);
      setResult('exportFailed');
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
        setResult('importUnavailable');
        return;
      }
      started = true;
      const report = await importSongBackup(lib, backup);
      setResult({ imported: report });
    } catch (e) {
      console.warn('[songs] import failed', e);
      setResult(e instanceof SongBackupError ? { problem: e.code } : 'importFailed');
    } finally {
      if (started) notifySongsChanged();
      setBusy(false);
    }
  }

  return (
    <>
      <div className="my-songs-actions">
        <button type="button" className="btn small" onClick={() => void onExport()} disabled={busy} title={t.exportHint}>
          {t.exportBackup}
        </button>
        <button type="button" className="btn small" onClick={() => fileRef.current?.click()} disabled={busy} title={t.importHint}>
          {t.importBackup}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          hidden
          aria-label={t.chooseBackup}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void onImport(f);
          }}
        />
      </div>
      {result && (
        <p className="my-songs-result small" role="status">
          {resultText(result)}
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
  const t = useMessages(mySongsMessages);
  const synced = useCloudSynced();
  return (
    <aside className="my-songs" aria-labelledby="my-songs-title">
      <div className="my-songs-head">
        <strong id="my-songs-title"><Icon name="score" size={18} /> {t.title}</strong>
        {songs.length > 0 && <span className="muted small">{t.songs(songs.length)}</span>}
      </div>
      <SongBackupActions />
      {songs.length === 0 ? (
        <p className="muted small">{emptyHint ?? t.empty}</p>
      ) : (
        <ul>
          {songs.map((s) => (
            <li key={s.key} className={[s.key === currentKey ? 'active' : '', s.pinned ? 'pinned' : ''].filter(Boolean).join(' ')}>
              <button className="my-song" onClick={() => onOpen(s.key)} aria-current={s.key === currentKey || undefined} title={t.open(s.name)}>
                <span className="my-song-name">
                  <span role="img" aria-label={t.sources[s.source]} title={t.sources[s.source]}>
                    <Icon name={SOURCE_ICON[s.source]} size={16} />
                  </span>{' '}
                  {s.name.replace(/\.midi?$/i, '')}
                </span>
                <span className="muted small">
                  {t.notes(s.noteCount, formatNumber(s.noteCount))} · {fmtTime(s.duration)} · {formatDayTime(s.openedAt)}
                </span>
              </button>
              <button
                className={s.pinned ? 'my-song-pin on' : 'my-song-pin'}
                onClick={() => onPin(s)}
                aria-pressed={!!s.pinned}
                aria-label={s.pinned ? t.unpinSong(s.name) : t.pinSong(s.name)}
                title={s.pinned ? t.unpin : t.pin}
              >
                <Icon name="pin" size={18} />
              </button>
              <button className="my-song-del" onClick={() => onDelete(s)} aria-label={t.removeSong(s.name)} title={t.remove}>
                <Icon name="close" size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="muted small my-songs-note">
        {synced
          ? t.synced
          : t.localOnly}
      </p>
    </aside>
  );
}
