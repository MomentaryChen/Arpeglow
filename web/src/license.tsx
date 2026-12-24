import { getMessages } from './i18n';
import { licenseMessages } from './license.messages';
import type { VideoResult } from './types';

/** 授權標記（目前的語言）。措辭刻意保守，見 license.messages.zh-TW.ts */
export function licenseBadges(v: VideoResult): { label: string; title: string }[] {
  const { badges, explain } = getMessages(licenseMessages);
  const out = [];
  if (v.licenseHint) out.push(badges[v.licenseHint]);
  if (v.youtubeCreativeCommons) out.push(badges.youtube);
  if (v.trustedSource) out.push(badges.trusted);
  // 伺服器以後多了別的標示時，不認得的不顯示
  return out.filter(Boolean).map((b) => ({ label: b.label, title: explain(b.why) }));
}
