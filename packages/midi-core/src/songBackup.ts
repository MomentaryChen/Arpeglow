/**
 * 我的曲子的本機備份：做成使用者下載的 JSON 檔，再從檔案匯入回來。
 * 備份檔在裝置上產生與讀取，這個功能本身不會上傳到伺服器，也不需要帳號
 * （登入後的雲端同步是另一回事，見 docs/account-sync-design.md §7）。
 *
 * 格式：
 * { "format": "arpeglow-songs", "version": 1, "exportedAt": "<ISO>", "songs": [ ... ] } // pragma: allowlist secret
 * 每首包含曲庫裡已有的內容欄位；bytes 以 base64 存放。key 與 size 由內容決定，不另外寫進檔案。
 */
import { getMessages } from './i18n';
import { songBackupMessages } from './songBackup.messages';
import zh from './songBackup.messages.zh-TW';
import { isSourceInstrument, type SongData, type SongLibrary, type SongSource, type SourceInstrument } from './songLibrary';

export const SONG_BACKUP_FORMAT = 'arpeglow-songs'; // pragma: allowlist secret
export const SONG_BACKUP_VERSION = 1;
/** 下載時的檔名（中文）。新的程式用 songBackupFilename()，照目前的語言 */
export const SONG_BACKUP_FILENAME = zh.filename;
export const songBackupFilename = (): string => getMessages(songBackupMessages).filename;

export type SongBackupProblem = 'json' | 'format' | 'song';

/** 備份檔不能用的原因（目前的語言）。畫面上存 code，顯示時才呼叫 */
export const songBackupErrorText = (code: SongBackupProblem): string => getMessages(songBackupMessages).errors[code];

/** message 是發生當下那個語言的說明 */
export class SongBackupError extends Error {
  readonly code: SongBackupProblem;
  constructor(code: SongBackupProblem) {
    super(songBackupErrorText(code));
    this.name = 'SongBackupError';
    this.code = code;
  }
}

export interface SongBackupSong {
  name: string;
  source: SongSource;
  /** 標準 MIDI 檔內容的 base64 */
  bytes: string;
  noteCount: number;
  duration: number;
  /** 自己的錄音才有；形狀與 IndexedDB 的 songData.recording 相同 */
  recording?: NonNullable<SongData['recording']>;
  /** 有釘選才寫；舊備份沒有這個欄位 */
  pinned?: boolean;
  pinnedAt?: number;
  /** 轉譜來源的樂器；只有轉譜結果才寫，舊備份沒有這個欄位（當成鋼琴） */
  sourceInstrument?: SourceInstrument;
}

export interface SongBackup {
  format: typeof SONG_BACKUP_FORMAT;
  version: typeof SONG_BACKUP_VERSION;
  /** ISO 8601 */
  exportedAt: string;
  songs: SongBackupSong[];
}

export interface SongImportResult {
  /** 新存入的首數 */
  imported: number;
  /** 內容已存在、只更新了名稱與開啟時間 */
  skippedDuplicate: number;
  /** 曲庫已滿而沒有寫入的首數（滿了之後的也算在內） */
  skippedFull: number;
}

const SOURCES: readonly SongSource[] = ['file', 'recording', 'transcription'];
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_INDEX = new Uint8Array(128);
B64_INDEX.fill(255);
for (let i = 0; i < B64.length; i++) B64_INDEX[B64.charCodeAt(i)] = i;

class BadBase64 extends Error {}

/** 不使用 btoa：這個套件不依賴 DOM，Node 與瀏覽器都能跑 */
export function bytesToBase64(bytes: Uint8Array): string {
  const parts: string[] = [];
  const step = 32766; // 3 的倍數，區塊邊界不會切開一組
  for (let offset = 0; offset < bytes.length; offset += step) {
    parts.push(encodeChunk(bytes.subarray(offset, Math.min(bytes.length, offset + step))));
  }
  return parts.join('');
}

function encodeChunk(bytes: Uint8Array): string {
  const out: string[] = [];
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out.push(B64[(n >>> 18) & 63] + B64[(n >>> 12) & 63] + B64[(n >>> 6) & 63] + B64[n & 63]);
  }
  if (i < bytes.length) {
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const n = (bytes[i] << 16) | (b << 8);
    out.push(B64[(n >>> 18) & 63] + B64[(n >>> 12) & 63] + (i + 1 < bytes.length ? B64[(n >>> 6) & 63] : '=') + '=');
  }
  return out.join('');
}

export function base64ToBytes(text: string): Uint8Array {
  try {
    return decodeBase64(text);
  } catch (e) {
    if (e instanceof BadBase64) throw new SongBackupError('song');
    throw e;
  }
}

function decodeBase64(text: string): Uint8Array {
  const clean = text.replace(/[\t\n\r ]/g, '');
  if (clean.length % 4 !== 0) throw new BadBase64();
  const out = new Uint8Array((clean.length / 4) * 3);
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const vals = [0, 1, 2, 3].map((k) => {
      const c = clean.charCodeAt(i + k);
      if (c === 61) return -2;
      if (c > 127 || B64_INDEX[c] === 255) return -1;
      return B64_INDEX[c];
    });
    if (vals[0] < 0 || vals[1] < 0 || vals[2] === -1 || vals[3] === -1) throw new BadBase64();
    const pad2 = vals[2] === -2;
    const pad3 = vals[3] === -2;
    const last = i + 4 === clean.length;
    if ((pad2 || pad3) && !last) throw new BadBase64();
    if (pad2 && !pad3) throw new BadBase64();
    out[o++] = (vals[0] << 2) | (vals[1] >> 4);
    if (!pad2) {
      out[o++] = ((vals[1] & 15) << 4) | (vals[2] >> 2);
      if (!pad3) out[o++] = ((vals[2] & 3) << 6) | vals[3];
    }
  }
  return out.slice(0, o);
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isSource(v: unknown): v is SongSource {
  return typeof v === 'string' && (SOURCES as readonly string[]).includes(v);
}

function copyRecording(recording: NonNullable<SongData['recording']>): NonNullable<SongData['recording']> {
  return {
    rec: {
      notes: recording.rec.notes.map((n) => ({ pitch: n.pitch, start: n.start, duration: n.duration, velocity: n.velocity })),
      pedal: recording.rec.pedal.map((p) => ({ time: p.time, down: p.down, value: p.value })),
      duration: recording.rec.duration,
    },
    bpm: recording.bpm,
  };
}

function readRecording(v: unknown): NonNullable<SongData['recording']> | undefined {
  if (v === undefined) return undefined;
  if (!isRecord(v) || !isFiniteNumber(v.bpm) || !isRecord(v.rec)) throw new SongBackupError('song');
  const rec = v.rec;
  if (!isFiniteNumber(rec.duration) || !Array.isArray(rec.notes) || !Array.isArray(rec.pedal)) {
    throw new SongBackupError('song');
  }
  const notes = rec.notes.map((n) => {
    if (!isRecord(n) || !isFiniteNumber(n.pitch) || !isFiniteNumber(n.start) || !isFiniteNumber(n.duration) || !isFiniteNumber(n.velocity)) {
      throw new SongBackupError('song');
    }
    return { pitch: n.pitch, start: n.start, duration: n.duration, velocity: n.velocity };
  });
  const pedal = rec.pedal.map((p) => {
    if (!isRecord(p) || !isFiniteNumber(p.time) || typeof p.down !== 'boolean' || !isFiniteNumber(p.value)) {
      throw new SongBackupError('song');
    }
    return { time: p.time, down: p.down, value: p.value };
  });
  return { rec: { notes, pedal, duration: rec.duration }, bpm: v.bpm };
}

function readSong(v: unknown): SongBackupSong {
  if (!isRecord(v) || typeof v.name !== 'string' || !isSource(v.source) || typeof v.bytes !== 'string') {
    throw new SongBackupError('song');
  }
  if (!isFiniteNumber(v.noteCount) || !isFiniteNumber(v.duration)) throw new SongBackupError('song');
  const bytes = base64ToBytes(v.bytes);
  const song: SongBackupSong = {
    name: v.name,
    source: v.source,
    bytes: bytesToBase64(bytes),
    noteCount: v.noteCount,
    duration: v.duration,
  };
  const recording = readRecording(v.recording);
  if (recording) song.recording = recording;
  if (v.pinned === true) song.pinned = true;
  if (isFiniteNumber(v.pinnedAt)) song.pinnedAt = v.pinnedAt;
  if (isSourceInstrument(v.sourceInstrument)) song.sourceInstrument = v.sourceInstrument;
  return song;
}

/** 曲庫 → 備份物件。不改各首的開啟時間；沒有檔案內容的項目略過 */
export async function exportSongBackup(lib: SongLibrary, now: Date = new Date()): Promise<SongBackup> {
  const songs: SongBackupSong[] = [];
  for (const meta of await lib.list()) {
    const row = await lib.read(meta.key);
    if (!row) continue;
    const song: SongBackupSong = {
      name: row.meta.name,
      source: row.meta.source,
      bytes: bytesToBase64(row.data.bytes),
      noteCount: row.meta.noteCount,
      duration: row.meta.duration,
    };
    if (row.data.recording) song.recording = copyRecording(row.data.recording);
    if (row.meta.pinned) {
      song.pinned = true;
      if (row.meta.pinnedAt !== undefined) song.pinnedAt = row.meta.pinnedAt;
    }
    if (row.meta.sourceInstrument) song.sourceInstrument = row.meta.sourceInstrument;
    songs.push(song);
  }
  return { format: SONG_BACKUP_FORMAT, version: SONG_BACKUP_VERSION, exportedAt: now.toISOString(), songs };
}

export function songBackupToJson(backup: SongBackup): string {
  return `${JSON.stringify(backup, null, 2)}\n`;
}

/** 解析備份文字。格式不符或曲子資料不完整時丟出 SongBackupError */
export function parseSongBackup(text: string): SongBackup {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SongBackupError('json');
  }
  if (!isRecord(raw) || raw.format !== SONG_BACKUP_FORMAT || raw.version !== SONG_BACKUP_VERSION || !Array.isArray(raw.songs)) {
    throw new SongBackupError('format');
  }
  if (typeof raw.exportedAt !== 'string' || !Number.isFinite(Date.parse(raw.exportedAt))) {
    throw new SongBackupError('format');
  }
  return {
    format: SONG_BACKUP_FORMAT,
    version: SONG_BACKUP_VERSION,
    exportedAt: raw.exportedAt,
    songs: raw.songs.map(readSong),
  };
}

/**
 * 依備份裡的順序寫入。
 * 內容已經在曲庫裡的只更新名稱與開啟時間（算略過重複，不會多一列）；曲庫滿了也一樣，直到碰到放不進的新曲子。
 * 一旦有一首因為已滿而放不進去，後面的全部算已滿略過，不再寫入。
 */
export async function importSongBackup(lib: SongLibrary, backup: SongBackup): Promise<SongImportResult> {
  let imported = 0;
  let skippedDuplicate = 0;
  let skippedFull = 0;
  let full = false;
  for (const song of backup.songs) {
    if (full) {
      skippedFull++;
      continue;
    }
    const result = await lib.save({
      name: song.name,
      source: song.source,
      bytes: base64ToBytes(song.bytes),
      noteCount: song.noteCount,
      duration: song.duration,
      ...(song.recording ? { recording: copyRecording(song.recording) } : {}),
      ...(song.sourceInstrument ? { sourceInstrument: song.sourceInstrument } : {}),
    });
    if (result.status === 'added') imported++;
    else if (result.status === 'updated') skippedDuplicate++;
    else {
      skippedFull++;
      full = true;
      continue;
    }
    if (song.pinned) await lib.setPinned(result.meta.key, true, song.pinnedAt);
  }
  return { imported, skippedDuplicate, skippedFull };
}

/** 匯入結果的一行說明：匯入、略過重複、已滿略過 */
export function formatSongImportResult(result: SongImportResult): string {
  return getMessages(songBackupMessages).imported(result.imported, result.skippedDuplicate, result.skippedFull);
}
