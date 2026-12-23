import { useMemo, useState } from 'react';
import { track } from '../api';
import { decodeHtml, formatCount, formatDate } from '../format';
import { LICENSE_DISCLAIMER, licenseBadges } from '../license';
import { Link } from '../router';
import { BETA_NOTE, browserCaptureEnv, captureMode, isVideoId, ytTranscribeHref } from '../transcribe/ytLink';
import type { ExtractedLink, VideoResult } from '../types';
import { LinkGate } from './LinkGate';
import { ReportDialog } from './ReportDialog';
import { AfterDownloadHint } from './SearchShared';
import { practiceTargetFor } from '../searchEntry';
import { Icon } from './Icon';

/**
 * 影片詳細：左邊影片與資訊，右邊是使用者真正要找的「MIDI 與下載連結」。
 * 手機上改成上下排列。
 */
export function Detail({ video }: { video: VideoResult }) {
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
    <p className="fineprint capture-note">
      這個瀏覽器不能錄音（需要 https 與麥克風或分頁錄音功能）；可以改用桌機版 Chrome、Edge，或 <Link to="/transcribe">上傳音檔</Link> 轉譜。
    </p>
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
            {l.trusted && <span title="此網站聲明採自由授權 / 公有領域政策"><Icon name="check" size={14} /> </span>}
            {l.host}
          </span>
        </span>
        <span className="go-arrow" aria-hidden>
          <Icon name="external" size={18} />
        </span>
      </button>
      <button type="button" className="dl-report" title="檢舉這個連結" aria-label="檢舉這個連結" onClick={() => setReport({ url: l.url })}>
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
          來源：YouTube ·{' '}
          <a href={watchUrl} target="_blank" rel="noreferrer">
            在 YouTube 觀看與閱讀完整說明 ↗
          </a>
        </div>
      </div>

      <aside className="detail-side" aria-label="MIDI 與下載連結">
        {wentOut && <AfterDownloadHint target={practiceTargetFor('piano', { kind: 'midi' })} />}
        <div className="side-card">
          <h3>MIDI 與下載連結</h3>
          {main.length > 0 ? (
            <>
              <p className="desc">
                從影片說明擷取，共 {main.length} 個{midi.length > 0 && `（${midi.length} 個 MIDI）`}。點了會先做安全檢查再前往。
              </p>
              <ul className="dl-list">{main.map(linkItem)}</ul>
              {captureHref &&
                (canCapture ? (
                  <p className="fineprint capture-alt">
                    找不到能用的 MIDI？<Link to={captureHref}>錄下影片聲音轉成 MIDI</Link> <span className="badge-beta">Beta</span>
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
              <p>
                {others.length > 0
                  ? '影片說明裡沒有看起來像 MIDI 或下載的連結，可以看看下方的其他連結。'
                  : '影片說明中沒有找到連結，MIDI 可能放在留言區或作者的頻道首頁。'}
              </p>
              {captureHref &&
                (canCapture ? (
                  <div className="capture-cta">
                    <Link className="btn primary capture-btn" to={captureHref}>
                      <Icon name="mic" /> 錄下這部影片的聲音，轉成 MIDI <span className="badge-beta">Beta</span>
                    </Link>
                    <p className="fineprint">
                      在你的瀏覽器裡錄音與轉譜，不會上傳；僅供個人練習。{BETA_NOTE}
                      {mode === 'mic' && '這個瀏覽器會改用麥克風錄下喇叭播出的聲音。'}
                    </p>
                  </div>
                ) : (
                  captureNote
                ))}
              <a className="btn" href={watchUrl} target="_blank" rel="noreferrer">
                到 YouTube 看說明與留言 ↗
              </a>
            </div>
          )}
        </div>

        {others.length > 0 && (
          <details className="side-card other-links" open={main.length === 0}>
            <summary>其他連結（{others.length}）</summary>
            <ul className="dl-list">{others.map(linkItem)}</ul>
          </details>
        )}

        <p className="fineprint">
          以上連結擷取自影片說明，屬於第三方公開資訊。本站不儲存任何檔案，也不保證其授權狀態；下載或使用前請自行確認。
        </p>
        <div>
          <button className="link-btn" onClick={() => setReport({})}>
            <Icon name="flag" size={14} /> 檢舉這部影片 / 要求下架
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
            <p className="small">{LICENSE_DISCLAIMER}</p>
          </div>
        )}

        {video.madeForKids && <p className="note">這是 YouTube 標示「為兒童打造」的影片，本站不記錄與它相關的互動。</p>}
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
