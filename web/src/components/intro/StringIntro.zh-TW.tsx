import type { ReactNode } from 'react';
import type { InstrumentProfile } from '@arpeglow/midi-core/instrumentProfiles';
import { instrumentName } from '@arpeglow/midi-core/music/messages';
import { Link } from '../../router';
import { useCloudSynced } from '../../sync/status';
import { Icon } from '../Icon';
import { ChordRow, ChordStage, EasyPair, RenderedSheet, ResultStage, SAMPLE_WEAK, TabStage } from './StringStages';
import { AiNote, AiPrivacy, OpenSourceSection } from './Common.zh-TW';
import { Faq, Sample, Steps, Toc, type TocItem } from './shared';

/** 和弦譜範例（語法見 @arpeglow/midi-core/chordSheet） */
const SHEET_EXAMPLE = `{title: 小星星}
{key: C}
{capo: 0}
{tempo: 90}

[C]一閃一閃[F]亮[C]晶晶
[F]滿天[C]都是[G]小[C]星星

| C | F C | G | C |`;

const GUITAR_TOC: TocItem[] = [
  ['start', '怎麼開始'],
  ['tab', 'TAB 怎麼練'],
  ['features', '功能總覽'],
  ['chord-sheet', '和弦譜怎麼寫'],
  ['privacy', '隱私與安全'],
  ['faq', '常見問題'],
  ['piano', '彈鋼琴？'],
  ['open-source', '原始碼公開'],
];
const UKULELE_TOC: TocItem[] = [
  ['start', '怎麼開始'],
  ['chord-sheet', '和弦譜怎麼寫'],
  ['features', '功能總覽'],
  ['tab', '也想彈旋律'],
  ['privacy', '隱私與安全'],
  ['faq', '常見問題'],
  ['piano', '彈鋼琴？'],
  ['open-source', '原始碼公開'],
];

/**
 * 和弦模式（吉他、烏克麗麗）的介紹。
 * - 吉他：和弦跟彈與 TAB 指彈兩份譜一樣大，並排攤開；接著怎麼開始、TAB、其他
 * - 烏克麗麗：歌本的一頁，要唱的字最大，標題直排；接著先調音、怎麼寫和弦譜，TAB 放後面
 * 除了「彈鋼琴？」與「原始碼公開」兩段，都不提 MIDI。
 * 改了要一起改 StringIntro.en.tsx。
 */
export function StringIntro({ name, profile }: { name: string; profile: InstrumentProfile }) {
  const ukulele = profile.id === 'ukulele';
  const label = instrumentName(profile.id);
  const common = (
    <>
      <PrivacySection />
      <ChordFaq label={label} ukulele={ukulele} />
      <section id="piano" className="in-sheet">
        <h2>彈鋼琴？</h2>
        <p>
          在最上面把樂器換成鋼琴：放大的五線譜停下來等你彈，也可以用 yt2MIDI 找 MIDI。要把 MIDI 編成{label}彈得到的版本，留在這裡，到「TAB
          指彈」打開檔案。
        </p>
      </section>
      <OpenSourceSection name={name} />
    </>
  );
  return ukulele ? <UkuleleIntro name={name} common={common} /> : <GuitarIntro name={name} common={common} />;
}

function GuitarIntro({ name, common }: { name: string; common: ReactNode }) {
  return (
    <>
      <header className="in-open in-open-guitar" data-testid="intro-open">
        <div className="in-guitar-head">
          <h1>
            <small>認識 {name}</small> <span>拿起吉他，跟著刷</span>
          </h1>
          <p className="in-lead">下一個和弦先在旁邊等你；想彈旋律，就看 TAB 的大數字滑到線上再彈。免費，不用註冊。</p>
        </div>
        <div className="in-guitar-pair">
          <figure className="paper">
            <ChordStage kind="guitar" />
            <figcaption>
              <strong>和弦跟彈</strong>
              <span>現在的和弦最大，淡藍底是下一個。</span>
              <Link to="/chords/play?demo=twinkle">彈〈小星星〉</Link>
            </figcaption>
          </figure>
          <figure className="paper">
            <TabStage kind="guitar" />
            <figcaption>
              <strong>TAB 指彈</strong>
              <span>數字是第幾格，小圓是哪根手指。</span>
              <Link to="/tab?demo=1" aria-label="TAB 指彈：彈〈歡樂頌〉">
                彈〈歡樂頌〉
              </Link>
            </figcaption>
          </figure>
        </div>
        <div className="desk-bar">
          <div className="desk desk-bar-inner">
            <Link to="/chords" className="btn primary">
              <Icon name="play" /> 開始練習
            </Link>
            <Link to="/chords/find" className="btn">
              找譜
            </Link>
            <Link to="/tuner" className="btn">
              調音器
            </Link>
          </div>
        </div>
      </header>
      <div className="in-body">
        <Toc items={GUITAR_TOC} />
        <section id="start" className="in-sheet in-split">
          <div>
            <h2>怎麼開始</h2>
            <Steps
              items={[
                [
                  '到「練習」挑一種',
                  <>
                    <Link to="/chords">練習</Link>裡「和弦跟彈」和「TAB 指彈」一樣大。先彈示範曲〈小星星〉，只用 C、F、G 三個和弦。練過的會列在「最近練習」，按一下就接著練。
                  </>,
                ],
                [
                  '讓網站聽得到你的吉他',
                  <>
                    第一次會看到「開始前準備」：選木吉他或電吉他，按「開啟麥克風」，撥一下 6
                    弦的空弦，看聽不聽得到、準不準。沒插電的電吉他麥克風聽不到，請接音箱或錄音介面。
                  </>,
                ],
                ['跟著刷', <>開了麥克風，每次換和弦都會判斷準、早、晚或漏掉。沒有麥克風或不想開，選「只看不判定」照樣跟著彈。</>],
                ['彈完照著紅圈再練', <>按「只練 {SAMPLE_WEAK.from}→{SAMPLE_WEAK.to}」單獨練那個轉換，或「再練一次」「放慢再練」。</>],
              ]}
            />
          </div>
          <ResultFigure kind="guitar" />
        </section>

        <TabSection kind="guitar" />

        <section id="features" className="in-sheet">
          <h2>功能總覽</h2>
          <div className="in-notes">
            <div className="in-note-wide">
              <div>
                <h3>和弦圖、移調夾與簡化</h3>
                <p>F 按不起來，就打開「簡化和弦」換成好按的按法。整首太高或太低可以移調，移調夾的選單會標出夾第幾格最好彈。</p>
              </div>
              <EasyPair kind="guitar" chord="F" />
            </div>
            <PlayNote />
            <CommonNotes label="吉他" />
          </div>
        </section>

        <SheetSection kind="guitar" />
        {common}
      </div>
    </>
  );
}

function UkuleleIntro({ name, common }: { name: string; common: ReactNode }) {
  return (
    <>
      <header className="in-open in-open-ukulele" data-testid="intro-open">
        <div className="paper in-songbook">
          <h1>
            <small>認識 {name}</small> <span>拿起烏克麗麗，邊彈邊唱</span>
          </h1>
          <figure>
            <ChordStage kind="ukulele" />
            <figcaption className="in-lead">要唱的字最大，和弦按法停在旁邊，下一句從下面升上來。免費，不用註冊。</figcaption>
          </figure>
        </div>
        <div className="desk-bar">
          <div className="desk desk-bar-inner ukulele-bar">
            <Link to="/chords/play?demo=twinkle" className="btn primary">
              <Icon name="play" /> 彈唱〈小星星〉
            </Link>
            <Link to="/chords" className="btn">
              開始練習
            </Link>
            <Link to="/tuner" className="btn">
              調音器
            </Link>
          </div>
        </div>
      </header>
      <div className="in-body">
        <Toc items={UKULELE_TOC} />
        <section id="start" className="in-sheet">
          <h2>怎麼開始</h2>
          <div className="in-hands">
            <StringNames />
            <figure>
              <ChordRow kind="ukulele" chords={['C', 'F', 'G']} />
              <figcaption>第一首只要這三個和弦。</figcaption>
            </figure>
          </div>
          <Steps
            items={[
              [
                '每次都先調音',
                <>
                  烏克麗麗的弦很容易走音。打開<Link to="/tuner">調音器</Link>，撥一根空弦，照提示轉緊或轉鬆，4 根弦都準了再開始。
                </>,
              ],
              ['彈〈小星星〉', <>示範曲只用 C、F、G 三個和弦，歌詞跟著節拍往前走。</>],
              [
                '開麥克風，或只看不判定',
                <>
                  第一次會看到「開始前準備」：選 4 弦是高音 G 還是低音 G，按「開啟麥克風」，撥一下 1 弦（A）。不想開就選「只看不判定」，照樣跟著彈唱。
                </>,
              ],
              ['慢慢唱紅圈那一句', <>開了麥克風，彈完會在歌詞上標出哪裡換慢了。可以「放慢再練」，或按「只練 {SAMPLE_WEAK.from}→{SAMPLE_WEAK.to}」。</>],
            ]}
          />
          <ResultFigure kind="ukulele" />
        </section>

        <SheetSection kind="ukulele" />

        <section id="features" className="in-sheet">
          <h2>功能總覽</h2>
          <div className="in-notes">
            <PlayNote />
            <div>
              <h3>和弦圖、移調夾與簡化</h3>
              <p>每個和弦都畫出四根弦的按法。唱起來太高或太低就移調，難按的和弦可以打開「簡化和弦」，移調夾的選單會標出夾第幾格最好彈。</p>
            </div>
            <CommonNotes label="烏克麗麗" />
          </div>
        </section>

        <TabSection kind="ukulele" />
        {common}
      </div>
    </>
  );
}

/** 彈完的譜：判定與紅圈 */
function ResultFigure({ kind }: { kind: 'guitar' | 'ukulele' }) {
  return (
    <figure className="in-result-figure">
      <Sample>這是編出來的一輪，不是真的成績</Sample>
      <ResultStage kind={kind} />
      <figcaption>
        <strong>彈完，譜上告訴你練哪裡。</strong>每個和弦旁邊寫準、早、晚或漏掉，紅筆圈出最常沒對上的轉換。要開麥克風才有判定。
      </figcaption>
    </figure>
  );
}

/** 四根弦的音名：4 弦的 G 有高有低，是烏克麗麗自己的事 */
function StringNames() {
  return (
    <figure className="in-strings">
      <ol aria-label="烏克麗麗的四根弦，由 4 弦到 1 弦">
        {(
          [
            ['4', 'G'],
            ['3', 'C'],
            ['2', 'E'],
            ['1', 'A'],
          ] as const
        ).map(([no, note]) => (
          <li key={no}>
            <b>{note}</b>
            <span>{no} 弦</span>
          </li>
        ))}
      </ol>
      <figcaption>大多數烏克麗麗的 4 弦是高音 G，比 3 弦還高。換成低音 G 的弦也可以，在「開始前準備」或調音器選。</figcaption>
    </figure>
  );
}

function PlayNote() {
  return (
    <div>
      <h3>和弦跟彈</h3>
      <p>「大字」隔著距離也看得清楚，「整頁譜」看整首。可以選刷法、調速度、重複一行，或先「試聽」刷起來是什麼樣子。</p>
      <Link to="/chords">到練習 →</Link>
    </div>
  );
}

function CommonNotes({ label }: { label: string }) {
  return (
    <>
      <div>
        <h3>調音器</h3>
        <p>用麥克風聽每一根弦，告訴你要轉緊還是轉鬆，也能放參考音給你對。半音階模式可以調任何一個音。</p>
        <Link to="/tuner">打開調音器 →</Link>
      </div>
      <div>
        <h3>找譜</h3>
        <p>用歌名找{label}教學影片。說明裡寫了和弦的，可以存進「我的和弦譜」跟彈；附譜連結的，安全檢查後再前往。</p>
        <Link to="/chords/find">去找譜 →</Link>
      </div>
      <div>
        <h3>錄音轉成譜</h3>
        <p>上傳你有權使用的音檔，或錄下 YouTube 影片的聲音，AI 在瀏覽器裡轉成譜，存起來用 TAB 指彈練。沒有檔案，按「用範例試試」聽聽看。</p>
        <Link to="/transcribe">去轉譜 →</Link>
      </div>
      <div>
        <h3>練習紀錄</h3>
        <p>和弦跟彈練了幾次、換和弦準不準，和 TAB 指彈每首的最佳成績，都在同一頁。</p>
        <Link to="/practice">看紀錄 →</Link>
      </div>
    </>
  );
}

/** TAB 指彈：吉他跟和弦一樣重要，寫完整；烏克麗麗是第二條路，先放畫面再簡單說 */
function TabSection({ kind }: { kind: 'guitar' | 'ukulele' }) {
  const ukulele = kind === 'ukulele';
  return (
    <section id="tab" className="in-sheet">
      <h2>{ukulele ? '也想彈旋律？TAB 指彈' : 'TAB 指彈怎麼練'}</h2>
      {ukulele && (
        <figure className="in-tab-figure">
          <TabStage kind="ukulele" />
          <figcaption>四條線是四根弦，大數字是第幾格（0 是空弦），小圓是手指。滑到線上時彈。</figcaption>
        </figure>
      )}
      <dl className="in-list">
        <div>
          <dt>等待，或節奏</dt>
          <dd>「等待」停下來等你彈對。「節奏」不停，用麥克風判你準、早、晚；戴耳機，麥克風才不會聽到伴奏。</dd>
        </div>
        <div>
          <dt>旋律、和弦，或照原譜</dt>
          <dd>「旋律」一次一個音，「和弦」加上和弦，「照原譜」照原本的編排。開 TAB 檔就照檔案寫的彈。</dd>
        </div>
        <div>
          <dt>不好按就改指法</dt>
          <dd>「改指法」會列出手張不開、來不及換把位的地方。點 TAB 上的數字，可以換到同一個音的另一根弦、另一格。開始前或暫停時都能改，只存在這台裝置。</dd>
        </div>
        <div>
          <dt>沒有麥克風也能練</dt>
          <dd>按「顯示指板」，直接點格子彈；或選「只看不判定」，跟著播放看譜。</dd>
        </div>
        <div>
          <dt>彈自己的曲子</dt>
          <dd>
            開 Guitar Pro、MusicXML 檔，或從「我的曲子」選，按「換一首」隨時換。沒有譜，就<Link to="/transcribe">把錄音轉成譜</Link>。
            {ukulele && '4 弦選了低音 G，編曲、指板和判定都照低音 G。'}
          </dd>
        </div>
      </dl>
      <p className="in-aside">
        示範曲是〈歡樂頌〉，編成{ukulele ? '烏克麗麗' : '吉他'}彈得到的旋律。「光軌」會把彈中的音一顆顆點亮。
        <Link to="/tab?demo=1">先玩示範曲 →</Link>
      </p>
    </section>
  );
}

function SheetSection({ kind }: { kind: 'guitar' | 'ukulele' }) {
  return (
    <section id="chord-sheet" className="in-sheet">
      <h2>和弦譜怎麼寫</h2>
      <p>
        把和弦寫在方括號裡，放在要換的那個字前面。貼到<Link to="/chords/edit">新增和弦譜</Link>，存起來就能跟彈。
      </p>
      <div className="in-write">
        <figure>
          <figcaption>你寫的</figcaption>
          <pre className="os-code">
            <code>{SHEET_EXAMPLE}</code>
          </pre>
        </figure>
        <figure>
          <figcaption>看起來的樣子</figcaption>
          <RenderedSheet kind={kind} text={SHEET_EXAMPLE} />
        </figure>
      </div>
      <ul>
        <li>
          <code>[C]一閃一閃</code>：中文、英文歌詞都可以。
        </li>
        <li>
          <code>| C | F C | G |</code>：以 <code>|</code> 開頭的是小節行。一小節寫兩個和弦就各彈半小節，空的小節代表前一個和弦繼續彈。
        </li>
        <li>
          <code>[C:2]</code>：這個和弦只彈 2 拍。沒寫就照整份譜的設定，通常是一小節；也可以在跟彈的「設定」裡改。
        </li>
        <li>
          <code>{'{title: 歌名}'}</code>、<code>{'{key: G}'}</code>、<code>{'{capo: 2}'}</code>、<code>{'{tempo: 90}'}</code>
          ：歌名、調、移調夾夾第幾格、每分鐘幾拍，一行寫一項。也可以寫 <code>{'{artist: 歌手}'}</code>、<code>{'{time: 3/4}'}</code>。
        </li>
        <li>
          <code>[副歌]</code>、<code>主歌:</code> 或 <code>{'{chorus}'}</code> 是段落標籤；<code># …</code> 或 <code>{'{comment: …}'}</code> 是註解。
        </li>
        <li>和弦寫在歌詞上一行的譜，貼上時會問你要不要轉成這種寫法。</li>
        <li>
          寫的時候，預覽下方的「檢查」會指出可能漏了 m 的和弦、看不懂的和弦、可能只彈半小節的和弦，和不會重複彈的 <code>x2</code>，多數按一下就能改。檢查不用 AI，也不會上傳。
        </li>
        <li>看不懂的和弦會照原樣留著，跟彈時跳過。寫法以常見的 ChordPro 格式為基礎，只用到其中一小部分。</li>
      </ul>
      <AiNote what="可能抄錯的和弦" />
    </section>
  );
}

function PrivacySection() {
  const synced = useCloudSynced();
  return (
    <section id="privacy" className="in-sheet">
      <h2>隱私與安全</h2>
      <ul>
        <li>
          {synced ? (
            <>
              <strong>和弦譜私人同步到你的帳號：</strong>
              存在瀏覽器裡，也私人保存在你的帳號裡，只有你看得到。換裝置登入同一個帳號就看得到；在清單上刪除會連帳號裡的一起刪。
            </>
          ) : (
            <>
              <strong>和弦譜只存在這台裝置：</strong>
              沒登入時不會上傳到伺服器。換裝置、換瀏覽器、清除網站資料或用無痕視窗就看不到，重要的譜請自己留一份。
            </>
          )}
        </li>
        <li>
          <strong>麥克風按了按鈕才開：</strong>
          調音器、和弦跟彈與 TAB 指彈的聲音只在你的瀏覽器裡即時分析，不會錄成檔案，也不會上傳；離開頁面就關掉。錄 YouTube
          影片的聲音來轉譜時，錄到的聲音只暫存在記憶體裡，用完就丟掉。
        </li>
        <AiPrivacy sends="和弦、拍數和每個和弦唱幾個字（只有數字），或轉譜的音符；不含歌詞、歌名和錄音" />
        <li>
          <strong>設定與成績：</strong>
          {synced
            ? '和弦跟彈的練習紀錄、TAB 指彈的成績、開過的 TAB 檔會私人同步到你的帳號。你選的樂器和各種設定只存在這個瀏覽器。'
            : '你選的樂器、各種設定、練習紀錄和成績都存在這個瀏覽器裡，沒登入時不會上傳。'}
        </li>
        <li>
          <strong>不收集姓名或 email：</strong>登入是選用的。找譜會先請你同意<Link to="/terms">服務條款</Link>與<Link to="/privacy">隱私權政策</Link>，同意後才用一組匿名 ID 記錄搜尋與點擊。
        </li>
      </ul>
    </section>
  );
}

function ChordFaq({ label, ukulele }: { label: string; ukulele: boolean }) {
  const synced = useCloudSynced();
  return (
    <Faq
      items={[
        ['要付費或註冊嗎？', <>不用。功能都免費，不登入也能找譜、能轉譜、能練；登入是選用的，用來把你的資料私人同步到別的裝置。</>],
        [
          '和弦譜從哪裡來？',
          <>
            示範曲可以直接練。其他歌可以用<Link to="/chords/find">找譜</Link>找，或貼上你手邊的和弦譜，照<a href="#chord-sheet">上面的寫法</a>稍微整理就能用。
          </>,
        ],
        [
          '換手機或電腦，和弦譜還在嗎？',
          synced ? (
            <>在。你登入了，和弦譜會私人同步到你的帳號，換裝置登入同一個帳號就看得到。</>
          ) : (
            <>沒登入時不在。和弦譜只存在這台裝置的瀏覽器裡，重要的譜請另外留一份文字。</>
          ),
        ],
        ukulele
          ? ['唱起來太高或太低怎麼辦？', <>在跟彈的「設定」移調，和弦圖會跟著換；或夾移調夾，用比較簡單的和弦彈同一個調。</>]
          : ['F 這種封閉和弦按不出來怎麼辦？', <>在跟彈的「設定」打開「簡化和弦」；或照建議夾移調夾，用比較簡單的和弦彈同一個調。</>],
        ['手機可以用嗎？', <>可以。調音和判定需要允許網站使用麥克風；周圍太吵時，把手機靠近琴再彈一次。</>],
        [
          '沒有譜，可以把錄音轉成譜嗎？',
          <>
            可以。到<Link to="/transcribe">轉譜頁</Link>上傳你有權使用的音檔，或貼上 YouTube 影片網址邊播邊錄，在瀏覽器裡用 AI
            轉譜，音檔不會上傳。這個功能還在原型階段，{label}獨奏、乾淨的錄音效果最好。
          </>,
        ],
        [
          '吉他和烏克麗麗可以切換嗎？',
          <>可以，在最上面換樂器，和弦圖、TAB 指彈與練習紀錄會跟著換。調音器的定弦在調音器頁另外選。</>,
        ],
      ]}
    />
  );
}
