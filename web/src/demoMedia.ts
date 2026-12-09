/**
 * 介紹頁的操作短片放在 repo 的 docs/demo/。
 * 頁面直接向 GitHub 取這些檔案，不打進網站映像檔，所以更新短片不必重新部署。
 * 分支用 develop：短片跟這個 PR 一起合併後，網址才抓得到。
 */
export const DEMO_MEDIA_REF = 'develop';
export const DEMO_MEDIA_DIR = 'docs/demo';

/** GitHub raw 網址。mp4 在那邊的 Content-Type 是 application/octet-stream，播放前要改成 video/mp4。 */
export function demoMediaUrl(repoUrl: string, file: string): string {
  const repo = repoUrl.replace(/^https:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/$/, '');
  return `https://raw.githubusercontent.com/${repo}/${DEMO_MEDIA_REF}/${DEMO_MEDIA_DIR}/${file}`;
}
