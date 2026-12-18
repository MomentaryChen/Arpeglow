import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { InstrumentProfile } from '@arpeglow/midi-core/instrumentProfiles';
import { demoMediaUrl } from '../demoMedia';
import { useInstrument } from '../instrumentMode';
import { Link } from '../router';
import type { SiteConfig } from '../types';
import { InstrumentIcon } from './InstrumentIcon';
import { GitHubIcon, REPO_URL } from './GitHubIcon';
import { useCloudSynced } from '../sync/status';

/** 執行時用到的第三方元件；更新依賴時請一併確認授權 */
const THIRD_PARTY: { name: string; url: string; use: string; license: string }[] = [
  { name: 'Spotify Basic Pitch', url: 'https://github.com/spotify/basic-pitch-ts', use: '音檔轉 MIDI 的模型與推論', license: 'Apache-2.0' },
  { name: 'TensorFlow.js', url: 'https://github.com/tensorflow/tfjs', use: '在瀏覽器執行模型（WebGL / CPU）', license: 'Apache-2.0' },
  { name: 'React', url: 'https://react.dev/', use: '前端介面', license: 'MIT' },
  { name: 'VexFlow', url: 'https://www.vexflow.com/', use: '五線譜與全譜排版', license: 'MIT' },
  { name: '@tonejs/midi', url: 'https://github.com/Tonejs/Midi', use: '讀寫 MIDI 檔', license: 'MIT' },
  {
    name: 'alphaTab',
    url: 'https://github.com/CoderLine/alphaTab',
    use: 'TAB 指彈讀取 Guitar Pro 與 MusicXML 檔（只用匯入功能，未修改原始碼）',
    license: 'MPL-2.0',
  },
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

/** 和弦模式（吉他、烏克麗麗）的目錄 */
const CHORD_TOC: [id: string, label: string][] = [
  ['features', '功能總覽'],
  ['start', '怎麼開始'],
  ['tab', 'TAB 指彈'],
  ['chord-sheet', '和弦譜怎麼寫'],
  ['privacy', '隱私與安全'],
  ['faq', '常見問題'],
  ['piano', '彈鋼琴？'],
  ['open-source', '原始碼公開'],
];

/** 和弦譜範例（語法見 @arpeglow/midi-core/chordSheet） */
const SHEET_EXAMPLE = `{title: 小星星}
{key: C}
{capo: 0}
{tempo: 90}

[C]一閃一閃[F]亮[C]晶晶
[F]滿天[C]都是[G]小[C]星星

| C | F C | G | C |`;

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

/** 網站介紹：功能、操作方式、隱私、常見問題與原始碼公開 */
export function IntroPage({ config }: { config: SiteConfig }) {
  const synced = useCloudSynced();
  const { profile } = useInstrument();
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

  if (profile.mode === 'chords') return <ChordIntro name={name} profile={profile} />;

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
              檔，選一首按「學（等待）」或「考（節奏）」。接上 MIDI 鋼琴或開麥克風彈會記錄練習分數（連接鋼琴要用電腦上的 Chrome 或 Firefox；麥克風和螢幕鍵盤在 Safari 與 iPhone／iPad 也能用）；螢幕鍵盤、電腦鍵盤是試玩，可以練但不計分。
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
                按導覽列的「找曲子」，在首頁或上方搜尋框輸入歌名；練習頁的「還沒有曲子？」也會帶著目前的曲名過來搜尋。找不到時試試英文歌名、原曲名稱，或加上歌手 / 作曲者名字。第一次搜尋前需要同意
                <Link to="/terms">服務條款</Link>與<Link to="/privacy">隱私權政策</Link>（只需要一次，吉他、烏克麗麗的找譜也是同一份同意）。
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
            [
              '下載後到練習開啟',
              <>
                前往下載之後，影片旁會出現「下載後到練習開啟」：把下載好的 .mid 檔在<Link to="/midi">練習</Link>打開就能跟著彈。本站不替你下載任何檔案。
                找不到 MIDI 時，可以把音檔轉成 MIDI（Beta，準確度有限）。
              </>,
            ],
            [
              '換樂器再找',
              <>
                結果上方的「換樂器再找」可以用吉他或烏克麗麗搜同一個歌名，找和弦譜與 TAB；按了才會搜尋（每次搜尋都會用到網站的搜尋額度，不會一次搜全部樂器），
                也不會切換你的樂器，想換再按「切換到…模式」。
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
                也可以從搜尋結果的影片詳細資訊開啟它的轉譜頁，按下錄音，邊播放邊錄下影片的聲音來轉（Beta，最長 10 分鐘，影片要從頭播到尾）：電腦版的 Chrome 或 Edge
                在瀏覽器的視窗選擇分享這個分頁與音訊；Firefox、Safari 和手機錄不到分頁聲音，會先提示，再用麥克風錄下喇叭播出的聲音（請用喇叭、不要戴耳機，轉出來會比較不準）。
                錄音的同時就在轉譜，停下來後很快就有結果。錄到的聲音只留在瀏覽器的記憶體裡，不存檔也不上傳。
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
                到<Link to="/midi">練習</Link>，沒有檔案就先練內建示範曲「歡樂頌」，也可以在上面的「選一首曲子」開啟 .mid / .midi 檔或「我的曲子」。檔案只在瀏覽器裡讀取。
              </>,
            ],
            [
              '先學，再考',
              <>
                選好曲子，下面是這首的開始畫面：「學（等待）」會停在下一組等你彈對，「考（節奏）」不停下來、照拍子判早、準、晚。手（左手／右手／雙手）和速度也在這裡選，每首曲子會記住上次的選擇。
                第一次按的時候會問用什麼彈：接上的鋼琴（按一個鍵確認）、麥克風（按了按鈕才開，彈一個音試試），或螢幕鍵盤／電腦鍵盤（試玩，不計分）。
                之後練習區上面有一顆「輸入」狀態燈，點一下可以換；Safari 與 iPhone／iPad 不能接琴，會先說明。想自由彈或錄下自己彈的，按「接琴與錄音」。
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
              '跟著彈',
              <>
                學的時候，五線譜上要彈的音會亮圈並標出音名，彈錯會出現紅色的錯音；考的時候每一組會標出準、早、晚。用麥克風時只能學：麥克風聽音有延遲，抓不準早晚。
                在「滿版」按學或考會換成專注版面：譜放大佔滿畫面，鍵盤縮成一條，其他設定收進 ⚙。
              </>,
            ],
            [
              '看進步',
              <>
                練完會顯示正確率；同意<Link to="/privacy">隱私權政策</Link>後，接琴或用麥克風彈的等待模式分數會存起來（螢幕鍵盤、電腦鍵盤的試玩不存），在<Link to="/practice">練習紀錄</Link>看每首曲子的進步。
              </>,
            ],
            [
              '吉他、烏克麗麗',
              <>
                這一頁只練鋼琴。彈吉他或烏克麗麗，在最上面的「樂器」換過去，到「TAB 指彈」玩 TAB 節奏遊戲：示範曲、TAB 檔、MIDI 檔或我的曲子都會編成那把琴彈得到的版本，
                也有自己的練習紀錄。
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
            {synced && '你登入了，所以「我的曲子」的 MIDI 會私人同步到你的帳號，只有你看得到；音檔本身從來不存。'}
          </li>
          <li>
            <strong>練習分數不記名儲存：</strong>鋼琴跟彈練習等待模式的分數（正確率、用時等）要你同意<Link to="/privacy">隱私權政策</Link>後才會存到伺服器；用螢幕鍵盤或電腦鍵盤彈的試玩不存。不需要帳號，也不收集姓名或 email，只用瀏覽器裡的一組隨機 ID 區分，本站不知道你是誰。暱稱可以留空，請不要填真實姓名。檔案本身和琴鍵資料不會上傳。換瀏覽器或清除瀏覽器資料就看不到紀錄，也可以在隱私權政策頁隨時刪除。節奏模式的成績只存在你的瀏覽器。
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

      <OpenSourceSection name={name} />
    </article>
  );
}


/** 原始碼公開：兩種模式共用（頁尾與關於本站都連到 /intro#open-source） */
function OpenSourceSection({ name }: { name: string }) {
  return (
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
pnpm install
pnpm db:up   # 本機 PostgreSQL（選用）
pnpm dev     # http://localhost:5173`}</code>
      </pre>
      <p>正式部署、環境變數與管理後台設定請看 {ext(`${REPO_URL}#readme`, 'README')}。</p>

      <h3>參與貢獻</h3>
      <ul>
        <li>發現 bug 或有想法：到 {ext(`${REPO_URL}/issues`, 'GitHub Issues')} 開 issue，附上重現步驟或截圖會很有幫助。</li>
        <li>
          想改程式：fork 後從 <code>develop</code> 開分支，送 Pull Request 回 <code>develop</code>；送出前請先跑過{' '}
          <code>pnpm test</code>。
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
  );
}
/**
 * 和弦模式（吉他、烏克麗麗）的介紹：和弦譜、和弦圖、跟著節拍刷、移調夾與簡化、調音器。
 * 不講 MIDI；只有「彈鋼琴？」與「原始碼公開」兩段提到鋼琴模式的功能。TAB 指彈（節奏遊戲）有自己一段。
 */
function ChordIntro({ name, profile }: { name: string; profile: InstrumentProfile }) {
  const synced = useCloudSynced();
  const label = profile.label;
  const strings = profile.tuning?.length;
  return (
    <article className="intro">
      <header className="intro-hero">
        <h1>認識 {name}</h1>
        <p className="lead">
          {profile.id === 'ukulele' ? (
            <>
              {name} 陪你<strong>拿起烏克麗麗，邊彈邊唱</strong>：看著和弦譜，照四根弦的和弦圖按好，跟著節拍和刷法換和弦。
              烏克麗麗的弦容易走音，每次彈之前先調準；從示範曲〈小星星〉開始，再貼上自己的和弦譜。想彈旋律，練習頁下面也有一張「TAB 指彈」的小卡片。
              和弦跟彈在導覽列的「練習」裡，練過的成績在「紀錄」。
            </>
          ) : (
            <>
              {name} 陪你<strong>拿起{label}，跟著刷</strong>：導覽列的「練習」有「和弦跟彈」和「TAB 指彈」兩種，挑一種就開始。
              和弦跟彈按播放前有「開始前準備」：你按下按鈕才開麥克風，撥一下 6 弦確認聽得到也調準了，之後就聽你彈、判斷換和弦準不準。練過的成績在「紀錄」。
            </>
          )}
          免費、不用註冊，而且原始碼公開。
        </p>
        <div className="intro-actions">
          <Link to="/chords" className="btn primary lg">
            <InstrumentIcon id={profile.id} fallback={profile.icon} /> 開始練習
          </Link>
          <Link to="/tab?demo=1" className="btn lg">
            🎼 TAB 指彈
          </Link>
          <Link to="/tuner" className="btn lg">
            🎚 調音器
          </Link>
          <a className="btn lg" href={REPO_URL} target="_blank" rel="noreferrer">
            <GitHubIcon /> GitHub
          </a>
        </div>
        <nav className="intro-toc" aria-label="本頁目錄">
          {CHORD_TOC.map(([id, text]) => (
            <a key={id} href={`#${id}`} className="chip">
              {text}
            </a>
          ))}
        </nav>
      </header>

      <section id="features">
        <h2>功能總覽</h2>
        <div className="intro-features">
          <div className="feature">
            <div className="feature-icon" aria-hidden>
              <InstrumentIcon id={profile.id} fallback={profile.icon} />
            </div>
            <h3>和弦跟彈</h3>
            <p>
              和弦譜跟著節拍往前走，換和弦之前先提示下一個和弦的按法，照著刷法刷就好。可以先練內建示範曲〈小星星〉，也可以貼上自己的和弦譜，
              存在這台裝置上，下次打開就能接著練。
            </p>
            <Link to="/chords" className="btn">
              開始練習 →
            </Link>
          </div>
          <div className="feature">
            <div className="feature-icon" aria-hidden>
              ✋
            </div>
            <h3>和弦圖、移調夾與簡化</h3>
            <p>
              每個和弦都畫出{label}的按法：哪根弦按第幾格、哪根是空弦。和弦太難按時可以換成簡化的按法；整首太高或太低可以移調，
              也會建議移調夾（capo）夾在第幾格，讓你用好按的和弦彈同一個調。
            </p>
          </div>
          <div className="feature">
            <div className="feature-icon green" aria-hidden>
              🎚
            </div>
            <h3>調音器</h3>
            <p>用麥克風聽每一根弦，告訴你要轉緊還是轉鬆，調準了再開始彈。也可以切換成半音階模式，調任何一個音。</p>
            <Link to="/tuner" className="btn">
              打開調音器 →
            </Link>
          </div>
          <div className="feature">
            <div className="feature-icon" aria-hidden>
              🎼
            </div>
            <h3>TAB 指彈</h3>
            <p>
              TAB 節奏遊戲：音符沿著弦飛向判定線，彈中就點亮光軌。可以停下來等你彈對，也可以用麥克風跟著節拍判定準、早、晚，每一輪的成績都記在練習紀錄。
            </p>
            <Link to="/tab?demo=1" className="btn">
              先玩示範曲 →
            </Link>
          </div>
          <div className="feature">
            <div className="feature-icon" aria-hidden>
              🔍
            </div>
            <h3>找譜</h3>
            <p>
              還沒有和弦譜？用歌名找教學影片，影片說明裡有和弦的可以直接帶回來跟著彈；附 TAB 或和弦譜連結的，安全檢查後前往，下載後到 TAB 指彈或我的和弦譜打開。
              結果上方可以換另一把琴再找同一首。
            </p>
            <Link to="/chords/find" className="btn">
              去找譜 →
            </Link>
          </div>
          <div className="feature">
            <div className="feature-icon green" aria-hidden>
              🎙
            </div>
            <h3>錄音轉成譜</h3>
            <p>上傳你有權使用的音檔，或錄下 YouTube 影片的聲音，AI 在你的瀏覽器裡轉成譜，存到我的曲子就能在 TAB 指彈練。</p>
            <Link to="/tab" className="btn">
              到 TAB 指彈 →
            </Link>
          </div>
        </div>
      </section>

      <section id="start">
        <h2>
          <InstrumentIcon id={profile.id} fallback={profile.icon} /> 怎麼開始
        </h2>
        {profile.id === 'ukulele' ? (
          <Steps
            items={[
              [
                '每次都先調音',
                <>
                  烏克麗麗的弦很容易走音。每次彈之前打開<Link to="/tuner">調音器</Link>，允許網站使用麥克風，彈一根空弦，照畫面提示轉緊或轉鬆，
                  {strings ? `${strings} 根弦` : '每一根弦'}都調準了再開始。
                </>,
              ],
              [
                '先彈和弦',
                <>
                  到導覽列的<Link to="/chords">練習</Link>，最大的是「和弦跟彈」：先彈示範曲〈小星星〉，只用到 C、F、G 三個常用和弦，
                  再把網路上或自己寫的和弦譜貼上（<a href="#chord-sheet">寫法</a>），存起來下次直接打開。想彈旋律，下面那張小卡片是「TAB 指彈」。
                </>,
              ],
              [
                '開始前準備',
                <>
                  和弦跟彈與 TAB 指彈開始前，先在「開始前準備」選 4 弦是「高音 G」（大多數烏克麗麗）還是「低音 G」，再按「開啟麥克風」（網站不會自己開），撥一下 1 弦（A）的空弦，
                  看聽不聽得到、準不準。每次練習都會提醒「記得先調音」，這次測到音準了才不再提醒。沒有麥克風或不想開，選「只看不判定」照樣跟著彈。
                </>,
              ],
              [
                '跟著刷、跟著唱',
                <>
                  看著四根弦的和弦圖按好，跟著節拍和刷法換和弦，歌詞跟著往前走。跟不上就把速度調慢；彈完一首可以按「再練一次」，或「放慢再練」慢一點再來。
                </>,
              ],
            ]}
          />
        ) : (
          <Steps
            items={[
              [
                '到「練習」挑一種',
                <>
                  導覽列的<Link to="/chords">練習</Link>有兩張一樣大的卡片：「和弦跟彈」跟著和弦譜刷，「TAB 指彈」照 TAB 一個音一個音彈旋律。
                  練過的和弦譜和開過的 TAB 檔會列在「最近練習」，按一下就接著練。
                </>,
              ],
              [
                '挑一首',
                <>
                  先彈示範曲〈小星星〉，只用到 C、F、G 三個常用和弦；也可以把網路上或自己寫的和弦譜貼上（<a href="#chord-sheet">寫法</a>），
                  或用「找譜」找。和弦太難按就用簡化或移調夾。
                </>,
              ],
              [
                '開始前準備',
                <>
                  和弦跟彈與 TAB 指彈開始前都會先看到同一張「開始前準備」：選木吉他或電吉他（沒插電的電吉他麥克風聽不到，請接音箱或錄音介面）→ 看過說明再按「開啟麥克風」
                  （網站不會自己開）→ 撥一下 6 弦的空弦，有聲音燈會亮，也會檢查音準；不準就按「音不準 → 開調音器」，到
                  <Link to="/tuner">調音器</Link>調好再回來。通過一次以後，下次只剩練習台上面一行狀態燈：按「開始聽」打開麥克風，聽到了會顯示「🎤 聽得到 · 已調音」，要重來按「重新檢查」。
                  沒有麥克風或不想開，選「只看不判定」照樣跟著彈。
                </>,
              ],
              [
                '跟著刷',
                <>
                  看和弦圖按好，跟著節拍和刷法換和弦；麥克風開著時會判斷每次換和弦是準、早還是晚。TAB 指彈開好曲子就是光軌、TAB 和指板，
                  選等待或節奏後按「開始練習」直接開始。跟不上就把速度調慢；彈完一首可以按「再練一次」，或「放慢再練」慢一點再來。
                </>,
              ],
            ]}
          />
        )}
      </section>

      <section id="tab">
        <h2>🎼 TAB 指彈：怎麼用</h2>
        <Steps
          items={[
            [
              '先玩示範曲',
              <>
                到<Link to="/tab?demo=1">TAB 指彈</Link>（導覽列「練習」裡的「TAB 指彈」卡片），示範曲〈歡樂頌〉已經編成{label}彈得到的版本。音符是發光的圓點，沿著弦往左飛向判定線，
                圓點裡的數字是第幾格（0 是空弦），顏色代表用哪根手指。上方的「光軌」會把你彈中的音一顆顆點亮。
              </>,
            ],
            [
              '開始前準備',
              <>
                第一次練習時，練習台上方的「開始前準備」會請你開麥克風、撥一根空弦（吉他 6 弦、烏克麗麗 1 弦），確認聽得到、音有沒有準
                {profile.id === 'ukulele' ? '；烏克麗麗在這裡選 4 弦是高音 G 還是低音 G，每次練習前也會提醒你調音' : ''}。之後只留一行狀態，點「重新檢查」再打開。
              </>,
            ],
            [
              '選練法和模式，按「開始練習」',
              <>
                「旋律」只彈主旋律，「和弦」加上和弦，「照原譜」照檔案原本的編排。「等待」模式停下來等你彈對；「節奏」模式不停，用麥克風聽你彈，
                判定準、早、晚並計分與連擊（建議戴耳機，免得麥克風聽到伴奏）。按「開始練習」就直接開始，練完可以「再練一次」或「放慢再練」。
              </>,
            ],
            [
              '沒有麥克風也能練',
              <>按「顯示指板」打開下方的指板，直接點格子彈；或在開始前準備選「只看不判定」，跟著播放看譜。</>,
            ],
            [
              '換一首',
              <>
                開 Guitar Pro、MusicXML 等 TAB 檔，或從「我的曲子」挑一首；沒有譜就按「從音檔或 YouTube 轉譜」，在瀏覽器裡用 AI 把錄音轉成譜，存到我的曲子再回來練。
                {profile.id === 'ukulele' && '彈低音 G 的烏克麗麗，在「開始前準備」把「4 弦」切到低音 G（調音器選「烏克麗麗・低音 G」也可以），編曲、指板和判定都會照低音 G。'}
              </>,
            ],
            [
              '看紀錄',
              <>
                每一輪的成績記在這個瀏覽器，到<Link to="/practice">練習紀錄</Link>看每首曲子的最佳與最近成績，也看得到和弦跟彈的摘要。
              </>,
            ],
          ]}
        />
      </section>

      <section id="chord-sheet">
        <h2>📝 和弦譜怎麼寫</h2>
        <p>和弦譜是純文字，寫法以常見的 ChordPro 格式為基礎，只用到其中一小部分：</p>
        <pre className="os-code">
          <code>{SHEET_EXAMPLE}</code>
        </pre>
        <ul>
          <li>
            <code>[C]一閃一閃</code>：和弦寫在方括號裡，放在要換和弦的那個字前面，中文、英文歌詞都可以。
          </li>
          <li>
            <code>| C | F C | G |</code>：以 <code>|</code> 開頭的是小節行，用 <code>|</code> 分小節；一小節裡寫兩個和弦就各彈半小節，
            空的小節代表前一個和弦繼續彈。
          </li>
          <li>
            <code>{'{title: 歌名}'}</code>、<code>{'{key: G}'}</code>、<code>{'{capo: 2}'}</code>、<code>{'{tempo: 90}'}</code>
            ：一行寫一項，分別是歌名、調、移調夾夾第幾格、速度（每分鐘幾拍）。也可以寫 <code>{'{artist: 歌手}'}</code>、
            <code>{'{time: 3/4}'}</code>。
          </li>
          <li>
            <code>[副歌]</code>、<code>主歌:</code> 或 <code>{'{chorus}'}</code> 是段落標籤；<code># …</code> 或{' '}
            <code>{'{comment: …}'}</code> 是註解，不影響和弦。
          </li>
          <li>看不懂的和弦不會讓整份譜壞掉，會照原樣留著，跟彈時跳過。和弦寫在歌詞上一行、用空白對齊的格式目前不支援。</li>
        </ul>
      </section>

      <section id="privacy">
        <h2>🔒 隱私與安全</h2>
        <ul>
          <li>
            {synced ? (
              <>
                <strong>和弦譜私人同步到你的帳號：</strong>你存的和弦譜放在瀏覽器裡（IndexedDB），也私人保存在你的帳號裡，只有你看得到。
                換裝置登入同一個帳號就看得到；在清單上刪除會連帳號裡的一起刪。
              </>
            ) : (
              <>
                <strong>和弦譜只存在這台裝置：</strong>你存的和弦譜放在瀏覽器裡（IndexedDB），不會上傳到伺服器。可以在清單上刪除，
                或清除瀏覽器的網站資料一次刪除；換裝置、換瀏覽器或用無痕視窗就看不到，重要的譜請自己留一份。
              </>
            )}
          </li>
          <li>
            <strong>麥克風聲音不上傳：</strong>調音器、和弦跟彈與 TAB 指彈（都在「開始前準備」按「開啟麥克風」之後）只在你的瀏覽器裡即時分析聲音，不會錄成檔案，也不會上傳到伺服器；離開頁面就關掉麥克風。
          </li>
          <li>
            <strong>設定與成績記在瀏覽器：</strong>你選的樂器、調音器的定弦、跟彈的設定與 TAB 指彈的成績存在這個瀏覽器裡，方便下次接著用，不會上傳。
          </li>
          <li>
            <strong>不需要帳號：</strong>不收集姓名或 email。詳見<Link to="/privacy">隱私權政策</Link>。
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
          <summary>和弦譜從哪裡來？</summary>
          <p>
            示範曲〈小星星〉可以直接練；其他歌請貼上你手邊的和弦譜，網路上找到的或自己寫的都可以，照<a href="#chord-sheet">上面的寫法</a>
            稍微整理就能用。
          </p>
        </details>
        <details>
          <summary>換手機或電腦，和弦譜還在嗎？</summary>
          <p>
            {synced
              ? '在。你登入了，和弦譜會私人同步到你的帳號，換裝置登入同一個帳號就看得到。'
              : '沒登入時不在。和弦譜只存在這台裝置的瀏覽器裡，不會上傳，所以換裝置、換瀏覽器或清除網站資料就看不到。重要的譜請另外留一份文字。'}
          </p>
        </details>
        <details>
          <summary>F 這種封閉和弦按不出來怎麼辦？</summary>
          <p>打開簡化，把難按的和弦換成好按的按法；或照建議夾移調夾，用比較簡單的和弦彈同一個調。</p>
        </details>
        <details>
          <summary>手機可以用嗎？</summary>
          <p>可以。調音器需要允許網站使用麥克風；周圍太吵時，把手機靠近琴再彈一次。</p>
        </details>
        <details>
          <summary>沒有譜，可以把錄音轉成譜嗎？</summary>
          <p>
            可以。到<Link to="/tab">TAB 指彈</Link>按「從音檔或 YouTube 轉譜」，上傳你有權使用的音檔，或貼上 YouTube 影片網址邊播邊錄下聲音，
            在瀏覽器裡用 AI 轉譜（音檔不會上傳）。存到我的曲子後就直接在 TAB 指彈用{label}練。轉譜還在原型階段，{label}獨奏、乾淨的錄音效果最好。
          </p>
        </details>
        <details>
          <summary>吉他和烏克麗麗可以切換嗎？</summary>
          <p>可以，在最上面的「樂器」選單切換，和弦圖、TAB 指彈與練習紀錄會跟著換成那把琴。調音器的定弦在調音器頁另外選，沒選過時是吉他標準定弦。</p>
        </details>
      </section>

      <section id="piano">
        <h2>🎹 彈鋼琴？</h2>
        <p>
          在最上面的「樂器」選單換成鋼琴，就會回到鋼琴模式：看著瀑布音符跟著彈，或用 yt2MIDI 找 MIDI。
          鋼琴模式的練習頁只練鋼琴；要把 MIDI 編成吉他、烏克麗麗彈得到的版本，請換到吉他或烏克麗麗模式，在「TAB 指彈」打開。
        </p>
      </section>

      <OpenSourceSection name={name} />
    </article>
  );
}
