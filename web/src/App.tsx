import {
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type LazyExoticComponent,
  type ReactNode,
} from 'react';
import { ApiError, CONSENT_EVENT, getConfig, giveConsent, hasConsent, searchVideos, track, trackPageView } from './api';
import { isLicenseClear, isRelevant, SORT_OPTIONS, sortVideos, type SortKey } from './sort';
import type { SiteConfig, VideoResult } from './types';
import { VideoCard, VideoCardSkeleton } from './components/VideoCard';
import { DashboardView } from './components/DashboardView';
import { Hero } from './components/Home';
import { SearchBox } from './components/SearchBox';
import { GitHubIcon, REPO_URL } from './components/GitHubIcon';
import { BrandMark } from './components/BrandMark';
import { Link, navigate, usePath } from './router';
import { MOBILE_QUERY, useMediaQuery } from './useMediaQuery';
import { decodeHtml } from './format';
import { toggleTheme, useTheme } from './theme';
import { setInstrument, useInstrument } from './instrumentMode';
import { getProfile, type ProfileId } from '@arpeglow/midi-core/instrumentProfiles';
import { Icon } from './components/Icon';
import { InstrumentSwitch } from './components/InstrumentSwitch';
import { InstrumentPicker } from './components/InstrumentPicker';
import { ModeGate } from './components/ModeGate';
import { SearchConsentBody, SearchEmpty, SearchSwitchRow, TranscribeFallback } from './components/SearchShared';
import { pianoSearchUrl, readSearchQuery, searchNavLabel, searchUrl } from './searchEntry';
import { AccountMenu } from './account/AccountMenu';
import { recordOpen } from './history/record';

/** lazy() 再加上 preload()：滑鼠移到連結上就先開始下載，點下去時多半已經載好 */
type PreloadPage<T extends ComponentType<any>> = LazyExoticComponent<T> & { preload: () => void };
function lazyPage<T extends ComponentType<any>>(load: () => Promise<{ default: T }>): PreloadPage<T> {
  const Page = lazy(load) as PreloadPage<T>;
  Page.preload = () => void load().catch(() => {});
  return Page;
}

// 首頁（鋼琴模式）第一畫面用不到的頁面都另外打包，進到該頁才下載，首頁的入口 JS 才小。
// 轉譜頁會載入 TensorFlow.js（體積大），只有進到該頁才下載
const TranscribePage = lazyPage(() => import('./transcribe/TranscribePage'));
const MidiPreviewPage = lazyPage(() => import('./transcribe/MidiPreviewPage'));
const PracticeLogPage = lazyPage(() => import('./components/PracticeLogPage').then((m) => ({ default: m.PracticeLogPage })));
const IntroPage = lazyPage(() => import('./components/Intro').then((m) => ({ default: m.IntroPage })));
// 關於、條款、隱私權在同一個檔案，三頁共用一個 chunk
const AboutPage = lazyPage(() => import('./components/Legal').then((m) => ({ default: m.AboutPage })));
const TermsPage = lazyPage(() => import('./components/Legal').then((m) => ({ default: m.TermsPage })));
const PrivacyPage = lazyPage(() => import('./components/Legal').then((m) => ({ default: m.PrivacyPage })));
// 影片詳細資訊：點了影片才需要
const Detail = lazyPage(() => import('./components/Detail').then((m) => ({ default: m.Detail })));
// 和弦模式（吉他 / 烏克麗麗）的頁面：鋼琴模式的使用者不會下載
const ChordHome = lazyPage(() => import('./components/ChordHome').then((m) => ({ default: m.ChordHome })));
const ChordHubPage = lazyPage(() => import('./chords/ChordHubPage').then((m) => ({ default: m.ChordHubPage })));
const ChordEditorPage = lazyPage(() => import('./chords/ChordEditorPage').then((m) => ({ default: m.ChordEditorPage })));
const FindSheetsPage = lazyPage(() => import('./chords/FindSheetsPage').then((m) => ({ default: m.FindSheetsPage })));
const ChordPlayPage = lazyPage(() => import('./chords/ChordPlayPage'));
const TunerPage = lazyPage(() => import('./tuner/TunerPage'));
const TabPracticePage = lazyPage(() => import('./tab/TabPracticePage'));
// 帳號頁（選用登入）：只有登入的人會打開
const AccountPage = lazyPage(() => import('./account/AccountPage'));
// 首頁的「最近看過」：讀 IndexedDB，另外打包
const RecentlyViewed = lazy(() => import('./history/RecentlyViewed'));

/** 頂端選單的連結：滑鼠移上去或用鍵盤移到時先下載該頁 */
const preloadOn = (page: { preload: () => void }) => ({ onPointerEnter: page.preload, onFocus: page.preload });

/** 等待另外打包的頁面下載時顯示的文字（與既有的「載入轉譜工具…」一致） */
function Loading({ label, children }: { label: string; children: ReactNode }) {
  return <Suspense fallback={<div className="empty">{label}</div>}>{children}</Suspense>;
}

/** 只屬於鋼琴（MIDI）模式的頁面；換到別的練習模式時離開這些頁面（/transcribe、/practice 兩個模式都能用，不在這裡） */
const NOTES_ONLY_PATHS = ['/midi'];
/** 只屬於和弦模式的頁面（含底下的子頁面，例如 /chords/edit） */
const CHORDS_ONLY_PATHS = ['/chords', '/tuner', '/tab'];
// /practice（練習紀錄）兩種模式都有：各自只看目前樂器的紀錄，所以不在上面兩個清單裡

const underAny = (path: string, roots: readonly string[]) => roots.some((r) => path === r || path.startsWith(`${r}/`));

type Filter = 'all' | 'midi' | 'links' | 'license';

const FILTERS: { key: Filter; label: string; test: (v: VideoResult) => boolean }[] = [
  { key: 'all', label: '全部', test: () => true },
  { key: 'midi', label: '有 MIDI 連結', test: (v) => v.hasMidiLink },
  { key: 'links', label: '有任何下載連結', test: (v) => v.hasMidiLink || v.hasDownloadLink },
  { key: 'license', label: '授權明確', test: isLicenseClear },
];

/** 設定載入失敗時的預設值：營運者資訊一律顯示「未設定」 */
const FALLBACK_CONFIG: SiteConfig = {
  siteName: 'Arpeglow',
  operatorName: null,
  contactEmail: null,
  contactGithub: null,
  governingLaw: null,
  legalEffectiveDate: null,
  consentVersion: '1',
  eventsRetentionDays: 400,
  searchCacheHours: 24,
  takedownResponseDays: 3,
};

function formatWait(sec?: number) {
  if (!sec) return '';
  if (sec < 90) return `（約 ${sec} 秒後）`;
  if (sec < 5400) return `（約 ${Math.ceil(sec / 60)} 分鐘後）`;
  return `（約 ${Math.ceil(sec / 3600)} 小時後）`;
}

function ThemeToggle() {
  const theme = useTheme();
  const next = theme === 'dark' ? '淺色' : '深色';
  return (
    <button type="button" className="icon-btn" onClick={toggleTheme} aria-label={`切換為${next}主題`} title={`切換為${next}主題`}>
      <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
    </button>
  );
}

function PublicApp() {
  const path = usePath();
  const { profile, chosen } = useInstrument();
  const chordMode = profile.mode === 'chords';
  const [config, setConfig] = useState<SiteConfig | null>(null);
  /** 有開放登入（頁尾的說法跟著變） */
  const signinOffered = (config?.account?.providers?.length ?? 0) > 0;
  const [consented, setConsented] = useState(false);
  /** 尚未同意就按了搜尋：先記住關鍵字，同意後自動搜尋 */
  const [pendingQuery, setPendingQuery] = useState<string | null>(null);

  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<VideoResult[]>([]);
  const [nextPage, setNextPage] = useState<string | null>(null);
  /** 目前的結果來自本站已收錄的影片（站內搜尋），「載入更多」會改問 YouTube */
  const [fromCatalog, setFromCatalog] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<VideoResult | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  /** 「可能不相關」的影片預設收起來 */
  const [showOffTopic, setShowOffTopic] = useState(false);
  const [sort, setSort] = useState<SortKey>('recommended');
  const [page, setPage] = useState(1);
  const abortRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  /** 目前結果的歌名（網址的 ?q= 變了才重新搜尋；關掉影片面板、上一頁回到同一個歌名不會再搜一次） */
  const queryRef = useRef('');
  /** 按了導覽列的「找曲子」：回到首頁後把游標放進搜尋框 */
  const [focusSearch, setFocusSearch] = useState(0);

  // 點影片才開啟面板（桌面：置中視窗；手機：全螢幕），返回鍵 / ESC 可關閉
  const isMobile = useMediaQuery(MOBILE_QUERY);
  const [sheetOpen, setSheetOpen] = useState(false);
  const sheetOpenRef = useRef(false);
  sheetOpenRef.current = sheetOpen;

  function openSheet() {
    if (sheetOpenRef.current) return;
    history.pushState({ sheet: true }, '');
    setSheetOpen(true);
  }
  function closeSheet() {
    if (!sheetOpenRef.current) return;
    if (history.state?.sheet) history.back();
    else setSheetOpen(false);
  }
  useEffect(() => {
    const onPop = () => setSheetOpen(false);
    addEventListener('popstate', onPop);
    return () => removeEventListener('popstate', onPop);
  }, []);
  // 換頁時關閉面板
  useEffect(() => setSheetOpen(false), [path]);
  useEffect(() => {
    if (!sheetOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeSheet();
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheetOpen]);
  // 面板開啟時鎖住背景捲動
  useEffect(() => {
    document.body.style.overflow = sheetOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [sheetOpen]);

  useEffect(() => {
    getConfig()
      .catch(() => FALLBACK_CONFIG)
      .then((c) => {
        setConfig(c);
        setConsented(hasConsent(c.consentVersion));
      });
  }, []);

  // 在跟彈練習或練習紀錄頁同意的，也要更新這裡
  useEffect(() => {
    const on = () => config && setConsented(hasConsent(config.consentVersion));
    addEventListener(CONSENT_EVENT, on);
    return () => removeEventListener(CONSENT_EVENT, on);
  }, [config]);

  // 同意之後才開始記錄使用紀錄
  useEffect(() => {
    if (consented) trackPageView();
  }, [consented]);

  useEffect(() => {
    if (chordMode) document.title = `${(config ?? FALLBACK_CONFIG).siteName} — ${profile.label}和弦、跟著刷`;
    else document.title = config ? `${config.siteName} — 練琴、找 MIDI、轉譜` : document.title;
  }, [config, chordMode, profile.label]);

  function select(v: VideoResult) {
    setSelected(v);
    openSheet();
    // YouTube 政策：「為兒童打造」的影片必須關閉追蹤（也不記進「最近看過」）
    if (!v.madeForKids) {
      track({ type: 'video_select', videoId: v.id });
      recordOpen('video', v.id, decodeHtml(v.title));
    }
  }

  async function run(q: string, pageToken?: string) {
    const nextPageNo = pageToken ? page + 1 : 1;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLoading(true);
    setError(null);
    try {
      const res = await searchVideos(q, { pageToken, page: nextPageNo, signal: ctrl.signal });
      setPage(nextPageNo);
      // 新搜尋：有附 MIDI 的相關影片就直接只顯示它們，一部都沒有才顯示全部
      if (!pageToken) {
        setFilter(res.items.some((v) => isRelevant(v) && v.hasMidiLink) ? 'midi' : 'all');
        setShowOffTopic(false);
      }
      setItems((prev) => {
        if (!pageToken) return res.items;
        const seen = new Set(prev.map((v) => v.id));
        return [...prev, ...res.items.filter((v) => !seen.has(v.id))];
      });
      setNextPage(res.nextPageToken);
      // 站內搜尋只會是第一頁；它的「載入更多」改問 YouTube，之後就是一般結果
      setFromCatalog(res.cacheSource === 'catalog');
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
      setError(
        e instanceof ApiError ? `${e.message}${formatWait(e.retryAfterSec)}` : '無法連線到伺服器，請稍後再試',
      );
      if (!pageToken) setItems([]);
    } finally {
      if (abortRef.current === ctrl) setLoading(false);
    }
  }

  /** 開始一次新的搜尋；還沒同意就先跳出同意視窗。網址換成 /?q=歌名（可以分享、上一頁回得來） */
  function search(q: string) {
    setInput(q);
    if (!consented) {
      navigate('/');
      setPendingQuery(q);
      return;
    }
    // 手機：送出後收起鍵盤
    if (isMobile) inputRef.current?.blur();
    // 先記下歌名：navigate 會觸發 popstate，網址同步那邊才不會再搜一次
    queryRef.current = q;
    if (location.pathname !== '/' || readSearchQuery(location.search) !== q) navigate(pianoSearchUrl(q));
    scrollTo(0, 0);
    setQuery(q);
    setSelected(null);
    setFilter('all');
    setItems([]);
    setNextPage(null);
    run(q);
  }

  function agree() {
    if (!config) return;
    giveConsent(config.consentVersion);
    setConsented(true);
    const q = pendingQuery;
    setPendingQuery(null);
    if (q) {
      // consented 是非同步更新，這裡直接開始搜尋
      queryRef.current = q;
      navigate(pianoSearchUrl(q));
      setQuery(q);
      setSelected(null);
      setFilter('all');
      run(q);
    }
  }

  /** 清掉搜尋結果（不換網址） */
  function clearResults() {
    abortRef.current?.abort();
    queryRef.current = '';
    setQuery('');
    setInput('');
    setItems([]);
    setNextPage(null);
    setError(null);
    setSelected(null);
    setLoading(false);
  }

  function goHome() {
    clearResults();
    navigate('/');
  }

  // 網址的 ?q=（鋼琴找曲子）：直接打開 /?q=歌名、上一頁 / 下一頁、從找譜頁「換樂器再找」換到鋼琴。
  // 設定載入後才處理（要先知道是否已同意）；歌名跟目前的結果一樣就不動（例如關掉影片面板）
  const searchRef = useRef(search);
  searchRef.current = search;
  const clearRef = useRef(clearResults);
  clearRef.current = clearResults;
  const configLoaded = config !== null;
  useEffect(() => {
    if (!configLoaded) return;
    const sync = () => {
      if (location.pathname !== '/') return;
      const q = readSearchQuery(location.search);
      if (q === queryRef.current) return;
      if (q) searchRef.current(q);
      else clearRef.current();
    };
    sync();
    addEventListener('popstate', sync);
    return () => removeEventListener('popstate', sync);
  }, [configLoaded]);

  // 導覽列的「找曲子」：回到首頁，游標放進搜尋框
  useEffect(() => {
    if (!focusSearch) return;
    const box = inputRef.current;
    if (!box) return;
    box.closest('.get-song')?.scrollIntoView({ block: 'center' });
    box.focus({ preventScroll: true });
  }, [focusSearch]);

  /** 換樂器：練習模式變了，而且正在看只屬於舊模式的頁面（或搜尋結果），就回首頁看新模式的首頁 */
  function chooseInstrument(id: ProfileId) {
    const next = getProfile(id);
    const modeChanged = next.mode !== profile.mode;
    setInstrument(id);
    if (!modeChanged) return;
    const oldPaths = profile.mode === 'chords' ? CHORDS_ONLY_PATHS : NOTES_ONLY_PATHS;
    if (path === '/' || underAny(path, oldPaths)) goHome();
  }

  // 「載入更多」後整份清單重新排序，順序才會正確；跟歌名對不上的影片另外收起來
  const activeTest = FILTERS.find((f) => f.key === filter)!.test;
  const relevantItems = useMemo(() => items.filter(isRelevant), [items]);
  const offTopic = useMemo(() => items.filter((v) => !isRelevant(v)), [items]);
  const visible = useMemo(() => sortVideos(relevantItems.filter(activeTest), sort), [relevantItems, activeTest, sort]);
  const visibleOffTopic = useMemo(() => sortVideos(offTopic.filter(activeTest), sort), [offTopic, activeTest, sort]);
  const counts = useMemo(
    () => Object.fromEntries(FILTERS.map((f) => [f.key, relevantItems.filter(f.test).length])) as Record<Filter, number>,
    [relevantItems],
  );
  /** 結果全部都對不上歌名：直接列出來，但標示可能不相關 */
  const onlyOffTopic = relevantItems.length === 0 && offTopic.length > 0;
  const renderList = (list: VideoResult[]) => (
    <ul className="list">
      {list.map((v) => (
        <li key={v.id}>
          <VideoCard video={v} selected={selected?.id === v.id} onSelect={select} />
        </li>
      ))}
    </ul>
  );

  const cfg = config ?? FALLBACK_CONFIG;
  const legal =
    path === '/about' ? (
      <Loading label="載入中…">
        <AboutPage config={cfg} />
      </Loading>
    ) : path === '/intro' ? (
      <Loading label="載入介紹…">
        <IntroPage config={cfg} />
      </Loading>
    ) : path === '/terms' ? (
      <Loading label="載入服務條款…">
        <TermsPage config={cfg} />
      </Loading>
    ) : path === '/privacy' ? (
      <Loading label="載入隱私權政策…">
        <PrivacyPage config={cfg} />
      </Loading>
    ) : null;
  // 轉譜頁和練習頁不使用 YouTube API、也不記錄使用紀錄，不需要先同意。
  // /transcribe?yt=<id> 會嵌入 YouTube 播放器（和影片詳細一樣的嵌入），但仍然不呼叫 YouTube Data API
  const standalone =
    legal ??
    (path === '/transcribe' ? (
      <Loading label="載入轉譜工具…">
        <TranscribePage />
      </Loading>
    ) : path === '/midi' ? (
      <Loading label="載入練習…">
        <MidiPreviewPage />
      </Loading>
    ) : path === '/practice' ? (
      <Loading label="載入練習紀錄…">
        <PracticeLogPage />
      </Loading>
    ) : path === '/chords/play' ? (
      <Loading label="載入和弦跟彈…">
        <ChordPlayPage />
      </Loading>
    ) : path === '/chords' ? (
      <Loading label="載入練習…">
        <ChordHubPage profile={profile} />
      </Loading>
    ) : path === '/chords/edit' ? (
      <Loading label="載入和弦譜編輯…">
        <ChordEditorPage profile={profile} />
      </Loading>
    ) : path === '/chords/find' ? (
      <Loading label="載入找譜…">
        <FindSheetsPage profile={profile} />
      </Loading>
    ) : path === '/tab' ? (
      <Loading label="載入 TAB 指彈…">
        <TabPracticePage />
      </Loading>
    ) : path === '/tuner' ? (
      <Loading label="載入調音器…">
        <TunerPage />
      </Loading>
    ) : path === '/account' ? (
      <Loading label="載入帳號…">
        <AccountPage />
      </Loading>
    ) : null);
  // 首頁空閒時是練習的正門，不把「找曲子」標成使用中；有搜尋結果才算在找曲子
  const findingSong = !standalone && !!query;
  const isHome = !standalone && !query;

  const searchBox = (size: 'md' | 'lg') => (
    <SearchBox
      size={size}
      value={input}
      onChange={setInput}
      onSubmit={search}
      loading={loading && page === 1}
      autoFocus={false}
      inputRef={inputRef}
    />
  );

  return (
    <div className="app" data-mode={profile.mode} data-instrument={profile.id}>
      <header className="topbar">
        <div className="container topbar-inner">
          <a href="/" className="brand" onClick={(e) => (e.preventDefault(), goHome())}>
            <BrandMark className="brand-logo" />
            <span className="brand-name">{cfg.siteName}</span>
          </a>
          {chordMode ? (
            <nav className="nav" aria-label="主要功能">
              {/* 「練習」包含和弦跟彈（/chords/*）與 TAB 指彈（/tab）：TAB 從練習頁進，不另外放導覽列項目 */}
              <Link
                to="/chords"
                className={underAny(path, ['/chords', '/tab']) && path !== '/chords/find' ? 'active' : ''}
                {...preloadOn(ChordHubPage)}
              >
                練習
              </Link>
              <Link to="/chords/find" className={path === '/chords/find' ? 'active' : ''} {...preloadOn(FindSheetsPage)}>
                {searchNavLabel(profile.id === 'ukulele' ? 'ukulele' : 'guitar')}
              </Link>
              <Link to="/tuner" className={path === '/tuner' ? 'active' : ''} {...preloadOn(TunerPage)}>
                調音器
              </Link>
              {/* 練習紀錄（/practice 兩種模式都有，只看這把琴的紀錄）；導覽列寫短一點，手機上才放得下一行 */}
              <Link to="/practice" className={path === '/practice' ? 'active' : ''} {...preloadOn(PracticeLogPage)}>
                紀錄
              </Link>
              <Link to="/intro" className={`nav-about${path === '/intro' ? ' active' : ''}`} {...preloadOn(IntroPage)}>
                介紹
              </Link>
            </nav>
          ) : (
            <nav className="nav" aria-label="主要功能">
              {/* 三種樂器的搜尋都在導覽列第二個位置：鋼琴「找曲子」、吉他與烏克麗麗「找譜」 */}
              <Link to="/midi" className={path === '/midi' ? 'active' : ''} {...preloadOn(MidiPreviewPage)}>
                練習
              </Link>
              <a
                href="/"
                className={findingSong ? 'active' : ''}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                  e.preventDefault();
                  goHome();
                  setFocusSearch((n) => n + 1);
                }}
              >
                {searchNavLabel('piano')}
              </a>
              <Link to="/practice" className={path === '/practice' ? 'active' : ''} {...preloadOn(PracticeLogPage)}>
                練習紀錄
              </Link>
              {/* 手機上收起來：首頁「還沒有曲子？」、找不到 MIDI 的提示與頁尾都有連結 */}
              <Link to="/transcribe" className={`nav-feature${path === '/transcribe' ? ' active' : ''}`} {...preloadOn(TranscribePage)}>
                音檔轉 MIDI
              </Link>
              <Link to="/intro" className={`nav-about${path === '/intro' ? ' active' : ''}`} {...preloadOn(IntroPage)}>
                介紹
              </Link>
            </nav>
          )}
          {/* 和弦模式不顯示找 MIDI 的搜尋框（只有還留著搜尋結果時才顯示） */}
          {!isHome && (!chordMode || findingSong) && <div className={`topbar-search${findingSong ? ' is-results' : ''}`}>{searchBox('md')}</div>}
          <div className="topbar-end">
            <a className="icon-btn gh-link" href={REPO_URL} target="_blank" rel="noreferrer" aria-label="GitHub 原始碼" title="GitHub 原始碼">
              <GitHubIcon size={18} />
            </a>
            <ThemeToggle />
            <AccountMenu />
            <InstrumentSwitch current={profile} onSelect={chooseInstrument} />
          </div>
        </div>
      </header>

      <main className={`container page${isHome || path === '/chords' ? ' page-desk' : ''}`}>
        {error && <div className="error">
            <Icon name="warn" /> {error}
          </div>}
        {/* 直接打開別的練習模式的頁面（分享的連結）：照常顯示，上方提示可以切換樂器 */}
        <ModeGate path={path} notesPaths={NOTES_ONLY_PATHS} chordsPaths={CHORDS_ONLY_PATHS} onSwitch={chooseInstrument} onHome={goHome} />

        {standalone ??
          (isHome && chordMode ? (
            <Loading label="載入中…">
              <ChordHome
                profile={profile}
                recent={<RecentlyViewed chords />}
              />
            </Loading>
          ) : isHome ? (
            <Hero
              compact={consented}
              // 設定載入前還不知道是否已同意：先不顯示說明，避免老使用者看到新手介紹又縮回去
              ready={config !== null}
              search={searchBox('lg')}
              onExample={search}
              onFind={() => setFocusSearch((n) => n + 1)}
              top={!chosen && <InstrumentPicker onSelect={chooseInstrument} />}
            >
              <div className="home-paper">
                <Suspense fallback={null}>
                  <RecentlyViewed onVideo={search} />
                </Suspense>
              </div>
              {/* 同意前不載入任何 API 內容（推薦影片、縮圖、播放器），也不在裝置上產生 ID */}
              {consented && (
                <section className="results home-paper">
                  <DashboardView selectedId={null} onSelect={select} />
                </section>
              )}
            </Hero>
          ) : (
            <section className="results">
              <div className="results-head">
                <div>
                  <h1>「{query}」的搜尋結果</h1>
                  <div className="results-meta">
                    {loading && items.length === 0 ? (
                      '搜尋中…'
                    ) : (
                      <>
                        找到 {relevantItems.length} 部相關影片，其中 <b>{counts.midi} 部附 MIDI 連結</b>
                        {offTopic.length > 0 && `（另有 ${offTopic.length} 部可能不相關）`} · 搜尋結果來自 YouTube
                        {fromCatalog && '（本站近 30 天收錄的影片）'}
                      </>
                    )}
                  </div>
                </div>
                <label className="sort">
                  排序
                  <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
                    {SORT_OPTIONS.map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* 換樂器再找：按了才用吉他／烏克麗麗搜同一個歌名（到找譜頁，不切換網站的樂器模式） */}
              <SearchSwitchRow
                current="piano"
                onPick={(id) => navigate(searchUrl(id, query))}
                mode={chordMode ? { siteLabel: profile.label, onSwitch: () => setInstrument('piano') } : null}
              />

              <div className="seg" role="tablist" aria-label="篩選">
                {FILTERS.map((f) => (
                  <button
                    key={f.key}
                    role="tab"
                    aria-selected={filter === f.key}
                    className={filter === f.key ? 'active' : ''}
                    onClick={() => setFilter(f.key)}
                  >
                    {f.label}
                    <span className="count">{counts[f.key]}</span>
                  </button>
                ))}
              </div>

              {loading && items.length === 0 ? (
                <ul className="list" aria-busy="true">
                  {Array.from({ length: 6 }, (_, i) => (
                    <li key={i}>
                      <VideoCardSkeleton />
                    </li>
                  ))}
                </ul>
              ) : onlyOffTopic ? (
                <>
                  <div className="empty-state compact">
                    <strong>沒有找到標題或說明提到「{query}」的影片</strong>
                    下面是 YouTube 回傳的其他結果，可能和這首歌無關。試試英文歌名、原曲名稱，或加上歌手名字。
                  </div>
                  {visibleOffTopic.length > 0 ? (
                    renderList(visibleOffTopic)
                  ) : (
                    <div className="empty-state compact">
                      <button className="btn" onClick={() => setFilter('all')}>
                        顯示全部 {offTopic.length} 部
                      </button>
                    </div>
                  )}
                </>
              ) : items.length === 0 && !error ? (
                <SearchEmpty icon={<Icon name="score" size={36} />}>
                  <TranscribeFallback />
                </SearchEmpty>
              ) : visible.length === 0 && !error ? (
                <div className="empty-state">
                  <div className="big">
                    <Icon name="score" size={36} />
                  </div>
                  <strong>目前載入的影片沒有符合「{FILTERS.find((f) => f.key === filter)!.label}」的</strong>
                  可以看看全部結果，或載入更多影片再篩選。
                  <div>
                    <button className="btn" onClick={() => setFilter('all')}>
                      顯示全部 {relevantItems.length} 部
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {filter === 'all' && counts.midi === 0 && !loading && (
                    <div className="no-midi-note">
                      <p>
                        目前載入的相關影片都沒有附 MIDI 連結。可以載入更多影片，或打開影片直接錄下它的聲音轉成 MIDI
                        （桌機版 Chrome、Edge 錄分頁聲音，其他瀏覽器改用麥克風錄喇叭播出的聲音）。
                      </p>
                      <TranscribeFallback />
                    </div>
                  )}
                  {renderList(visible)}
                </>
              )}

              {!onlyOffTopic && visibleOffTopic.length > 0 && (
                <div className="off-topic">
                  <button className="btn" aria-expanded={showOffTopic} onClick={() => setShowOffTopic((s) => !s)}>
                    {showOffTopic ? '收起' : '顯示'} {visibleOffTopic.length} 部可能和「{query}」無關的影片
                  </button>
                  {showOffTopic && renderList(visibleOffTopic)}
                </div>
              )}

              {nextPage && items.length > 0 && (
                <div className="more">
                  <button className="btn" disabled={loading} onClick={() => run(query, nextPage)}>
                    {loading ? '載入中…' : fromCatalog ? '到 YouTube 搜尋更多影片' : '載入更多影片'}
                  </button>
                </div>
              )}
              {!nextPage && items.length > 0 && !loading && <p className="end-note">已經是全部的結果了</p>}
            </section>
          ))}
      </main>

      {sheetOpen && selected && (
        <div className="sheet-backdrop" onClick={closeSheet}>
          <div className="sheet" role="dialog" aria-modal="true" aria-label="影片詳細資訊" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-bar">
              {isMobile && (
                <button className="sheet-back" onClick={closeSheet} aria-label="返回清單">
                  ← 返回
                </button>
              )}
              <span className="sheet-title">{decodeHtml(selected.title)}</span>
              {!isMobile && (
                <button className="sheet-back" onClick={closeSheet} aria-label="關閉">
                  <Icon name="close" size={16} /> 關閉
                </button>
              )}
            </div>
            <div className="sheet-body">
              <Loading label="載入中…">
                <Detail video={selected} />
              </Loading>
            </div>
          </div>
        </div>
      )}

      <footer className="footer">
        <div className="container">
          {/* 開放登入時（/api/config 有 provider）才提到登入與同步；關閉時維持原本的說法 */}
          {chordMode ? (
            signinOffered ? (
              <p>和弦圖與練習都在你的瀏覽器裡進行。你的譜只存在這台裝置；登入後才會同步到你的帳號，只有你看得到。</p>
            ) : (
              <p>本站不儲存任何音樂檔案。和弦圖與練習都在你的瀏覽器裡進行。</p>
            )
          ) : (
            <p>
              {signinOffered
                ? '本站為搜尋與導連工具，不託管、不轉載任何 MIDI 或音樂檔案；你的檔案只存在這台裝置，登入後才會同步到你的帳號，只有你看得到。'
                : '本站為搜尋與導連工具，不儲存任何 MIDI 或音樂檔案。'}
              連結來自第三方公開資訊，本站不保證其授權狀態。影片與搜尋結果由 YouTube 提供。
            </p>
          )}
          <nav>
            {chordMode ? (
              <>
                <Link to="/chords">練習</Link>
                <Link to="/tuner">調音器</Link>
              </>
            ) : (
              <>
                <Link to="/midi">練習</Link>
                <Link to="/transcribe">音檔轉 MIDI</Link>
              </>
            )}
            <Link to="/intro">功能介紹</Link>
            <Link to="/about">關於本站</Link>
            <Link to="/intro#open-source">原始碼公開</Link>
            <Link to="/terms">服務條款</Link>
            <Link to="/privacy">隱私權政策</Link>
            <a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">
              YouTube 服務條款
            </a>
            <a href="http://www.google.com/policies/privacy" target="_blank" rel="noreferrer">
              Google 隱私權政策
            </a>
          </nav>
        </div>
      </footer>

      {/* 在條款 / 隱私權頁面時先隱藏，讓使用者讀完回首頁再同意 */}
      {config && !consented && pendingQuery !== null && !standalone && (
        <div className="modal-backdrop" onClick={() => setPendingQuery(null)}>
          <div className="modal" role="dialog" aria-modal="true" aria-label="使用前請先同意" onClick={(e) => e.stopPropagation()}>
            <SearchConsentBody query={pendingQuery} lead={`${config.siteName} 使用 YouTube API 服務搜尋影片。`} />
            <div className="actions">
              <button onClick={() => setPendingQuery(null)}>取消</button>
              <button className="primary" onClick={agree}>
                我同意，開始搜尋
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// 管理後台：另外打包（React.lazy），一般訪客不會下載；不顯示同意視窗、不送使用紀錄
const AdminApp = lazy(() => import('./admin/AdminApp'));

export default function App() {
  const path = usePath();
  if (path === '/admin' || path.startsWith('/admin/')) {
    return (
      <Suspense fallback={null}>
        <AdminApp />
      </Suspense>
    );
  }
  return <PublicApp />;
}
