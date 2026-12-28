import type { ReactNode } from 'react';
import { decodeHtml, formatCount } from '../format';
import { useMessages } from '../i18n';
import { licenseBadges } from '../license';
import type { VideoResult } from '../types';
import { Icon } from './Icon';
import { videoCardMessages } from './videoCard.messages';

/** 直式小卡（縮圖在上、標題在下），用於 Dashboard 的輪播與格狀清單 */
export function VideoTile({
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
  const t = useMessages(videoCardMessages);
  // 小卡空間有限，只顯示最重要的一個標記
  const lic = licenseBadges(video)[0];
  return (
    <button className={`tile ${selected ? 'selected' : ''}`} onClick={() => onSelect(video)}>
      <div className="tile-thumb">
        <img src={video.thumbnail} alt="" loading="lazy" />
        {video.duration && <span className="duration">{video.duration}</span>}
        {lic ? (
          <span className="tile-badge lic" title={lic.title}>
            {t.licenseClear}
          </span>
        ) : video.hasMidiLink ? (
          <span className="tile-badge midi">MIDI</span>
        ) : null}
      </div>
      <div className="tile-title">{decodeHtml(video.title)}</div>
      <div className="tile-sub">{video.channelTitle}</div>
      <div className="tile-stats">
        {video.likeCount != null && <span><Icon name="like" size={13} /> {formatCount(video.likeCount)}</span>}
        {video.viewCount != null && <span><Icon name="play" size={11} /> {formatCount(video.viewCount)}</span>}
      </div>
      {extra && <div className="tile-extra">{extra}</div>}
    </button>
  );
}
