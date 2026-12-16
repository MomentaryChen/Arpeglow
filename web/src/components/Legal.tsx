import { useState, type ReactNode } from 'react';
import { deleteMyData, peekVisitorId } from '../api';
import { Link } from '../router';
import type { SiteConfig } from '../types';

/**
 * 法律頁面（草稿，上線前請由律師審閱）。
 * 營運者名稱、聯絡信箱、準據法一律從後端設定讀取，未設定時顯示明顯的「未設定」，不自行編造。
 */

const YT_TERMS = 'https://www.youtube.com/t/terms';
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
        {config.siteName} 陪你從找曲子到彈出來：彈鋼琴可以看著瀑布音符練習、找 MIDI、把音檔轉成 MIDI；彈吉他、烏克麗麗可以用調音器調音，
        看著和弦譜與和弦圖跟著刷。其中「yt2MIDI 找曲子」是一個<strong>搜尋與導連工具</strong>：輸入歌名後，透過 YouTube API 服務搜尋 YouTube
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
        後來又加上音檔轉 MIDI 和練琴，網站改名為 {config.siteName}，yt2MIDI 留下來當找曲子功能的名字。之後也開始支援吉他和烏克麗麗：調音器和跟著和弦譜刷的和弦練習。
      </p>
      <h2 id="contact">聯絡我</h2>
      <p>有建議、想合作、發現 bug，或只是想打聲招呼，都歡迎跟我聯絡：</p>
      <ul className="contact-list">
        <li>
          📧 Email：<Contact config={config} />
        </li>
        {config.contactGithub && (
          <li>
            💻 GitHub：{' '}
            <a href={config.contactGithub} target="_blank" rel="noreferrer">
              {config.contactGithub.replace(/^https:\/\/(www\.)?/, '')}
            </a>
          </li>
        )}
      </ul>
      <h2>本站不做什麼</h2>
      <ul>
        <li>本站<strong>不託管、不儲存、不轉載</strong>任何 MIDI 或音樂檔案。</li>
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
          用來找鋼琴的 MIDI，以及吉他、烏克麗麗的和弦譜與 TAB。本站不託管、不儲存、不轉載任何 MIDI、音樂檔案、和弦譜或 TAB。
        </li>
        <li>
          <strong>練習工具</strong>：MIDI 試聽與跟彈練習、「音檔轉 MIDI」（見第 4 條）、和弦譜的跟彈與試聽、調音器，以及開發中的 TAB
          練習。這些工具在你的瀏覽器裡執行；跟彈練習分數等資料的處理方式見<Link to="/privacy">隱私權政策</Link>。
        </li>
        <li>
          <strong>和弦譜</strong>：你貼上、自行編寫或匯入的和弦譜只存在你的裝置上。從影片說明匯入和弦時，本站伺服器只在你要求時即時取得說明中的和弦並交給你，
          不儲存、也不記錄這些文字。和弦譜的授權狀態本站不保證；使用、改編或分享任何和弦譜前，你應自行向原作者或權利人確認授權。
        </li>
        <li>
          <strong>麥克風</strong>：只在調音器，以及你在練習中自行開啟麥克風時使用；聲音只在你的瀏覽器裡即時分析，不會錄成檔案，也不會上傳到伺服器，
          詳見<Link to="/privacy">隱私權政策</Link>。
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
          「音檔轉 MIDI」只轉換你自己選擇的音檔。轉換在你的瀏覽器裡完成，音檔與轉出的 MIDI 都不會上傳到本站伺服器，本站也不會保存或散布它們。
          本站不提供從 YouTube 或其他網站下載音訊的功能。
        </li>
        <li>你保證你有權使用所上傳的音檔，例如你自己的演奏或作品、已取得授權的錄音，或屬於公有領域的內容。</li>
        <li>
          轉出的 MIDI 會重現原曲的旋律與和聲。原曲受著作權保護時，轉出的 MIDI 可能構成該曲的重製或改作，只應在法律允許的範圍內使用（例如個人非營利的練習）；
          公開分享、上傳、販售或其他商業利用前，你應自行取得權利人的授權。
        </li>
        <li>你使用轉出結果的方式，由你自行負責。</li>
      </ul>
      <h2>5. 使用規範</h2>
      <ul>
        <li>不得以自動化程式大量查詢、干擾本站運作，或規避頻率限制。</li>
        <li>為維持服務與 YouTube API 配額，本站對每位使用者與全站每日的新搜尋次數設有上限。</li>
        <li>不得濫用檢舉功能。</li>
      </ul>
      <h2>6. 檢舉與下架</h2>
      <ol>
        <li>
          使用影片或連結旁的「檢舉」按鈕，或寫信至 <Contact config={config} />
          。權利人請提供：作品名稱、你的權利說明、要移除的影片或連結網址、聯絡方式。
        </li>
        <li>本站會在收到通知後 {config.takedownResponseDays} 個工作天內審核。</li>
        <li>
          確認後，相關的影片、連結、頻道或網域會加入封鎖清單，從搜尋結果、首頁與精選中移除（立即生效；瀏覽器快取最多 1 分鐘）。
        </li>
        <li>檢舉不會自動移除內容，皆經人工審核，以避免被濫用。</li>
        <li>影片本身由 YouTube 託管；若要移除 YouTube 上的影片，請另向 YouTube 提出著作權申訴。</li>
      </ol>
      <h2>7. 免責聲明</h2>
      <p>
        本站依「現狀」提供服務，不保證服務不中斷或無錯誤。對於因使用第三方連結或檔案所生的任何損害，本站在法律允許的範圍內不負責任。
      </p>
      <h2>8. 準據法</h2>
      <p>{config.governingLaw ?? <Missing what="準據法 GOVERNING_LAW" />}</p>
      <h2>9. 條款修改</h2>
      <p>本站可能修改本條款；重大修改時會在你下次使用時再次請你同意。</p>
    </Page>
  );
}

export function PrivacyPage({ config }: { config: SiteConfig }) {
  const [deleted, setDeleted] = useState<string | null>(null);
  const [vid, setVid] = useState(() => peekVisitorId());

  async function onDelete() {
    if (!confirm('確定要刪除這個瀏覽器在本站的所有使用紀錄（包括跟彈練習的分數）嗎？')) return;
    try {
      const r = await deleteMyData();
      setDeleted(
        `已刪除 ${r.events} 筆紀錄${r.practicePlayers ? `、${r.practicePlayers} 個練習人的分數` : ''}，並已移除這個瀏覽器的匿名 ID。`,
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
          <strong>匿名訪客 ID</strong>：你第一次搜尋時，本站會先請你同意本政策；同意之後才在你的瀏覽器產生一組隨機 ID，用來計算使用人數。同意之前本站不產生這個 ID，也不記錄任何使用紀錄。它不包含你的姓名、帳號或任何可直接識別你的資料。
        </li>
        <li>
          <strong>使用紀錄</strong>（同意之後才記錄）：進站、搜尋關鍵字、進站與搜尋時選的樂器（鋼琴、吉他、烏克麗麗）、點開了哪部影片、點了哪個連結，以及瀏覽器版本資訊（User-Agent）。你在「音檔轉 MIDI」與「MIDI 試聽」裡的操作不會被記錄（下面的跟彈練習分數除外），你選的檔案也不會上傳。在「MIDI 試聽」連接 MIDI 鋼琴時，琴鍵與踏板資料（包括錄下的彈奏）只在你的瀏覽器裡處理，不會上傳到伺服器。使用麥克風時（跟彈練習的麥克風輸入、調音器），聲音只在你的瀏覽器裡即時分析音高，不會錄成檔案，也不會上傳到伺服器。和弦跟彈的「聽我彈（麥克風）」只在練習模式、你按下按鈕之後才開啟麥克風（試聽模式、找譜與編輯和弦譜的頁面都不使用麥克風），聲音只在你的裝置上即時分析刷弦的時間點，用來顯示換和弦「準」「早了」「晚了」，不會錄音、不會存成檔案，也不會上傳到伺服器；換到試聽、切到別的分頁或離開那一頁就關閉麥克風。
        </li>
        <li>
          <strong>跟彈練習分數</strong>（同意之後才記錄）：使用「跟彈練習」或「TAB 練習」練完一次時，本站會把這次的分數存到伺服器，讓你之後看到每首曲子的歷史與進步：練習人（一組隨機 ID，以及你自願填寫的暱稱）、曲名（檔名）、曲子的識別碼（由檔案內容算出的雜湊值，無法從它還原檔案；TAB 練習是由檔案內容與所選音軌算出的雜湊值）、練的是哪隻手、彈了哪一段、正確率等統計與練習時間。這些資料與匿名訪客 ID 綁在一起，只有使用同一個瀏覽器的你看得到，本站不提供排行榜，也不公開暱稱。檔案本身與琴鍵資料仍然不會上傳。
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
      <ul>
        <li>
          本站在瀏覽器的 localStorage 儲存：匿名訪客 ID、你同意本政策的紀錄，以及跟彈練習目前選的練習人（都在同意之後才儲存）；以及你選擇的顯示主題（深色 / 淺色），只在你按下主題切換按鈕時儲存，用來記住你的偏好，不會傳送到伺服器；你彈的樂器（鋼琴、吉他、烏克麗麗等）存在瀏覽器裡，只在你選擇樂器或在「你彈什麼？」按下「先不用」時記下；同意本政策之後，進站與搜尋的使用紀錄也會一併記下當時選的樂器（見第 2 條）。調音器選的樂器與定弦、TAB 譜「顯示手指」的開關（<code>yt2midi.tabFingers</code>）、瀑布「簡潔特效」的開關（<code>yt2midi.fallEffects</code>）、琴鍵與瀑布「音名」的選擇（<code>yt2midi.noteNames</code>）、鋼琴「指法」的開關（<code>yt2midi.pianoFingering</code>）只存在瀏覽器裡，不會傳送到伺服器；連接 MIDI 鋼琴時選擇的裝置也以同樣方式儲存。在「MIDI 試聽」開過的 MIDI 檔、錄下的彈奏，以及你在「音檔轉 MIDI」按下「存到我的曲子」的轉譜結果，會存在瀏覽器的 IndexedDB（「我的曲子」），方便下次直接開啟；這些檔案只在你的裝置上，不會上傳到伺服器，可以在清單上逐首刪除，或清除瀏覽器的網站資料一次刪除。「我的曲子」的備份檔在你的裝置上產生，不會上傳到伺服器。和弦跟彈的播放設定也存在 localStorage，用來記住你的偏好，不會傳送到伺服器。你存下的和弦譜存在瀏覽器的 IndexedDB，只在你的裝置上，不會上傳到伺服器，可以在和弦譜清單上逐份刪除，或清除瀏覽器的網站資料一次刪除。和弦跟彈「校準延遲」量到的這台裝置的麥克風與喇叭延遲（一個毫秒數與校準時間）存在 localStorage 的 <code>yt2midi.chordLatency</code>，「聽我彈」的耳機與判斷標準設定跟其他播放設定一起存在 <code>yt2midi.chordPlay</code>，都不會傳送到伺服器。鋼琴跟彈選的模式（等待／節奏，<code>yt2midi.practiceMode</code>）、節奏模式「校準延遲」量到的這台裝置按鍵與喇叭的延遲（一個毫秒數、離散程度、用了幾下與校準時間，<code>yt2midi.pianoLatency</code>，跟和弦的 <code>yt2midi.chordLatency</code> 分開），節奏模式選的判定寬嚴（寬鬆／標準／嚴格，<code>yt2midi.pianoRhythmLevel</code>）與伴奏（只練一隻手、兩手都練時各記一個：不播／另一隻手／整首，<code>yt2midi.pianoRhythmBacking</code>），以及節奏模式的成績（曲子的識別碼、練哪隻手、速度、判定寬嚴、練完的時間，與準、早、晚、漏彈、錯音的組數和平均偏差，最多 100 筆，<code>yt2midi.pianoRhythmScores</code>）、跟彈「自動加速」的開關（<code>yt2midi.loopCoach</code>），以及段落熟練度（曲子的識別碼、練哪隻手、等待或節奏模式、曲子分段的位置、每一段最近 3 次的正確率或準時率與最後練習的時間，最多 60 首，<code>yt2midi.sectionMastery</code>）都只存在瀏覽器的 localStorage，不會傳送到伺服器，跟第 2 條存在伺服器的「跟彈練習分數」（等待模式的正確率）是不同的資料。和弦跟彈的練習紀錄（曲名、和弦譜或示範曲的識別碼、樂器、開始時間、練習秒數、速度，以及開了麥克風時換和弦準、早、晚的次數與比例；試聽不留紀錄）存在瀏覽器的 IndexedDB（資料庫 <code>arpeglow-chord-practice</code>），只在你的裝置上，不會上傳到伺服器，跟上面第 2 條存在伺服器的「跟彈練習分數」是不同的資料；可以在跟彈頁的「最近練習」逐筆刪除、在和弦練習頁按「清除全部」，或清除瀏覽器的網站資料一次刪除。在「TAB 練習」（/tab）最近開過的 TAB 與 MIDI 檔（檔案內容、檔名、大小、選的音軌，以及加入與最後開啟的時間）存在瀏覽器的 IndexedDB（資料庫 <code>arpeglow-tab-files</code>），最多保留 20 個，超過時最久沒開的會先刪掉；這些檔案只在這台裝置上，不會上傳到伺服器，清除瀏覽器的網站資料即可刪除。本站對一般訪客不使用
          cookie；只有管理者登入後台時，會使用維持登入狀態所需的 cookie。
        </li>
        <li>
          本站嵌入的 YouTube 播放器使用隱私強化模式（youtube-nocookie.com）且不自動播放；當你播放影片時，YouTube
          可能在你的瀏覽器存取或設定 cookie 等資料，這部分受 Google 隱私權政策規範。
        </li>
      </ul>
      <h2>4. 第三方內容</h2>
      <p>
        影片內容由 YouTube 提供。本站不刊登廣告，也不與第三方分享或出售你的資料。影片說明中的連結會帶你前往第三方網站，該網站的隱私做法不受本政策規範。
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
        <li>跟彈練習分數：一個練習人最後一次練習後 365 天沒有再練，就連同他的所有分數自動刪除。</li>
        <li>
          從 YouTube 取得的資料（搜尋結果、影片資訊）最多保存 30 天，期間會更新或刪除；搜尋結果快取保存{' '}
          {config.searchCacheHours} 小時。使用紀錄中的影片 ID 與連結也會在 30 天後清除；搜尋關鍵字與選的樂器則跟其他使用紀錄一樣，保存到上面的保存期限為止。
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
            <button onClick={onDelete}>刪除我的使用紀錄</button> 會立即刪除伺服器上與這個 ID 相關的所有使用紀錄，包括跟彈練習的練習人、暱稱與分數（只存在你裝置上的資料，例如和弦跟彈的練習紀錄，請依第 3 條的方式刪除）。你也可以寫信到{' '}
            <Contact config={config} /> 並附上上述 ID，我們會在 7 天內刪除。
          </p>
        </>
      ) : (
        <p>這個瀏覽器目前沒有匿名訪客 ID，本站沒有與它相關的使用紀錄。</p>
      )}
      {deleted && <p className="note">{deleted}</p>}
      <h2>8. 聯絡我們</h2>
      <p>
        營運者：<Operator config={config} />；聯絡信箱：<Contact config={config} />
      </p>
      <h2>9. 政策修改</h2>
      <p>本政策修改時會更新生效日期；重大修改時會在你下次使用時再次請你同意。</p>
    </Page>
  );
}
