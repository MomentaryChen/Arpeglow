/**
 * 使用者彈的樂器：整個 App 的模式（首頁、導覽跟著換），跟網頁的 web/src/instrumentMode.ts 一樣的規則。
 * - 鋼琴：原本的 MIDI 瀑布與跟彈。
 * - 吉他、烏克麗麗：和弦模式（和弦譜、跟彈），琥珀色強調色，畫面上不出現 MIDI。
 * 存在 App 的設定檔；沒有這個 key 代表「還沒選過」，一律當鋼琴。
 * 跟播放器裡「樂器」切換（MIDI 跟彈用指板練）是兩回事，互不影響。
 */
import { useSyncExternalStore } from 'react';
import { DEFAULT_PROFILE_ID, getProfile, isProfileId, type InstrumentProfile, type ProfileId } from '@arpeglow/midi-core/instrumentProfiles';
import type { KV } from './storage/jsonKV';

export const INSTRUMENT_KEY = 'arpeglow.instrument';

export interface InstrumentState {
  profile: InstrumentProfile;
  /** 使用者是否明確選過 */
  chosen: boolean;
}

export class InstrumentStore {
  private listeners = new Set<() => void>();
  private state: InstrumentState;

  constructor(private kv: KV | null = null) {
    this.state = this.read();
  }

  private read(): InstrumentState {
    let stored: ProfileId | null = null;
    try {
      const v = this.kv?.getItem(INSTRUMENT_KEY);
      stored = isProfileId(v) ? v : null;
    } catch {}
    return { profile: getProfile(stored ?? DEFAULT_PROFILE_ID), chosen: stored !== null };
  }

  /** 設定檔讀好之後接上 */
  attach(kv: KV) {
    this.kv = kv;
    this.state = this.read();
    this.emit();
  }

  get = (): InstrumentState => this.state;

  set(id: ProfileId) {
    try {
      this.kv?.setItem(INSTRUMENT_KEY, id);
    } catch {}
    // 存不進去時這次開著的 App 仍然切換
    this.state = { profile: getProfile(id), chosen: true };
    this.emit();
  }

  subscribe = (cb: () => void): (() => void) => {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  };

  private emit() {
    this.listeners.forEach((l) => l());
  }
}

export const instrumentStore = new InstrumentStore();

export function setInstrument(id: ProfileId) {
  instrumentStore.set(id);
}

export function useInstrument(): InstrumentState {
  return useSyncExternalStore(instrumentStore.subscribe, instrumentStore.get);
}

/** 和弦模式用的樂器（鋼琴模式回 null） */
export function chordInstrument(profile: InstrumentProfile): 'guitar' | 'ukulele' | null {
  return profile.mode === 'chords' ? (profile.id === 'ukulele' ? 'ukulele' : 'guitar') : null;
}
