import { useState } from 'react';
import { track } from '../api';
import { decodeHtml, formatCount, formatDate } from '../format';
import { LICENSE_DISCLAIMER, licenseBadges } from '../license';
import type { ExtractedLink, VideoResult } from '../types';
import { LinkGate } from './LinkGate';
import { ReportDialog } from './ReportDialog';

export function Detail({ video }: { video: VideoResult }) {
  const [report, setReport] = useState<{ url?: string } | null>(null);
  const [gate, setGate] = useState<ExtractedLink | null>(null);
  const lic = licenseBadges(video);
  const groups: [string, ExtractedLink[]][] = [
    ['🎼 MIDI 連結', video.links.filter((l) => l.kind === 'midi')],
    ['📦 其他下載 / 創作者平台', video.links.filter((l) => l.kind === 'download')],
    ['🔗 其他連結', video.links.filter((l) => l.kind === 'other')],
  ];
  // YouTube 政策：「為兒童打造」的影片必須關閉追蹤
  const trackLink = (url: string) => {
    if (!video.madeForKids) track({ type: 'link_click', videoId: video.id, url });
  };

  return (
    <div className="detail-inner">
      <div className="player">
        <iframe
          key={video.id}
          src={`https://www.youtube-nocookie.com/embed/${video.id}?rel=0`}
          title={video.title}
          allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      </div>
      <h2>{decodeHtml(video.title)}</h2>
      <div className="sub">
        <a href={`https://www.youtube.com/channel/${video.channelId}`} target="_blank" rel="noreferrer">
          {video.channelTitle}
        </a>
        {video.publishedAt && <> · {formatDate(video.publishedAt)}</>}
        {video.likeCount != null && <> · 👍 {formatCount(video.likeCount)}</>}
        {video.viewCount != null && <> · ▶ {formatCount(video.viewCount)}</>}
      </div>
      <div className="sub source">
        來源：YouTube ·{' '}
        <a href={`https://www.youtube.com/watch?v=${video.id}`} target="_blank" rel="noreferrer">
          在 YouTube 觀看與閱讀完整說明 ↗
        </a>
      </div>

      {lic.length > 0 && (
        <div className="license-box">
          <div className="badges">
            {lic.map((b) => (
              <span key={b.label} className="badge lic" title={b.title}>
                {b.label}
              </span>
            ))}
          </div>
          <p className="small">{LICENSE_DISCLAIMER}</p>
        </div>
      )}

      {video.madeForKids && <p className="note">這是 YouTube 標示「為兒童打造」的影片，本站不記錄與它相關的互動。</p>}

      <div className="disclaimer">
        以下連結擷取自影片說明，屬於第三方公開資訊。本站不儲存任何檔案，也不保證其授權狀態；下載或使用前請自行確認。
      </div>

      {video.links.length === 0 ? (
        <p className="note">影片說明中沒有找到連結，MIDI 可能放在留言區或作者的頻道首頁。</p>
      ) : (
        groups
          .filter(([, links]) => links.length > 0)
          .map(([title, links]) => (
            <div key={title} className="links">
              <h3>{title}</h3>
              <ul>
                {links.map((l) => (
                  <li key={l.url}>
                    {/* 不直接連出去：先開「離開本站確認」做安全檢查 */}
                    <button type="button" className="link-open" title={l.url} onClick={() => setGate(l)}>
                      {l.label || l.host}
                    </button>
                    <span className="host">
                      {l.trusted && <span title="此網站聲明採自由授權 / 公有領域政策">✓ </span>}
                      {l.host}
                    </span>
                    <button className="link-btn" title="檢舉這個連結" onClick={() => setReport({ url: l.url })}>
                      檢舉
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))
      )}

      <div className="detail-actions">
        <button className="link-btn" onClick={() => setReport({})}>
          ⚑ 檢舉這部影片 / 要求下架
        </button>
      </div>

      {gate && (
        <LinkGate
          link={gate}
          onClose={() => setGate(null)}
          onGo={() => {
            trackLink(gate.url);
            setGate(null);
          }}
          onReport={() => {
            setReport({ url: gate.url });
            setGate(null);
          }}
        />
      )}

      {report && (
        <ReportDialog
          videoId={video.id}
          url={report.url}
          title={decodeHtml(video.title)}
          onClose={() => setReport(null)}
        />
      )}
    </div>
  );
}
