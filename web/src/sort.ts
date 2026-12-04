import type { VideoResult } from './types';

export type SortKey = 'recommended' | 'likes' | 'views' | 'newest';

export const SORT_OPTIONS: [SortKey, string][] = [
  ['recommended', '推薦（授權明確 → 有 MIDI → 讚數）'],
  ['likes', '讚數最多'],
  ['views', '觀看數最多'],
  ['newest', '最新上傳'],
];

/** 授權資訊明確：作者有聲明、YouTube 標示 CC，或來自自由授權網站（與後端 isLicenseClear 一致） */
export const isLicenseClear = (v: VideoResult) => Boolean(v.licenseHint || v.youtubeCreativeCommons || v.trustedSource);

/** 讚數被隱藏（null）的排在最後 */
const n = (x: number | null) => x ?? -1;

const comparators: Record<SortKey, (a: VideoResult, b: VideoResult) => number> = {
  recommended: (a, b) =>
    Number(isLicenseClear(b)) - Number(isLicenseClear(a)) ||
    Number(b.hasMidiLink) - Number(a.hasMidiLink) || n(b.likeCount) - n(a.likeCount) || n(b.viewCount) - n(a.viewCount),
  likes: (a, b) => n(b.likeCount) - n(a.likeCount) || n(b.viewCount) - n(a.viewCount),
  views: (a, b) => n(b.viewCount) - n(a.viewCount),
  newest: (a, b) => b.publishedAt.localeCompare(a.publishedAt),
};

export function sortVideos<T extends VideoResult>(items: T[], key: SortKey): T[] {
  return [...items].sort(comparators[key]);
}
