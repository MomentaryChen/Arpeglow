import type { ReactNode } from 'react';
import { decodeHtml, formatCount } from '../format';
import { licenseBadges } from '../license';
import type { VideoResult } from '../types';

export function VideoCard({
  video,
  selected,
  onSelect,
  extra,
}: {
  video: VideoResult;
  selected: boolean;
  onSelect: (v: VideoResult) => void;
  extra?: ReactNode;
}) {
  const lic = licenseBadges(video);
  return (
    <button className={`card ${selected ? 'selected' : ''}`} onClick={() => onSelect(video)}>
      <div className="thumb">
        <img src={video.thumbnail} alt="" loading="lazy" />
        {video.duration && <span className="duration">{video.duration}</span>}
      </div>
      <div className="meta">
        <div className="title">{decodeHtml(video.title)}</div>
        <div className="sub">{video.channelTitle}</div>
        <div className="stats">
          {video.likeCount != null && <span title="讚數">👍 {formatCount(video.likeCount)}</span>}
          {video.viewCount != null && <span title="觀看數">▶ {formatCount(video.viewCount)}</span>}
        </div>
        <div className="badges">
          {lic.map((b) => (
            <span key={b.label} className="badge lic" title={b.title}>
              {b.label}
            </span>
          ))}
          {video.hasMidiLink && <span className="badge midi">MIDI 連結</span>}
          {!video.hasMidiLink && video.hasDownloadLink && <span className="badge dl">下載連結</span>}
          {!video.hasMidiLink && !video.hasDownloadLink && video.mentionsMidi && (
            <span className="badge hint">提到 MIDI</span>
          )}
        </div>
        {extra && <div className="extra">{extra}</div>}
      </div>
    </button>
  );
}
