import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { giveConsent, searchVideos, track } from '../api';
import { decodeHtml } from '../format';
import { recordOpen } from '../history/record';
import RecentlyViewed from '../history/RecentlyViewed';
import { rich, useMessages, withMessages } from '../i18n';
import { usePageTitle } from '../pageTitle';
import { navigate } from '../router';
import { normalizeQuery, pianoSearchUrl, readSearchQuery, searchUrl } from '../searchEntry';
import { isLicenseClear, isRelevant, SORT_KEYS, sortVideos, type SortKey } from '../sort';
import type { SiteConfig, VideoResult } from '../types';
import { MOBILE_QUERY, useMediaQuery } from '../useMediaQuery';
import { DashboardView } from './DashboardView';
import { Icon } from './Icon';
import { findSongsMessages } from './findSongs.messages';
import { SearchBox } from './SearchBox';
import { SearchConsentBody, SearchEmpty, SearchSwitchRow, TranscribeFallback } from './SearchShared';
import { searchErrorText, searchSharedMessages } from './searchShared.messages';
import { VideoCard, VideoCardSkeleton } from './VideoCard';
import './findSongs.css';

// 影片詳細資訊：點了影片才需要
const Detail = lazy(withMessages(() => import('./Detail').then((m) => ({ default: m.Detail })), 'components/detail'));

/** 範例關鍵字：寫死的示範，不是統計出來的熱門排行（同意前不能呼叫 API） */
const EXAMPLE_QUERIES = ['Canon in D', 'River Flows in You', 'Für Elise', 'Clair de Lune', 'Merry Christmas Mr. Lawrence'];

type Filter = 'all' | 'midi' | 'links' | 'license';

const FILTERS: { key: Filter; test: (v: VideoResult) => boolean }[] = [
  { key: 'all', test: () => true },
  { key: 'midi', test: (v) => v.hasMidiLink },
  { key: 'links', test: (v) => v.hasMidiLink || v.hasDownloadLink },
  { key: 'license', test: isLicenseClear },
];

/** 一個歌名搜到的結果，連同看到一半的狀態（載入了幾頁、選了哪個篩選） */
interface Found {
  items: VideoResult[];
  nextPage: string | null;
  page: number;
  /** 結果來自本站已收錄的影片（站內搜尋），「載入更多」會改問 YouTube */
  fromCatalog: boolean;
  filter: Filter;
  /** 「可能不相關」的影片預設收起來 */
  showOffTopic: boolean;
}

/**
 * 這次瀏覽搜過的結果。離開這一頁（去練習、去找譜）再按上一頁回來，直接用這裡的，不再搜尋一次：
 * 每次新的搜尋都會用到本站的 YouTube 配額。重新整理就清掉。
 */
const cache = new Map<string, Found>();
/** 還在路上的請求：同一個請求只送一次；離開頁面也不取消（配額已經用了），結果留在 cache */
const inflight = new Map<string, Promise<void>>();
/** 排序方式換一首歌還是一樣 */
let lastSort: SortKey = 'recommended';

function once(key: string, request: () => Promise<void>): Promise<void> {
  let p = inflight.get(key);
  if (!p) {
    p = request().finally(() => inflight.delete(key));
    inflight.set(key, p);
  }
  return p;
}

const fetchFirst = (q: string) =>
  once(q, async () => {
    const res = await searchVideos(q, { page: 1 });
    cache.set(q, {
      items: res.items,
      nextPage: res.nextPageToken,
      page: 1,
      fromCatalog: res.cacheSource === 'catalog',
      // 有附 MIDI 的相關影片就直接只顯示它們，一部都沒有才顯示全部
      filter: res.items.some((v) => isRelevant(v) && v.hasMidiLink) ? 'midi' : 'all',
      showOffTopic: false,
    });
  });

const moreKey = (q: string, nextPage: string | null) => `${q}\n${nextPage}`;

const fetchMore = (q: string, { nextPage, page }: Found) =>
  once(moreKey(q, nextPage), async () => {
    const res = await searchVideos(q, { pageToken: nextPage!, page: page + 1 });
    const now = cache.get(q)!;
    const seen = new Set(now.items.map((v) => v.id));
    cache.set(q, {
      ...now,
      items: [...now.items, ...res.items.filter((v) => !seen.has(v.id))],
      nextPage: res.nextPageToken,
      page: page + 1,
      // 站內搜尋只會是第一頁；它的「載入更多」改問 YouTube，之後就是一般結果
      fromCatalog: res.cacheSource === 'catalog',
    });
  });

/**
 * 找曲子（/find）：鋼琴用歌名找 MIDI。空的時候是搜尋框、範例、最近看過與推薦影片；有 ?q= 就是那個歌名的結果。
 *
 * 網址是唯一的依據：送出搜尋、上一頁 / 下一頁、分享的連結都是換 ?q=，再照網址顯示。
 * 搜尋會用到 YouTube API，要先同意條款；同意前不搜尋、不載入推薦影片、縮圖與播放器，也不產生訪客 ID。
 */
export function FindSongsPage({
  config,
  consented,
  focusKey,
}: {
  /** null = 還在載入，還不知道是否已同意 */
  config: SiteConfig | null;
  consented: boolean;
  /** 每按一次導覽列的「找曲子」加一：已經在這一頁時也把游標放回搜尋框 */
  focusKey: number;
}) {
  const t = useMessages(findSongsMessages);
  const shared = useMessages(searchSharedMessages);
  const [query, setQuery] = useState(() => readSearchQuery(location.search));
  const [input, setInput] = useState(query);
  // 第一次畫就用搜過的結果：上一頁回來時頁面馬上有原本的高度，瀏覽器才捲得回原本的位置
  const [found, setFound] = useState<Found | null>(() => cache.get(query) ?? null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [sort, setSort] = useState<SortKey>(lastSort);
  const [selected, setSelected] = useState<VideoResult | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  /** 畫面上現在的歌名：晚回來的請求不是這一首就不顯示 */
  const queryRef = useRef(query);
  const configLoaded = config !== null;

  /** 換一個歌名（空字串 = 回到還沒搜尋的樣子） */
  const show = useCallback((q: string) => {
    queryRef.current = q;
    setQuery(q);
    setInput(q);
    setFound(cache.get(q) ?? null);
    setError(null);
    setLoading(false);
    setSelected(null);
  }, []);

  /** 等一個請求，回來時還是同一首歌才更新畫面 */
  const follow = useCallback((q: string, request: Promise<void>) => {
    const current = () => queryRef.current === q;
    setLoading(true);
    setError(null);
    request
      .then(
        () => current() && setFound(cache.get(q) ?? null),
        (e) => current() && setError(e),
      )
      .finally(() => current() && setLoading(false));
  }, []);

  useEffect(() => {
    if (!configLoaded || !consented || !query) return;
    const hit = cache.get(query);
    // 有結果就不搜尋；離開時還在「載入更多」的話接著等那一個請求
    const request = hit ? inflight.get(moreKey(query, hit.nextPage)) : fetchFirst(query);
    if (request) follow(query, request);
  }, [configLoaded, consented, query, follow]);

  /** 改目前這個歌名的篩選等狀態，離開再回來還在 */
  function patch(part: Partial<Found>) {
    const now = cache.get(query);
    if (!now) return;
    const next = { ...now, ...part };
    cache.set(query, next);
    setFound(next);
  }

  // 影片面板（桌面：置中視窗；手機：全螢幕），返回鍵 / ESC 可關閉
  const isMobile = useMediaQuery(MOBILE_QUERY);
  const [sheetOpen, setSheetOpen] = useState(false);
  const closeSheet = useCallback(() => {
    if (history.state?.sheet) history.back();
    else setSheetOpen(false);
  }, []);
  useEffect(() => {
    if (!sheetOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeSheet();
    addEventListener('keydown', onKey);
    // 面板開啟時鎖住背景捲動
    document.body.style.overflow = 'hidden';
    return () => {
      removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [sheetOpen, closeSheet]);

  // 網址換了（送出搜尋、上一頁 / 下一頁）：關掉面板，歌名不同才換內容（關掉影片面板時歌名一樣，什麼都不動）
  useEffect(() => {
    const onPop = () => {
      setSheetOpen(false);
      if (location.pathname !== '/find') return;
      const q = readSearchQuery(location.search);
      if (q !== queryRef.current) show(q);
    };
    addEventListener('popstate', onPop);
    return () => removeEventListener('popstate', onPop);
  }, [show]);

  usePageTitle(t.pageTitle(query, config?.siteName ?? 'Arpeglow'));

  // 來找曲子：游標放進搜尋框。打開的是搜尋結果就不放；手機不放，不會一進來就跳出鍵盤
  const firstFocusKey = useRef(focusKey);
  useEffect(() => {
    const again = focusKey !== firstFocusKey.current;
    if (again) scrollTo(0, 0);
    else if (readSearchQuery(location.search)) return;
    if (!matchMedia('(pointer: coarse)').matches) inputRef.current?.focus({ preventScroll: true });
  }, [focusKey]);

  function search(raw: string) {
    const q = normalizeQuery(raw);
    if (!q) return;
    // 手機：送出後收起鍵盤
    if (isMobile) inputRef.current?.blur();
    if (q === query) {
      // 同一個歌名再按一次：已經有結果就不再搜尋；上次失敗才重試
      setInput(q);
      scrollTo(0, 0);
      if (error && !found) follow(q, fetchFirst(q));
      return;
    }
    if (consented) navigate(pianoSearchUrl(q));
    else {
      // 還沒同意：先不多一筆上一頁紀錄，同意之後才算一次搜尋
      history.replaceState({ ask: true }, '', pianoSearchUrl(q));
      show(q);
    }
  }

  const asking = configLoaded && !consented && !!query;

  function agree() {
    if (!config) return;
    if (history.state?.ask) {
      history.replaceState(null, '', pianoSearchUrl(''));
      history.pushState(null, '', pianoSearchUrl(query));
    }
    scrollTo(0, 0);
    giveConsent(config.consentVersion);
  }

  /** 不同意：回到還沒搜尋的樣子，打好的字留著 */
  function cancel() {
    history.replaceState(null, '', pianoSearchUrl(''));
    show('');
    setInput(query);
  }

  function select(v: VideoResult) {
    setSelected(v);
    if (!sheetOpen) {
      history.pushState({ sheet: true }, '');
      setSheetOpen(true);
    }
    // YouTube 政策：「為兒童打造」的影片必須關閉追蹤（也不記進「最近看過」）
    if (!v.madeForKids) {
      track({ type: 'video_select', videoId: v.id });
      recordOpen('video', v.id, decodeHtml(v.title));
    }
  }

  // 「載入更多」後整份清單重新排序，順序才會正確；跟歌名對不上的影片另外收起來
  const items = useMemo(() => found?.items ?? [], [found]);
  const filter = found?.filter ?? 'all';
  const activeFilter = FILTERS.find((f) => f.key === filter)!;
  const relevantItems = useMemo(() => items.filter(isRelevant), [items]);
  const offTopic = useMemo(() => items.filter((v) => !isRelevant(v)), [items]);
  const visible = useMemo(() => sortVideos(relevantItems.filter(activeFilter.test), sort), [relevantItems, activeFilter, sort]);
  const visibleOffTopic = useMemo(() => sortVideos(offTopic.filter(activeFilter.test), sort), [offTopic, activeFilter, sort]);
  const counts = useMemo(
    () => Object.fromEntries(FILTERS.map((f) => [f.key, relevantItems.filter(f.test).length])) as Record<Filter, number>,
    [relevantItems],
  );
  /** 結果全部都對不上歌名：直接列出來，但標示可能不相關 */
  const onlyOffTopic = relevantItems.length === 0 && offTopic.length > 0;
  /** 第一頁還沒回來（包括還不知道是否已同意的時候） */
  const waiting = !found && !error;
  const showOffTopic = found?.showOffTopic ?? false;

  const renderList = (list: VideoResult[]) => (
    <ul className="list">
      {list.map((v) => (
        <li key={v.id}>
          <VideoCard video={v} selected={selected?.id === v.id} onSelect={select} />
        </li>
      ))}
    </ul>
  );

  const box = (
    <SearchBox
      size="lg"
      value={input}
      onChange={setInput}
      onSubmit={search}
      loading={loading && !found}
      inputRef={inputRef}
    />
  );

  return (
    <div className="find-songs" data-testid="find-songs">
      {!query || asking ? (
        <>
          <header className="find-head">
            <h1>{t.title}</h1>
            <p>{t.lead}</p>
            {box}
            <div className="chips">
              <span className="chips-label">{shared.tryThese}</span>
              {EXAMPLE_QUERIES.map((q) => (
                <button key={q} type="button" className="chip" onClick={() => search(q)}>
                  {q}
                </button>
              ))}
            </div>
          </header>
          <RecentlyViewed onVideo={search} />
          {/* 同意前不載入任何 API 內容（推薦影片、縮圖、播放器），也不在裝置上產生 ID */}
          {consented && (
            <section className="results">
              <DashboardView selectedId={null} onSelect={select} />
            </section>
          )}
        </>
      ) : (
        <>
          <div className="find-again">{box}</div>
          {!!error && (
            <div className="error" role="alert">
              <Icon name="warn" /> {searchErrorText(error)}
            </div>
          )}
          <section className="results" aria-busy={loading}>
            <div className="results-head">
              <div>
                <h1>{t.resultsTitle(query)}</h1>
                <div className="results-meta">
                  {waiting ? (
                    shared.searching
                  ) : found ? (
                    rich(t.resultsMeta((text) => <b>{text}</b>, relevantItems.length, counts.midi, offTopic.length, found.fromCatalog))
                  ) : null}
                </div>
              </div>
              <label className="sort">
                {t.sort}
                <select
                  value={sort}
                  onChange={(e) => {
                    lastSort = e.target.value as SortKey;
                    setSort(lastSort);
                  }}
                >
                  {SORT_KEYS.map((key) => (
                    <option key={key} value={key}>
                      {t.sorts[key]}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* 換樂器再找：按了才用吉他／烏克麗麗搜同一個歌名（到找譜頁，不切換網站的樂器模式）。
                網站不是鋼琴模式時，上方的模式提示已經有「切換到鋼琴」，這裡不再放一次 */}
            <SearchSwitchRow current="piano" onPick={(id) => navigate(searchUrl(id, query))} />

            <div className="seg" role="tablist" aria-label={t.filter}>
              {FILTERS.map((f) => (
                <button
                  key={f.key}
                  role="tab"
                  aria-selected={filter === f.key}
                  className={filter === f.key ? 'active' : ''}
                  onClick={() => patch({ filter: f.key })}
                >
                  {t.filters[f.key]}
                  <span className="count">{counts[f.key]}</span>
                </button>
              ))}
            </div>

            {waiting ? (
              <ul className="list" aria-busy="true">
                {Array.from({ length: 6 }, (_, i) => (
                  <li key={i}>
                    <VideoCardSkeleton />
                  </li>
                ))}
              </ul>
            ) : !found ? null : onlyOffTopic ? (
              <>
                <div className="empty-state compact">
                  <strong>{shared.offTopicTitle(query)}</strong>
                  {shared.offTopicText}
                </div>
                {visibleOffTopic.length > 0 ? (
                  renderList(visibleOffTopic)
                ) : (
                  <div className="empty-state compact">
                    <button className="btn" onClick={() => patch({ filter: 'all' })}>
                      {shared.showAll(offTopic.length)}
                    </button>
                  </div>
                )}
              </>
            ) : items.length === 0 ? (
              <SearchEmpty icon={<Icon name="score" size={36} />}>
                <TranscribeFallback />
              </SearchEmpty>
            ) : visible.length === 0 ? (
              <div className="empty-state">
                <div className="big">
                  <Icon name="score" size={36} />
                </div>
                <strong>{t.noneMatch(t.filters[filter])}</strong>
                {t.noneMatchText}
                <div>
                  <button className="btn" onClick={() => patch({ filter: 'all' })}>
                    {shared.showAll(relevantItems.length)}
                  </button>
                </div>
              </div>
            ) : (
              <>
                {filter === 'all' && counts.midi === 0 && !loading && (
                  <div className="no-midi-note">
                    <p>{t.noMidi}</p>
                    <TranscribeFallback />
                  </div>
                )}
                {renderList(visible)}
              </>
            )}

            {!onlyOffTopic && visibleOffTopic.length > 0 && (
              <div className="off-topic">
                <button className="btn" aria-expanded={showOffTopic} onClick={() => patch({ showOffTopic: !showOffTopic })}>
                  {shared.offTopicToggle(showOffTopic, visibleOffTopic.length, query)}
                </button>
                {showOffTopic && renderList(visibleOffTopic)}
              </div>
            )}

            {found?.nextPage && items.length > 0 && (
              <div className="more">
                <button className="btn" disabled={loading} onClick={() => follow(query, fetchMore(query, found))}>
                  {loading ? shared.loading : found.fromCatalog ? t.moreFromYouTube : shared.loadMore}
                </button>
              </div>
            )}
            {found && !found.nextPage && items.length > 0 && <p className="end-note">{shared.allLoaded}</p>}
          </section>
        </>
      )}

      {sheetOpen && selected && (
        <div className="sheet-backdrop" onClick={closeSheet}>
          <div className="sheet" role="dialog" aria-modal="true" aria-label={shared.videoDetails} onClick={(e) => e.stopPropagation()}>
            <div className="sheet-bar">
              {isMobile && (
                <button className="sheet-back" onClick={closeSheet} aria-label={shared.backLabel}>
                  {shared.back}
                </button>
              )}
              <span className="sheet-title">{decodeHtml(selected.title)}</span>
              {!isMobile && (
                <button className="sheet-back" onClick={closeSheet} aria-label={shared.close}>
                  <Icon name="close" size={16} /> {shared.close}
                </button>
              )}
            </div>
            <div className="sheet-body">
              <Suspense fallback={<div className="empty">{shared.loading}</div>}>
                <Detail video={selected} />
              </Suspense>
            </div>
          </div>
        </div>
      )}

      {/* 歌名在網址上：去看條款再按上一頁回來，還是問同一首 */}
      {asking && (
        <div className="modal-backdrop" onClick={cancel}>
          <div className="modal" role="dialog" aria-modal="true" aria-label={shared.consentLabel} onClick={(e) => e.stopPropagation()}>
            <SearchConsentBody query={query} lead={shared.consentSongs(config.siteName)} />
            <div className="actions">
              <button onClick={cancel}>{shared.cancel}</button>
              <button className="primary" onClick={agree}>
                {shared.agree}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
