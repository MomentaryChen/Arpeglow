import { Link } from '../router';
import type { SiteConfig } from '../types';

/** 原始碼位置（與 NOTICE 一致） */
export const REPO_URL = 'https://github.com/MomentaryChen/yt2MIDI';

/** 執行時用到的第三方元件；更新依賴時請一併確認授權 */
const THIRD_PARTY: { name: string; url: string; use: string; license: string }[] = [
  { name: 'Spotify Basic Pitch', url: 'https://github.com/spotify/basic-pitch-ts', use: '音檔轉 MIDI 的模型與推論', license: 'Apache-2.0' },
  { name: 'TensorFlow.js', url: 'https://github.com/tensorflow/tfjs', use: '在瀏覽器執行模型（WebGL / CPU）', license: 'Apache-2.0' },
  { name: 'React', url: 'https://react.dev/', use: '前端介面', license: 'MIT' },
  { name: 'VexFlow', url: 'https://www.vexflow.com/', use: '五線譜繪製', license: 'MIT' },
  { name: '@tonejs/midi', url: 'https://github.com/Tonejs/Midi', use: '讀寫 MIDI 檔', license: 'MIT' },
  { name: 'node-qrcode', url: 'https://github.com/soldair/node-qrcode', use: 'QR Code 產生', license: 'MIT' },
  { name: 'Fastify', url: 'https://fastify.dev/', use: '後端 API 伺服器', license: 'MIT' },
  { name: 'node-postgres', url: 'https://node-postgres.com/', use: 'PostgreSQL 連線', license: 'MIT' },
  {
    name: 'Salamander Grand Piano V3（Alexander Holm）',
    url: 'https://github.com/Tonejs/audio/tree/master/salamander',
    use: 'MIDI 試聽的鋼琴音色（已轉單聲道、裁短並重新壓縮）',
    license: 'CC BY 3.0',
  },
];

function GitHubIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="currentColor">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}

export function OpenSourcePage({ config }: { config: SiteConfig }) {
  return (
    <article className="legal open-source">
      <h1>開放原始碼</h1>
      <p>
        {config.siteName} 是開放原始碼專案，前端、後端、音檔轉 MIDI 與管理後台的程式碼全部公開在 GitHub，以{' '}
        <a href={`${REPO_URL}/blob/main/LICENSE`} target="_blank" rel="noreferrer">
          Apache License 2.0
        </a>{' '}
        授權。你可以閱讀、修改、自己架一個，也歡迎一起把它變得更好。
      </p>
      <div className="os-actions">
        <a className="btn primary" href={REPO_URL} target="_blank" rel="noreferrer">
          <GitHubIcon /> 在 GitHub 查看原始碼
        </a>
        <a className="btn" href={`${REPO_URL}/issues`} target="_blank" rel="noreferrer">
          回報問題 / 提建議
        </a>
      </div>

      <h2>授權重點</h2>
      <p className="muted small">以下是白話摘要，實際權利義務以 LICENSE 全文為準。</p>
      <ul>
        <li>
          <strong>可以</strong>：個人或商業使用、修改、散布，以及在你自己的專案中使用。
        </li>
        <li>
          <strong>需要</strong>：散布時附上 LICENSE 與{' '}
          <a href={`${REPO_URL}/blob/main/NOTICE`} target="_blank" rel="noreferrer">
            NOTICE
          </a>
          ，並在修改過的檔案註明有變更。
        </li>
        <li>
          <strong>附帶</strong>：貢獻者授予的專利使用權；但若你對本專案提起專利訴訟，這項專利授權就會終止。
        </li>
        <li>
          <strong>不提供</strong>：任何擔保；也不授權使用專案名稱或商標。
        </li>
        <li>v1.1.0 以前（含）發布的版本採 MIT 授權，那些版本仍可依 MIT 使用。</li>
        <li>
          授權只涵蓋本專案的程式碼，<strong>不包含</strong>站上列出的 YouTube 影片與 MIDI 檔，它們的權利屬於各自的作者。
        </li>
      </ul>

      <h2>技術架構</h2>
      <ul>
        <li>前端：React + TypeScript，以 Vite 建置。</li>
        <li>後端：Node.js + Fastify，PostgreSQL 存放搜尋快取與使用統計，透過 YouTube Data API 搜尋影片。</li>
        <li>
          音檔轉 MIDI：Spotify Basic Pitch 模型以 TensorFlow.js 在<strong>你的瀏覽器</strong>裡執行，音檔不會上傳到伺服器。
        </li>
        <li>部署：一個 Docker 映像檔（後端 + 前端靜態檔），搭配 Docker Compose 與 PostgreSQL。</li>
      </ul>

      <h2>自己架一個</h2>
      <p>需要 Node.js 22 與一組 YouTube Data API 金鑰；資料庫可用 Docker 啟動。</p>
      <pre className="os-code">
        <code>{`git clone ${REPO_URL}.git
cd yt2MIDI
npm install
npm run db:up   # 本機 PostgreSQL（選用）
npm run dev     # http://localhost:5173`}</code>
      </pre>
      <p>
        正式部署、環境變數與管理後台設定請看{' '}
        <a href={`${REPO_URL}#readme`} target="_blank" rel="noreferrer">
          README
        </a>
        。
      </p>

      <h2>參與貢獻</h2>
      <ul>
        <li>
          發現 bug 或有想法：到{' '}
          <a href={`${REPO_URL}/issues`} target="_blank" rel="noreferrer">
            GitHub Issues
          </a>{' '}
          開一個 issue，附上重現步驟或截圖會很有幫助。
        </li>
        <li>
          想改程式：fork 後從 <code>develop</code> 開分支，送 Pull Request 回 <code>develop</code>；送出前請先跑過{' '}
          <code>npm test</code>。
        </li>
        <li>
          安全性問題請<strong>不要</strong>公開發 issue，改用<Link to="/about">關於本站</Link>裡的聯絡方式私下告知。
        </li>
      </ul>

      <h2>致謝與第三方元件</h2>
      <p>本站站在許多開源專案的肩膀上，感謝這些作者：</p>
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
                <td>
                  <a href={p.url} target="_blank" rel="noreferrer">
                    {p.name}
                  </a>
                </td>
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

      <h2>版本</h2>
      <p>
        目前版本：<code>v{__APP_VERSION__}</code> ·{' '}
        <a href={`${REPO_URL}/blob/main/CHANGELOG.md`} target="_blank" rel="noreferrer">
          更新紀錄
        </a>{' '}
        ·{' '}
        <a href={`${REPO_URL}/releases`} target="_blank" rel="noreferrer">
          Releases
        </a>
      </p>

      <p className="muted small">
        <Link to="/about">← 關於本站</Link>
      </p>
    </article>
  );
}
