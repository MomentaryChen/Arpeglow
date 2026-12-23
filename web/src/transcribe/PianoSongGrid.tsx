import { useRef, useState } from 'react';
import { MAX_SONGS, type SongMeta, type SongSource } from '@arpeglow/midi-core/songLibrary'; // pragma: allowlist secret
import {
  SONG_BACKUP_FILENAME,
  SongBackupError,
  exportSongBackup,
  formatSongImportResult,
  importSongBackup,
  parseSongBackup,
  songBackupToJson,
} from '@arpeglow/midi-core/songBackup'; // pragma: allowlist secret
import { fmtTime } from './MidiPreview';
import { PianoIcon } from './PianoIcons';
import { notifySongsChanged, songLibrary } from './songStore';

/** 自己開的 MIDI 檔最多，不特別標 */
const SOURCE: Record<SongSource, string | null> = { file: null, recording: '我的錄音', transcription: '轉譜結果' };

/** 超過這麼多首才出現「找我的曲子」 */
const FILTER_FROM = 12;

const plainName = (name: string) => name.replace(/\.midi?$/i, '');

/** 最後一次開啟：今天寫時間，今年寫月日，更早的加上年份 */
function fmtOpened(ms: number, now = new Date()) {
  const d = new Date(ms);
  if (d.toDateString() === now.toDateString()) return `今天 ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
  const day = `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
  return d.getFullYear() === now.getFullYear() ? day : `${d.getFullYear()} 年 ${day}`;
}

function downloadText(filename: string, body: string) {
  const url = URL.createObjectURL(new Blob([body], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

interface Props {
  songs: SongMeta[];
  /** null = 還在確認能不能用；false = 這個瀏覽器不能存曲子 */
  available: boolean | null;
  currentKey: string | null;
  onOpen: (key: string) => void;
  onPin: (s: SongMeta) => void;
  onDelete: (s: SongMeta) => void;
}

/** 曲庫裡「我的曲子」：一首一張譜，整張都能點。備份收在「更多」。資料由頁面的 useSongList 給 */
export function PianoSongGrid({ songs, available, currentKey, onOpen, onPin, onDelete }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  async function onExport() {
    setBusy(true);
    setResult(null);
    try {
      const lib = await songLibrary();
      if (!lib) return setResult('這個瀏覽器不能存曲子，無法匯出。');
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
      if (!lib) return setResult('這個瀏覽器不能存曲子，無法匯入。');
      started = true;
      setResult(formatSongImportResult(await importSongBackup(lib, backup)));
    } catch (e) {
      console.warn('[songs] import failed', e);
      setResult(e instanceof SongBackupError ? e.message : '匯入失敗，請稍後再試。');
    } finally {
      if (started) notifySongsChanged();
      setBusy(false);
    }
  }

  const filterable = songs.length > FILTER_FROM;
  const q = filterable ? query.trim().toLowerCase() : '';
  const shown = q ? songs.filter((s) => s.name.toLowerCase().includes(q)) : songs;

  return (
    <section className="pf-songs" aria-labelledby="pf-songs-title">
      <div className="pf-songs-head">
        <h2 id="pf-songs-title">我的曲子</h2>
        {songs.length > 0 && <span>{songs.length} 首</span>}
        {available && (
          <button type="button" className="pf-btn" aria-expanded={more} aria-controls="pf-songs-more" onClick={() => setMore(!more)}>
            <PianoIcon name="more" /> 更多
          </button>
        )}
      </div>

      {available && (
        <div id="pf-songs-more" className="pf-sheet pf-songs-more" hidden={!more}>
          <p>備份檔存在你的裝置上，不會上傳。換瀏覽器或清除資料之前先匯出，之後再匯入就找得回來。</p>
          <button type="button" className="pf-btn" onClick={() => void onExport()} disabled={busy || songs.length === 0}>
            匯出備份
          </button>
          <button type="button" className="pf-btn" onClick={() => fileRef.current?.click()} disabled={busy}>
            匯入備份
          </button>
        </div>
      )}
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
      {result && (
        <p className="pf-sheet pf-message" role="status">
          {result}
        </p>
      )}

      {available === null && (
        <p className="pf-sheet pf-message" role="status">
          正在讀取我的曲子…
        </p>
      )}
      {available === false && <p className="pf-sheet pf-message">這個瀏覽器現在不能存曲子（可能是無痕視窗，或擋住了網站資料）。還是可以開 MIDI 檔來練，只是下次要再選一次檔案。</p>}
      {available && songs.length === 0 && <p className="pf-sheet pf-message">這裡還沒有曲子。開過的 MIDI 檔和錄音會留在這裡，下次點一下就能練。</p>}
      {songs.length >= MAX_SONGS && <p className="pf-sheet pf-message">已經存滿 {MAX_SONGS} 首，新開的曲子存不進來。刪掉一些不練的，再開一次就會存。</p>}

      {filterable && (
        <label className="pf-songs-filter">
          找我的曲子
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="輸入曲名" />
        </label>
      )}
      {q && shown.length === 0 && (
        <p className="pf-sheet pf-message" role="status">
          沒有曲名包含「{query.trim()}」的曲子。
        </p>
      )}
      {available && shown.length > 0 && (
        <ul className="pf-song-grid">
          {shown.map((s) => (
            <li key={s.key} className={`pf-sheet pf-song-card${s.pinned ? ' pinned' : ''}`}>
              <button type="button" className="pf-song-open" onClick={() => onOpen(s.key)} aria-current={s.key === currentKey || undefined} title={`開啟 ${s.name}`}>
                <strong>{plainName(s.name)}</strong>
                <span>
                  {fmtTime(s.duration)}，{s.noteCount.toLocaleString()} 個音符
                  {SOURCE[s.source] && `，${SOURCE[s.source]}`}
                </span>
              </button>
              <div className="pf-song-card-foot">
                <span>
                  {s.pinned && <b>已釘選</b>}
                  上次開啟：{fmtOpened(s.openedAt)}
                </span>
                <button type="button" className="pf-song-tool" onClick={() => onPin(s)} aria-pressed={!!s.pinned} aria-label={s.pinned ? `取消釘選 ${s.name}` : `釘選 ${s.name}`} title={s.pinned ? '取消釘選' : '釘在最前面'}>
                  <PianoIcon name="pin" />
                </button>
                <button type="button" className="pf-song-tool" onClick={() => onDelete(s)} aria-label={`刪除 ${s.name}`} title="從我的曲子刪除">
                  <PianoIcon name="trash" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
