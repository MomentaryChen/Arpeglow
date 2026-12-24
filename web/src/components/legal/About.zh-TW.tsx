import { Link } from '../../router';
import type { SiteConfig } from '../../types';
import { GitHubIcon } from '../GitHubIcon';
import { Icon } from '../Icon';
import { Contact, Page } from './shared';

/** 關於本站。改了要一起改 About.en.tsx */
export default function About({ config }: { config: SiteConfig }) {
  return (
    <Page title={`關於 ${config.siteName}`} config={config}>
      <p>
        {config.siteName} 陪你從找曲子到彈出來：彈鋼琴可以看著五線譜或瀑布音符練習、找 MIDI、把音檔轉成 MIDI；彈吉他、烏克麗麗可以用調音器調音，
        看著和弦譜與和弦圖跟著刷，在「TAB 指彈」玩節奏遊戲，也能把音檔轉成譜來練。每種樂器都有自己的練習頁與練習紀錄。其中「yt2MIDI 找曲子」是一個<strong>搜尋與導連工具</strong>：輸入歌名後，透過 YouTube API 服務搜尋 YouTube
        上的 MIDI、鋼琴教學影片，並從影片說明中擷取作者附上的連結，方便你找到原始來源。找不到 MIDI 時，可以用音檔轉 MIDI
        在瀏覽器裡自己轉一份，再試聽、跟著練習。
      </p>
      <p>
        想知道有哪些功能、該怎麼操作，請看<Link to="/intro">功能介紹</Link>。
      </p>
      {/* 初衷：草稿文字，請依自己的故事修改 */}
      <h2>為什麼做這個網站</h2>
      <p>
        想練一首曲子時，常常會在 YouTube 看到很棒的 Synthesia 鋼琴影片，作者也大方地在說明欄附上 MIDI。
        但這些連結散落在一部部影片的說明裡，要一個個點開、往下捲才找得到，還不知道哪些真的能下載、能不能自由使用。
      </p>
      <p>
        所以我做了 yt2MIDI：把「找 MIDI」這件事變簡單，同時把功勞和流量留給原本的創作者。
        本站只幫你找到連結，檔案永遠從作者提供的來源下載，希望能讓更多人開始彈自己喜歡的歌。
        後來又加上音檔轉 MIDI 和練琴，網站改名為 {config.siteName}，yt2MIDI 留下來當找曲子功能的名字。之後也開始支援吉他和烏克麗麗：調音器、跟著和弦譜刷的和弦練習，以及 TAB 指彈的節奏遊戲。
      </p>
      <h2 id="contact">聯絡我</h2>
      <p>有建議、想合作、發現 bug，或只是想打聲招呼，都歡迎跟我聯絡：</p>
      <ul className="contact-list">
        <li>
          <Icon name="mail" size={18} /> Email：<Contact config={config} />
        </li>
        {config.contactGithub && (
          <li>
            <GitHubIcon size={18} /> GitHub：{' '}
            <a href={config.contactGithub} target="_blank" rel="noreferrer">
              {config.contactGithub.replace(/^https:\/\/(www\.)?/, '')}
            </a>
          </li>
        )}
      </ul>
      <h2>本站不做什麼</h2>
      <ul>
        <li>
          本站<strong>不託管、不轉載</strong>任何 MIDI 或音樂檔案供人下載：搜尋結果裡的檔案一律從作者提供的來源下載。
          如果你選擇登入，你自己的曲子、和弦譜等會同步到你的帳號，那是只有你看得到的私人空間，不會公開，也不會分享給其他人（見
          <Link to="/privacy">隱私權政策</Link>）。
        </li>
        <li>連結來自影片說明中的第三方公開資訊，本站<strong>不保證</strong>其授權狀態、正確性或安全性。</li>
        <li>影片由 YouTube 播放器直接播放，內容與說明的權利屬於各影片作者。</li>
      </ul>
      <h2>點連結前的安全檢查</h2>
      <ul>
        <li>點影片說明中的連結時，本站會先顯示「即將離開本站」確認視窗，列出真正的目的地網域。</li>
        <li>
          短網址（例如 bit.ly、tinyurl）會由本站伺服器先展開，讓你在前往前看到真正的目的地；確認後會直接前往展開後的網址。
        </li>
        <li>
          會提醒的情況：網址直接使用 IP、含國際化字元（xn--）的網域、網址夾帶帳號密碼格式、指向執行檔（.exe、.apk 等）、
          非標準連接埠、未加密連線，以及被本站封鎖的連結。
        </li>
        <li>
          <strong>這只是基本檢查</strong>，無法辨識放在正常網站（例如雲端硬碟）上的惡意檔案，也不代表連結內容安全或合法。
        </li>
      </ul>
      <h2>標記與排序怎麼來的</h2>
      <ul>
        <li>「MIDI 連結」「下載連結」：依連結網址與說明文字自動判斷。</li>
        <li>
          「作者標示：公有領域 / CC 授權 / 可自由使用」：影片說明中出現相關字眼時自動標示，
          <strong>只代表作者的聲明</strong>，本站無法確認。
        </li>
        <li>「YouTube 標示 CC BY」：影片在 YouTube 上的授權設定，這是影片本身的授權，不一定涵蓋說明中的 MIDI 檔。</li>
        <li>
          「自由授權網站連結」：說明中的 MIDI 連結指向聲明採自由授權或公有領域政策的網站（目前為 Mutopia Project、IMSLP）。
          實際授權仍以該網站每個作品頁面的標示為準。
        </li>
        <li>預設排序：授權資訊明確的優先，其次是有 MIDI 連結的，再依讚數與觀看數。</li>
      </ul>
      <h2>發現問題？</h2>
      <p>
        每部影片與每個連結旁都有「檢舉」按鈕；權利人也可以寫信到 <Contact config={config} />
        。處理方式見 <Link to="/terms">服務條款</Link>的「檢舉與下架」。
      </p>
      <h2>原始碼公開</h2>
      <p>
        {config.siteName} 的程式碼公開在 GitHub，從 v3.0.0 起採 FSL-1.1-ALv2 授權（原始碼公開，發布滿兩年的版本可改依 Apache-2.0 使用），歡迎查看、自架或參與貢獻。授權重點、技術架構與使用到的第三方元件見
        <Link to="/intro#open-source">介紹頁的「原始碼公開」</Link>。
      </p>
      <h2>版本</h2>
      <p>
        目前版本：<code>v{__APP_VERSION__}</code>
      </p>
    </Page>
  );
}
