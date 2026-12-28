import { useState, type ReactNode } from 'react';
import { deleteMyData, peekVisitorId } from '../api';
import { HistorySettings } from '../history/HistorySettings';
import { Link } from '../router';
import { GitHubIcon } from './GitHubIcon';
import { Icon } from './Icon';
import { PROVIDERS } from '../transcribe/aiProviders';
import type { SiteConfig } from '../types';

/**
 * 法律頁面（草稿，上線前請由律師審閱）。
 * 營運者名稱、聯絡信箱、準據法一律從後端設定讀取，未設定時顯示明顯的「未設定」，不自行編造。
 */

const YT_TERMS = 'https://www.youtube.com/t/terms';
/** 「AI 校正」能選的服務，依營運地列出 */
const aiServicesIn = (place: string) => PROVIDERS.filter((p) => p.place === place).map((p) => (p.label === p.company ? p.label : `${p.label}（${p.company}）`)).join('、');

const GOOGLE_PRIVACY = 'http://www.google.com/policies/privacy';

function Missing({ what }: { what: string }) {
  return <span className="missing">【{what}：未設定】</span>;
}

function Contact({ config }: { config: SiteConfig }) {
  return config.contactEmail ? (
    <a href={`mailto:${config.contactEmail}`}>{config.contactEmail}</a>
  ) : (
    <Missing what="聯絡信箱 CONTACT_EMAIL" />
  );
}

function Operator({ config }: { config: SiteConfig }) {
  return config.operatorName ? <>{config.operatorName}</> : <Missing what="營運者名稱 OPERATOR_NAME" />;
}

function Page({ title, config, children }: { title: string; config: SiteConfig; children: ReactNode }) {
  return (
    <article className="legal">
      <h1>{title}</h1>
      <p className="muted small">
        生效日期：{config.legalEffectiveDate ?? <Missing what="生效日期 LEGAL_EFFECTIVE_DATE" />}
      </p>
      {children}
      <p className="muted small">
        <Link to="/">← 回首頁</Link>
      </p>
    </article>
  );
}

export function AboutPage({ config }: { config: SiteConfig }) {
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

export function TermsPage({ config }: { config: SiteConfig }) {
  return (
    <Page title="服務條款" config={config}>
      <p className="draft">本條款為草稿，正式上線前應由法律專業人士審閱。</p>
      <h2>1. 同意條款</h2>
      <p>
        {config.siteName}（以下稱「本站」，營運者：<Operator config={config} />
        ）使用 YouTube API 服務。<strong>使用本站即表示你同意受 </strong>
        <a href={YT_TERMS} target="_blank" rel="noreferrer">
          YouTube 服務條款
        </a>
        <strong> 約束</strong>，並同意本條款與本站<Link to="/privacy">隱私權政策</Link>。
      </p>
      <h2>2. 服務性質</h2>
      <ul>
        <li>
          <strong>搜尋與導連</strong>：本站顯示 YouTube 搜尋結果、嵌入 YouTube 播放器，並列出影片說明中的原始來源連結，
          用來找鋼琴的 MIDI，以及吉他、烏克麗麗的和弦譜與 TAB。本站不託管、不轉載這些 MIDI、音樂檔案、和弦譜或 TAB 供人下載
          （你登入後同步到自己帳號的內容見第 5 條）。
        </li>
        <li>
          <strong>練習工具</strong>：MIDI 試聽與跟彈練習、「音檔轉 MIDI」（見第 4 條）、和弦譜的跟彈與試聽、調音器，以及吉他、烏克麗麗的 TAB
          練習。這些工具在你的瀏覽器裡執行；跟彈練習分數等資料的處理方式見<Link to="/privacy">隱私權政策</Link>。
        </li>
        <li>
          <strong>和弦譜</strong>：你貼上、自行編寫或匯入的和弦譜只存在你的裝置上；只有在你登入時，才會同步到你的帳號（第 5 條）。從影片說明匯入和弦時，本站伺服器只在你要求時即時取得說明中的和弦並交給你，
          不儲存、也不記錄這些文字。和弦譜的授權狀態本站不保證；使用、改編或分享任何和弦譜前，你應自行向原作者或權利人確認授權。
        </li>
        <li>
          <strong>麥克風</strong>：只在你使用需要麥克風的功能、並在瀏覽器詢問時允許之後才開啟：調音器、跟彈時你開啟的麥克風、吉他與烏克麗麗的節奏模式（按下開始練習時開啟，練習結束就關閉）、和弦跟彈與「TAB 指彈」的「開始前準備」，以及和弦跟彈的「聽我彈」。
          這些功能的聲音只在你的瀏覽器裡即時分析，不會錄成檔案，也不會上傳到伺服器，詳見<Link to="/privacy">隱私權政策</Link>；錄下 YouTube 影片聲音時改用麥克風錄音的情況，見第 4 條。
        </li>
      </ul>
      <h2>3. 第三方連結與授權</h2>
      <ul>
        <li>連結來自第三方公開資訊，本站不儲存檔案，也不保證其授權狀態、正確性、可用性或安全性。</li>
        <li>授權相關標記為自動偵測的作者聲明，不構成本站的保證或法律意見。</li>
        <li>「免費」「付費」等標記，以及和弦譜、TAB 等譜的類型，都是自動偵測的結果，可能有誤，本站不保證其正確性。</li>
        <li>
          點連結前的安全檢查只能降低風險，不保證目的地網站或檔案安全；檢查顯示「未發現異常」不代表內容安全。
        </li>
        <li>下載、使用、改編或散布任何檔案前，你應自行向原作者或權利人確認授權。</li>
      </ul>
      <h2>4. 音檔轉 MIDI</h2>
      <ul>
        <li>
          「音檔轉 MIDI」只轉換你自己選擇的音檔，或你自己錄下的影片聲音（見下一項）。轉換在你的瀏覽器裡完成，音檔不會上傳到本站伺服器。轉出的 MIDI 也不會上傳；只有在你把它存到「我的曲子」並且登入時，
          才會以私人方式同步到你的帳號（第 5 條）。本站不會公開或散布它們。
        </li>
        <li>
          <strong>錄下 YouTube 影片的聲音</strong>：你可以從搜尋結果開啟一部影片的轉譜頁（吉他、烏克麗麗模式則貼上影片網址），選擇在你的瀏覽器裡錄下這部影片播放時的聲音並轉成 MIDI。
          電腦版的 Chrome 與 Edge 直接錄下分頁的聲音：錄音只在你按下錄音按鈕、並在瀏覽器的分享畫面視窗中選擇分享這個分頁與它的音訊之後才開始。
          其他瀏覽器（例如 Firefox、Safari 與手機）無法錄下分頁的聲音，改用麥克風錄下喇叭播出的影片聲音：本站會先顯示提示，在你確認並允許使用麥克風之後才開始錄音，
          麥克風也可能錄到周圍的聲音（例如說話聲）。影片由嵌入的 YouTube 播放器照常播放，錄到的聲音只暫存在瀏覽器的記憶體裡用來轉譜，錄完就關閉麥克風，不會存成檔案，也不會上傳到本站伺服器。
          本站伺服器不會從 YouTube 下載任何影片或音訊。留下來的只有轉出的音符與 MIDI，而且只在你下載，或存到「我的曲子」時（登入時以私人方式同步到你的帳號，第 5 條）；
          本站不會依影片建立或提供共用的轉譜資料。這個功能只供你個人練習使用：你應自行確認你有權這樣使用該影片的內容，
          而你使用 YouTube 時仍須遵守 YouTube 服務條款。
        </li>
        <li>
          <strong>AI 校正（選用）</strong>：你可以用自己的 AI 服務檢查轉譜結果，或檢查和弦譜的和弦。只有在你按下「開始校正」，或自己把 prompt 貼給 AI 時，轉譜的音符資料或和弦資料（不含歌詞）才會傳給你選的那個 AI 服務；
          使用該服務須遵守它的條款，費用由你自行負擔。AI 可能判斷錯誤，本站不保證校正結果正確。
        </li>
        <li>你保證你有權使用所選擇或錄下的音訊，例如你自己的演奏或作品、已取得授權的錄音，或屬於公有領域的內容。</li>
        <li>
          轉出的 MIDI 會重現原曲的旋律與和聲。原曲受著作權保護時，轉出的 MIDI 可能構成該曲的重製或改作，只應在法律允許的範圍內使用（例如個人非營利的練習）；
          公開分享、上傳、販售或其他商業利用前，你應自行取得權利人的授權。
        </li>
        <li>你使用轉出結果的方式，由你自行負責。</li>
      </ul>
      <h2>5. 登入與雲端同步（選用）</h2>
      <ul>
        <li>登入是選用的。不登入也可以使用本站所有的練習與搜尋功能；登入只是讓你在不同裝置之間同步，以及在清除瀏覽器資料後保留資料。</li>
        <li>
          <strong>私人空間</strong>：同步到帳號的內容（例如和弦譜、我的曲子、TAB 檔、練習紀錄）只有登入同一個帳號的你讀得到。本站不提供分享連結、
          不公開、不讓搜尋引擎收錄，也不在不同帳號之間共用內容。
        </li>
        <li>
          <strong>你的保證</strong>：你保證你有權保存你同步的內容，例如自己寫的譜、自己的演奏、已取得授權的檔案，或在法律允許的範圍內為個人練習保存的檔案。
          你同步的內容由你自行負責。
        </li>
        <li>每個帳號的儲存空間有上限；超過時無法再新增同步的內容。本站可能為了維持服務調整上限。</li>
        <li>本站會盡力保存同步的資料，但不保證資料永遠不會遺失；重要的資料請自行用帳號頁的「匯出」另外保存一份。</li>
        <li>你可以隨時在帳號頁刪除帳號，帳號與同步的資料會立即刪除，無法復原（見<Link to="/privacy">隱私權政策</Link>）。</li>
      </ul>
      <h2>6. 使用規範</h2>
      <ul>
        <li>不得以自動化程式大量查詢、干擾本站運作，或規避頻率限制。</li>
        <li>為維持服務與 YouTube API 配額，本站對每位使用者與全站每日的新搜尋次數設有上限。</li>
        <li>不得濫用檢舉功能。</li>
      </ul>
      <h2>7. 檢舉與下架</h2>
      <ol>
        <li>
          使用影片或連結旁的「檢舉」按鈕，或寫信至 <Contact config={config} />
          。權利人請提供：作品名稱、你的權利說明、要移除的影片或連結網址、聯絡方式。
        </li>
        <li>本站會在收到通知後 {config.takedownResponseDays} 個工作天內審核。</li>
        <li>
          確認後，相關的影片、連結、頻道或網域會加入封鎖清單，從搜尋結果與推薦影片（含精選）中移除（立即生效；瀏覽器快取最多 1 分鐘）。
        </li>
        <li>檢舉不會自動移除內容，皆經人工審核，以避免被濫用。</li>
        <li>影片本身由 YouTube 託管；若要移除 YouTube 上的影片，請另向 YouTube 提出著作權申訴。</li>
        <li>
          <strong>使用者同步的內容</strong>：權利人認為使用者同步到帳號的內容侵害其權利時，也透過上述管道通知。本站收到有效的通知後，
          會移除或停止存取該內容，並以帳號頁的站內通知告知該使用者是哪一個項目及原因（本站沒有使用者的 Email）。被移除的項目不能再同步到帳號。處理通知時，管理者只能用帳號代號查看該帳號項目的標題、大小與時間，不會看內容。
        </li>
        <li>
          <strong>反覆侵權</strong>：經確認多次侵權的使用者，本站會終止其帳號並刪除帳號中的內容；之後無法再以同一個登入身分登入。
        </li>
        <li>
          以上通知及取下的程序，是依我國《著作權法》第六章之一關於網路服務提供者責任限制的規定而設計。本條款不構成法律意見。
        </li>
      </ol>
      <h2>8. 免責聲明</h2>
      <p>
        本站依「現狀」提供服務，不保證服務不中斷或無錯誤。對於因使用第三方連結或檔案所生的任何損害，本站在法律允許的範圍內不負責任。
      </p>
      <h2>9. 準據法</h2>
      <p>{config.governingLaw ?? <Missing what="準據法 GOVERNING_LAW" />}</p>
      <h2>10. 條款修改</h2>
      <p>本站可能修改本條款；重大修改時會在你下次使用時再次請你同意。</p>
    </Page>
  );
}

export function PrivacyPage({ config }: { config: SiteConfig }) {
  const [deleted, setDeleted] = useState<string | null>(null);
  const [vid, setVid] = useState(() => peekVisitorId());

  async function onDelete() {
    if (!confirm('確定要刪除這個瀏覽器在本站的匿名使用紀錄（包括沒有登入時的跟彈練習分數）嗎？\n登入帳號的資料不會被刪除；要刪除帳號的資料，請到帳號頁刪除帳號。')) return;
    try {
      const r = await deleteMyData();
      setDeleted(
        `已刪除 ${r.events} 筆紀錄${r.practicePlayers ? `、${r.practicePlayers} 個練習人的分數` : ''}，並已移除這個瀏覽器的匿名 ID。帳號的資料沒有變動。`,
      );
      setVid(peekVisitorId());
    } catch {
      setDeleted('刪除失敗，請稍後再試，或寫信與我們聯絡。');
    }
  }

  return (
    <Page title="隱私權政策" config={config}>
      <p className="draft">本政策為草稿，正式上線前應由法律專業人士審閱。</p>
      <h2>1. 我們使用 YouTube API 服務</h2>
      <p>
        本站透過 YouTube API 服務取得搜尋結果與影片資訊。與 YouTube 相關的資料處理受{' '}
        <a href={GOOGLE_PRIVACY} target="_blank" rel="noreferrer">
          Google 隱私權政策
        </a>{' '}
        規範。
      </p>
      <h2>2. 我們收集的資料</h2>
      <ul>
        <li>
          <strong>匿名訪客 ID</strong>：你第一次搜尋，或第一次在「音檔轉 MIDI」開啟 YouTube 影片（貼上網址或打開別人分享的連結）時，本站會先請你同意本政策，同意之前不嵌入影片；同意之後才在你的瀏覽器產生一組隨機 ID，用來計算使用人數。同意之前本站不產生這個 ID，也不記錄任何使用紀錄。它不包含你的姓名、帳號或任何可直接識別你的資料。
        </li>
        <li>
          <strong>使用紀錄</strong>（同意之後才記錄）：進站、搜尋關鍵字、進站時選的樂器與每次搜尋用的樂器（鋼琴、吉他、烏克麗麗；在搜尋結果按「換樂器再找」時，記下的是那次搜尋用的樂器，不一定是你選的樂器）、點開了哪部影片、點了哪個連結，以及瀏覽器版本資訊（User-Agent）。你在「音檔轉 MIDI」與「MIDI 試聽」裡的操作不會被記錄（下面的跟彈練習分數除外），你選的檔案也不會上傳；錄下 YouTube 影片的聲音轉譜時（包括在 Firefox、Safari 與手機上改用麥克風錄下喇叭播出的聲音，可能也會錄到周圍的聲音），錄到的聲音只暫存在瀏覽器的記憶體裡，用完就丟掉，不會存成檔案，也不會上傳到伺服器。在「MIDI 試聽」連接 MIDI 鋼琴時，琴鍵與踏板資料（包括錄下的彈奏）只在你的瀏覽器裡處理，不會上傳到伺服器。使用麥克風時（跟彈練習的麥克風輸入、調音器），聲音只在你的瀏覽器裡即時分析音高，不會錄成檔案，也不會上傳到伺服器。鋼琴練習頁（/midi）只在你按下「開啟麥克風並試音」，或選了麥克風之後按「學（等待）」時才開啟麥克風，不會在開頁面時自己打開；離開那一頁就關閉。和弦跟彈練習模式的「開始前準備」卡片會先說明用途，只有在你按下「開啟麥克風」（或之後狀態列的「開始聽」）之後才開啟麥克風（打開頁面不會自動開啟；試聽模式、找譜與編輯和弦譜的頁面都不使用麥克風）。聲音只在你的裝置上即時分析：在準備卡片撥一根空弦測試時，分析音量與那根弦的音高，用來顯示「聽得到」與音準準不準；跟彈時分析刷弦的時間點，用來顯示換和弦「準」「早了」「晚了」。不會錄音、不會存成檔案，也不會上傳到伺服器；換到試聽、切到別的分頁或離開那一頁就關閉麥克風。「TAB 指彈」（/tab）的「開始前準備」卡片也一樣先說明用途，只有在你按下「開啟麥克風」（或之後狀態列的「開始聽」）之後才開啟麥克風；在卡片撥一根空弦測試時分析音量與音高（顯示「聽得到」與音準），跟彈時分析你彈的音高，用來判斷彈對沒有。麥克風開不了或你選了「只看不判定」時照樣可以播放、跟著看，只是不判斷。不會錄音、不會存成檔案，也不會上傳到伺服器；離開那一頁就關閉麥克風。
        </li>
        <li>
          <strong>跟彈練習分數</strong>（同意之後才記錄）：在鋼琴的「跟彈練習」用等待模式練完一次時，本站會把這次的分數存到伺服器（鋼琴節奏模式，以及吉他、烏克麗麗在「TAB 指彈」練完的成績存在你的瀏覽器，只有在你登入時才會同步到你的帳號，見下面「登入後同步的資料」與第 3 條；用螢幕鍵盤或電腦鍵盤彈的「試玩」，包括那一輪裡只要有一個音是用它們按的，分數只顯示在畫面上，不會存到伺服器，也不記節奏成績與段落熟練度），讓你之後看到每首曲子的歷史與進步：練習人（一組隨機 ID，以及你自願填寫的暱稱）、曲名（檔名；錄下 YouTube 影片聲音轉出的曲子是影片標題，沒有標題時是含影片 ID 的名稱）、曲子的識別碼（由檔案內容算出的雜湊值，無法從它還原檔案；錄下 YouTube 影片聲音轉出的曲子，則是由影片 ID 算出的雜湊值，知道影片 ID 的人可以算出同樣的值）、練的是哪隻手、彈了哪一段、正確率等統計與練習時間。這些資料與匿名訪客 ID 綁在一起，只有使用同一個瀏覽器的你看得到，本站不提供排行榜，也不公開暱稱。檔案本身與琴鍵資料仍然不會上傳。
          如果你登入，這個瀏覽器沒登入時建立的練習人會歸到你的帳號，之後在你登入的其他裝置上也看得到；登入時新增的練習人直接屬於帳號。
          登出後，這個瀏覽器就看不到帳號的練習人（適合共用電腦）。歸到帳號的練習人仍會記著當初建立它的瀏覽器的匿名訪客 ID，
          按下第 7 條的「刪除我的使用紀錄」也不會刪除，要刪除帳號才會一起刪除。
        </li>
        <li>
          <strong>登入帳號（選用）</strong>：只有在你選擇登入時才會建立帳號。登入使用 OpenID Connect（例如 Google），本站只要求最基本的
          <code>openid</code> 權限：本站只收到登入服務給的一組帳號識別碼，<strong>不會收到你的 Email、姓名或大頭貼</strong>，也不會存取你在該服務的任何其他資料。
          帳號記錄：這組識別碼與登入方式、帳號建立與最後使用的時間，以及登入狀態（session；cookie 裡是一組隨機字串，伺服器只存它的雜湊值與期限）。
          <strong>帳號與 session 都不記錄 IP 位址或 User-Agent。</strong>
        </li>
        <li>
          <strong>登入後同步的資料</strong>：登入之後，下面第 3 條說「只在你的裝置上」的這些資料會同步到你的帳號，讓你在不同裝置上使用、清除瀏覽器資料後也還在：
          我的和弦譜、和弦跟彈的練習紀錄、節奏模式的成績（鋼琴、吉他、烏克麗麗）、吉他與烏克麗麗等待模式的成績、鋼琴的段落熟練度、「我的曲子」（MIDI 檔，以及錄下的彈奏的音符資料）、TAB 指彈的檔案，以及「最近看過」的瀏覽紀錄（見第 3 條）；跟彈練習分數則如上一項歸到帳號。
          登入前（或在這些成績開始同步以前）就存在這台裝置上的資料，會先問你要不要併進帳號，你同意之後才上傳。
          本站只存 MIDI、音符資料與文字，<strong>不存任何聲音或錄音</strong>。同步的內容是你的私人空間：只有登入同一個帳號的你讀得到，本站不提供分享連結、
          不公開，也不在不同帳號之間共用（即使是相同的檔案，在每個帳號也是各自一份）。這台裝置的設定（例如延遲校準、MIDI 裝置、主題、各種開關，以及每首曲子上次選的手、學或考、速度）不會同步，仍然只存在這台裝置。
        </li>
        <li>
          <strong>檢舉資料</strong>：你在檢舉表單中自願填寫的說明與聯絡方式，只用於處理該次檢舉。
        </li>
        <li>
          <strong>IP 位址</strong>：只在伺服器記憶體中短暫用於防止濫用（頻率限制），不寫入資料庫或伺服器日誌。
        </li>
        <li>
          <strong>管理後台</strong>：本站管理者登入後台時，系統會記錄管理者的操作與 IP（稽核紀錄）。一般訪客不受影響。
        </li>
      </ul>
      <h2>3. 儲存在你裝置上的資料</h2>
      <p>
        下面說「只在你的裝置上」「不會上傳」的資料，在你沒有登入時都是如此。登入之後，其中的和弦譜、和弦練習紀錄、「我的曲子」、TAB 指彈的檔案與「最近看過」會同步到你的帳號（見第 2 條）；
        其他的設定與紀錄仍然只在這台裝置。第一次在一台已經有這些資料的裝置上登入時，本站會先列出筆數問你：選「併進這個帳號」才會上傳；選「只留在這台裝置」，這台原有的資料就留在這台、不會上傳（帳號裡的資料一樣會同步到這台）。
        登出時可以選擇保留或清除這台裝置上的資料。
      </p>
      <ul>
        <li>
          <strong>同意與身分</strong>：本站在瀏覽器的 localStorage 儲存匿名訪客 ID（<code>yt2midi.visitorId</code>）、你同意本政策的紀錄（
          <code>yt2midi.consent</code>）與跟彈練習目前選的練習人（<code>yt2midi.practicePlayer</code>），都在同意之後才儲存。你登入時，另外記下目前登入的帳號代號（
          <code>arpeglow.accountId</code>，用來發現帳號換了），同步的狀態（同步到哪裡、還沒送出的修改）存在 IndexedDB（資料庫 <code>arpeglow-sync</code>）。
        </li>
        <li>
          <strong>樂器與顯示、播放設定</strong>：你彈的樂器（鋼琴、吉他、烏克麗麗，<code>yt2midi.instrument</code>）只在你選擇樂器或在「你彈什麼？」按下「先不用」時記下；同意本政策之後，進站的使用紀錄會一併記下當時選的樂器，搜尋的使用紀錄記下那次搜尋用的樂器（見第 2 條）。「換樂器再找」不會改變你選的樂器，也不會另外存任何設定。
          顯示主題（深色／淺色，<code>yt2midi.theme</code>）只在你按下主題切換按鈕時記下；介面語言（<code>yt2midi.locale</code>）只在你從頁尾選語言，或打開帶有 <code>?lang=</code> 的連結時記下。其他設定也只為了記住你的偏好：
          顯示方式（瀑布、五線譜、卷簾，<code>yt2midi.previewViews</code>）、速度、移調、音量、節拍器、預備拍、試聽聽哪隻手、譜面與鍵盤的縮放與瀑布速度（
          <code>yt2midi.playbackRate</code>、<code>yt2midi.transpose</code>、<code>yt2midi.volume</code>、<code>yt2midi.metronome</code>、
          <code>yt2midi.countIn</code>、<code>yt2midi.listenHand</code>、<code>yt2midi.stageZoom</code>、<code>yt2midi.fallSpeed</code>）、
          瀑布「簡潔特效」（<code>yt2midi.fallEffects</code>）、琴鍵與瀑布的「音名」（<code>yt2midi.noteNames</code>）、鋼琴「指法」（
          <code>yt2midi.pianoFingering</code>）、練習畫面看五線譜、瀑布或兩個都要（<code>yt2midi.focusWaterfall</code>）、練完後「力度回饋」的開關（<code>yt2midi.dynamicsFeedback</code>）、電腦鍵盤彈奏的開關（<code>yt2midi.computerKeys</code>）、麥克風與 MIDI 鋼琴要不要用內建鋼琴聲出聲（
          <code>yt2midi.micMonitor</code>、<code>yt2midi.midiMonitor</code>）、連接 MIDI 鋼琴時選的輸入與輸出裝置和輸出方式（
          <code>yt2midi.midiInput</code>、<code>yt2midi.midiOutput</code>、<code>yt2midi.midiOutMode</code>）、內建鋼琴的「觸鍵音色」與「殘響」（
          <code>yt2midi.pianoTouchTone</code>、<code>yt2midi.pianoReverb</code>）、音檔轉 MIDI 選的「影片裡的樂器」（
          <code>yt2midi.transcribeSource</code>，只在鋼琴模式記），以及吉他、烏克麗麗的調音器定弦（<code>yt2midi.tuning</code>）、
          烏克麗麗練習用的 4 弦（高音 G 或低音 G，<code>yt2midi.ukuleleStrings</code>：記住你最後一次選的烏克麗麗定弦，在調音器選烏克麗麗定弦、在和弦跟彈或「TAB 指彈」的「開始前準備」選 4 弦時記下，在調音器選吉他或半音階不會改它）、
          TAB 譜「顯示手指」「顯示光軌」「顯示指板」的開關（<code>yt2midi.tabFingers</code>、<code>yt2midi.lightTrail</code>、
          <code>yt2midi.showFretboard</code>）與 TAB 指彈選的練法（旋律／和弦／照原譜，<code>yt2midi.practiceStringMethod</code>）。
          這些設定本身只存在這個瀏覽器，不會傳送到伺服器（使用紀錄裡記下的樂器見第 2 條）。
        </li>
        <li>
          <strong>我的曲子</strong>：在鋼琴練習頁（/midi）開過的 MIDI 檔、錄下的彈奏，以及你在「音檔轉 MIDI」按下「存到我的曲子並練習」的轉譜結果，存在瀏覽器的 IndexedDB（資料庫{' '}
          <code>yt2midi</code>），方便下次直接開啟，鋼琴練習頁與「TAB 指彈」都讀得到；可以在清單上逐首刪除，或清除瀏覽器的網站資料一次刪除。「我的曲子」的備份檔在你的裝置上產生，不會上傳到伺服器。
        </li>
        <li>
          <strong>AI 校正</strong>：在「音檔轉 MIDI」用 AI 校正時選的服務與模型存在 localStorage 的 <code>yt2midi.aiCorrection</code>。
          你填的 API key 預設只留在這個分頁的記憶體，重新整理或關掉就消失；只有勾選「記住這把 key」才會存在這個瀏覽器的 localStorage（每個服務各一項：
          {PROVIDERS.map((p, i) => (
            <span key={p.id}>
              {i > 0 && '、'}
              <code>yt2midi.aiKey.{p.id}</code>
            </span>
          ))}
          ），取消勾選就會刪除。key 不會傳到本站伺服器，也不會同步到你的帳號。
          和弦譜編輯頁的 AI 校正用的是同一份設定與 key。
        </li>
        <li>
          <strong>和弦譜與和弦跟彈</strong>：你存下的和弦譜存在瀏覽器的 IndexedDB（資料庫 <code>arpeglow-chord-sheets</code>），可以在和弦譜清單上逐份刪除。
          和弦跟彈的播放設定（包括吉他、烏克麗麗練習時各自看「大字」還是「整頁譜」），以及「聽我彈」的耳機與判斷標準設定存在 localStorage 的 <code>yt2midi.chordPlay</code>；「校準延遲」量到的這台裝置的麥克風與喇叭延遲（一個毫秒數與校準時間）存在{' '}
          <code>yt2midi.chordLatency</code>。和弦跟彈與「TAB 指彈」的「開始前準備」選的吉他種類（木吉他或電吉他，<code>yt2midi.guitarKind</code>），以及每把琴（吉他、烏克麗麗）準備卡片通過的紀錄（兩個頁面共用）（最後一次撥空弦測試聽得到的時間，與那次音準是準、不準或聽不出來，<code>yt2midi.stringPrepare</code>：通過過一次以後只顯示一行狀態，上次不準時提醒調音）也存在 localStorage，不會傳送到伺服器；測試時聽到的聲音本身不會存下來。在準備卡片按「開調音器」時，會把調音器的樂器與定弦（<code>yt2midi.tuning</code>）切到你正在練的琴。和弦跟彈的練習紀錄（曲名、和弦譜或示範曲的識別碼、樂器、開始時間、練習秒數、速度，以及開了麥克風時換和弦準、早、晚的次數與比例；試聽不留紀錄）存在 IndexedDB（資料庫{' '}
          <code>arpeglow-chord-practice</code>），可以在跟彈頁的「最近練習」逐筆刪除、在練習頁（/chords）按「清除全部」，或清除瀏覽器的網站資料一次刪除。
        </li>
        <li>
          <strong>鋼琴跟彈的本機資料</strong>：跟彈選的模式（等待／節奏，<code>yt2midi.practiceMode</code>）、練哪隻手（<code>yt2midi.practiceHand</code>）、「自動加速」的開關（
          <code>yt2midi.loopCoach</code>）、節奏模式「校準延遲」量到的這台裝置按鍵與喇叭的延遲（一個毫秒數、離散程度、用了幾下與校準時間，<code>yt2midi.pianoLatency</code>，跟和弦的{' '}
          <code>yt2midi.chordLatency</code> 分開）、節奏模式的判定寬嚴（寬鬆／標準／嚴格，<code>yt2midi.pianoRhythmLevel</code>）與伴奏（只練一隻手、兩手都練時各記一個：不播／另一隻手／整首，
          <code>yt2midi.pianoRhythmBacking</code>）、節奏模式的成績（曲子的識別碼與曲名、練哪隻手、速度、判定寬嚴、練完的時間，與準、早、晚、漏彈、錯音的組數和平均偏差，
          <code>yt2midi.pianoRhythmScores</code>），以及段落熟練度（曲子的識別碼、練哪隻手、等待或節奏模式、曲子分段的位置、每一段最近 3 次的正確率或準時率與最後練習的時間，最多 60 首，
          <code>yt2midi.sectionMastery</code>）、鋼琴練習頁選的輸入（接上的琴、麥克風或螢幕鍵盤，第一次按「學」或「考」時選、點輸入狀態燈換時記下，<code>yt2midi.pianoInput</code>），以及每首曲子上次選的手、學或考、速度（曲子的識別碼與這三個設定和最後改動的時間，最多 60 首，
          <code>yt2midi.pianoSongPrefs</code>）。這些都存在 localStorage；只有節奏模式的成績與段落熟練度在你登入時會同步到你的帳號（見第 2 條）。它們跟第 2 條存在伺服器的「跟彈練習分數」（鋼琴等待模式）是不同的資料。以前鋼琴練習頁記下的分頁（
          <code>yt2midi.midiTab</code>）已不再讀取，留在瀏覽器裡也不會傳送到伺服器。
        </li>
        <li id="string-wait-scores">
          <strong>吉他、烏克麗麗跟彈的本機資料</strong>：「TAB 指彈」（/tab）選的模式（等待／節奏，<code>yt2midi.stringPracticeMode</code>，跟鋼琴的分開）、節奏模式的判定寬嚴（
          <code>yt2midi.stringRhythmLevel</code>）與伴奏（不播／整首，<code>yt2midi.stringRhythmBacking</code>）；節奏模式的麥克風延遲跟和弦跟彈共用{' '}
          <code>yt2midi.chordLatency</code>。節奏模式的成績跟鋼琴記在同一個 <code>yt2midi.pianoRhythmScores</code>，多記琴與練法（旋律／和弦／照原譜）；
          <strong>等待模式</strong>練完一次的成績（曲子的識別碼與曲名、樂器、練法、練完的時間、正確率、彈對的音與錯音的數目、練了幾組與其中一次就彈對的組數、從第幾組開始與整首幾組、用時）存在{' '}
          <code>yt2midi.stringWaitScores</code>。兩份成績都在「練習紀錄」（/practice）切換成那把琴時才看得到。沒有登入時不會傳送到伺服器，也不需要先同意本政策；登入時會同步到你的帳號（見第 2 條）。
          最近開過的 TAB 與 MIDI 檔（檔案內容、檔名、大小、選的音軌，以及加入與最後開啟的時間）存在 IndexedDB（資料庫 <code>arpeglow-tab-files</code>），最多 20 個，超過時最久沒開的會先刪掉。練習頁（/chords）會讀取這份清單、「我的曲子」與上面這些練習成績，在畫面上排出接著練的曲子與熟悉度，不另外儲存、也不會上傳。
          「改指法」換過的位置（曲子的識別碼、樂器與定弦、練法與移調、那個音的時間與音高、改到哪根弦第幾格，以及最後改動的時間）存在 localStorage 的 <code>yt2midi.tabPlaces</code>，最多 60 首、共 6,000 個音，超過時最久沒改的先刪；只在這台裝置，登入時也不會同步，按「全部還原」就會刪除那一份。
          入門課程完成了哪幾課（課的代號、第一次完成的時間、最好的分數與練習模式）存在 localStorage 的 <code>yt2midi.courseProgress</code>，三種樂器都一樣；只在這台裝置，登入時也不會同步。選歌畫面釘選的和弦譜、TAB 檔與課程（代號與釘選的時間，最多 200 筆）存在 <code>yt2midi.shelfPins</code>，也只在這台裝置、不會同步。
          節奏模式用麥克風聽你彈時，聲音只在這台裝置上即時分析，不錄成檔案、不存、不上傳。
        </li>
        <li>
          <strong>每日目標與今天練什麼</strong>：練習紀錄頁（/practice）用的每天練習時間（日期，每一把琴練了幾秒、練完幾輪、當天的目標，最多 400 天，<code>yt2midi.practiceDays</code>）、每一把琴的每日目標（
          <code>yt2midi.practiceGoal</code>），以及吉他、烏克麗麗練習時的弱點（和弦譜或示範曲的識別碼、換和弦的和弦名稱與位置、判定次數與沒對上的次數；TAB 曲子的識別碼、練法、模式、每一段最近一次的成績；最後練習的時間，各最多 60 筆，
          <code>yt2midi.weakSpots</code>）存在 localStorage，只在這台裝置，登入時也不會同步。
        </li>
        <li>
          <strong>小練習（/drills）的本機資料</strong>：每個練習、每一級的最佳成績（分數、平均作答時間、練完的時間，與用接上的琴還是螢幕鍵盤、選的速度），最近 60 次成績，以及還不熟的音，存在 localStorage 的{' '}
          <code>yt2midi.drills</code>。只在這台裝置，登入時也不會同步，不會傳送到伺服器。小練習不使用麥克風。
        </li>
        <li>
          <strong>成績的筆數上限</strong>：節奏模式的成績（<code>yt2midi.pianoRhythmScores</code>）與吉他、烏克麗麗等待模式的成績（<code>yt2midi.stringWaitScores</code>）在每台裝置上都是每一把琴各留最近 100 筆（登入時，帳號裡兩種成績各保留最近 5,000 筆、段落熟練度最近 1,000 份）：
          鋼琴、吉他、烏克麗麗分開計算，超過時只刪那把琴最舊的一筆；沒有記樂器的舊成績算鋼琴。
        </li>
        <li>
          <strong>不再使用的設定</strong>：以前在鋼琴練習頁選過的「練習樂器」（<code>yt2midi.practiceInstrument</code>）已不再使用。如果它記的是吉他或烏克麗麗，鋼琴練習頁會讀它一次，顯示「吉他（或烏克麗麗）的練習搬到吉他（烏克麗麗）模式了」的提示，你按下切換或「知道了」時就把它從瀏覽器刪除；記的是鋼琴時本站不再讀取，也不會刪除。
        </li>
        <li>
          除了匿名訪客 ID、練習人與它們在伺服器上的使用紀錄和分數（見第 2 條，刪除方式見第 7 條），上面這些資料在你沒有登入時都只在這台裝置上，不會上傳到伺服器（登入後會同步的項目見本條開頭），清除瀏覽器的網站資料即可一次刪除。本站對沒有登入的訪客不使用
          cookie。你登入時，本站使用維持登入狀態所需的 cookie（<code>arpeglow_session</code>；登入過程中另有一個最多 10 分鐘的
          <code>arpeglow_login</code>），只用於登入，不用於追蹤或廣告；管理者登入後台時也會使用維持登入狀態所需的 cookie。
        </li>
        <li id="history">
          <strong>「最近看過」（瀏覽紀錄）</strong>：你在本站開過的 YouTube 影片（影片 ID 與標題）、和弦譜、示範曲、「我的曲子」與 TAB 檔（各自的識別碼與名稱），以及開啟的時間。
          它只用來列出「最近看過」（鋼琴在「找曲子」頁，吉他、烏克麗麗在首頁），方便你回到剛才看的東西；跟第 2 條的「使用紀錄」是不同的資料，本站不拿來統計或分析。
          預設開啟，存在瀏覽器的 IndexedDB（資料庫 <code>arpeglow-history</code>），最多 500 筆，同一個項目只留最近一次；
          沒登入時只在這台裝置上，不會上傳到伺服器；登入之後才會私人同步到你的帳號（見第 2 條），只有你看得到。
          影片的紀錄 30 天後自動刪除；YouTube 標示「為兒童打造」的影片不記錄。你可以隨時在這裡清除，或關閉這個功能：關閉時會清除全部紀錄，之後也不再記錄
          （開關存在 localStorage 的 <code>yt2midi.history</code>，只在這台裝置）。登入時，清除或關閉也會刪除帳號裡、以及你其他裝置上的瀏覽紀錄。
          <HistorySettings />
        </li>
        <li>
          本站嵌入的 YouTube 播放器使用隱私強化模式（youtube-nocookie.com）且不自動播放；當你播放影片時，YouTube
          可能在你的瀏覽器存取或設定 cookie 等資料，這部分受 Google 隱私權政策規範。開啟「錄下 YouTube 影片的聲音」的轉譜頁
          （<code>/transcribe?yt=…</code>）時，也會載入同一個嵌入的 YouTube 播放器（第三方服務，同樣受 Google 隱私權政策規範）；
          影片只在你按下錄音後才從頭開始播放。
        </li>
      </ul>
      <h2>4. 第三方內容</h2>
      <p>
        影片內容由 YouTube 提供。本站不刊登廣告，也不會出售你的資料，或把它分享給第三方；唯一的例外是你自己選擇使用「AI 校正」時送出的音符資料或和弦資料（見下方）。影片說明中的連結會帶你前往第三方網站，該網站的隱私做法不受本政策規範。
      </p>
      <p>
        <strong>登入服務</strong>：你選擇登入時，會被導到登入服務（例如 Google）的頁面登入，該服務會知道你登入了本站；這部分受該服務的隱私權政策規範。
        本站不會把你的資料提供給登入服務。
      </p>
      <p>
        <strong>AI 校正</strong>：你在轉譜頁選擇用 API key 校正並按下「開始校正」時，你的瀏覽器會把轉出的音符（音高、時間、長度、辨識強度）、樂器與速度，連同你的 API key，直接傳給你選的那一個 AI 服務，不經過本站伺服器。
        不會傳送錄音、檔名或曲名。可以選的服務中，由美國公司營運的有 {aiServicesIn('美國')}；由中國大陸公司營運的有 {aiServicesIn('中國大陸')}。
        資料會傳到該公司，可能在你所在地以外的地方處理，並依它的隱私權政策保存與使用；有些服務會用免費額度送出的資料改進產品。OpenRouter 與阿里雲百煉也提供其他公司的模型，OpenRouter 會再轉給你選的模型的供應商。
      </p>
      <p>
        <strong>和弦譜的 AI 校正</strong>：你在和弦譜編輯頁按下「開始校正」時，用同樣的方式傳給你選的 AI 服務的是：和弦與它們的順序、每個和弦唱幾個字（只有數字）、拍數、小節、段落名稱（只限前奏、主歌、副歌這類常見的名稱）、調、移調夾、速度、拍號與樂器，連同你的
        API key。不會傳送歌詞、歌名、演出者、註解，或方括號裡不像和弦的字。編輯頁上的「檢查」不用 AI，全部在你的瀏覽器裡進行，不會傳送任何資料。
      </p>
      <p>
        <strong>連結安全檢查</strong>：你點連結時，瀏覽器會把該連結的網址送到本站伺服器檢查。若是短網址，本站伺服器會連線到該短網址服務（例如
        bit.ly）讀取轉址目的地；這個連線由本站伺服器發出，不會帶有你的 IP 或任何個人資料。檢查結果只在伺服器記憶體暫存約 10
        分鐘，不寫入資料庫。實際前往時，才由你的瀏覽器直接連到目的地網站。
      </p>
      <h2>5. 兒童導向影片</h2>
      <p>YouTube 標示為「為兒童打造」的影片，本站不記錄任何與它相關的互動。</p>
      <h2>6. 保存期限</h2>
      <ul>
        <li>使用紀錄保存 {config.eventsRetentionDays} 天後自動刪除。</li>
        <li>跟彈練習分數（沒有登入時）：一個練習人最後一次練習後 365 天沒有再練，就連同他的所有分數自動刪除。</li>
        <li>
          帳號與同步的資料（包括歸到帳號的練習人）：保存到你刪除帳號為止。目前<strong>不會因為長期沒有使用而自動刪除帳號</strong>：本站沒有你的 Email，
          無法在刪除前通知你，所以不自動刪除；不再使用時，請自行刪除帳號。你在某台裝置上刪除的項目，伺服器會留一筆不含內容的刪除標記（最多 400 天），讓你的其他裝置也跟著刪除。
        </li>
        <li>登入狀態（session）：閒置 90 天或建立滿 1 年就失效；登出時立即刪除。</li>
        <li>
          因反覆侵權而終止的帳號：同步的資料與練習紀錄會刪除，但會保留帳號代號、登入服務給的代號與通知紀錄，用來避免同一個身分再次登入。
        </li>
        <li>
          備份：開放登入後，為了避免資料遺失，伺服器的資料庫每天備份一次，存放在伺服器以外的雲端儲存空間，保留 7 天後自動刪除。所以你刪除的資料，最多還會在備份裡留存 7 天，期間不會被使用，除非需要從備份還原。
        </li>
        <li>
          從 YouTube 取得的資料（搜尋結果、影片資訊）最多保存 30 天，期間會更新或刪除；搜尋結果快取保存{' '}
          {config.searchCacheHours} 小時。使用紀錄中的影片 ID 與連結、「最近看過」裡的影片紀錄也會在 30 天後清除；搜尋關鍵字與記下的樂器則跟其他使用紀錄一樣，保存到上面的保存期限為止。
        </li>
        <li>為處理檢舉與下架，檢舉紀錄與封鎖清單會保留相關的影片 ID 與連結。</li>
        <li>檢舉的聯絡方式在結案一年後清除。</li>
      </ul>
      <h2>7. 查詢與刪除你的資料</h2>
      {vid ? (
        <>
          <p>
            你在本站的匿名訪客 ID：<code>{vid}</code>
          </p>
          <p>
            <button onClick={onDelete}>刪除我的使用紀錄</button> 會立即刪除伺服器上與這個 ID 相關的匿名使用紀錄，包括沒有登入時的跟彈練習人、暱稱與分數（只存在你裝置上的資料，例如和弦跟彈的練習紀錄，請依第 3 條的方式刪除）。
            <strong>它不會刪除登入帳號的資料</strong>（包括已經歸到帳號的練習人）；帳號的資料請用下面的「刪除帳號」刪除。你也可以寫信到{' '}
            <Contact config={config} /> 並附上上述 ID，我們會在 7 天內刪除。
          </p>
        </>
      ) : (
        <p>這個瀏覽器目前沒有匿名訪客 ID，本站沒有與它相關的使用紀錄。</p>
      )}
      {deleted && <p className="note">{deleted}</p>}
      <p>
        <strong>登入帳號的資料</strong>：登入後，可以在帳號頁
      </p>
      <ul>
        <li>
          <strong>匯出</strong>：下載帳號裡所有同步的資料與跟彈練習分數（一個檔案），自行保存；
        </li>
        <li>
          <strong>刪除帳號</strong>：立即刪除帳號、登入方式、所有裝置上的登入狀態、同步的資料，以及歸到帳號的練習人與分數，無法復原（備份見第 6 條）。
          這台裝置上的資料不會因此刪除；登出時可以選擇一併清除。
        </li>
      </ul>
      <p>因為本站沒有你的 Email，無法用寫信的方式確認你是帳號的主人，所以帳號的資料請登入後自行匯出或刪除。</p>
      <h2>8. 聯絡我們</h2>
      <p>
        營運者：<Operator config={config} />；聯絡信箱：<Contact config={config} />
      </p>
      <h2>9. 政策修改</h2>
      <p>本政策修改時會更新生效日期；重大修改時會在你下次使用時再次請你同意。</p>
    </Page>
  );
}
