/**
 * TAB 指彈的「開始前準備」卡接麥克風音高那一路（transcribe/micPitch.ts），不是和弦跟彈用的起音偵測。
 * 純計算在 probeFromMicPitch（Node 測試可以直接 import）；useMicPitchProbe 給頁面用。
 */
import { getMessages } from '@arpeglow/midi-core/i18n';
import { midiToHz } from '@arpeglow/midi-core/tunings';
import { prepareMessages } from '../prepare/messages';
import type { PrepareProbe } from '../prepare/usePrepare';
import type { MicPitchState } from '../transcribe/micPitch';

/** 聽到的音高（最接近的半音 + 音分）換回頻率，準備卡拿去跟目標空弦比 */
export function pitchHz(pitch: number | null, cents: number): number | null {
  if (pitch == null) return null;
  return midiToHz(pitch) * Math.pow(2, cents / 1200);
}

/** micPitch 的狀態 → 準備卡要的 probe 欄位（開關麥克風的函式另外給） */
export function probeFromMicPitch(s: Pick<MicPitchState, 'status' | 'error' | 'errorKind' | 'pitch' | 'cents' | 'rms' | 'onsets'>): Omit<PrepareProbe, 'start' | 'stop'> {
  const status: PrepareProbe['status'] = s.status === 'on' ? 'on' : s.status === 'requesting' ? 'starting' : 'off';
  const errorKind = status === 'on' ? null : (s.errorKind ?? (s.error ? 'other' : null));
  return {
    status,
    error: errorKind && getMessages(prepareMessages).micErrors[errorKind],
    errorKind,
    heard: s.onsets,
    level: status === 'on' ? s.rms : 0,
    hz: status === 'on' ? pitchHz(s.pitch, s.cents) : null,
  };
}
