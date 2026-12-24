import type { SectionMasteryData } from './types';

/**
 * 兩份同一首（同一隻手、同一個模式）的段落熟練度合併成一份（docs/account-sync-design.md §7.4）。
 *
 * 每一段只留最近幾次、沒有各自的時間，所以不把兩邊的成績混在一起：整份比較晚練的那邊贏；
 * 它沒練過的段落用另一邊的補上。段落的切法不同（簽名或段數對不上）就整份用比較晚的。
 * 時間一樣時比內容，兩台裝置才會選到同一份。順序對調結果一樣，合併過的再合併一次不變。
 */
export function mergeMastery(a: SectionMasteryData, b: SectionMasteryData): SectionMasteryData {
  if (a.sig !== b.sig || a.s.length !== b.s.length) {
    if (a.at !== b.at) return a.at > b.at ? a : b;
    return JSON.stringify([a.sig, a.s]) >= JSON.stringify([b.sig, b.s]) ? a : b;
  }
  const s = a.s.map((x, i) => {
    const y = b.s[i];
    if (!x?.length) return y?.length ? y : null;
    if (!y?.length) return x;
    if (a.at !== b.at) return a.at > b.at ? x : y;
    return JSON.stringify(x) >= JSON.stringify(y) ? x : y;
  });
  return { key: a.key, sig: a.sig, at: Math.max(a.at, b.at), s };
}
