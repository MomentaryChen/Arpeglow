/**
 * 選歌畫面的釘選：和弦譜、TAB 檔、課程的資料裡沒有釘選這一欄，另外記在這台裝置（隱私權政策有列）。
 * 「我的曲子」有自己的釘選（SongMeta.pinned，會跟著同步），不記在這裡。
 */
import { useState } from 'react';

const KEY = 'yt2midi.shelfPins';
/** 超過時最早釘的先拿掉 */
const MAX_PINS = 200;

type Pins = Readonly<Record<string, number>>;

function read(): Pins {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as unknown;
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
    return Object.fromEntries(Object.entries(v).filter(([, at]) => Number.isFinite(at)));
  } catch {
    return {};
  }
}

/** pins：卡片 id → 釘選的時間 */
export function useShelfPins(): { pins: Pins; toggle: (id: string) => void } {
  const [pins, setPins] = useState(read);
  const toggle = (id: string) => {
    const next = { ...read() }; // 別的分頁可能剛改過
    if (id in next) delete next[id];
    else next[id] = Date.now();
    const kept = Object.fromEntries(Object.entries(next).sort((a, b) => b[1] - a[1]).slice(0, MAX_PINS));
    setPins(kept);
    try {
      localStorage.setItem(KEY, JSON.stringify(kept));
    } catch {
      /* 存不下：這次開著的頁面還是照釘的排 */
    }
  };
  return { pins, toggle };
}
