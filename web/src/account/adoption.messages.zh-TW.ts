import type { Collection } from '@arpeglow/midi-core/sync/types';

export default {
  title: '要把這台裝置上的資料併進帳號嗎？',
  /** added：帳號已經同步過，這次只問網站更新後才開始同步的成績 */
  lead: (added: boolean) => (added ? '跟彈的成績現在也可以跟著帳號同步了。這台裝置上有以前只存在這裡的紀錄：' : '這台裝置上有還沒同步的資料：'),
  counts: {
    chordSheet: (n: number) => `和弦譜 ${n} 份`,
    chordPractice: (n: number) => `和弦練習紀錄 ${n} 筆`,
    song: (n: number) => `我的曲子 ${n} 首`,
    tabFile: (n: number) => `TAB 檔 ${n} 個`,
    history: (n: number) => `瀏覽紀錄 ${n} 筆`,
    rhythmScore: (n: number) => `跟彈成績（節奏模式） ${n} 筆`,
    waitScore: (n: number) => `吉他、烏克麗麗跟彈成績（等待模式） ${n} 筆`,
    sectionMastery: (n: number) => `段落熟練度 ${n} 份`,
  } satisfies Record<Collection, (n: number) => string>,
  merge: '併進這個帳號',
  mergeDetail: '上傳到你的帳號（只有你看得到），在你登入的其他裝置上也看得到。',
  localOnly: '只留在這台裝置',
  /** mastery：這台有段落熟練度的紀錄 */
  localOnlyDetail: (mastery: boolean) =>
    `上面這些資料留在這台、不會上傳；帳號裡的資料一樣會同步到這台，之後新增的也會同步${mastery ? '（已經有段落熟練度的曲子，熟練度之後也只記在這台）' : ''}。想改成併進帳號：登出時選「保留」，再登入一次。`,
  later: '稍後再說',
  laterDetail: (added: boolean) =>
    added ? '選「稍後再說」這些紀錄先留在這台、不會上傳，下次開啟網站時會再問；其他資料照常同步。' : '選「稍後再說」這次先不同步，下次開啟網站時會再問。',
};
