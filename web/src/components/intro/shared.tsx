import { useEffect, useRef, useState, type ReactNode } from 'react';
import { demoMediaUrl } from '../../demoMedia';
import { Link } from '../../router';
import { GitHubIcon, REPO_URL } from '../GitHubIcon';
import { PROVIDERS } from '../../transcribe/aiProviders';

/** 介紹頁三種樂器共用的零件：步驟、示範短片、目錄、「示意」標籤、原始碼公開 */

/** 執行時用到的第三方元件；更新依賴時請一併確認授權 */
const THIRD_PARTY: { name: string; url: string; use: string; license: string }[] = [
  { name: 'Spotify Basic Pitch', url: 'https://github.com/spotify/basic-pitch-ts', use: '音檔轉 MIDI 的模型與推論', license: 'Apache-2.0' },
  { name: 'TensorFlow.js', url: 'https://github.com/tensorflow/tfjs', use: '在瀏覽器執行模型（WebGL / CPU）', license: 'Apache-2.0' },
  { name: 'React', url: 'https://react.dev/', use: '前端介面', license: 'MIT' },
  { name: 'VexFlow', url: 'https://www.vexflow.com/', use: '五線譜與全譜排版', license: 'MIT' },
  { name: 'Bravura', url: 'https://github.com/steinbergmedia/bravura', use: '示範譜的譜號、拍號與符頭的外框', license: 'SIL OFL 1.1' },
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

export function ext(href: string, children: ReactNode) {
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
export function DemoClip({ file, label }: { file: string; label: string }) {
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

export function Steps({ items }: { items: [title: string, body: ReactNode][] }) {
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

export type TocItem = [id: string, label: string];

/** 本頁目錄：桌面上的一排書籤 */
export function Toc({ items }: { items: TocItem[] }) {
  return (
    <nav className="in-toc" aria-label="本頁目錄">
      {items.map(([id, label]) => (
        <a key={id} href={`#${id}`}>
          {label}
        </a>
      ))}
    </nav>
  );
}

/** 編出來的成績、判定一定要掛這個 */
export function Sample({ children }: { children?: ReactNode }) {
  return (
    <p className="in-sample">
      <b>示意</b> {children}
    </p>
  );
}

export function Faq({ items }: { items: [q: string, a: ReactNode][] }) {
  return (
    <section id="faq" className="in-sheet">
      <h2>常見問題</h2>
      {items.map(([q, a]) => (
        <details key={q}>
          <summary>{q}</summary>
          <p>{a}</p>
        </details>
      ))}
    </section>
  );
}

/** 原始碼公開：兩種模式共用（頁尾與關於本站都連到 /intro#open-source） */
export function OpenSourceSection({ name }: { name: string }) {
  return (
    <section id="open-source" className="in-sheet">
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
      <p>需要 Node.js 22、pnpm 與一組 YouTube Data API 金鑰；資料庫可用 Docker 啟動。</p>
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

/** 選用的「AI 校正」：轉譜頁與和弦譜編輯頁共用同一套說明，服務名單讀 PROVIDERS，加減服務時不用改這裡 */
export function AiNote({ what }: { what: string }) {
  return (
    <details>
      <summary>可以請自己的 AI 幫忙校正嗎？</summary>
      <p>
        可以，這是選用的「AI 校正」，會列出{what}。用你自己的 API key（{PROVIDERS.map((p) => p.label).join('、')}），或複製 prompt 貼到你平常用的 AI。每一項都說明理由，你勾選的才會套用，也能復原。AI
        聽不到原曲，會猜錯，請彈彈看再決定。
      </p>
    </details>
  );
}

export function AiPrivacy({ sends }: { sends: string }) {
  return (
    <li>
      <strong>AI 校正由你決定：</strong>按下「開始校正」，才會從你的瀏覽器直接傳給你選的 AI 服務：{sends}。你的 API key 不會傳給本站。
    </li>
  );
}
