import type { VideoResult } from './types';

export type SortKey = 'recommended' | 'likes' | 'views' | 'newest';

/** 選單的順序；文字在 components/findSongs 的 sorts */
export const SORT_KEYS: readonly SortKey[] = ['recommended', 'likes', 'views', 'newest'];

/** 授權資訊明確：作者有聲明、YouTube 標示 CC，或來自自由授權網站（與後端 isLicenseClear 一致） */
export const isLicenseClear = (v: VideoResult) => Boolean(v.licenseHint || v.youtubeCreativeCommons || v.trustedSource);

/** 跟歌名相關（與後端 relevance.ts 一致）；沒有相關度資料的舊資料視為相關 */
export const isRelevant = (v: VideoResult) => v.relevant !== false;

/** 讚數被隱藏（null）的排在最後 */
const n = (x: number | null) => x ?? -1;

const comparators: Record<SortKey, (a: VideoResult, b: VideoResult) => number> = {
  recommended: (a, b) =>
    Number(isRelevant(b)) - Number(isRelevant(a)) ||
    Number(isLicenseClear(b)) - Number(isLicenseClear(a)) ||
    Number(b.hasMidiLink) - Number(a.hasMidiLink) || n(b.likeCount) - n(a.likeCount) || n(b.viewCount) - n(a.viewCount),
  likes: (a, b) => n(b.likeCount) - n(a.likeCount) || n(b.viewCount) - n(a.viewCount),
  views: (a, b) => n(b.viewCount) - n(a.viewCount),
  newest: (a, b) => b.publishedAt.localeCompare(a.publishedAt),
};

export function sortVideos<T extends VideoResult>(items: T[], key: SortKey): T[] {
  return [...items].sort(comparators[key]);
}
