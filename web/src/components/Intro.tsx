import { useEffect, useRef, useState, type ReactNode } from 'react';
import { demoMediaUrl } from '../demoMedia';
import { Link } from '../router';
import type { SiteConfig } from '../types';

/** 原始碼位置（與 NOTICE 一致） */
export const REPO_URL = 'https://github.com/MomentaryChen/Arpeglow';

/** 執行時用到的第三方元件；更新依賴時請一併確認授權 */
const THIRD_PARTY: { name: string; url: string; use: string; license: string }[] = [
  { name: 'Spotify Basic Pitch', url: 'https://github.com/spotify/basic-pitch-ts', use: '音檔轉 MIDI 的模型與推論', license: 'Apache-2.0' },
  { name: 'TensorFlow.js', url: 'https://github.com/tensorflow/tfjs', use: '在瀏覽器執行模型（WebGL / CPU）', license: 'Apache-2.0' },
  { name: 'React', url: 'https://react.dev/', use: '前端介面', license: 'MIT' },
  { name: 'VexFlow', url: 'https://www.vexflow.com/', use: '五線譜與全譜排版', license: 'MIT' },
  { name: '@tonejs/midi', url: 'https://github.com/Tonejs/Midi', use: '讀寫 MIDI 檔', license: 'MIT' },
  { name: 'node-qrcode', url: 'https://github.com/soldair/node-qrcode', use: '管理後台兩步驟驗證的 QR Code', license: 'MIT' },
  { name: 'Fastify', url: 'https://fastify.dev/', use: '後端 API 伺服器', license: 'MIT' },
  { name: 'node-postgres', url: 'https://node-postgres.com/', use: 'PostgreSQL 連線', license: 'MIT' },
  {
    name: 'Salamander Grand Piano V3（Alexander Holm）',
    url: 'https://github.com/Tonejs/audio/tree/master/salamander',
    use: '試聽用的鋼琴音色（已轉單聲道、裁短並重新壓縮）',
    license: 'CC BY 3.0',
  },
];

const TOC: [id: string, label: string][] = [
  ['features', '功能總覽'],
  ['search', 'yt2MIDI 找曲子'],
  ['transcribe', '音檔轉 MIDI'],
  ['preview', '練習'],
  ['privacy', '隱私與安全'],
  ['faq', '常見問題'],
  ['open-source', '原始碼公開'],
];

function ext(href: string, children: ReactNode) {
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}

/**
 * GitHub raw 把 mp4 回成 application/octet-stream，而且帶 nosniff，瀏覽器不會當影片播。
 * 檔案不大，整份抓下來改成 video/mp4 的 Blob 再播。海報圖是 jpg，raw 會給正確的圖片類型，可以直接當 poster。
 */
function DemoClip({ file, label }: { file: string; label: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const src = demoMediaUrl(REPO_URL, `${file}.mp4`);
  const poster = demoMediaUrl(REPO_URL, `${file}.jpg`);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const ac = new AbortController();
    let objectUrl = '';
    let alive = true;
    (async () => {
      try {
        const res = await fetch(src, { signal: ac.signal, referrerPolicy: 'no-referrer' });
        if (!res.ok) throw new Error(String(res.status));
        const buf = await res.arrayBuffer();
        if (!alive) return;
        objectUrl = URL.createObjectURL(new Blob([buf], { type: 'video/mp4' }));
        video.src = objectUrl;
        setState('ready');
      } catch (e) {
        if ((e as Error).name === 'AbortError') return;
        if (alive) setState('failed');
      }
    })();
    return () => {
      alive = false;
      ac.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src]);

  return (
    <figure className="intro-demo">
      <video ref={ref} poster={poster} controls muted loop playsInline preload="none" aria-label={label} />
      {state === 'failed' && (
        <p className="intro-demo-status muted small">
          示範影片暫時載入不到，可以到 {ext(src, 'GitHub')} 觀看。
        </p>
      )}
    </figure>
  );
}

function Steps({ items }: { items: [title: string, body: ReactNode][] }) {
  return (
    <ol className="intro-steps">
      {items.map(([title, body]) => (
        <li key={title}>
          <strong>{title}</strong>
          <div>{body}</div>
        </li>
      ))}
    </ol>
  );
}

export function GitHubIcon({ size = 16 }: { size?: number }) {
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} aria-hidden="true" fill="currentColor">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}

/** 網站介紹：功能、操作方式、隱私、常見問題與原始碼公開 */
export function IntroPage({ config }: { config: SiteConfig }) {
  const name = config.siteName;

  // 從其他頁面連到 /intro#xxx 時，捲到該段落（navigate 會先捲回頂端）
  useEffect(() => {
    const toHash = () => {
      const id = decodeURIComponent(location.hash.slice(1));
      if (id) requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView());
    };
    toHash();
    addEventListener('popstate', toHash);
    return () => removeEventListener('popstate', toHash);
  }, []);

  return (
    <article className="intro">
      <header className="intro-hero">
        <h1>認識 {name}</h1>
        <p className="lead">
          {name} 陪你<strong>打開琴，跟著彈</strong>：看著瀑布音符，用螢幕鍵盤、電腦鍵盤、麥克風或 MIDI 琴練習。沒有檔案也能先練示範曲「歡樂頌」。
          想換一首，再用 yt2MIDI <strong>找 MIDI</strong>，或<strong>把音檔轉成 MIDI</strong>。免費、不用註冊，而且原始碼公開。
        </p>
        <div className="intro-actions">
          <Link to="/midi" className="btn primary lg">
            🎹 開始練習
          </Link>
          <Link to="/" className="btn lg">
            🔍 找曲子
          </Link>
          <Link to="/transcribe" className="btn lg">
            🎙 音檔轉 MIDI
          </Link>
          <a className="btn lg" href={REPO_URL} target="_blank" rel="noreferrer">
            <GitHubIcon /> GitHub
          </a>
        </div>
        <nav className="intro-toc" aria-label="本頁目錄">
          {TOC.map(([id, label]) => (
            <a key={id} href={`#${id}`} className="chip">
              {label}
            </a>
          ))}
        </nav>
      </header>

      <section id="features">
        <h2>功能總覽</h2>
        <div className="intro-features">
          <div className="feature">
            <div className="feature-icon" aria-hidden>
              🎹
            </div>
            <h3>練習</h3>
            <p>
              看著瀑布、五線譜或卷簾跟著彈，鍵盤會亮起正在按的鍵。沒有檔案也能先練內建示範曲「歡樂頌」，不必上傳；也可以開啟 MIDI
              檔、接上 MIDI 鋼琴，或開麥克風哼一個音跟著彈、記錄練習分數（連接鋼琴要用電腦上的 Chrome 或 Firefox；麥克風和螢幕鍵盤在 Safari 與 iPhone／iPad 也能用）。
            </p>
            <Link to="/midi" className="btn">
              開始練習 →
            </Link>
          </div>
          <div className="feature">
            <div className="feature-icon" aria-hidden>
              🔍
            </div>
            <h3>yt2MIDI 找曲子</h3>
            <p>輸入歌名，搜尋 YouTube 上的 Synthesia、鋼琴教學影片，自動整理影片說明裡作者附上的 MIDI 與下載連結，並標出授權資訊。</p>
            <Link to="/" className="btn">
              去搜尋 →
            </Link>
          </div>
          <div className="feature">
            <div className="feature-icon green" aria-hidden>
              🎙
            </div>
            <h3>音檔轉 MIDI</h3>
            <p>上傳一段錄音，AI 在你的瀏覽器裡把它轉成音符。可以邊聽邊和原音比對、看五線譜，調好再下載 MIDI。</p>
            <Link to="/transcribe" className="btn">
              開始轉譜 →
            </Link>
          </div>
        </div>
      </section>

      <section id="search">
        <h2>🔍 yt2MIDI 找曲子：怎麼用</h2>
        <DemoClip file="search" label="搜尋歌名，篩出有 MIDI 連結的影片，並把下載連結整理在旁邊" />
        <Steps
          items={[
            [
              '輸入歌名搜尋',
              <>
                在首頁或上方搜尋框輸入歌名。找不到時試試英文歌名、原曲名稱，或加上歌手 / 作曲者名字。第一次搜尋前需要同意
                <Link to="/terms">服務條款</Link>與<Link to="/privacy">隱私權政策</Link>（只需要一次）。
              </>,
            ],
            [
              '篩選與排序',
              <>
                用「全部 / 有 MIDI 連結 / 有任何下載連結 / 授權明確」篩選；排序可選推薦、讚數、觀看數或最新上傳。
                標題和歌名對不上的影片會先收起來，需要時再展開。
              </>,
            ],
            [
              '點開影片',
              <>直接在站內播放影片，旁邊把作者附的 MIDI 與下載連結整理在最上面，其他連結列在下方，不必自己翻說明欄。</>,
            ],
            [
              '前往下載',
              <>
                點連結時會先顯示「即將離開本站」，列出真正的目的地；短網址會先展開，可疑的網址（執行檔、IP 位址、非加密連線等）會額外提醒。
                確認後才前往作者提供的原始網站下載。
              </>,
            ],
            ['發現問題就檢舉', <>連結失效、內容不符、疑似惡意或侵權，都可以按影片或連結旁的「檢舉」，我們會審核處理。</>],
          ]}
        />
        <div className="intro-tip">
          <strong>小技巧：</strong>首頁會列出站長推薦、近 7 天熱門和大家剛剛在看的影片；結果卡片上的「作者標示：CC 授權」等標籤是依影片說明自動偵測，
          只代表作者的聲明，詳細說明見<Link to="/about">關於本站</Link>。
        </div>
      </section>

      <section id="transcribe">
        <h2>🎙 音檔轉 MIDI：怎麼用</h2>
        <DemoClip file="transcribe" label="把音檔拖進轉譜頁，轉完後瀑布與原音可以疊在一起聽" />
        <Steps
          items={[
            [
              '選擇音檔',
              <>
                到<Link to="/transcribe">音檔轉 MIDI</Link>，把音檔拖進框裡或點選檔案。支援 mp3、wav、m4a、ogg、flac，最長 10 分鐘。
              </>,
            ],
            [
              'AI 轉譜',
              <>第一次使用會先下載模型，之後就在你的電腦上轉譜並顯示進度，音檔不會上傳。有顯示卡加速（WebGL）時會快很多。</>,
            ],
            [
              '試聽與比對',
              <>
                勾選「轉譜結果」和「原音」可以疊在一起聽，檢查有沒有漏音；顯示方式可多選瀑布、五線譜、卷簾，按「全譜」看整首的樂譜。
                速度會自動偵測，不對的話可以在五線譜或全譜上修改。
              </>,
            ],
            [
              '下載 MIDI',
              <>
                按「下載 MIDI」，檔案會分成左右手兩軌（中央 C 以上為右手）。需要對齊拍子時可以勾「對齊節拍（量化）」，
                但速度不準時節奏反而會亂，預設是關閉的。
              </>,
            ],
          ]}
        />
        <div className="intro-tip">
          <strong>轉得不理想？</strong>打開「⚙ 進階設定」：雜音太多就調高「音符起始門檻」，漏音就調低；「最短音長」可以濾掉零碎的短音，
          「移除疑似泛音」可以減少多出來的高八度音。調整會即時重算，不必重跑模型。單一樂器（尤其鋼琴獨奏）、錄音清楚的音檔效果最好。
          請只轉換你有權使用的音檔。
        </div>
      </section>

      <section id="preview">
        <h2>🎹 練習：怎麼用</h2>
        <DemoClip file="practice" label="示範曲歡樂頌的瀑布往下掉，鍵盤跟著亮，再打開五線譜" />
        <Steps
          items={[
            [
              '開始練習',
              <>
                到<Link to="/midi">練習</Link>，沒有檔案就先練內建示範曲「歡樂頌」，也可以開啟 .mid / .midi 檔或「我的曲子」。檔案只在瀏覽器裡讀取。
              </>,
            ],
            ['播放', <>用真實鋼琴取樣的音色播放（音色還在載入時先用簡易音色），可以拖曳進度條跳到任何位置；鼓組音軌會自動略過。</>],
            [
              '看譜練習',
              <>
                瀑布、五線譜、卷簾可以同時開，下方鍵盤會亮起正在按的鍵。五線譜往左流到綠線時彈奏，點譜面可以跳到該位置；按「全譜」看整首樂譜。「速度」改播放快慢（×0.5–×1.25，音高不變）；「瀑布 ×1」只改音符在畫面上走的快慢，越快間距越開、看得越細，不影響播放。
              </>,
            ],
            [
              '吉他、烏克麗麗',
              <>
                在最上面的「樂器」選吉他或烏克麗麗，再選要練「旋律」還是「和弦」，曲子會編成這把琴彈得到的版本。鋼琴鍵盤換成指板，瀑布換成「TAB 捲軸」：
                每一列是一根弦（最細的弦在最上面，跟六線譜一樣），<b>方塊上的數字是第幾品，0 是空弦</b>，音符往左走到綠線時彈。
                指板上實心圓點是現在要彈的位置，虛線圈是下一個。音色仍是鋼琴。
              </>,
            ],
          ]}
        />
      </section>

      <section id="privacy">
        <h2>🔒 隱私與安全</h2>
        <ul>
          <li>
            <strong>你的檔案不會上傳：</strong>音檔轉 MIDI 和 MIDI 試聽都在你的瀏覽器裡完成，伺服器看不到你的檔案。
          </li>
          <li>
            <strong>練習分數不記名儲存：</strong>跟彈練習的分數（正確率、用時等）要你同意<Link to="/privacy">隱私權政策</Link>後才會存到伺服器。不需要帳號，也不收集姓名或 email，只用瀏覽器裡的一組隨機 ID 區分，本站不知道你是誰。暱稱可以留空，請不要填真實姓名。檔案本身和琴鍵資料不會上傳。換瀏覽器或清除瀏覽器資料就看不到紀錄，也可以在隱私權政策頁隨時刪除。
          </li>
          <li>
            <strong>本站不存放音樂：</strong>yt2MIDI 找曲子只是搜尋與導連工具，不託管、不儲存任何 MIDI 或音樂檔案，下載一律從作者提供的來源。
          </li>
          <li>
            <strong>使用紀錄：</strong>同意後會在瀏覽器存一組匿名 ID，記錄搜尋與點擊做統計，可以隨時刪除。詳見
            <Link to="/privacy">隱私權政策</Link>。
          </li>
          <li>
            <strong>連結安全檢查：</strong>離站前會先確認目的地、展開短網址並提醒可疑連結，但這只是基本檢查，無法保證檔案安全。
          </li>
        </ul>
      </section>

      <section id="faq">
        <h2>❓ 常見問題</h2>
        <details>
          <summary>要付費或註冊嗎？</summary>
          <p>不用。所有功能都免費，也不需要帳號。</p>
        </details>
        <details>
          <summary>搜不到想要的歌怎麼辦？</summary>
          <p>
            試試英文歌名、原曲名稱，或加上歌手 / 作曲者。有些作者把 MIDI 放在留言區或頻道首頁，說明欄裡就不會有連結。
            真的找不到，也可以找一段錄音用<Link to="/transcribe">音檔轉 MIDI</Link>自己轉一份。
          </p>
        </details>
        <details>
          <summary>找到的 MIDI 可以自由使用嗎？</summary>
          <p>
            不一定。授權標籤只是依影片說明自動偵測的作者聲明，本站無法確認。使用、改編或散布前，請到原始來源確認授權條款。
          </p>
        </details>
        <details>
          <summary>轉譜準確嗎？適合什麼音樂？</summary>
          <p>
            轉譜功能還在原型階段。單一樂器、乾淨的錄音（例如鋼琴獨奏）效果最好；多種樂器、人聲或混音較重的歌曲會有不少多餘或漏掉的音，
            下載前建議先試聽比對，再用進階設定微調。
          </p>
        </details>
        <details>
          <summary>手機可以用嗎？</summary>
          <p>可以，所有功能都支援手機瀏覽器。轉譜在手機上會比電腦慢，長的音檔建議用電腦處理。</p>
        </details>
        <details>
          <summary>發現連結有問題或侵權怎麼辦？</summary>
          <p>
            按影片或連結旁的「檢舉」；權利人也可以依<Link to="/terms">服務條款</Link>的「檢舉與下架」聯絡我們，確認屬實後會移除相關條目。
          </p>
        </details>
      </section>

      <section id="open-source">
        <h2>
          <GitHubIcon size={18} /> 原始碼公開
        </h2>
        <p>
          {name} 的前端、後端、音檔轉 MIDI 與管理後台程式碼全部公開在 {ext(REPO_URL, 'GitHub')}。從 v3.0.0 起以{' '}
          {ext(`${REPO_URL}/blob/main/LICENSE`, 'Functional Source License 1.1（FSL-1.1-ALv2）')}{' '}
          授權：原始碼公開，但不是 OSI 認可的開源授權。歡迎閱讀、自己架一個，或一起把它變得更好。
        </p>

        <h3>授權重點</h3>
        <p className="muted small">以下是白話摘要，實際權利義務以 LICENSE 全文為準。</p>
        <ul>
          <li>
            <strong>可以</strong>：使用、複製、修改、散布，包括內部使用、非商業的教育與研究、自己架來自己用。
          </li>
          <li>
            <strong>不可以</strong>：競爭用途，也就是把它放進商業產品或服務提供給他人，用來取代 {name} 或提供實質相同的功能。
          </li>
          <li>
            <strong>兩年後</strong>：每個版本發布滿兩年，也可以改依 Apache License 2.0 使用，屆時就沒有競爭用途的限制。
          </li>
          <li>
            <strong>需要</strong>：散布時附上 LICENSE（或其連結），並保留著作權聲明；授權沿革見{' '}
            {ext(`${REPO_URL}/blob/main/NOTICE`, 'NOTICE')}。
          </li>
          <li>
            <strong>附帶</strong>：在允許的用途內，一併取得作者的專利使用權；若你主張本專案侵害專利，這項授權就會終止。
          </li>
          <li>
            <strong>不提供</strong>：任何擔保，也不授權使用專案名稱或商標。
          </li>
          <li>
            <strong>歡迎</strong>：在產品或網站中使用時註明「基於 Arpeglow（原 yt2MIDI）」並附上 {ext(REPO_URL, 'GitHub')} 連結。這是請求，不是授權要求。
          </li>
          <li>改用 FSL 之前公開的版本（到 v2.0.0 為止）仍可依 Apache-2.0 使用；v1.1.0 以前（含）的版本也仍可依 MIT 使用。</li>
          <li>授權只涵蓋程式碼，不包含站上列出的 YouTube 影片與 MIDI 檔，它們的權利屬於各自的作者。</li>
        </ul>

        <h3>技術架構</h3>
        <ul>
          <li>前端：React + TypeScript，以 Vite 建置。</li>
          <li>後端：Node.js + Fastify，PostgreSQL 存放搜尋快取與使用統計，透過 YouTube Data API 搜尋影片。</li>
          <li>音檔轉 MIDI：Spotify Basic Pitch 模型以 TensorFlow.js 在瀏覽器中執行。</li>
          <li>部署：單一 Docker 映像檔（後端 + 前端靜態檔），搭配 Docker Compose 與 PostgreSQL。</li>
        </ul>

        <h3>自己架一個</h3>
        <p>需要 Node.js 22 與一組 YouTube Data API 金鑰；資料庫可用 Docker 啟動。</p>
        <pre className="os-code">
          <code>{`git clone ${REPO_URL}.git
cd Arpeglow
npm install
npm run db:up   # 本機 PostgreSQL（選用）
npm run dev     # http://localhost:5173`}</code>
        </pre>
        <p>正式部署、環境變數與管理後台設定請看 {ext(`${REPO_URL}#readme`, 'README')}。</p>

        <h3>參與貢獻</h3>
        <ul>
          <li>發現 bug 或有想法：到 {ext(`${REPO_URL}/issues`, 'GitHub Issues')} 開 issue，附上重現步驟或截圖會很有幫助。</li>
          <li>
            想改程式：fork 後從 <code>develop</code> 開分支，送 Pull Request 回 <code>develop</code>；送出前請先跑過{' '}
            <code>npm test</code>。
          </li>
          <li>
            安全性問題請<strong>不要</strong>公開發 issue，改用<Link to="/about">關於本站</Link>裡的聯絡方式私下告知。
          </li>
        </ul>

        <h3>致謝與第三方元件</h3>
        <div className="os-table-wrap">
          <table className="os-table">
            <thead>
              <tr>
                <th>專案</th>
                <th>用途</th>
                <th>授權</th>
              </tr>
            </thead>
            <tbody>
              {THIRD_PARTY.map((p) => (
                <tr key={p.name}>
                  <td>{ext(p.url, p.name)}</td>
                  <td>{p.use}</td>
                  <td>
                    <code>{p.license}</code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted small">完整的依賴清單見原始碼中的 package.json；各元件依其各自的授權使用。</p>

        <p>
          目前版本：<code>v{__APP_VERSION__}</code> · {ext(`${REPO_URL}/blob/main/CHANGELOG.md`, '更新紀錄')} ·{' '}
          {ext(`${REPO_URL}/releases`, 'Releases')}
        </p>
      </section>
    </article>
  );
}
