/**
 * App 存在裝置上的東西：小設定（樂器、跟彈偏好）與我的和弦譜。打開 App 時 loadAppStorage() 一次。
 * 讀寫檔案失敗時退回記憶體版（這次還能用，關掉 App 就沒了）。
 */
import { JsonSheetBackend, MemorySheetBackend, SHEETS_FILE, SheetStore } from '@arpeglow/midi-core/chordSheetStore';
import { instrumentStore } from '../instrumentMode';
import { documentFile } from './documentFile';
import { JsonKV } from './jsonKV';

const SETTINGS_FILE = 'settings.json';

let settings: JsonKV | null = null;
let sheets: SheetStore | null = null;
let loading: Promise<void> | null = null;

function openFile(name: string) {
  try {
    return documentFile(name);
  } catch (e) {
    console.warn('[storage] file system unavailable', e);
    return null;
  }
}

export function loadAppStorage(): Promise<void> {
  loading ??= (async () => {
    const kv = new JsonKV(openFile(SETTINGS_FILE));
    await kv.load();
    settings = kv;
    instrumentStore.attach(kv);
    const f = openFile(SHEETS_FILE);
    sheets = f ? new SheetStore(new JsonSheetBackend(f), true) : new SheetStore(new MemorySheetBackend(), false);
  })();
  return loading;
}

/** 小設定；loadAppStorage() 之前呼叫時是記憶體版 */
export function appSettings(): JsonKV {
  settings ??= new JsonKV(null);
  return settings;
}

export function sheetStore(): SheetStore {
  sheets ??= new SheetStore(new MemorySheetBackend(), false);
  return sheets;
}
