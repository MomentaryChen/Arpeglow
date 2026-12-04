import { lazy, Suspense, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ApiError, getConfig, giveConsent, hasConsent, searchVideos, track, trackPageView } from './api';
import { isLicenseClear, SORT_OPTIONS, sortVideos, type SortKey } from './sort';
import type { SiteConfig, VideoResult } from './types';
import { VideoCard } from './components/VideoCard';
import { Detail } from './components/Detail';
import { DashboardView } from './components/DashboardView';
import { AboutPage, PrivacyPage, TermsPage } from './components/Legal';
import { Link, navigate, usePath } from './router';
import { MOBILE_QUERY, useMediaQuery } from './useMediaQuery';

// 轉譜頁會載入 TensorFlow.js（體積大），只有進到該頁才下載
const TranscribePage = lazy(() => import('./transcribe/TranscribePage'));
const MidiPreviewPage = lazy(() => import('./transcribe/MidiPreviewPage'));

type Filter = 'all' | 'license' | 'links' | 'midi';

const FILTERS: [Filter, string][] = [
  ['all', '全部'],
  ['license', '授權明確'],
  ['links', '有下載連結'],
  ['midi', '只看 MIDI'],
];

/** 設定載入失敗時的預設值：營運者資訊一律顯示「未設定」 */
const FALLBACK_CONFIG: SiteConfig = {
  siteName: 'YT2MIDI',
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

function PublicApp() {
  const path = usePath();
  const [config, setConfig] = useState<SiteConfig | null>(null);
  const [consented, setConsented] = useState(false);

  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<VideoResult[]>([]);
  const [nextPage, setNextPage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<VideoResult | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<SortKey>('recommended');
  const [page, setPage] = useState(1);
  const abortRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // 搜尋結果 / 首頁滿版顯示；點影片才開啟面板（桌面：置中視窗；手機：全螢幕），返回鍵 / ESC 可關閉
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

  // 同意之後才開始記錄使用紀錄
  useEffect(() => {
    if (consented) trackPageView();
  }, [consented]);

  useEffect(() => {
    document.title = config ? `${config.siteName} — 從 YouTube 找 MIDI` : document.title;
  }, [config]);

  function select(v: VideoResult) {
    setSelected(v);
    openSheet();
    // YouTube 政策：「為兒童打造」的影片必須關閉追蹤
    if (!v.madeForKids) track({ type: 'video_select', videoId: v.id });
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
      setItems((prev) => {
        if (!pageToken) return res.items;
        const seen = new Set(prev.map((v) => v.id));
        return [...prev, ...res.items.filter((v) => !seen.has(v.id))];
      });
      setNextPage(res.nextPageToken);
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
      setError(
        e instanceof ApiError ? `${e.message}${formatWait(e.retryAfterSec)}` : '無法連線到後端，請確認 server 是否啟動',
      );
      if (!pageToken) setItems([]);
    } finally {
      if (abortRef.current === ctrl) setLoading(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const q = input.trim();
    if (!q || !consented) return;
    // 手機：送出後收起鍵盤
    if (isMobile) inputRef.current?.blur();
    navigate('/');
    setQuery(q);
    setSelected(null);
    run(q);
  }

  function goHome() {
    abortRef.current?.abort();
    setQuery('');
    setInput('');
    setItems([]);
    setNextPage(null);
    setError(null);
    setSelected(null);
    navigate('/');
  }

  // 「載入更多」後整份清單重新排序，順序才會正確
  const visible = useMemo(
    () =>
      sortVideos(
        items.filter((v) =>
          filter === 'midi'
            ? v.hasMidiLink
            : filter === 'links'
              ? v.hasMidiLink || v.hasDownloadLink
              : filter === 'license'
                ? isLicenseClear(v)
                : true,
        ),
        sort,
      ),
    [items, filter, sort],
  );
  const midiCount = items.filter((v) => v.hasMidiLink).length;
  const cfg = config ?? FALLBACK_CONFIG;
  const legal =
    path === '/about' ? <AboutPage config={cfg} /> : path === '/terms' ? <TermsPage config={cfg} /> : path === '/privacy' ? <PrivacyPage config={cfg} /> : null;
  // 轉譜頁和 MIDI 試聽不使用 YouTube API、也不記錄使用紀錄，不需要先同意
  const standalone =
    legal ??
    (path === '/transcribe' ? (
      <Suspense fallback={<div className="empty">載入轉譜工具…</div>}>
        <TranscribePage />
      </Suspense>
    ) : path === '/midi' ? (
      <Suspense fallback={<div className="empty">載入 MIDI 試聽…</div>}>
        <MidiPreviewPage />
      </Suspense>
    ) : null);

  return (
    <div className="app">
      <header className="header">
        <h1>
          <a href="/" onClick={(e) => (e.preventDefault(), goHome())}>
            🎹 {cfg.siteName}
          </a>{' '}
          <span className="tagline">從 YouTube 找創作者分享的 MIDI</span>
          <Link to="/transcribe" className="nav-transcribe">
            🎙 音檔轉 MIDI
          </Link>
          <Link to="/midi" className="nav-transcribe">
            🎹 MIDI 試聽
          </Link>
          <Link to="/about" className="header-about">
            關於 · 聯絡
          </Link>
        </h1>
        <form className="search" onSubmit={onSubmit}>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="輸入歌名，例如：Canon in D、River Flows in You"
            maxLength={100}
            enterKeyHint="search"
            // 手機上自動聚焦會一進站就跳出鍵盤，只在桌面版自動聚焦
            autoFocus={!matchMedia('(pointer: coarse)').matches}
            ref={inputRef}
          />
          <button type="submit" disabled={loading || !input.trim() || !consented}>
            {loading && page === 1 ? '搜尋中…' : '搜尋'}
          </button>
        </form>
      </header>

      {error && <div className="error">⚠️ {error}</div>}

      {/* 同意前不載入任何內容（Dashboard、播放器），也不在裝置上產生 ID */}
      {standalone ?? (!consented ? null : (
        <main className="layout">
          <section className="results">
            {!query ? (
              <DashboardView selectedId={null} onSelect={select} />
            ) : (
              <>
                <div className="toolbar">
                  <span>
                    「{query}」共 {items.length} 部，{midiCount} 部附 MIDI 連結 · 搜尋結果來自 YouTube
                  </span>
                  <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} aria-label="排序">
                    {SORT_OPTIONS.map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="filters">
                  {FILTERS.map(([key, label]) => (
                    <button key={key} className={filter === key ? 'active' : ''} onClick={() => setFilter(key)}>
                      {label}
                    </button>
                  ))}
                </div>

                {loading && items.length === 0 && <div className="empty">搜尋中…</div>}
                {!loading && visible.length === 0 && <div className="empty">沒有符合條件的影片</div>}

                <ul className="list">
                  {visible.map((v) => (
                    <li key={v.id}>
                      <VideoCard video={v} selected={selected?.id === v.id} onSelect={select} />
                    </li>
                  ))}
                </ul>

                {nextPage && (
                  <button className="more" disabled={loading} onClick={() => run(query, nextPage)}>
                    {loading ? '載入中…' : '載入更多（每次 30 部）'}
                  </button>
                )}
              </>
            )}
          </section>

        </main>
      ))}

      {sheetOpen && selected && (
        <div className="sheet-backdrop" onClick={closeSheet}>
          <div className="sheet" role="dialog" aria-modal="true" aria-label="影片詳細資訊" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-bar">
              <button className="sheet-back" onClick={closeSheet} aria-label="返回清單">
                {isMobile ? '← 返回' : '✕ 關閉'}
              </button>
            </div>
            <div className="sheet-body">
              <Detail video={selected} />
            </div>
          </div>
        </div>
      )}

      <footer className="footer">
        <p>
          本站為搜尋與導連工具，不儲存任何 MIDI 或音樂檔案。連結來自第三方公開資訊，本站不保證其授權狀態。影片與搜尋結果由
          YouTube 提供。
        </p>
        <nav>
          <Link to="/transcribe">音檔轉 MIDI</Link>
          <Link to="/midi">MIDI 試聽</Link>
          <Link to="/about">關於本站</Link>
          <Link to="/terms">服務條款</Link>
          <Link to="/privacy">隱私權政策</Link>
          <a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">
            YouTube 服務條款
          </a>
          <a href="http://www.google.com/policies/privacy" target="_blank" rel="noreferrer">
            Google 隱私權政策
          </a>
        </nav>
      </footer>

      {config && !consented && !standalone && (
        <div className="modal-backdrop">
          <div className="modal" role="dialog" aria-modal="true">
            <h2>使用前請先同意</h2>
            <p>
              {config.siteName} 使用 YouTube API 服務搜尋影片。開始使用前，請閱讀並同意：
            </p>
            <ul>
              <li>
                本站<Link to="/terms">服務條款</Link>，以及{' '}
                <a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">
                  YouTube 服務條款
                </a>
              </li>
              <li>
                本站<Link to="/privacy">隱私權政策</Link>，以及{' '}
                <a href="http://www.google.com/policies/privacy" target="_blank" rel="noreferrer">
                  Google 隱私權政策
                </a>
              </li>
            </ul>
            <p className="muted small">本站會在你的瀏覽器儲存一組匿名 ID，並記錄搜尋與點擊，用於統計使用情況。</p>
            <div className="actions">
              <button
                className="primary"
                onClick={() => {
                  giveConsent(config.consentVersion);
                  setConsented(true);
                }}
              >
                我同意，開始使用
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
