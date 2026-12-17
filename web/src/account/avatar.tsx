/**
 * 帳號的頭像與登入方式的圖示（不向登入服務要姓名、頭像，docs/account-sync-design.md §2）：
 * - AccountAvatar：用帳號 id 算出來的 5×5 左右對稱圖案，每個帳號固定、不含任何個資
 * 登入方式的標誌在 providerIcon.tsx（不在首頁入口）。
 * 導覽列按鈕登入後才 lazy 載入頭像，不進首頁入口。
 */

/** FNV-1a 32 位元：帳號 id → 顏色與圖案（純函式，測試用） */
export function avatarSeed(id: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** 5×5 圖案亮著的格子 [列, 欄]：左邊 3 欄由 seed 決定，右邊鏡射；全暗時點亮中間 */
export function avatarCells(seed: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = 0; i < 15; i++) {
    if (!((seed >>> (i + 9)) & 1)) continue;
    const r = i % 5;
    const c = (i / 5) | 0;
    out.push([r, c]);
    if (c < 2) out.push([r, 4 - c]);
  }
  return out.length ? out : [[2, 2]];
}

export function AccountAvatar({ id, size = 20 }: { id: string; size?: number }) {
  const seed = avatarSeed(id);
  const color = `hsl(${seed % 360} 65% 55%)`;
  return (
    <svg aria-hidden className="acct-avatar" width={size} height={size} viewBox="-1 -1 7 7">
      <rect x="-1" y="-1" width="7" height="7" rx="1.6" fill={color} opacity=".18" />
      <path fill={color} d={avatarCells(seed).map(([r, c]) => `M${c} ${r}h1v1H${c}z`).join('')} />
    </svg>
  );
}

export default AccountAvatar;
