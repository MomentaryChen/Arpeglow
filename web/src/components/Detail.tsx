import { useMemo, useState } from 'react';
import { track } from '../api';
import { decodeHtml, formatCount, formatDate } from '../format';
import { rich, useMessages } from '../i18n';
import { licenseBadges } from '../license';
import { licenseMessages } from '../license.messages';
import { Link } from '../router';
import { browserCaptureEnv, captureMode, isVideoId, ytTranscribeHref } from '../transcribe/ytLink';
import type { ExtractedLink, VideoResult } from '../types';
import { detailMessages } from './detail.messages';
import { LinkGate } from './LinkGate';
import { ReportDialog } from './ReportDialog';
import { AfterDownloadHint } from './SearchShared';
import { searchSharedMessages } from './searchShared.messages';
import { practiceTargetFor } from '../searchEntry';
import { Icon } from './Icon';

/**
 * 影片詳細：左邊影片與資訊，右邊是使用者真正要找的「MIDI 與下載連結」。
 * 手機上改成上下排列。
 */
export function Detail({ video }: { video: VideoResult }) {
  const t = useMessages(detailMessages);
  const shared = useMessages(searchSharedMessages);
  const { disclaimer } = useMessages(licenseMessages);
  const [report, setReport] = useState<{ url?: string } | null>(null);
  const [gate, setGate] = useState<ExtractedLink | null>(null);
  /** 前往過 MIDI／下載連結：顯示「下載後到練習開啟」（這張卡片唯一的主要動作：回到練習） */
  const [wentOut, setWentOut] = useState(false);
  const lic = licenseBadges(video);
  const midi = video.links.filter((l) => l.kind === 'midi');
  const downloads = video.links.filter((l) => l.kind === 'download');
  const others = video.links.filter((l) => l.kind === 'other');
  const main = [...midi, ...downloads];
  const watchUrl = `https://www.youtube.com/watch?v=${video.id}`;
  // 找不到 MIDI 時的備案：在瀏覽器裡錄下影片聲音轉成 MIDI。
  // 桌機 Chrome、Edge 錄分頁聲音；其他瀏覽器在轉譜頁跳提示後改用麥克風錄喇叭播出的聲音
  const mode = useMemo(() => captureMode(browserCaptureEnv()), []);
  const canCapture = mode !== 'none';
  const captureHref = isVideoId(video.id) ? ytTranscribeHref(video.id, decodeHtml(video.title)) : null;
  const captureNote = (
    <p className="fineprint capture-note">{rich(t.cannotCapture((text) => <Link to="/transcribe">{text}</Link>))}</p>
  );
  // YouTube 政策：「為兒童打造」的影片必須關閉追蹤
  const trackLink = (url: string) => {
    if (!video.madeForKids) track({ type: 'link_click', videoId: video.id, url });
  };

  // 不直接連出去：先開「離開本站確認」做安全檢查
  const linkItem = (l: ExtractedLink) => (
    <li key={l.url} className="dl-item">
      <button type="button" className={`dl-btn${l.kind === 'midi' ? ' midi' : ''}`} title={l.url} onClick={() => setGate(l)}>
        <span className="ico" aria-hidden>
          <Icon name={l.kind === 'midi' ? 'score' : l.kind === 'download' ? 'download' : 'link'} />
        </span>
        <span className="txt">
          <span className="lbl">{l.label || l.host}</span>
          <span className="host">
            {l.trusted && <span title={t.trusted}><Icon name="check" size={14} /> </span>}
            {l.host}
          </span>
        </span>
        <span className="go-arrow" aria-hidden>
          <Icon name="external" size={18} />
        </span>
      </button>
      <button type="button" className="dl-report" title={shared.reportLink} aria-label={shared.reportLink} onClick={() => setReport({ url: l.url })}>
        <Icon name="flag" size={16} />
      </button>
    </li>
  );

  return (
    <div className="detail">
      <div className="detail-main">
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
          {video.likeCount != null && <> · <Icon name="like" size={14} /> {formatCount(video.likeCount)}</>}
          {video.viewCount != null && <> · <Icon name="play" size={12} /> {formatCount(video.viewCount)}</>}
        </div>
        <div className="sub source">
          {shared.source} ·{' '}
          <a href={watchUrl} target="_blank" rel="noreferrer">
            {shared.watchOnYouTube}
          </a>
        </div>
      </div>

      <aside className="detail-side" aria-label={t.linksTitle}>
        {wentOut && <AfterDownloadHint target={practiceTargetFor('piano', { kind: 'midi' })} />}
        <div className="side-card">
          <h3>{t.linksTitle}</h3>
          {main.length > 0 ? (
            <>
              <p className="desc">{t.linksText(main.length, midi.length)}</p>
              <ul className="dl-list">{main.map(linkItem)}</ul>
              {captureHref &&
                (canCapture ? (
                  <p className="fineprint capture-alt">
                    {rich(t.captureAlt((text) => <Link to={captureHref}>{text}</Link>))} <span className="badge-beta">{t.beta}</span>
                  </p>
                ) : (
                  captureNote
                ))}
            </>
          ) : (
            <div className="no-links">
              <div className="big" aria-hidden>
                <Icon name="search" size={32} />
              </div>
              <p>{others.length > 0 ? t.noMidiLinks : t.noLinks}</p>
              {captureHref &&
                (canCapture ? (
                  <div className="capture-cta">
                    <Link className="btn primary capture-btn" to={captureHref}>
                      <Icon name="mic" /> {t.capture} <span className="badge-beta">{t.beta}</span>
                    </Link>
                    <p className="fineprint">{t.captureText(mode === 'mic')}</p>
                  </div>
                ) : (
                  captureNote
                ))}
              <a className="btn" href={watchUrl} target="_blank" rel="noreferrer">
                {shared.readOnYouTube}
              </a>
            </div>
          )}
        </div>

        {others.length > 0 && (
          <details className="side-card other-links" open={main.length === 0}>
            <summary>{t.otherLinks(others.length)}</summary>
            <ul className="dl-list">{others.map(linkItem)}</ul>
          </details>
        )}

        <p className="fineprint">{t.rights}</p>
        <div>
          <button className="link-btn" onClick={() => setReport({})}>
            <Icon name="flag" size={14} /> {shared.reportVideo}
          </button>
        </div>
      </aside>

      {/* 授權說明放在連結之後：手機上 MIDI 連結緊接在影片標題下面，不用先捲過說明 */}
      <div className="detail-extra">
        {lic.length > 0 && (
          <div className="license-box">
            <div className="badges">
              {lic.map((b) => (
                <span key={b.label} className="badge lic" title={b.title}>
                  {b.label}
                </span>
              ))}
            </div>
            <p className="small">{disclaimer}</p>
          </div>
        )}

        {video.madeForKids && <p className="note">{t.madeForKids}</p>}
      </div>


      {gate && (
        <LinkGate
          link={gate}
          onClose={() => setGate(null)}
          onGo={() => {
            trackLink(gate.url);
            if (gate.kind !== 'other') setWentOut(true);
            setGate(null);
          }}
          onReport={() => {
            setReport({ url: gate.url });
            setGate(null);
          }}
        />
      )}

      {report && (
        <ReportDialog videoId={video.id} url={report.url} title={decodeHtml(video.title)} onClose={() => setReport(null)} />
      )}
    </div>
  );
}
