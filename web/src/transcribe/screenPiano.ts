/**
 * 螢幕上的鍵盤（滑鼠 / 觸控 / 電腦鍵盤）當成一台琴：
 * - 按住發聲、放開停止（用內建鋼琴音色，全站共用一個 Player）
 * - 同時把 note on / off 送進 midiHub()，所以亮鍵、錄音、跟彈練習都和實體琴一樣收得到
 *   （來源標成 'screen'，「用電腦的鋼琴音色發聲」不會再替它發一次聲）
 * 同一個音可能同時被滑鼠和電腦鍵盤按著：分開記，兩邊都放開才停。
 */
import { getAudioContext } from './audio';
import { midiHub } from './midiDevice';
import { loadPiano } from './piano';
import { Player } from './player';

/** 誰按著這個音：pointer = 滑鼠 / 觸控，keys = 電腦鍵盤 */
export type ScreenOwner = 'pointer' | 'keys';

/** 滑鼠和電腦鍵盤沒有力度：用中等偏強的固定力度 */
export const SCREEN_VELOCITY = 90;

let player: Player | null = null;
const held = new Map<number, Set<ScreenOwner>>();

function getPlayer(): Player {
  if (!player) {
    const ctx = getAudioContext();
    const p = new Player(ctx);
    loadPiano(ctx).then(
      (piano) => p.setPiano(piano),
      () => {}, // 載入失敗就用簡易音色
    );
    player = p;
  }
  return player;
}

export function pressScreenKey(pitch: number, owner: ScreenOwner = 'pointer') {
  const owners = held.get(pitch);
  if (owners) {
    owners.add(owner); // 已經在響
    return;
  }
  held.set(pitch, new Set([owner]));
  const ctx = getAudioContext();
  const p = getPlayer();
  if (ctx.state === 'suspended') {
    // 這次點擊 / 按鍵就是使用者手勢：解除自動播放限制後馬上發聲
    void ctx.resume().then(() => held.has(pitch) && p.liveOn(pitch, SCREEN_VELOCITY / 127));
  } else {
    p.liveOn(pitch, SCREEN_VELOCITY / 127);
  }
  midiHub().handle([0x90, pitch, SCREEN_VELOCITY], performance.now(), 'screen');
}

export function releaseScreenKey(pitch: number, owner: ScreenOwner = 'pointer') {
  const owners = held.get(pitch);
  if (!owners?.delete(owner) || owners.size > 0) return;
  held.delete(pitch);
  player?.liveOff(pitch);
  midiHub().handle([0x80, pitch, 0], performance.now(), 'screen');
}

/** 放開某個來源按著的所有音（放開滑鼠時在鍵盤外、視窗失焦、元件卸載） */
export function releaseAllScreenKeys(owner: ScreenOwner) {
  for (const p of [...held.keys()]) releaseScreenKey(p, owner);
}
