import { Link } from '../../router';
import { useCloudSynced } from '../../sync/status';
import { useMediaQuery } from '../../useMediaQuery';
import { Icon } from '../Icon';
import { KeyStrip, LearnStrip, LoopStrip, PianoStage, TestStrip } from './PianoStage';
import { AiNote, AiPrivacy, OpenSourceSection } from './Common.zh-TW';
import { DemoClip, Faq, Sample, Steps, Toc, type TocItem } from './shared';

const TOC: TocItem[] = [
  ['preview', '怎麼練'],
  ['features', '功能總覽'],
  ['search', 'yt2MIDI 找曲子'],
  ['transcribe', '音檔轉 MIDI'],
  ['privacy', '隱私與安全'],
  ['faq', '常見問題'],
  ['open-source', '原始碼公開'],
];

/** 鋼琴：攤開的一頁就是練習畫面，譜停下來等你彈。順序是練習 → 還能調什麼 → 還沒有曲子時怎麼辦。改了要一起改 PianoIntro.en.tsx */
export function PianoIntro({ name }: { name: string }) {
  const synced = useCloudSynced();
  const narrow = useMediaQuery('(max-width: 760px)');
  const tablet = useMediaQuery('(max-width: 900px)');
  return (
    <>
      <header className="in-open in-open-piano" data-testid="intro-open">
        <div className="paper in-spread">
          <div className="in-spread-head">
            <h1>
              <small>認識 {name}</small> <span>譜停下來，等你彈對</span>
            </h1>
            <p className="in-lead">接上琴、用麥克風，或先按螢幕鍵盤試試。沒有檔案，就從示範曲〈歡樂頌〉開始。免費，不用註冊。</p>
          </div>
          <div className="in-piano-stage">
            <PianoStage size={narrow ? 'phone' : tablet ? 'tablet' : 'wide'} />
            <p className="in-wait" aria-hidden="true">
              等你彈：<b>C3 G3 E4</b>
            </p>
            <KeyStrip from={narrow ? 48 : 36} octaves={narrow ? 2 : 5} />
          </div>
        </div>
        <div className="desk-bar">
          <div className="desk desk-bar-inner">
            <Link to="/midi" className="btn primary">
              <Icon name="play" /> 開始練習
            </Link>
            <Link to="/find" className="btn">
              用歌名找 MIDI
            </Link>
            <Link to="/transcribe" className="btn">
              音檔轉 MIDI
            </Link>
          </div>
        </div>
      </header>
      <div className="in-body">
        <Toc items={TOC} />

        <section id="preview" className="in-sheet">
          <h2>練一首，從選歌到知道哪裡要再練</h2>
          <Steps
            items={[
              ['選一首', <>曲庫裡有示範曲〈歡樂頌〉，也可以按「開 MIDI 檔」開 .mid／.midi，或從「我的曲子」選。之後按「換一首」，不用離開就能換。</>],
              ['在歌曲頁選「學」或「考」', <>先選雙手、右手或左手，再調速度，每首曲子會記住。想先聽就按播放，想看整首樂譜就按「全譜」。</>],
              [
                '譜放大到整個畫面',
                <>只留下暫停鈕、曲名、輸入燈和目前小節。按暫停可以換手、調速度、「循環這一小節」、從頭開始或開設定。</>,
              ],
              ['彈完看哪裡錯', <>成績下面列出這次彈錯的地方，點一下就只循環那裡，直接重練。返回鍵一次退一步。</>],
            ]}
          />
          <div className="in-two">
            <figure>
              <LearnStrip />
              <figcaption>
                <strong>學（等待）</strong>停在下一組音，彈對才往下走。
              </figcaption>
            </figure>
            <figure>
              <TestStrip />
              <figcaption>
                <strong>考（節奏）</strong>照拍子一直往前，判你準、早還是晚。
              </figcaption>
              <Sample>判定是編出來的例子</Sample>
            </figure>
          </div>
          <h3>用什麼彈</h3>
          <table className="in-inputs">
            <thead>
              <tr>
                <th scope="col">輸入</th>
                <th scope="col">學</th>
                <th scope="col">考</th>
                <th scope="col">成績</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">MIDI 鋼琴、電子琴</th>
                <td>可以</td>
                <td>可以</td>
                <td>會記</td>
              </tr>
              <tr>
                <th scope="row">麥克風</th>
                <td>可以</td>
                <td>不行，抓不準早晚</td>
                <td>會記</td>
              </tr>
              <tr>
                <th scope="row">螢幕鍵盤、電腦鍵盤</th>
                <td>可以</td>
                <td>可以</td>
                <td>試玩，不記</td>
              </tr>
            </tbody>
          </table>
          <p>
            接琴要用電腦上的 Chrome 或 Firefox。Safari，以及 iPhone、iPad 上的所有瀏覽器都不能接 MIDI
            琴，在那裡請用麥克風，或用螢幕鍵盤試玩。第一次按「學」或「考」時會問你用什麼彈，之後點「輸入」燈可以換；麥克風按了按鈕才會開。
          </p>
          <DemoClip file="practice" label="從曲庫打開示範曲歡樂頌，先聽一段，再用「學（等待）」跟著放大的五線譜一個音一個音彈" />
          <p className="in-aside">
            彈吉他或烏克麗麗？在最上面換樂器，「TAB 指彈」會把 MIDI 檔、「我的曲子」編成那把琴彈得到的版本，練習紀錄也分開記。
          </p>
        </section>

        <section id="features" className="in-sheet">
          <h2>功能總覽</h2>
          <figure className="in-loop-figure">
            <LoopStrip narrow={narrow} />
            <figcaption>
              <strong>難的幾小節，拖一下就循環。</strong>練習時直接在五線譜上左右拖，拉兩頭的把手改範圍。
            </figcaption>
          </figure>
          <dl className="in-list">
            <div>
              <dt>看五線譜，也能看瀑布</dt>
              <dd>預設是五線譜。在「練習設定」的「畫面」可以換成瀑布，或兩個都要；音名和建議指法也在那裡開關。播放用真實鋼琴取樣的音色，鼓組音軌會自動略過。</dd>
            </div>
            <div>
              <dt>慢慢來</dt>
              <dd>放慢速度，音高不變。打開自動加速，循環練習連續幾輪沒錯就快一點，彈錯就慢一點。也有節拍器、預備拍和移調。</dd>
            </div>
            <div>
              <dt>錄下自己彈的</dt>
              <dd>在曲庫按「接琴與錄音」，錄好的可以當成曲子練，也可以下載 .mid。</dd>
            </div>
            <div>
              <dt>練習紀錄</dt>
              <dd>
                「學」的分數記在<Link to="/practice">練習紀錄</Link>，看每首曲子的最佳成績和進步（要先同意隱私權政策）。
              </dd>
            </div>
          </dl>
        </section>

        <section id="search" className="in-sheet">
          <h2>還沒有曲子：用 yt2MIDI 找</h2>
          <div className="in-with-clip">
            <Steps
              items={[
                [
                  '輸入歌名',
                  <>
                    在<Link to="/find">找曲子</Link>搜尋 YouTube 上的 Synthesia、鋼琴教學影片。第一次搜尋前要同意<Link to="/terms">服務條款</Link>與
                    <Link to="/privacy">隱私權政策</Link>，只要一次。
                  </>,
                ],
                ['篩選', <>只看有 MIDI 連結、有下載連結或授權明確的，也可以照讚數、觀看數或最新上傳排序。標題和歌名對不上的影片會先收起來。</>],
                ['點開影片', <>在站內看影片，作者附的 MIDI 與下載連結整理在旁邊。前往之前會先展開短網址、顯示真正的目的地，可疑的網址會提醒。</>],
                [
                  '下載後打開',
                  <>
                    檔案從作者提供的網站下載，再到<Link to="/midi">練習</Link>按「開 MIDI 檔」。本站不替你下載任何檔案。
                  </>,
                ],
              ]}
            />
            <DemoClip file="search" label="搜尋歌名，篩出有 MIDI 連結的影片，並把下載連結整理在旁邊" />
          </div>
          <p className="in-aside">
            「找曲子」頁也會列出站長推薦、近 7 天熱門和大家剛剛在看的影片。「作者標示：CC 授權」等標籤是依影片說明自動偵測的，只代表作者的聲明，見
            <Link to="/about">關於本站</Link>。結果上方的「換樂器再找」可以用同一個歌名找吉他、烏克麗麗的譜，不會切換你的樂器。連結失效、內容不符或侵權，請按旁邊的「檢舉」。
          </p>
        </section>

        <section id="transcribe" className="in-sheet">
          <h2>找不到 MIDI：把音檔轉成 MIDI</h2>
          <div className="in-with-clip">
            <Steps
              items={[
                [
                  '選音檔，或錄 YouTube',
                  <>
                    到<Link to="/transcribe">音檔轉 MIDI</Link>放進 mp3、wav、m4a、ogg 或 flac，最長 10 分鐘。沒有檔案就按「用範例試試」。也可以從搜尋結果的影片開啟轉譜頁，邊播邊錄（Beta）。
                  </>,
                ],
                ['AI 在你的瀏覽器裡轉', <>第一次要先下載模型。音檔不會上傳；有顯示卡加速（WebGL）會快很多。</>],
                ['和原音比對', <>「轉譜結果」和「原音」可以疊在一起聽。按「修正」可以改音符、調轉譜設定和速度。</>],
                ['存起來練，或下載', <>按「存到我的曲子並練習」，直接打開來練；也可以下載分成左右手兩軌的 MIDI（中央 C 以上為右手）。</>],
              ]}
            />
            <DemoClip file="transcribe" label="把音檔拖進轉譜頁，轉完後轉譜結果與原音可以疊在一起聽" />
          </div>
          <details>
            <summary>錄 YouTube 影片的聲音，各瀏覽器有什麼不同？</summary>
            <p>
              電腦版的 Chrome 或 Edge 會請你選擇分享這個分頁與音訊，直接錄分頁的聲音。Firefox、Safari
              和手機錄不到分頁聲音，會先提示，再用麥克風錄喇叭播出的聲音：請用喇叭、不要戴耳機，轉出來會比較不準。影片要從頭播到尾；錄到的聲音只留在瀏覽器的記憶體裡，不存檔也不上傳。
            </p>
          </details>
          <AiNote what="多出來和漏掉的音" />
          <details>
            <summary>轉得不理想怎麼調？</summary>
            <p>
              在「修正」打開「轉譜設定」：雜音太多就調高「音符起始門檻」，漏音就調低；「最短音長」濾掉零碎的短音，「移除疑似泛音」減少多出來的高八度音。調整會即時重算，不必重跑模型。「速度」裡的「對齊節拍（量化）」預設關閉，速度不準時打開反而會亂。
            </p>
          </details>
          <p className="in-aside">轉譜還在原型階段。鋼琴獨奏、錄音清楚的音檔效果最好；多種樂器、人聲或混音較重的歌會有不少多餘或漏掉的音。請只轉換你有權使用的音檔。</p>
        </section>

        <section id="privacy" className="in-sheet">
          <h2>隱私與安全</h2>
          <ul>
            <li>
              <strong>檔案在你的瀏覽器裡處理：</strong>
              {synced
                ? '轉譜和練習都在瀏覽器裡完成。你登入了，所以「我的曲子」的 MIDI 會私人同步到你的帳號，只有你看得到；音檔本身從來不存。'
                : '轉譜和練習都在瀏覽器裡完成，沒登入時音檔和 MIDI 都不會上傳。'}
            </li>
            <AiPrivacy sends="音符資料，不含錄音和曲名" />
            <li>
              <strong>麥克風按了按鈕才開：</strong>跟彈時聲音只在這台裝置上即時分析，不錄音、不上傳。
            </li>
            <li>
              <strong>練習分數不記名：</strong>同意<Link to="/privacy">隱私權政策</Link>
              後，「學」的分數才會存到伺服器，{synced ? '歸到你的帳號' : '用瀏覽器裡的一組隨機 ID 區分'}，不收集姓名或 email；暱稱可以留空，請不要填真實姓名。
              {synced ? '「考」的成績也私人同步到你的帳號，' : '「考」的成績只存在你的瀏覽器，'}試玩都不存。
            </li>
            <li>
              <strong>使用紀錄：</strong>同意後會用同一組匿名 ID 記錄搜尋與點擊做統計。紀錄和分數都可以在<Link to="/privacy">隱私權政策</Link>頁刪除；清除瀏覽器資料後就看不到以前的分數。
            </li>
            <li>
              <strong>本站不提供音樂檔下載：</strong>找曲子只是搜尋與導連，檔案一律從作者提供的來源下載。離站前的檢查只是基本檢查，無法保證檔案安全。
            </li>
          </ul>
        </section>

        <Faq
          items={[
            ['要付費或註冊嗎？', <>不用。功能都免費，不登入也能找、能轉、能練；登入是選用的，用來把你的資料私人同步到別的裝置。</>],
            [
              '搜不到想要的歌怎麼辦？',
              <>
                試試英文歌名、原曲名稱，或加上歌手、作曲者。有些作者把 MIDI 放在留言區或頻道首頁，說明欄裡就不會有連結。真的找不到，可以用
                <Link to="/transcribe">音檔轉 MIDI</Link>自己轉一份。
              </>,
            ],
            ['找到的 MIDI 可以自由使用嗎？', <>不一定。授權標籤只是自動偵測的作者聲明，本站無法確認。使用、改編或散布前，請到原始來源確認授權條款。</>],
            [
              '手機和平板可以用嗎？',
              <>可以用手機、平板的瀏覽器開。但 iPhone 和 iPad 不能接 MIDI 琴，手機也錄不到 YouTube 分頁的聲音；轉譜會比電腦慢，長的音檔建議用電腦。</>,
            ],
            [
              '發現連結有問題或侵權怎麼辦？',
              <>
                按影片或連結旁的「檢舉」；權利人也可以依<Link to="/terms">服務條款</Link>的「檢舉與下架」聯絡我們，確認屬實後會移除相關條目。
              </>,
            ],
          ]}
        />

        <OpenSourceSection name={name} />
      </div>
    </>
  );
}
