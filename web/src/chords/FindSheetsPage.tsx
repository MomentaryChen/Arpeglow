import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { InstrumentProfile } from '@arpeglow/midi-core/instrumentProfiles';
import { ApiError, CONSENT_EVENT, getConfig, getVideoChords, giveConsent, hasConsent, searchVideos, track } from '../api';
import { decodeHtml, formatCount, formatDate } from '../format';
import { Link, navigate } from '../router';
import { isRelevant } from '../sort';
import type { ExtractedLink, SearchResponse, SheetInstrumentParam, SheetLink, VideoResult } from '../types';
import { MOBILE_QUERY, useMediaQuery } from '../useMediaQuery';
import { LinkGate } from '../components/LinkGate';
import { ReportDialog } from '../components/ReportDialog';
import { SearchBox } from '../components/SearchBox';
import { AfterDownloadHint, SearchConsentBody, SearchEmpty, SearchSwitchRow } from '../components/SearchShared';
import { pianoSearchUrl, practiceTargetFor, readSheetInstrument, SEARCH_INSTRUMENT_LABEL, type PracticeTarget } from '../searchEntry';
import { setInstrument } from '../instrumentMode';
import { SheetPreview } from './SheetPreview';
import { sheetStore } from './sheetStore';
import { checkSheet } from '@arpeglow/midi-core/sheetCheck';
import { summarize } from '@arpeglow/midi-core/sheetText';
import {
  buildImportedSheet,
  canImport,
  defaultOnlyFree,
  findUrl,
  formatWait,
  groupBySheet,
  hasFreeSheet,
  needsCaution,
  readFindQuery,
  SHEET_KIND_ICON,
  SHEET_KIND_LABEL,
  sheetInstrument,
  sortSheets,
  tierBadge,
  videoTier,
  type ImportedSheet,
} from './sheetSearch';
import './chordLibrary.css';
import './findSheets.css';
import { Icon } from '../components/Icon';
import { InstrumentIcon } from '../components/InstrumentIcon';
import { useCloudSynced } from '../sync/status';
import { recordOpen } from '../history/record';

const EXAMPLES = ['晴天', '小幸運', '告白氣球', 'Let It Be'];

/** 同一次瀏覽裡搜過的第一頁：按上一頁回來不用再問伺服器 */
const searchCache = new Map<string, SearchResponse>();
/** 匯入過的和弦（這支 API 會用到 YouTube 配額，同一部影片只問一次） */
const chordsCache = new Map<string, ImportedSheet>();

const errorText = (e: unknown) =>
  e instanceof ApiError ? `${e.message}${formatWait(e.retryAfterSec)}` : '無法連線到伺服器，請稍後再試';

/**
 * 找譜（/chords/find）：輸入歌名，找 YouTube 上附譜的吉他 / 烏克麗麗教學影片。
 * 說明裡就寫著和弦的排最前面，可以一鍵匯入「我的和弦譜」開始跟彈。
 * 搜尋會用到 YouTube API，跟找曲子一樣要先同意條款；同意前不載入任何縮圖、播放器，也不產生訪客 ID。
 *
 * 網址：?q=歌名；&in=guitar|ukulele 指定用哪個樂器搜尋（「換樂器再找」從別的樂器換過來時用，不切換網站的樂器模式）。
 * 沒有 &in= 時照網站的樂器。
 */
export function FindSheetsPage({ profile }: { profile: InstrumentProfile }) {
  const instrumentNow = sheetInstrument(profile.id);
  /** 網址指定的樂器（&in=） */
  const [pinned, setPinned] = useState(() => readSheetInstrument(location.search));
  /** 這一頁現在用哪個樂器搜尋 */
  const active = pinned ?? instrumentNow;
  const instrumentLabel = SEARCH_INSTRUMENT_LABEL[active];

  const [consentVersion, setConsentVersion] = useState<string | null>(null);
  const [consented, setConsented] = useState<boolean | null>(null);
  const [input, setInput] = useState(() => readFindQuery(location.search));
  const [query, setQuery] = useState(() => readFindQuery(location.search));
  /** 這次結果用哪個樂器搜的（換樂器不自動重新搜尋） */
  const [searchedWith, setSearchedWith] = useState<SheetInstrumentParam>(active);
  const [items, setItems] = useState<VideoResult[]>([]);
  const [nextPage, setNextPage] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** 第一頁已經有結果（成功、快取或失敗）的歌名；還沒有之前顯示佔位卡片，不會閃出「沒有找到」 */
  const [settled, setSettled] = useState<string | null>(null);
  const [onlyFree, setOnlyFree] = useState(true);
  const [showOffTopic, setShowOffTopic] = useState(false);
  const [selected, setSelected] = useState<VideoResult | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const isMobile = useMediaQuery(MOBILE_QUERY);
  /** 已經開始（或完成）搜尋的「樂器 + 歌名」，避免重複搜尋 */
  const ranRef = useRef<string | null>(null);

  useEffect(() => {
    const prev = document.title;
    document.title = query ? `「${query}」的${instrumentLabel}譜 — 找譜 — Arpeglow` : `找${instrumentLabel}譜 — Arpeglow`;
    return () => {
      document.title = prev;
    };
  }, [query, instrumentLabel]);

  // 同意狀態：跟首頁同一份設定與紀錄
  useEffect(() => {
    let alive = true;
    getConfig()
      .then((c) => c.consentVersion)
      .catch(() => '1')
      .then((v) => {
        if (!alive) return;
        setConsentVersion(v);
        setConsented(hasConsent(v));
      });
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    if (!consentVersion) return;
    const on = () => setConsented(hasConsent(consentVersion));
    addEventListener(CONSENT_EVENT, on);
    return () => removeEventListener(CONSENT_EVENT, on);
  }, [consentVersion]);

  const run = useCallback(
    async (q: string, instrument: SheetInstrumentParam, pageToken?: string, pageNo = 1) => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      const key = `${instrument}\n${q}`;
      if (!pageToken) {
        ranRef.current = key;
        setSearchedWith(instrument);
        setShowOffTopic(false);
        const hit = searchCache.get(key);
        if (hit) {
          setItems(hit.items);
          setNextPage(hit.nextPageToken);
          setPage(1);
          setOnlyFree(defaultOnlyFree(hit.items.filter(isRelevant)));
          setError(null);
          setLoading(false);
          setSettled(q);
          return;
        }
        setItems([]);
        setNextPage(null);
      }
      setLoading(true);
      setError(null);
      try {
        const res = await searchVideos(q, { pageToken, page: pageNo, signal: ctrl.signal, instrument });
        setPage(pageNo);
        if (!pageToken) {
          searchCache.set(key, res);
          // 跟鋼琴找曲子一樣：有免費譜的相關影片就先只顯示它們，一部都沒有才顯示全部
          setOnlyFree(defaultOnlyFree(res.items.filter(isRelevant)));
          setItems(res.items);
          setSettled(q);
        } else {
          setItems((prev) => {
            const seen = new Set(prev.map((v) => v.id));
            return [...prev, ...res.items.filter((v) => !seen.has(v.id))];
          });
        }
        setNextPage(res.nextPageToken);
      } catch (e) {
        if ((e as Error).name === 'AbortError') return;
        if (!pageToken) {
          ranRef.current = null;
          setSettled(q);
        }
        setError(errorText(e));
      } finally {
        if (abortRef.current === ctrl) setLoading(false);
      }
    },
    [],
  );

  // 網址上有 ?q= 而且已同意：搜尋（第一次進來、按上一頁 / 下一頁）
  useEffect(() => {
    if (!consented || !query) return;
    if (ranRef.current === `${searchedWith}\n${query}`) return;
    void run(query, active);
    // 只在歌名或同意狀態改變時搜尋；換樂器不自動重新搜尋
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consented, query]);

  // 從選單換了網站的樂器：不再照網址指定的樂器（之後照網站的樂器），也不自動重新搜尋
  const siteInstrumentRef = useRef(instrumentNow);
  useEffect(() => {
    if (siteInstrumentRef.current === instrumentNow) return;
    siteInstrumentRef.current = instrumentNow;
    if (!readSheetInstrument(location.search)) return;
    setPinned(null);
    const q = readFindQuery(location.search);
    history.replaceState(history.state, '', findUrl(q));
  }, [instrumentNow]);

  // 上一頁 / 下一頁：關掉影片面板，歌名或指定的樂器變了就換成那次的結果
  const latest = useRef({ consented, query, instrumentNow });
  latest.current = { consented, query, instrumentNow };
  useEffect(() => {
    const onPop = () => {
      if (location.pathname !== '/chords/find') return;
      setSelected(null);
      const q = readFindQuery(location.search);
      const pin = readSheetInstrument(location.search);
      setPinned(pin);
      setQuery(q);
      setInput(q);
      // 歌名一樣、只換了樂器（「換樂器再找」之後按上一頁）：用那個樂器的結果（同一次瀏覽搜過的不會再問伺服器）
      const { consented: ok, query: cur, instrumentNow: site } = latest.current;
      const inst = pin ?? site;
      if (ok && q && q === cur && ranRef.current !== `${inst}\n${q}`) void run(q, inst);
      if (!q) {
        abortRef.current?.abort();
        ranRef.current = null;
        setItems([]);
        setNextPage(null);
        setError(null);
        setLoading(false);
      }
    };
    addEventListener('popstate', onPop);
    return () => removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => () => abortRef.current?.abort(), []);

  function search(raw: string) {
    const q = raw.trim().slice(0, 100);
    if (!q) return;
    setInput(q);
    if (isMobile) inputRef.current?.blur();
    const url = findUrl(q, pinned);
    if (q === query) {
      // 同一個歌名再按一次：不多一筆上一頁紀錄；換了樂器就用新的樂器重搜
      history.replaceState(null, '', url);
      if (consented && (searchedWith !== active || error)) void run(q, active);
      return;
    }
    history.pushState(null, '', url);
    scrollTo(0, 0);
    ranRef.current = null;
    setItems([]);
    setError(null);
    setQuery(q);
  }

  function agree() {
    if (!consentVersion) return;
    giveConsent(consentVersion);
    setConsented(true);
  }

  /** 換樂器再找：鋼琴到找曲子（/find）；另一個撥弦樂器留在這一頁，按了才搜尋一次 */
  function switchInstrument(id: 'piano' | SheetInstrumentParam) {
    if (id === 'piano') {
      navigate(pianoSearchUrl(query));
      return;
    }
    history.pushState(null, '', findUrl(query, id));
    setPinned(id);
    setSelected(null);
    if (consented) void run(query, id);
  }

  // 影片面板：返回鍵、ESC 可關閉，開著時背景不捲動
  function openDetail(v: VideoResult) {
    history.pushState({ findSheet: v.id }, '', location.href);
    setSelected(v);
    // YouTube 政策：「為兒童打造」的影片必須關閉追蹤（也不記進「最近看過」）
    if (!v.madeForKids) {
      track({ type: 'video_select', videoId: v.id });
      recordOpen('video', v.id, decodeHtml(v.title));
    }
  }
  const closeDetail = useCallback(() => {
    if (history.state?.findSheet) history.back();
    else setSelected(null);
  }, []);
  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeDetail();
    addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [selected, closeDetail]);

  const relevantItems = useMemo(() => groupBySheet(items.filter(isRelevant)), [items]);
  const offTopic = useMemo(() => groupBySheet(items.filter((v) => !isRelevant(v))), [items]);
  const freeCount = useMemo(() => relevantItems.filter(hasFreeSheet).length, [relevantItems]);
  const visible = onlyFree ? relevantItems.filter(hasFreeSheet) : relevantItems;
  const visibleOffTopic = onlyFree ? offTopic.filter(hasFreeSheet) : offTopic;
  const otherInstrument = items.length > 0 && searchedWith !== active;

  const renderList = (list: VideoResult[]) => (
    <ul className="list fs-list">
      {list.map((v) => (
        <li key={v.id}>
          <SheetVideoCard video={v} selected={selected?.id === v.id} onSelect={openDetail} />
        </li>
      ))}
    </ul>
  );

  const needConsent = consented === false && !!query;
  /** 這個歌名的第一頁還在路上（包括還不知道是否已同意的時候） */
  const waiting = loading ? items.length === 0 : settled !== query;

  return (
    <div className="find-sheets" data-testid="find-sheets">
      <header className="fs-head">
        <p className="chord-crumb">
          <Link to="/chords">← 練習</Link>
        </p>
        <h1>找{instrumentLabel}譜</h1>
        <p className="fs-lead">
          輸入歌名，找 YouTube 上附譜的{instrumentLabel}教學影片。說明裡就寫著和弦的排最前面，可以直接匯入練習；其次是附免費和弦譜、TAB
          連結的影片。
        </p>
        <SearchBox
          size="lg"
          className="fs-search"
          value={input}
          onChange={setInput}
          onSubmit={search}
          loading={loading && page === 1}
          inputRef={inputRef}
          placeholder="歌名，例如 晴天"
          ariaLabel={`搜尋${instrumentLabel}譜的歌名`}
          submitLabel="找譜"
          describedBy="fs-hint"
        />
        <p className="fs-hint" id="fs-hint">
          常見歌名可以加上歌手，例如「再見 張震嶽」
        </p>
      </header>

      {needConsent ? (
        <section className="fs-consent" role="region" aria-label="使用前請先同意">
          <SearchConsentBody query={query} lead="找譜會使用 YouTube API 服務搜尋影片。" />
          <button type="button" className="btn primary lg" onClick={agree} disabled={!consentVersion}>
            我同意，開始搜尋
          </button>
        </section>
      ) : !query ? (
        <section className="fs-start">
          <p className="fs-try">試試看：</p>
          <div className="fs-examples">
            {EXAMPLES.map((q) => (
              <button key={q} type="button" className="chip" onClick={() => search(q)}>
                {q}
              </button>
            ))}
          </div>
          <ul className="fs-legend" aria-label="標記的意思">
            <li>
              <span className="badge fs-import">{tierBadge(1).label}</span>一鍵存進我的和弦譜，馬上跟彈
            </li>
            <li>
              <span className="badge fs-free">{tierBadge(2).label}</span>
              <span className="badge fs-free">{tierBadge(3).label}</span>說明裡有免費譜的連結
            </li>
            <li>
              <span className="badge fs-paid">{tierBadge(4).label}</span>譜要付費或登記才拿得到
            </li>
          </ul>
        </section>
      ) : (
        <section className="results fs-results" aria-busy={loading}>
          {error && <div className="error"><Icon name="warn" size={18} /> {error}</div>}

          <div className="results-head">
            <div>
              <h2 className="fs-results-title">「{query}」的{searchedWith === 'ukulele' ? '烏克麗麗' : '吉他'}譜</h2>
              <div className="results-meta">
                {waiting ? (
                  '搜尋中…'
                ) : items.length > 0 ? (
                  <>
                    找到 {relevantItems.length} 部相關影片，其中 <b>{freeCount} 部有免費譜</b>
                    {offTopic.length > 0 && `（另有 ${offTopic.length} 部可能不相關）`} · 搜尋結果來自 YouTube
                  </>
                ) : null}
              </div>
            </div>
            {items.length > 0 && (
              <label className="fs-toggle">
                <input type="checkbox" role="switch" checked={onlyFree} onChange={(e) => setOnlyFree(e.target.checked)} />
                只看有免費譜的
                <span className="count">{freeCount}</span>
              </label>
            )}
          </div>

          {items.length > 0 && !waiting && (
            <SearchSwitchRow
              current={searchedWith}
              onPick={switchInstrument}
              mode={
                profile.mode === 'chords' && !otherInstrument && searchedWith !== instrumentNow
                  ? { siteLabel: profile.label, onSwitch: () => setInstrument(searchedWith) }
                  : null
              }
            />
          )}

          {otherInstrument && (
            <p className="chord-notice fs-other-inst">
              這些結果是用{searchedWith === 'ukulele' ? '烏克麗麗' : '吉他'}搜尋的。
              <button type="button" className="btn" onClick={() => void run(query, active)}>
                改用{instrumentLabel}重新搜尋
              </button>
            </p>
          )}

          {waiting ? (
            <ul className="list fs-list" aria-hidden data-testid="fs-skeleton">
              {Array.from({ length: 6 }, (_, i) => (
                <li key={i}>
                  <SheetCardSkeleton />
                </li>
              ))}
            </ul>
          ) : items.length === 0 ? (
            !error && (
              <SearchEmpty icon={<InstrumentIcon id={searchedWith} />}>
                <SearchSwitchRow current={searchedWith} onPick={switchInstrument} />
              </SearchEmpty>
            )
          ) : relevantItems.length === 0 ? (
            <>
              <div className="empty-state compact">
                <strong>沒有找到標題或說明提到「{query}」的影片</strong>
                下面是 YouTube 回傳的其他結果，可能和這首歌無關。試試英文歌名、原曲名稱，或加上歌手名字。
              </div>
              {renderList(offTopic)}
            </>
          ) : visible.length === 0 ? (
            <div className="empty-state">
              <div className="big">
                <Icon name="score" size={36} />
              </div>
              <strong>目前載入的影片都沒有附免費的譜</strong>
              可以看看全部結果（有些附付費譜，或可以照著影片學），或載入更多影片再找。
              <div>
                <button className="btn" onClick={() => setOnlyFree(false)}>
                  顯示全部 {relevantItems.length} 部
                </button>
              </div>
            </div>
          ) : (
            <>
              {!onlyFree && freeCount === 0 && !loading && (
                <p className="fs-none-note">目前載入的相關影片都沒有附免費的譜，可以載入更多影片，或照著影片自己記下和弦。</p>
              )}
              {renderList(visible)}
            </>
          )}

          {relevantItems.length > 0 && visibleOffTopic.length > 0 && (
            <div className="off-topic">
              <button className="btn" aria-expanded={showOffTopic} onClick={() => setShowOffTopic((s) => !s)}>
                {showOffTopic ? '收起' : '顯示'} {visibleOffTopic.length} 部可能和「{query}」無關的影片
              </button>
              {showOffTopic && renderList(visibleOffTopic)}
            </div>
          )}

          {nextPage && items.length > 0 && (
            <div className="more">
              <button className="btn" disabled={loading} onClick={() => void run(query, searchedWith, nextPage, page + 1)}>
                {loading ? '載入中…' : '載入更多影片'}
              </button>
            </div>
          )}
          {!nextPage && items.length > 0 && !loading && <p className="end-note">已經是全部的結果了</p>}
        </section>
      )}

      {selected && (
        <div className="sheet-backdrop" onClick={closeDetail}>
          <div className="sheet" role="dialog" aria-modal="true" aria-label="影片詳細資訊" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-bar">
              {isMobile && (
                <button className="sheet-back" onClick={closeDetail} aria-label="返回清單">
                  ← 返回
                </button>
              )}
              <span className="sheet-title">{decodeHtml(selected.title)}</span>
              {!isMobile && (
                <button className="sheet-back" onClick={closeDetail} aria-label="關閉">
                  <Icon name="close" size={16} /> 關閉
                </button>
              )}
            </div>
            <div className="sheet-body">
              <SheetDetail video={selected} instrument={searchedWith} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function TierBadgeView({ video }: { video: VideoResult }) {
  const b = tierBadge(videoTier(video));
  return (
    <span className={`badge fs-${b.tone}`}>
      {b.tone === 'import' && <Icon name="check" size={14} />} {b.label}
    </span>
  );
}

/** 搜尋結果的一部影片：只標「拿到譜的難易度」，不顯示找曲子的標記 */
function SheetVideoCard({
  video,
  selected,
  onSelect,
}: {
  video: VideoResult;
  selected: boolean;
  onSelect: (v: VideoResult) => void;
}) {
  const tier = videoTier(video);
  const links = video.sheets?.length ?? 0;
  return (
    <button
      className={`card fs-card${selected ? ' selected' : ''}${tier === 1 ? ' fs-importable' : ''}`}
      data-testid="fs-card"
      data-tier={tier ?? 'none'}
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
          {video.likeCount != null && <span title="讚數"><Icon name="like" size={14} /> {formatCount(video.likeCount)}</span>}
          {video.viewCount != null && <span title="觀看數"><Icon name="play" size={12} /> {formatCount(video.viewCount)}</span>}
          {links > 0 && <span title="說明裡的譜連結"><Icon name="link" size={14} /> {links} 個譜連結</span>}
        </div>
        <div className="badges">
          <TierBadgeView video={video} />
        </div>
      </div>
    </button>
  );
}

function SheetCardSkeleton() {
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

type ImportState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; message: string; noChords: boolean }
  | { status: 'ready'; sheet: ImportedSheet };

/** 影片詳細：播放器、匯入說明裡的和弦、譜連結（點了先做安全檢查再前往） */
function SheetDetail({ video, instrument }: { video: VideoResult; instrument: SheetInstrumentParam }) {
  const [gate, setGate] = useState<SheetLink | null>(null);
  /** 前往過譜的連結：下載後到哪裡練（TAB → /tab，和弦譜 → /chords/edit 貼上） */
  const [wentOut, setWentOut] = useState<PracticeTarget | null>(null);
  const [report, setReport] = useState<{ url?: string } | null>(null);
  const [imp, setImp] = useState<ImportState>(() => {
    const hit = chordsCache.get(`${instrument}\n${video.id}`);
    return hit ? { status: 'ready', sheet: hit } : { status: 'idle' };
  });
  const [preview, setPreview] = useState(false);
  const sheets = useMemo(() => sortSheets(video.sheets ?? []), [video.sheets]);
  const importable = canImport(video);
  const watchUrl = `https://www.youtube.com/watch?v=${video.id}`;
  const title = decodeHtml(video.title);

  async function startImport() {
    const key = `${instrument}\n${video.id}`;
    const hit = chordsCache.get(key);
    if (hit) {
      setImp({ status: 'ready', sheet: hit });
      setPreview(true);
      return;
    }
    setImp({ status: 'loading' });
    try {
      const res = await getVideoChords(video.id, instrument);
      const sheet = buildImportedSheet({ ...res, title: decodeHtml(res.title || title), channel: res.channel || video.channelTitle }, title);
      chordsCache.set(key, sheet);
      setImp({ status: 'ready', sheet });
      setPreview(true);
    } catch (e) {
      const noChords = e instanceof ApiError && e.code === 'NO_CHORDS';
      setImp({
        status: 'error',
        noChords,
        message: noChords ? '這部影片的說明裡沒有找到可以匯入的和弦。可以看看下面的譜連結，或到 YouTube 看說明與留言。' : errorText(e),
      });
    }
  }

  const gateLink: ExtractedLink | null = gate ? { url: gate.url, host: gate.host, label: gate.label || gate.host, kind: 'other' } : null;

  return (
    <div className="detail fs-detail">
      <div className="detail-main">
        <div className="player">
          <iframe
            key={video.id}
            src={`https://www.youtube-nocookie.com/embed/${video.id}?rel=0`}
            title={title}
            allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        </div>
        <h2>{title}</h2>
        <div className="sub">
          <a href={`https://www.youtube.com/channel/${video.channelId}`} target="_blank" rel="noreferrer">
            {video.channelTitle}
          </a>
          {video.publishedAt && <> · {formatDate(video.publishedAt)}</>}
          {video.viewCount != null && <> · <Icon name="play" size={12} /> {formatCount(video.viewCount)}</>}
        </div>
        <div className="sub source">
          來源：YouTube ·{' '}
          <a href={watchUrl} target="_blank" rel="noreferrer">
            在 YouTube 觀看與閱讀完整說明 ↗
          </a>
        </div>
      </div>

      <aside className="detail-side" aria-label="譜">
        {wentOut && <AfterDownloadHint target={wentOut} primary={!importable} />}
        {importable && (
          <div className="side-card fs-import-card">
            <h3>
              <Icon name="check" size={18} /> 說明裡有和弦
            </h3>
            <p className="desc">影片說明裡寫著這首歌的和弦，可以存進「我的和弦譜」直接跟彈。</p>
            <button
              type="button"
              className="btn primary fs-import-btn"
              onClick={() => (imp.status === 'ready' ? setPreview(true) : void startImport())}
              disabled={imp.status === 'loading'}
            >
              {imp.status === 'loading' ? '讀取和弦中…' : '匯入練習'}
            </button>
            {imp.status === 'error' && (
              <p className="chord-note warn fs-import-error" role="alert">
                {imp.message}
              </p>
            )}
          </div>
        )}

        <div className="side-card">
          <h3>
            <InstrumentIcon id={instrument} /> 譜的連結
          </h3>
          {sheets.length > 0 ? (
            <>
              <p className="desc">從影片說明擷取，共 {sheets.length} 個。點了會先做安全檢查再前往。</p>
              <ul className="dl-list">
                {sheets.map((l) => (
                  <li key={l.url} className="dl-item fs-link" data-testid="fs-sheet-link">
                    <button type="button" className={`dl-btn${l.paid ? ' fs-paid-link' : ''}`} title={l.url} onClick={() => setGate(l)}>
                      <span className="ico" aria-hidden>
                        <Icon name={SHEET_KIND_ICON[l.kind] ?? 'link'} />
                      </span>
                      <span className="txt">
                        <span className="lbl">{l.label || l.host}</span>
                        <span className="host">
                          {SHEET_KIND_LABEL[l.kind] ?? '連結'} · {l.host}
                          {l.paid && <span className="badge fs-paid fs-inline">付費</span>}
                        </span>
                        {needsCaution(l) && <span className="fs-caution"><Icon name="warn" size={14} /> 看不出會連到哪裡，點了會先顯示真正的目的地</span>}
                      </span>
                      <span className="go-arrow" aria-hidden>
                        <Icon name="external" size={18} />
                      </span>
                    </button>
                    <button
                      type="button"
                      className="dl-report"
                      title="檢舉這個連結"
                      aria-label="檢舉這個連結"
                      onClick={() => setReport({ url: l.url })}
                    >
                      <Icon name="flag" size={18} />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <div className="no-links">
              <div className="big" aria-hidden>
                <Icon name="search" size={32} />
              </div>
              <p>
                {importable
                  ? '說明裡沒有其他譜的連結。'
                  : '影片說明裡沒有找到譜的連結，譜可能放在留言區或作者的頻道首頁，也可以照著影片自己記下和弦。'}
              </p>
              <a className="btn" href={watchUrl} target="_blank" rel="noreferrer">
                到 YouTube 看說明與留言 ↗
              </a>
            </div>
          )}
        </div>

        <p className="fineprint">
          以上內容擷取自影片說明，屬於第三方公開資訊，著作權屬於原作者。本站不儲存任何譜，也不保證其授權狀態；只使用你有權使用的譜。
        </p>
        <div>
          <button className="link-btn" onClick={() => setReport({})}>
            <Icon name="flag" size={16} /> 檢舉這部影片 / 要求下架
          </button>
        </div>
      </aside>

      {gate && gateLink && (
        <LinkGate
          link={gateLink}
          onClose={() => setGate(null)}
          onGo={() => {
            if (!video.madeForKids) track({ type: 'link_click', videoId: video.id, url: gate.url });
            setWentOut(practiceTargetFor(instrument, gate));
            setGate(null);
          }}
          onReport={() => {
            setReport({ url: gate.url });
            setGate(null);
          }}
        />
      )}

      {preview && imp.status === 'ready' && <ImportPreview sheet={imp.sheet} instrument={instrument} onClose={() => setPreview(false)} />}

      {report && <ReportDialog videoId={video.id} url={report.url} title={title} onClose={() => setReport(null)} />}
    </div>
  );
}

/** 匯入前預覽：看轉好的和弦譜、用到的和弦、移調夾與調，確認後存進「我的和弦譜」 */
function ImportPreview({
  sheet,
  instrument,
  onClose,
}: {
  sheet: ImportedSheet;
  instrument: SheetInstrumentParam;
  onClose: () => void;
}) {
  const synced = useCloudSynced();
  const [persistent, setPersistent] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { chords } = useMemo(() => summarize(sheet.text), [sheet.text]);
  const { chordWarnings } = useMemo(() => checkSheet(sheet.text), [sheet.text]);

  useEffect(() => {
    let alive = true;
    sheetStore()
      .then((s) => alive && setPersistent(s.persistent))
      .catch(() => alive && setPersistent(false));
    return () => {
      alive = false;
    };
  }, []);

  // ESC 只關閉這個視窗，不連帶關閉後面的影片面板
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onClose();
    };
    addEventListener('keydown', onKey, true);
    return () => removeEventListener('keydown', onKey, true);
  }, [onClose]);

  async function save(then: 'play' | 'edit') {
    setSaving(true);
    setError(null);
    try {
      const store = await sheetStore();
      const rec = await store.save({ title: sheet.title, text: sheet.text, instrument });
      navigate(then === 'play' ? `/chords/play?id=${encodeURIComponent(rec.id)}` : `/chords/edit?id=${encodeURIComponent(rec.id)}`);
    } catch {
      setError('存不進去，請再試一次。');
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal fs-import-modal"
        role="dialog"
        aria-modal="true"
        aria-label="匯入和弦譜"
        data-testid="fs-import-preview"
        onClick={(e) => e.stopPropagation()}
      >
        <h2>匯入〈{sheet.title}〉</h2>
        <p className="muted small">
          {sheet.converted ? '已經把網路上常見的和弦寫法（例如和弦寫在歌詞上一行）轉成和弦譜。' : '這是影片說明裡的和弦。'}
          {chords.length > 0 ? `用到 ${chords.length} 個和弦。` : '沒有找到看得懂的和弦，存起來後可以先編輯。'}
          {chordWarnings === 0 && '存之前看一下，存好之後也能再編輯。'}
        </p>
        {/* 取代上面那句，不多佔高度：手機橫放時下面的按鈕才看得到 */}
        {chordWarnings > 0 && (
          <p className="fs-chord-check" data-testid="fs-chord-check">
            <Icon name="warn" size={18} />
            <span>有 {chordWarnings} 個和弦可能不對，按「存起來，先編輯」可以看是哪幾個。</span>
          </p>
        )}
        <div className="fs-preview-scroll">
          <SheetPreview text={sheet.text} />
        </div>
        <p className="fs-save-note">
          <Icon name="device" size={16} />{' '}
          {synced ? '存在這台裝置的瀏覽器裡，並私人同步到你的帳號，只有你看得到。' : '只存在這台裝置的瀏覽器裡，不會上傳。'}譜的著作權屬於原作者，只使用你有權使用的譜（例如自己練習）。
        </p>
        {persistent === false && (
          <p className="chord-note warn" role="note">
            這個瀏覽器不能把和弦譜存在裝置上（可能是隱私模式），重新整理後就會不見，也不能從清單開始跟彈；可以先「存起來，先編輯」。
          </p>
        )}
        {error && (
          <p className="chord-note warn" role="alert">
            {error}
          </p>
        )}
        <div className="actions fs-import-actions">
          <button type="button" className="btn" onClick={onClose} disabled={saving}>
            取消
          </button>
          <button type="button" className="btn" onClick={() => void save('edit')} disabled={saving}>
            存起來，先編輯
          </button>
          <button type="button" className="btn primary" onClick={() => void save('play')} disabled={saving || persistent === false}>
            存到我的和弦譜並開始練
          </button>
        </div>
      </div>
    </div>
  );
}
