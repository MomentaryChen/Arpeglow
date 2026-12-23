import type { ReactNode } from 'react';
import { decodeHtml, formatCount } from '../format';
import { LICENSE_DISCLAIMER, licenseBadges } from '../license';
import type { VideoResult } from '../types';
import { Icon } from './Icon';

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
  // 標記精簡成「最多兩個」：一個說明有沒有連結，一個說明授權
  const primary = video.hasMidiLink ? (
    <span className="badge midi">MIDI 連結</span>
  ) : video.hasDownloadLink ? (
    <span className="badge dl">下載連結</span>
  ) : video.mentionsMidi ? (
    <span className="badge hint">提到 MIDI</span>
  ) : null;
  return (
    <button
      className={`card${selected ? ' selected' : ''}${video.hasMidiLink ? ' has-midi' : ''}`}
      onClick={() => onSelect(video)}
    >
      <div className="thumb">
        <img src={video.thumbnail} alt="" loading="lazy" />
        {video.duration && <span className="duration">{video.duration}</span>}
      </div>
      <div className="meta">
        <div className="title">{decodeHtml(video.title)}</div>
        <div className="sub">{video.channelTitle}</div>
        <div className="stats">
          {video.likeCount != null && <span title="讚數"><Icon name="like" size={13} /> {formatCount(video.likeCount)}</span>}
          {video.viewCount != null && <span title="觀看數"><Icon name="play" size={11} /> {formatCount(video.viewCount)}</span>}
        </div>
        {(primary || lic.length > 0) && (
          <div className="badges">
            {primary}
            {lic.length > 0 && (
              <span className="badge lic" title={`${lic.map((b) => b.label).join('、')}。${LICENSE_DISCLAIMER}`}>
                {lic[0].label}
                {lic.length > 1 && ` +${lic.length - 1}`}
              </span>
            )}
          </div>
        )}
        {extra && <div className="extra">{extra}</div>}
      </div>
    </button>
  );
}

/** 搜尋中的佔位卡片 */
export function VideoCardSkeleton() {
  return (
    <div className="card skeleton" aria-hidden>
      <div className="thumb" />
      <div className="meta">
        <div className="sk-line" style={{ width: '90%' }} />
        <div className="sk-line" style={{ width: '60%' }} />
        <div className="sk-line" style={{ width: '35%', marginTop: 'auto' }} />
      </div>
    </div>
  );
}
