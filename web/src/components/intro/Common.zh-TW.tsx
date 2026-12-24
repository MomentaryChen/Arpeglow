import { Link } from '../../router';
import { GitHubIcon, REPO_URL } from '../GitHubIcon';
import { aiServiceNames, ext, ThirdPartyTable } from './shared';

/** 介紹頁三種樂器都有的段落。改了要一起改 Common.en.tsx */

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
      <ThirdPartyTable />
      <p className="muted small">完整的依賴清單見原始碼中的 package.json；各元件依其各自的授權使用。</p>

      <p>
        目前版本：<code>v{__APP_VERSION__}</code> · {ext(`${REPO_URL}/blob/main/CHANGELOG.md`, '更新紀錄')} ·{' '}
        {ext(`${REPO_URL}/releases`, 'Releases')}
      </p>
    </section>
  );
}

/** 選用的「AI 校正」：轉譜頁與和弦譜編輯頁共用同一套說明 */
export function AiNote({ what }: { what: string }) {
  return (
    <details>
      <summary>可以請自己的 AI 幫忙校正嗎？</summary>
      <p>
        可以，這是選用的「AI 校正」，會列出{what}。用你自己的 API key（{aiServiceNames()}），或複製 prompt 貼到你平常用的 AI。每一項都說明理由，你勾選的才會套用，也能復原。AI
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
