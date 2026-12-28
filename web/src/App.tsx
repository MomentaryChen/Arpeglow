import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useState,
  type ComponentType,
  type LazyExoticComponent,
  type ReactNode,
} from 'react';
import { CONSENT_EVENT, getConfig, hasConsent, trackPageView } from './api';
import type { SiteConfig } from './types';
import { Hero } from './components/Home';
import { SearchBox } from './components/SearchBox';
import { GitHubIcon, REPO_URL } from './components/GitHubIcon';
import { BrandMark } from './components/BrandMark';
import { Link, navigate, usePath } from './router';
import { toggleTheme, useTheme } from './theme';
import { setInstrument, useInstrument } from './instrumentMode';
import { getProfile, type ProfileId } from '@arpeglow/midi-core/instrumentProfiles';
import { Icon } from './components/Icon';
import { InstrumentSwitch } from './components/InstrumentSwitch';
import { InstrumentPicker } from './components/InstrumentPicker';
import { ModeGate } from './components/ModeGate';
import { ErrorBoundary } from './components/ErrorBoundary';
import { rethrowPageLoad } from './chunkError';
import { pianoSearchUrl, searchNavLabel } from './searchEntry';
import { AccountMenu } from './account/AccountMenu';
import { getMessages, useMessages, withMessages } from './i18n';
import { shellMessages } from './shell/messages';
import { LocaleSelect } from './shell/LocaleSelect';
import { LOCALE_ROLLOUT } from './i18n/rollout';
import { instrumentName } from '@arpeglow/midi-core/music/messages';
import { setSiteTitle } from './pageTitle';

/**
 * lazy() 再加上 preload()：滑鼠移到連結上就先開始下載，點下去時多半已經載好。
 * ns：這一頁的文字目錄，用其他語言時跟程式同時下載（docs/i18n.md）
 */
type PreloadPage<T extends ComponentType<any>> = LazyExoticComponent<T> & { preload: () => void };
function lazyPage<T extends ComponentType<any>>(page: () => Promise<{ default: T }>, ns?: string): PreloadPage<T> {
  const load = withMessages(page, ns);
  const Page = lazy(() => load().catch(rethrowPageLoad)) as PreloadPage<T>;
  Page.preload = () => void load().catch(() => {});
  return Page;
}

// 首頁（鋼琴模式）第一畫面用不到的頁面都另外打包，進到該頁才下載，首頁的入口 JS 才小。
// 轉譜頁會載入 TensorFlow.js（體積大），只有進到該頁才下載
const TranscribePage = lazyPage(() => import('./transcribe/TranscribePage'), 'transcribe/transcribePage');
const MidiPreviewPage = lazyPage(() => import('./transcribe/MidiPreviewPage'), 'transcribe/midiPreviewPage');
const PracticeLogPage = lazyPage(() => import('./components/PracticeLogPage').then((m) => ({ default: m.PracticeLogPage })), 'components/practiceLogPage');
const IntroPage = lazyPage(() => import('./components/Intro').then((m) => ({ default: m.IntroPage })), 'components/intro');
// 關於、條款、隱私權：每種語言的內文各自打包（components/legal/）
const AboutPage = lazyPage(() => import('./components/Legal').then((m) => ({ default: m.AboutPage })), 'components/legal');
const TermsPage = lazyPage(() => import('./components/Legal').then((m) => ({ default: m.TermsPage })), 'components/legal');
const PrivacyPage = lazyPage(() => import('./components/Legal').then((m) => ({ default: m.PrivacyPage })), 'components/legal');
// 找曲子（鋼琴用歌名找 MIDI）：搜尋、結果、推薦影片與影片面板都在這一頁
const FindSongsPage = lazyPage(() => import('./components/FindSongsPage').then((m) => ({ default: m.FindSongsPage })), 'components/findSongs');
// 和弦模式（吉他 / 烏克麗麗）的頁面：鋼琴模式的使用者不會下載
const ChordHome = lazyPage(() => import('./components/ChordHome').then((m) => ({ default: m.ChordHome })), 'components/chordHome');
const ChordHubPage = lazyPage(() => import('./chords/ChordHubPage').then((m) => ({ default: m.ChordHubPage })), 'chords/chordHub');
const ChordEditorPage = lazyPage(() => import('./chords/ChordEditorPage').then((m) => ({ default: m.ChordEditorPage })), 'chords/chordEditor');
const FindSheetsPage = lazyPage(() => import('./chords/FindSheetsPage').then((m) => ({ default: m.FindSheetsPage })), 'chords/findSheets');
const ChordPlayPage = lazyPage(() => import('./chords/ChordPlayPage'), 'chords/chordPlay');
const TunerPage = lazyPage(() => import('./tuner/TunerPage'), 'tuner');
const TabPracticePage = lazyPage(() => import('./tab/TabPracticePage'), 'tab');
const DrillsPage = lazyPage(() => import('./drills/DrillsPage'), 'drills');
// 帳號頁（選用登入）：只有登入的人會打開
const AccountPage = lazyPage(() => import('./account/AccountPage'), 'account');
// 吉他、烏克麗麗首頁的「最近看過」：讀 IndexedDB，另外打包
const RecentlyViewed = lazy(withMessages(() => import('./history/RecentlyViewed'), 'history'));

/** 頂端選單的連結：滑鼠移上去或用鍵盤移到時先下載該頁 */
const preloadOn = (page: { preload: () => void }) => ({ onPointerEnter: page.preload, onFocus: page.preload });

/** 等待另外打包的頁面下載時顯示的文字 */
function Loading({ label, children }: { label: string; children: ReactNode }) {
  return <Suspense fallback={<div className="empty">{label}</div>}>{children}</Suspense>;
}

/** 只屬於鋼琴（MIDI）模式的頁面；換到別的練習模式時離開這些頁面（/transcribe、/practice 兩個模式都能用，不在這裡） */
const NOTES_ONLY_PATHS = ['/midi', '/find'];
/** 只屬於和弦模式的頁面（含底下的子頁面，例如 /chords/edit） */
const CHORDS_ONLY_PATHS = ['/chords', '/tuner', '/tab'];
// /practice（練習紀錄）兩種模式都有：各自只看目前樂器的紀錄，所以不在上面兩個清單裡

const underAny = (path: string, roots: readonly string[]) => roots.some((r) => path === r || path.startsWith(`${r}/`));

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

function ThemeToggle() {
  const theme = useTheme();
  const t = getMessages(shellMessages);
  const label = theme === 'dark' ? t.toLight : t.toDark;
  return (
    <button type="button" className="icon-btn" onClick={toggleTheme} aria-label={label} title={label}>
      <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
    </button>
  );
}

/** 導覽列的搜尋框：送出就到「找曲子」 */
function HeaderSearch() {
  const [value, setValue] = useState('');
  return <SearchBox value={value} onChange={setValue} onSubmit={(q) => navigate(pianoSearchUrl(q))} />;
}

function PublicApp() {
  const path = usePath();
  // 換語言時從這裡整個重新 render，狀態都留著
  const t = useMessages(shellMessages);
  const { profile, chosen } = useInstrument();
  const chordMode = profile.mode === 'chords';
  const [config, setConfig] = useState<SiteConfig | null>(null);
  /** 有開放登入（頁尾的說法跟著變） */
  const signinOffered = (config?.account?.providers?.length ?? 0) > 0;
  const [consented, setConsented] = useState(false);
  /** 按導覽列「找曲子」的次數：已經在那一頁時也把游標放回搜尋框 */
  const [focusSearch, setFocusSearch] = useState(0);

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

  // 「找曲子」載入後換成自己的標題，離開時在這裡換回來。layout effect 比頁面的 effect 早跑，不會蓋掉頁面的標題
  const finding = path === '/find';
  useLayoutEffect(() => {
    const site = (config ?? FALLBACK_CONFIG).siteName;
    setSiteTitle(chordMode ? t.titleChords(site, instrumentName(profile.id)) : t.titleNotes(site));
  }, [config, chordMode, profile.id, finding, t]);

  const goHome = () => navigate('/');

  /** 換樂器：練習模式變了，而且正在看只屬於舊模式的頁面，就回首頁看新模式的首頁 */
  function chooseInstrument(id: ProfileId) {
    const next = getProfile(id);
    const modeChanged = next.mode !== profile.mode;
    setInstrument(id);
    if (!modeChanged) return;
    const oldPaths = profile.mode === 'chords' ? CHORDS_ONLY_PATHS : NOTES_ONLY_PATHS;
    if (underAny(path, oldPaths)) goHome();
  }

  const cfg = config ?? FALLBACK_CONFIG;
  const legal =
    path === '/about' ? (
      <Loading label={t.loading}>
        <AboutPage config={cfg} />
      </Loading>
    ) : path === '/intro' ? (
      <Loading label={t.loadingPage(t.page.intro)}>
        <IntroPage config={cfg} />
      </Loading>
    ) : path === '/terms' ? (
      <Loading label={t.loadingPage(t.page.terms)}>
        <TermsPage config={cfg} />
      </Loading>
    ) : path === '/privacy' ? (
      <Loading label={t.loadingPage(t.page.privacy)}>
        <PrivacyPage config={cfg} />
      </Loading>
    ) : null;
  // 轉譜頁和練習頁不使用 YouTube API、也不記錄使用紀錄，不需要先同意。
  // /transcribe?yt=<id> 會嵌入 YouTube 播放器（和影片詳細一樣的嵌入），但仍然不呼叫 YouTube Data API
  const standalone =
    legal ??
    (path === '/transcribe' ? (
      <Loading label={t.loadingPage(t.page.transcribe)}>
        <TranscribePage />
      </Loading>
    ) : path === '/find' ? (
      <Loading label={t.loadingPage(t.page.find)}>
        <FindSongsPage config={config} consented={consented} focusKey={focusSearch} />
      </Loading>
    ) : path === '/midi' ? (
      <Loading label={t.loadingPage(t.page.practice)}>
        <MidiPreviewPage />
      </Loading>
    ) : path === '/practice' ? (
      <Loading label={t.loadingPage(t.page.history)}>
        <PracticeLogPage />
      </Loading>
    ) : path === '/chords/play' ? (
      <Loading label={t.loadingPage(t.page.chordPlay)}>
        <ChordPlayPage />
      </Loading>
    ) : path === '/chords' ? (
      <Loading label={t.loadingPage(t.page.practice)}>
        <ChordHubPage profile={profile} />
      </Loading>
    ) : path === '/chords/edit' ? (
      <Loading label={t.loadingPage(t.page.chordEdit)}>
        <ChordEditorPage profile={profile} />
      </Loading>
    ) : path === '/chords/find' ? (
      <Loading label={t.loadingPage(t.page.findSheets)}>
        <FindSheetsPage profile={profile} />
      </Loading>
    ) : path === '/tab' ? (
      <Loading label={t.loadingPage(t.page.tab)}>
        <TabPracticePage />
      </Loading>
    ) : path === '/tuner' ? (
      <Loading label={t.loadingPage(t.page.tuner)}>
        <TunerPage />
      </Loading>
    ) : path === '/drills' ? (
      <Loading label={t.loadingPage(t.page.drills)}>
        <DrillsPage />
      </Loading>
    ) : path === '/account' ? (
      <Loading label={t.loadingPage(t.page.account)}>
        <AccountPage />
      </Loading>
    ) : null);
  const isHome = !standalone;

  return (
    <div className="app" data-mode={profile.mode} data-instrument={profile.id}>
      <header className="topbar">
        <div className="container topbar-inner">
          <a href="/" className="brand" onClick={(e) => (e.preventDefault(), goHome())}>
            <BrandMark className="brand-logo" />
            <span className="brand-name">{cfg.siteName}</span>
          </a>
          {chordMode ? (
            <nav className="nav" aria-label={t.navLabel}>
              {/* 「練習」包含和弦跟彈（/chords/*）與 TAB 指彈（/tab）：TAB 從練習頁進，不另外放導覽列項目 */}
              <Link
                to="/chords"
                className={underAny(path, ['/chords', '/tab']) && path !== '/chords/find' ? 'active' : ''}
                {...preloadOn(ChordHubPage)}
              >
                {t.practice}
              </Link>
              <Link to="/chords/find" className={path === '/chords/find' ? 'active' : ''} {...preloadOn(FindSheetsPage)}>
                {searchNavLabel(profile.id === 'ukulele' ? 'ukulele' : 'guitar')}
              </Link>
              <Link to="/tuner" className={path === '/tuner' ? 'active' : ''} {...preloadOn(TunerPage)}>
                {t.tuner}
              </Link>
              {/* 練習紀錄（/practice 兩種模式都有，只看這把琴的紀錄）；導覽列寫短一點，手機上才放得下一行 */}
              <Link to="/practice" className={path === '/practice' ? 'active' : ''} {...preloadOn(PracticeLogPage)}>
                {t.historyShort}
              </Link>
              <Link to="/intro" className={`nav-about${path === '/intro' ? ' active' : ''}`} {...preloadOn(IntroPage)}>
                {t.intro}
              </Link>
            </nav>
          ) : (
            <nav className="nav" aria-label={t.navLabel}>
              {/* 三種樂器的搜尋都在導覽列第二個位置：鋼琴「找曲子」、吉他與烏克麗麗「找譜」 */}
              <Link to="/midi" className={path === '/midi' ? 'active' : ''} {...preloadOn(MidiPreviewPage)}>
                {t.practice}
              </Link>
              <Link
                to={pianoSearchUrl('')}
                className={finding ? 'active' : ''}
                aria-current={finding ? 'page' : undefined}
                onClick={() => setFocusSearch((n) => n + 1)}
                {...preloadOn(FindSongsPage)}
              >
                {searchNavLabel('piano')}
              </Link>
              <Link to="/practice" className={path === '/practice' ? 'active' : ''} {...preloadOn(PracticeLogPage)}>
                {t.history}
              </Link>
              {/* 手機上收起來：首頁、找不到 MIDI 的提示與頁尾都有連結 */}
              <Link to="/transcribe" className={`nav-feature${path === '/transcribe' ? ' active' : ''}`} {...preloadOn(TranscribePage)}>
                {t.transcribe}
              </Link>
              <Link to="/intro" className={`nav-about${path === '/intro' ? ' active' : ''}`} {...preloadOn(IntroPage)}>
                {t.intro}
              </Link>
            </nav>
          )}
          {/* 鋼琴的其他頁面：直接搜尋。首頁只留一個入口，「找曲子」有自己的搜尋框，都不放；和弦模式沒有找 MIDI */}
          {!chordMode && !isHome && !finding && (
            <div className="topbar-search">
              <HeaderSearch />
            </div>
          )}
          <div className="topbar-end">
            <a className="icon-btn gh-link" href={REPO_URL} target="_blank" rel="noreferrer" aria-label={t.sourceCode} title={t.sourceCode}>
              <GitHubIcon size={18} />
            </a>
            <ThemeToggle />
            <AccountMenu />
            <InstrumentSwitch current={profile} onSelect={chooseInstrument} />
          </div>
        </div>
      </header>

      <main className={`container page${isHome || path === '/chords' ? ' page-desk' : ''}`}>
        {/* 直接打開別的練習模式的頁面（分享的連結）：照常顯示，上方提示可以切換樂器 */}
        <ModeGate path={path} notesPaths={NOTES_ONLY_PATHS} chordsPaths={CHORDS_ONLY_PATHS} onSwitch={chooseInstrument} onHome={goHome} />

        <ErrorBoundary path={path} scope={profile.id}>
          {standalone ??
            (chordMode ? (
              <Loading label={t.loading}>
                <ChordHome profile={profile} recent={<RecentlyViewed chords />} />
              </Loading>
            ) : (
              <Hero
                // 設定載入前還不知道是否已同意：先不顯示說明，避免老使用者看到新手介紹又縮回去
                notes={config !== null && !consented}
                top={!chosen && <InstrumentPicker onSelect={chooseInstrument} />}
              />
            ))}
        </ErrorBoundary>
      </main>

      <footer className="footer">
        <div className="container">
          {/* 開放登入時（/api/config 有 provider）才提到登入與同步；關閉時維持原本的說法 */}
          <p>{chordMode ? (signinOffered ? t.footChordsSync : t.footChords) : signinOffered ? t.footNotesSync : t.footNotes}</p>
          <nav>
            {chordMode ? (
              <>
                <Link to="/chords">{t.practice}</Link>
                <Link to="/tuner">{t.tuner}</Link>
              </>
            ) : (
              <>
                <Link to="/midi">{t.practice}</Link>
                <Link to="/transcribe">{t.transcribe}</Link>
              </>
            )}
            <Link to="/intro">{t.footIntro}</Link>
            <Link to="/about">{t.footAbout}</Link>
            <Link to="/intro#open-source">{t.footSource}</Link>
            <Link to="/terms">{t.footTerms}</Link>
            <Link to="/privacy">{t.footPrivacy}</Link>
            <a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">
              {t.footYouTube}
            </a>
            <a href="http://www.google.com/policies/privacy" target="_blank" rel="noreferrer">
              {t.footGoogle}
            </a>
          </nav>
          {LOCALE_ROLLOUT && <LocaleSelect />}
        </div>
      </footer>
    </div>
  );
}

// 管理後台：另外打包（React.lazy），一般訪客不會下載；不顯示同意視窗、不送使用紀錄
const AdminApp = lazyPage(() => import('./admin/AdminApp'), 'admin');

export default function App() {
  const path = usePath();
  const admin = path === '/admin' || path.startsWith('/admin/');
  // 最外層：管理後台，以及頁首、頁尾自己出錯時；一般頁面的錯誤由 PublicApp 裡的那層接住
  return (
    <ErrorBoundary path={path}>
      {admin ? (
        <Suspense fallback={null}>
          <AdminApp />
        </Suspense>
      ) : (
        <PublicApp />
      )}
    </ErrorBoundary>
  );
}
