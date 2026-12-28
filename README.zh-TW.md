# Arpeglow（琶光）— 從找曲子到彈出來

<img src="web/public/favicon.svg" width="72" alt="Arpeglow icon" />

[English](README.md) | **繁體中文**

**Demo：<https://free-vm.tail0aa9e3.ts.net>** · [功能介紹](https://free-vm.tail0aa9e3.ts.net/intro)

Arpeglow（原名 yt2MIDI）帶你從找曲子到彈出來。在右上角選鋼琴、吉他或烏克麗麗，每種樂器都有自己的頁面。

**鋼琴**

1. **用 yt2MIDI 找曲子**（「yt2MIDI 找曲子」，導覽列的「找曲子」）：輸入歌名後，網站會搜尋 YouTube 上的 MIDI 影片、Synthesia 鋼琴教學影片，在頁面上列出並嵌入播放。它自己一頁（`/find`），結果在 `/find?q=<歌名>`，「換樂器再找」可以用吉他或烏克麗麗再找同一首的譜（見[吉他與烏克麗麗：和弦模式](#吉他與烏克麗麗和弦模式)）。
   它也會從每部影片的**完整說明**中擷取作者附上的連結，並標示哪些可能是 MIDI 下載連結。
   網站本身**不下載也不轉存**任何檔案，伺服器也不會從 YouTube 抓取任何音訊或影片。
2. **音檔轉 MIDI**（`/transcribe`）：找不到 MIDI？把自己的音檔用 AI 轉成 MIDI，全部在瀏覽器內完成。分三步：選音檔、聽結果、修正。沒有檔案可以按「用範例試試」，也可以請自己的 AI 幫忙找錯（見 [AI 校正](#ai-校正進階)）。
   也可以在嵌入的播放器播放 YouTube 影片時錄下它的聲音，邊錄邊轉（Beta）：電腦版 Chrome、Edge 直接錄分頁的聲音，其他瀏覽器用麥克風錄喇叭播出的聲音。錄到的聲音只在瀏覽器的記憶體裡，不存檔也不上傳（見[錄下 YouTube 影片的聲音](#錄下-youtube-影片的聲音)）。
3. **練習**（`/midi`）：用捲動的五線譜（預設）、落下的瀑布或兩個一起，播放 MIDI 檔、內建示範曲或我的曲子並跟著彈，也可以打開全譜。依序是三個畫面：曲庫、每首曲子自己的頁面（「學（等待）」與「考（節奏）」），以及佔滿整個畫面的練習。第一次按開始時會問用什麼彈。
   在桌機的 Chrome 或 Firefox 可以連接 MIDI 鋼琴或電子琴（Safari 和 iPhone / iPad 不支援 Web MIDI；螢幕鍵盤、電腦鍵盤與麥克風在哪裡都能用，但螢幕鍵盤與電腦鍵盤是試玩，不計分），也能錄下自己的彈奏，曲子存在瀏覽器裡。
4. **練習紀錄**（`/practice`）：每首曲子等待模式與節奏模式的成績，最佳與最近幾次，加上每日目標、進步曲線與今天練什麼的建議（見[每日目標與建議](#每日目標進步曲線與今天練什麼practice)）。
5. **小練習**（`/drills`）：不用曲子，兩分鐘認音或打拍子。吉他與烏克麗麗有自己的練習（見[小練習](#小練習drills)）。

**吉他與烏克麗麗**（和弦模式）

- **練習**（`/chords`）：兩種練習只有一個入口，版面照樂器設計。最上面是自己的曲子，像一張張譜可以左右滑（見[選歌](#選歌midichords)）：吉他的和弦與「TAB 指彈」一樣重；烏克麗麗先列能唱的歌，卡片上是第一句歌詞。入門課程、示範曲與小練習在下面。
- **和弦**（`/chords/play`、`/chords/find`）：和弦圖、照刷法跟著和弦譜彈（可以用麥克風判斷換和弦的時間點），以及找和弦譜。編輯和弦譜（`/chords/edit`）時會自動檢查可能寫錯的地方，也可以請自己的 AI 校正，不會送出歌詞。跟彈前有一張「開始前準備」卡片幫你設定麥克風：吉他選木吉他或電吉他、烏克麗麗選 4 弦高音或低音 G，再撥一根空弦，確認麥克風聽得到、弦也調準了。
- **TAB 練習**（`/tab`）：在往左走的 TAB 捲軸上玩節奏遊戲，上方有光軌；可以練 Guitar Pro、MusicXML、MIDI 檔、我的曲子與內建示範曲，用等待模式，或在節奏模式用麥克風判定。「改指法」會指出不好按的地方，也能把一個音換到另一根弦、另一格。烏克麗麗可以選高音 G 或低音 G。
- **調音器**（`/tuner`）、**轉譜**（`/transcribe`，存好直接到 TAB 練習）與**練習紀錄**（`/practice`，那把琴自己的每日目標、練習建議、TAB 成績與和弦跟彈紀錄）。

詳見[吉他與烏克麗麗：和弦模式](#吉他與烏克麗麗和弦模式)。

手機 App 開發中，尚未發布。

| 部分 | 技術 |
|---|---|
| 前端 | React 19 + Vite + TypeScript |
| 後端 | Node.js + Fastify + TypeScript |
| 共用邏輯 | `@arpeglow/midi-core`（TypeScript，不依賴 DOM） |
| 資料來源 | YouTube Data API v3（官方 API） |

## 專案結構

pnpm workspaces：

| 資料夾 | 內容 |
|---|---|
| `web/` | React 前端：搜尋、音檔轉 MIDI（`web/src/transcribe/`，含模型與 Web Worker）、MIDI 預覽與鋼琴練習、和弦（`web/src/chords/`）、TAB 練習（`web/src/tab/`）、調音器（`web/src/tuner/`）、登入與同步、管理後台，以及只能在瀏覽器跑的部分（Web MIDI 存取、IndexedDB 儲存） |
| `packages/midi-core/` | `@arpeglow/midi-core`：不依賴 DOM 的 MIDI 與練習邏輯（跟彈練習、節奏判定、樂譜、時間與速度、錄音、MIDI 匯出／解析／輸出排程、曲子雜湊、MIDI 訊息解析與裝置管理、「我的曲子」邏輯、和弦譜與和弦按法、定弦、弦樂器編曲、TAB 遊戲的計分與光軌排版）。純 TypeScript、不用任何瀏覽器 API，型別檢查時不載入 DOM 函式庫，所以網頁版和開發中的手機 App 可以共用。詳見[它的 README](packages/midi-core/README.md) |
| `server/` | Fastify 後端：YouTube 搜尋、快取、使用紀錄、練習紀錄、管理 API、migration |
| `infra/` | 部署與本機 PostgreSQL 用的 Dockerfile 與 Docker Compose 檔 |
| `docs/` | 設計文件（`docs/admin-design.md`、`docs/account-sync-design.md`、`docs/mobile-version.md`、`docs/oauth-setup.md`）、介面語言的寫法與詞彙表（`docs/i18n.md`、`docs/i18n-glossary.md`）、備份與還原手冊（`docs/runbooks/`）、研究筆記（`docs/research/`）、設計文件與原型存檔（`docs/design/`）與介紹頁的示範短片（`docs/demo/`） |

## 為什麼後端選 Node.js

後端只負責三件事：
1. 藏住 API key，不讓它出現在前端。
2. 組合查詢字串，例如自動補上 `midi`。
3. 快取搜尋結果，節省 API 配額。

和 React 同語言，型別可以共用，部署也只需要一個 Node 程序。
日後若要做「音訊轉 MIDI」這類 AI 轉譜，再另外加一個 Python 服務即可。

## 取得 YouTube API key

1. 到 [Google Cloud Console](https://console.cloud.google.com/) 建立專案。
2. 在「API 和服務 → 程式庫」中啟用 **YouTube Data API v3**。
3. 在「憑證」中建立 **API 金鑰**。建議在「API 限制」把它限定為只能用 YouTube Data API v3。
4. 複製 `server/.env.example` 成 `server/.env`，然後填入：
   ```
   YOUTUBE_API_KEY=你的金鑰
   ```

> **配額注意：** 每次搜尋會呼叫一次 `search.list` 加一次 `videos.list`，其中 `search.list` 的成本很高。
> 預設每日配額可以搜尋的次數有限，實際數字請以
> [官方配額說明](https://developers.google.com/youtube/v3/determine_quota_cost) 為準。
> 後端會把搜尋結果存進 PostgreSQL 快取 24 小時，詳見下方「搜尋快取」。

## 開發

需要 Node 22 與 pnpm（版本固定在 `package.json` 的 `packageManager`；執行 `corepack enable` 就會自動使用該版本）。

```bash
pnpm install
pnpm db:up      # 用 Docker 啟動本機 PostgreSQL（127.0.0.1:5433）；不需要使用紀錄可略過
pnpm dev        # 同時啟動 server (http://localhost:8787) 與 web (http://localhost:5173)
```

開發時打開 http://localhost:5173 即可。Vite 會把 `/api` 轉給後端。

| 指令 | 說明 |
|---|---|
| `pnpm db:up` / `pnpm db:down` | 啟動或停止本機開發用的 PostgreSQL |
| `pnpm db:psql` | 進入資料庫的 psql |
| `pnpm test` | 執行全部測試（共用套件、後端與前端），不需要 YouTube API key 或資料庫 |
| `pnpm lint` | 用 ESLint 檢查 `web`、`server`、`mobile` 與共用套件（`eslint.config.js`）。只有正確性規則，不管排版；錯誤會讓 CI 失敗，`react-hooks/exhaustive-deps` 只是警告。沒放進文字目錄的中文字算錯誤 |
| `pnpm lint:i18n <路徑>` | 只檢查某個路徑，例如找出要搬進文字目錄的字（[docs/i18n.md](docs/i18n.md)） |
| `pnpm --filter ./packages/midi-core test` / `pnpm --filter ./server test` / `pnpm --filter ./web test` | 只執行共用套件、後端或前端測試 |

### 介面語言

介面用繁體中文寫，並翻成英文：網站、管理後台與[手機 App](mobile/README.md#interface-languages) 都翻好了。**英文還沒有開放**，因為譯文還沒校閱，所以不管瀏覽器是什麼語言，大家看到的都是中文。要在網站預覽英文，網址加 `?lang=en`，到關掉分頁為止（`?lang=zh-TW` 換回來）。`web/src/i18n/rollout.ts` 的 `LOCALE_ROLLOUT` 打開後，才會照瀏覽器的語言顯示，並在頁尾出現語言選單；手機 App 有自己的開關。曲名、歌詞等內容不翻譯。

文字放在程式旁邊、有型別的文字目錄（`messages.zh-TW.ts`、`messages.en.ts`），少翻一句就過不了型別檢查；使用者只下載自己的語言。怎麼寫文字、怎麼找出沒翻譯的、怎麼加一種語言，以及開放英文之前要檢查什麼，見 [docs/i18n.md](docs/i18n.md)，用詞見 [docs/i18n-glossary.md](docs/i18n-glossary.md)（都是英文）。

### 端對端 UI 測試（Playwright）

瀏覽器測試放在 `web/e2e/*.spec.ts`（不在 `pnpm test` 的範圍內），一律用 Chromium 無視窗（headless）執行。Playwright 會自己在 5317 埠開 Vite 開發伺服器（可用 `E2E_PORT` 改），`/api` 用 `page.route` 擋掉，不需要後端或資料庫。

```bash
pnpm exec playwright install chromium   # 第一次：下載瀏覽器
pnpm --filter ./web test:e2e           # 平常的測試，無視窗執行；HTML 報告在 web/playwright-report（不會自動開啟）
pnpm --filter ./web test:e2e:slow      # 發版前的測試：只跑標了 @slow 的（同 test:e2e:release）
pnpm --filter ./web test:e2e:all       # 兩者都跑
```

測試涵蓋鋼琴、和弦、TAB、調音器、轉譜與錄下 YouTube 影片聲音的頁面，測試資料在測試裡產生（`?midimock` 與 `?micmock` 代替 MIDI 裝置與麥克風）。

標了 `@slow` 的測試（真的跑 Basic Pitch 模型，或要等真實時間超過約 8 秒）不在平常的測試裡，改在發版前跑。其中會跑模型的另外標 `@model`，一次只跑一個：兩個同時跑會互搶資源，兩邊都逾時。直接跑某個檔案（在 `web/` 下 `pnpm exec playwright test e2e/<檔案>`）會跑那個檔案的全部測試。

CI 在每個 PR 與 push 跑平常的測試（`e2e` job，分兩個 shard、各 4 個 worker），失敗時上傳報告。發版前的測試在 `.github/workflows/e2e-release.yml`（`E2E release suite` 檢查），在到 `main` 的 PR 上跑，也可以手動觸發（`workflow_dispatch`）。發版前要確認它在發版 PR 上通過。

只改 Markdown、`docs/`、`.claude/` 或 `.cursor/` 的 PR 與 push 不會跑 `ci.yml`。Dependabot（`.github/dependabot.yml`）每週開分組的套件更新 PR 到 `develop`。TensorFlow.js 4.x 和由 Expo SDK 決定的版本（React、React Native 與它的原生模組）不在內，要手動更新。GitHub 只讀 `main` 上的這個檔案。

## 正式部署（Docker Compose）

部署檔放在 `infra/`：

| 檔案 | 用途 |
|---|---|
| `infra/Dockerfile` | multi-stage build，產出單一 image（後端 + 前端靜態檔） |
| `infra/docker-compose.yml` | 正式部署：app + PostgreSQL。資料庫不對外開 port |
| `infra/docker-compose.dev.yml` | 本機開發：只啟動 PostgreSQL |
| `infra/.env.example` | 部署設定範本 |
| `infra/backup/` | 每天 `pg_dump` 備份到 Cloud Storage（腳本 + systemd timer）。設定：[docs/runbooks/backup.md](docs/runbooks/backup.md)，還原：[docs/runbooks/restore.md](docs/runbooks/restore.md) |

選用登入：Google / Microsoft 主控台的設定步驟與環境變數見 [docs/oauth-setup.md](docs/oauth-setup.md)。開啟前先裝好備份，並做過一次還原演練。

```bash
cd infra
cp .env.example .env      # 填入 YOUTUBE_API_KEY、POSTGRES_PASSWORD、ADMIN_TOKEN（初始化金鑰）
docker compose up -d --build
docker compose logs -f app
```

- 網站會開在 `http://<主機>:${APP_PORT}`，預設 8787。
- app 容器的記憶體上限是 256 MB、Node heap 128 MB，跟 e2-micro 的 demo VM 一樣（`.env` 的 `APP_MEM_LIMIT`、`APP_HEAP_MB`）。機器比較大時可以一起調高。
- 資料庫資料存在 named volume `yt2-midi_pgdata`，`docker compose down` 不會刪掉它，加上 `-v` 才會刪。
- 內部名稱刻意保留舊的 `yt2-midi` / `yt2midi` 前綴（Compose 專案 `yt2-midi`、volume `yt2-midi_pgdata`、image `yt2-midi-app`、container `yt2-midi-app-1`、資料庫使用者與名稱 `yt2midi`），改名為 Arpeglow 後既有的部署與資料照常運作。
- 若要 HTTPS，建議在前面加一層 Caddy 或 Nginx 做反向代理。
- **只能跑一個 `app` instance**（不要加 `replicas` 或 `docker compose up --scale app=N`），原因見[防刷與配額保護](#防刷與配額保護)的單一 instance 說明。

不用 Docker 也可以直接執行：

```bash
pnpm build
pnpm start          # 由 Fastify 同時提供 API 與前端靜態檔
```

後端 build 先用 `tsc --noEmit` 做型別檢查，再用 esbuild（`server/build.mjs`）打包 `server/src/index.ts` 與 `server/src/cli.ts`，後端用到的 `@arpeglow/midi-core`（和弦名稱解析）會打包進 `server/dist`；`fastify`、`pg` 等執行時套件維持外部相依。
`pnpm build` 也會在前端檔案旁產生 `.br` / `.gz`（`web/scripts/compress.mjs`），Fastify 依 `Accept-Encoding` 直接送壓縮檔。
`/assets/` 下帶 hash 的檔案快取一年（`immutable`），`/models/`、`/samples/` 快取 7 天，`index.html` 為 `no-cache`，部署後重新整理就會拿到新版。

## 安裝與離線使用（`web/sw/sw.ts`）

可以從瀏覽器安裝（Chrome、Edge：網址列的安裝按鈕；iPhone、iPad：分享 → 加入主畫面）。不管有沒有安裝，練習、調音器與音檔轉 MIDI 只要連網時打開並用過一次，之後離線也能用。

快取由 service worker 處理。只有正式 build 才有，`pnpm dev` 與平常的 e2e 都碰不到。

| 請求 | 做法 |
|---|---|
| 頁面 | 先連網路，所以部署後下次載入就是新版；連不上伺服器時才用存下的 `index.html` |
| `/assets/`（帶 hash 的檔案） | 先用快取，第一次用到時存下。不預先下載大檔案：只有打開那些頁面的人才會下載 alphaTab 與轉譜 worker |
| `/models/`、`/samples/` | 先用快取，第一次用到時存下。快取名稱是這些檔案的 hash，沒改到它們的部署不會重新下載 |
| `/api/` 與其他網站 | 不快取，service worker 完全不處理 |

- **需要網路**：搜尋、登入與同步、YouTube 播放器、AI 校正，以及沒打開過的頁面（會顯示簡短說明）。
- **部署新版後**，新的 service worker 會把這個瀏覽器存過的檔案換成新版，再刪掉舊快取。這是盡力而為：檔案改名的話，要再連網打開一次。
- **瀏覽器可能刪掉存下的資料。**沒有加入主畫面的網站，Safari 在大約七天沒打開後會清除；空間不足時任何瀏覽器都可能清除。之後要再連網打開一次。存在瀏覽器裡的曲子與紀錄也一樣，重要的請匯出或同步。
- `web/public/icons/` 的圖示由 `node scripts/pwa-icons.mjs`（在 `web/` 底下）從 `favicon.svg` 產生。
- `pnpm build && pnpm --filter ./web test:e2e:pwa` 對真的後端與 build 測試以上行為，不需要資料庫。

## 音檔轉 MIDI（`/transcribe`，原型）

使用者上傳自己的音檔（或錄下 YouTube 影片的聲音，見[錄下 YouTube 影片的聲音](#錄下-youtube-影片的聲音)），在**瀏覽器內**用 AI 轉成 MIDI。音檔不會上傳到伺服器，後端完全不參與，所以網站「不下載、不轉存」的定位不變。轉出的 MIDI 也只在這台裝置；只有使用者把它存到「我的曲子」並且登入時，才會以私人方式同步到自己的帳號（見[登入與隱私](#登入與隱私)）。

頁面分三步。三步是同一頁裡的畫面，不是各自的網址，因為模型輸出、解碼後的聲音與修改都只在記憶體裡；目前在哪一步記在瀏覽紀錄的 state（`transcribeFlow.ts`，跟 `/midi` 共用 `stepFlow.ts`），瀏覽器的返回鍵一次退一步，網址的 `?yt=` 不會不見。重新整理從第一步開始。

1. **選音檔**：選檔案、「用範例試試」（目前樂器的一小段合成音檔，在 `web/public/samples/examples/`，按了才下載）、影片裡的樂器、錄 YouTube 影片的聲音。進度與「取消」都在這一步。從結果回到這裡，上一個結果會留著，按「回到結果」再打開，選了新的音檔才換掉。
2. **結果**：檔名、音符數、速度，只用來聽的播放器（`ListenPlayer.tsx`，可以聽轉譜結果、原音或兩個疊在一起），以及「存到我的曲子並練習」「下載 MIDI」「修正」。鋼琴照歌曲頁「試聽時顯示」選的看（預設五線譜），吉他、烏克麗麗看 TAB 與指板。
3. **修正**：會改到音符的都在這裡，分成幾頁：「改音符」（只有鋼琴）、「轉譜設定」、「速度」（含量化）、「AI 校正」。播放器一直在旁邊，改了馬上聽得到、看得到。

這一頁不練習：存好後直接打開那首曲子，鋼琴到 `/midi?song=<key>`，吉他、烏克麗麗到 `/tab?song=<key>`。聽到的就是匯出的（包含量化）；練習頁設定的移調不套用在這裡，因為練習時會再套一次。瀏覽器不能存曲子，或「我的曲子」滿了，頁面會說明原因，照樣可以下載。

| 項目 | 說明 |
|---|---|
| 模型 | [Spotify Basic Pitch](https://github.com/spotify/basic-pitch-ts)（Apache-2.0），透過 TensorFlow.js 執行，有 WebGL 時用 GPU |
| 執行緒 | 模型載入與推論在 Web Worker（`transcribe.worker.ts`，WebGL 透過 `OffscreenCanvas`）裡跑，進度條與取消鈕不會卡住。音檔解碼留在主執行緒（worker 沒有 Web Audio），重新取樣後的音訊以 transfer 交給 worker，不複製。worker 只能用 CPU 而頁面能用 WebGL 時，改在主執行緒跑；結果上會顯示實際使用的後端 |
| 模型檔 | `web/public/models/basic-pitch/`（約 900 KB，從 `@spotify/basic-pitch` 套件複製；升級套件時要一起更新） |
| 程式 | `web/src/transcribe/`：`engine.ts`（解碼、重新取樣成 22050 Hz、worker 介面、音符）、`inference.ts`（tfjs 載入模型與推論）、`activations.ts`（模型輸出緩衝）、`postprocess.ts`（音符、泛音抑制）、`transcribe.worker.ts`、`player.ts`（播放）、`TranscribePage.tsx`（狀態），每一步一個元件：`ChooseStep.tsx`、`ResultSheet.tsx`、`FixPanel.tsx`。`packages/midi-core/src/`：`tempo.ts`（速度偵測）、`midiExport.ts`（MIDI 檔） |
| 載入 | 頁面以 `React.lazy` 分包（gzip 約 6 KB）；TensorFlow.js 在開始轉譜時才由 worker 下載（brotli 約 150 KB）。`vite.config.ts` 把 `@tensorflow/tfjs` alias 到 `tfjs-lite.ts`（core + converter + WebGL/CPU 後端，不含 layers/data） |
| 限制 | 音檔最長 10 分鐘；不保留音高彎曲（contours），以節省記憶體 |

轉譜參數（起始門檻、持續門檻、最短音長、是否補抓無起音的音）調整後只重跑後處理，不用重跑模型。
鋼琴獨奏效果最好；混了人聲、鼓的音檔會出現很多多餘的音。

**後處理是自己移植的**（`web/src/transcribe/postprocess.ts`）：套件內建的 `outputToNotesPoly` 在 melodia trick
有 O(矩陣大小 × 音符數) 的問題，3 分鐘錄音要卡住主執行緒 10–20 秒。移植版改用 Float32Array，
經比對與原版輸出完全相同，速度快 300 倍以上（3 分鐘錄音約 20 ms）。

**預設參數依實測調整**為起始門檻 0.7、關閉 melodia trick（套件預設是 0.5、開啟）。
以 Salamander 鋼琴取樣演奏已知樂譜測試，F1 從 0.51–0.95 提升到 0.89–0.99；
套件預設多出的音大多是八度、十二度泛音。

**推論記憶體**：模型輸出依音檔長度預先配置 `Float32Array`、直接寫入，不再先累積 `number[][]` 再攤平（結果逐位元相同）。
`@spotify/basic-pitch` 從不釋放每段 2 秒產生的張量，`inference.ts` 在每段外面包一層 tfjs engine scope 回收。
改之前，42 秒的音檔會留下 268 個張量（42 MB）。

**速度**：`tempo.ts` 從音符起始時間估計一個速度與拍點相位（起音自相關，以 110 BPM 附近為先驗，再細調），結果摺進 60–180 BPM。
拍點相位取起音點在一拍裡的加權平均，再挪到最近的十六分音符格線（`alignToSixteenths`，樂譜找第一小節時也用這一步），附點或不平均的節奏就不會讓格線落在兩條十六分音符格線中間；不在十六分音符上的音樂（以三連音為主）維持平均值。
可信度以 10 秒為一個視窗，各自對齊拍點相位後計算：落在十六分音符格線上的比例（扣掉隨機的期望值後）低於 60% 時就不採用，樂譜退回 120 BPM。
rubato、無固定節拍、漂移超過約 3% 時都會這樣；慢慢漂移的速度仍會採用，樂譜用平均速度。
結果顯示偵測到的速度，可以在「速度」手動修改；下載的 MIDI 一律使用樂譜上顯示的同一個速度。
已知限制：
- 整首只有一個速度。
- MIDI 檔不偵測強拍與拍號（一律 4/4）；只有樂譜會猜（見最後一項）。
- 很快的曲子可能被判成半速。
- 三連音、6/8 沒有測過。
- 樂譜的第一小節與拍號由 `web/src/transcribe/analysis.ts` 的 `placeBars` 猜，拍點格線取自 `estimatePhase`、只挪整數拍，樂譜和量化的 MIDI 匯出用的是同一組格線。

**MIDI 匯出**：寫入速度與 4/4，分右手、左手兩軌，與高低音譜表的分法相同。
「對齊節拍（量化）」用與樂譜相同的規則（`score.ts` 的 `quantizeNote`），把音的開始與結束對齊到十六分音符，格線從偵測到的拍點相位開始。
預設關閉：速度估錯時，未量化的檔案聽起來仍然正確，量化過的就亂了。速度有漂移時，選項旁會顯示提醒。

**泛音抑制**（「轉譜設定」，預設關閉）：若一個音與比它低 12 或 19 個半音的另一個音在 2 個 frame（約 23 ms）內同時開始，而且振幅不到後者的 0.6 倍，就移除。

**影片裡的樂器**（鋼琴／吉他／其他）：只換後處理預設，不用重跑模型，上次的選擇會記住。鋼琴與「其他（人聲、混合）」與上面的預設完全相同。
吉他預設開啟泛音抑制，條件改成振幅不到 0.5 倍（較保守，因為吉他和弦本來就有很多真八度、十二度）；這組數值**沒有用真實吉他錄音量測過**，之後需要再調。
吉他轉譜的曲子存到「我的曲子」後會記成吉他來源：在吉他模式的「TAB 指彈」（`/tab`）打開時預設照原譜彈，不重新編成旋律（使用者自己選過練法的話，照使用者的選擇）。在鋼琴練習頁（`/midi`）打開則跟其他曲子一樣用鋼琴練。

**吉他、烏克麗麗模式**：`/transcribe` 兩個模式都能用，吉他、烏克麗麗模式打開不會出現模式提示；入口是 `/tab` 的「從音檔或 YouTube 轉譜」（導覽列不加項目）。在這兩個模式：

- 「影片裡的樂器」每次都從吉他開始，不讀也不寫 `yt2midi.transcribeSource`，鋼琴模式記住的選擇不受影響（`stringTranscribe.ts`）。烏克麗麗也用吉他的預設：同樣是撥弦、會衰減的音色，八度、十二度泛音一樣強，也沒有烏克麗麗錄音可以另外量一組。
- 結果看 TAB 捲軸與這把琴的指板，不看五線譜與鍵盤，也沒有「改音符」（捲軸上是編好的音，順序跟轉譜結果對不上）。
- 吉他模式沒有找 MIDI 的搜尋，所以頁面上可以貼 YouTube 影片網址（`ytLink.ts` 的 `parseYouTubeInput`），開 `/transcribe?yt=<影片 ID>`。

**錄下的影片聲音**（`/transcribe?yt=…`，Beta）用比上傳檔案低的門檻：起始 0.65、最短音長 60 ms（持續門檻同樣 0.3），套在樂器預設之上。這組值是用已知樂譜合成、加上踏板、殘響、音量起伏與 opus 壓縮的音檔，依音符 F1 選出：模擬 YouTube 的音檔起始 F1（各曲平均）0.811 → 0.840，乾聲音檔不變（0.902）。上傳檔案維持上面的預設。評估程式、結果表與限制見 `web/scripts/note-eval/README.md`。

**量測**用 13 段合成音檔：以 Salamander 取樣演奏 9 首已知樂譜（每首約 30–55 秒），其中 4 首另做殘響版本。有幾首刻意包含上方音較輕的真八度、真十二度。模型在 Node 用 tfjs CPU 後端執行，這批量測的程式沒有放進 repo（後來錄影片聲音門檻的評估程式有：`web/scripts/note-eval/`）。

| 項目 | 結果 |
|---|---|
| 速度：固定速度（11 段） | 10 段誤差在 0.1% 內；十六分音符音階的殘響版判為不可信，退回 120 |
| 速度：rubato（±12%）、隨機起音 | 都判為不可信（退回 120） |
| 速度：線性漂移（合成起音） | 漂移 1–2% 採用（平均速度）；3% 在 30 秒內採用、90 秒則不採用；5% 不採用 |
| 十六分音符量化（相鄰起音間隔量化正確的比例；偵測到速度的 10 段） | 匯出格線（偵測速度＋相位）：每段都是 100%，開頭多 0.03–0.37 秒空白時也是。樂譜格線（偵測速度、相位 0；樂譜還沒猜第一小節時量的）：沒有開頭空白時 100%，有空白時 51–100%（平均 0.80–0.99）。固定 120 BPM：18–100%（多數 55–80%） |
| 泛音抑制：整體音符 F1（起始 ±50 ms） | 開啟後 0.813 → 0.802。沒有真八度的曲子略升（例如 0.969 → 0.996），有八度、十二度重疊的曲子下降（例如 0.669 → 0.590）。真八度、十二度上方音的召回率從 47% 降到 34%，所以預設關閉 |

這組素材刻意加了很多八度，比較嚴苛，F1 不能與上面的 0.89–0.99 直接比較。
在這組素材上，套件預設（起始 0.5、開 melodia）整體 F1 0.804，目前預設 0.813；和弦與八度多的幾段是套件預設較高。預設值不變。
十六分音符音階那段的 F1 偏低（0.69），原因是最短音長 120 ms：它的十六分音符約 115 ms。改成 60 ms 時升到 0.85。

**TensorFlow.js 暫時維持 3.x。** `@spotify/basic-pitch`（最新 1.0.1）把 `@tensorflow/tfjs ^3.2.0` 列為一般依賴，不是 peer dependency。
我們自己的套件升到 4.22 可以運作，因為 `vite.config.ts` 會把套件內的 `@tensorflow/tfjs` alias 掉；CPU 後端上 tfjs 4 的模型輸出也逐位元相同。
但這樣 `node_modules` 會同時存在兩個主版本，TensorFlow.js chunk（`inference-*.js`）也從 gzip 196 kB 增加到 208 kB（加上 WebGPU 後端是 272 kB）。WebGL／WebGPU 在 worker 裡的實際表現無法在瀏覽器驗證。

### AI 校正（進階）

`/transcribe` 的「修正」裡有一頁「AI 校正」，用使用者自己的 AI 判斷要刪哪些音、補哪些音，後端不參與。

- **送出的內容**：目前的音符，加上**候選音**（沒過門檻但有聽到的音，`web/src/transcribe/correctionCandidates.ts`），各附起音強度與能量。不含錄音、檔名、曲名。長曲分段，每段最多 400 列。
- **收回的內容**：JSON 修改清單，只有 `delete` 與 `add`（只能從候選音選）。`packages/midi-core/src/noteCorrection.ts` 產生 prompt、檢查回覆：別首曲子、舊版音符或被截斷的回覆整份拒收，個別有問題的修改略過。AI 想刪超過 20% 的音時，刪除預設不勾選。
- **API key**（`web/src/transcribe/aiProviders.ts`）：瀏覽器直接呼叫使用者選的服務：Claude、ChatGPT（OpenAI）、Gemini、Grok、OpenRouter、阿里雲百煉（GLM、通義千問）或 DeepSeek，後兩家給中國大陸的使用者。服務清單是 `PROVIDERS` 裡的資料；新增時也要把網站加進 `server/src/csp.ts`，而且該服務必須開放網頁直接呼叫（CORS）。智譜自己的 API 沒有開放，所以 GLM 走百煉或 OpenRouter。key 只送到選的那一家，只在記憶體，使用者要求才存進 `localStorage`。[Content-Security-Policy](#content-security-policyserversrccspts) 會擋下外來的 script，不讓它們執行、讀到 key；頁面仍建議使用設了額度上限的 key。
- **聊天訂閱**：複製 prompt、貼回回覆。Anthropic 不允許第三方網站提供 Claude.ai 登入，所以不能直接連接訂閱。
- **品質**：見 `web/scripts/note-eval/README.md` 的「AI correction」。

**和弦譜**在 `/chords/edit` 預覽下面的「檢查」裡也有同樣的步驟（`web/src/chords/ChordAiPanel.tsx`、`packages/midi-core/src/chordCorrection.ts`）。送出的是和弦、每個和弦唱幾個字（只有數字）、拍數、小節、常見的段落名稱、調、移調夾、速度、拍號與樂器，不送歌詞、歌名、演出者與註解。AI 只能回「第 N 個和弦改成 X」或「彈 N 拍」，每一項都會檢查，套用時只換掉原文裡那個和弦。建議的品質還沒有評估過。

### 錄下 YouTube 影片的聲音

找不到某首曲子的 MIDI 時，使用者可以在自己的瀏覽器裡錄下 YouTube 影片的聲音，用同一套 Basic Pitch 流程轉譜。

**流程**

1. 搜尋結果的詳細資訊面板連到 `/transcribe?yt=<影片 ID>&title=<曲名>`（由 `ytTranscribeHref` 產生、`parseYtTranscribe` 讀回）。吉他、烏克麗麗模式沒有找 MIDI 的搜尋，改在 `/transcribe` 貼上影片網址。
2. 頁面顯示嵌入的 YouTube 播放器（youtube-nocookie.com，IFrame API）和錄音按鈕。影片不會自動播放，按下錄音按鈕才開始錄音。
3. 按下後，電腦版 Chrome、Edge 開啟瀏覽器的分享畫面視窗（`getDisplayMedia`），請使用者分享這個分頁與它的音訊。其他瀏覽器錄不到分頁的聲音，頁面先顯示說明：會用麥克風錄下喇叭播出的影片聲音（請用喇叭、不要戴耳機；會比較不準），使用者確認後才要求麥克風權限（`getUserMedia`，關閉回音消除、降噪與自動增益）。兩種方式都在影片從 0:00 播放時用 `MediaRecorder` 錄音。電腦版 Chrome、Edge 也可以選「改用麥克風錄音」。
4. 錄音中就邊錄邊轉（見下方）。影片播完、到 10 分鐘上限，或使用者按停止時結束錄音，只剩最後幾秒要轉。

**邊錄邊轉**（`liveTranscribe.ts`、`streamWindows.ts`、`liveAlign.ts`）：錄音一開始就載入模型。共用 AudioContext 上的 AudioWorklet（`ytCaptureTap.worklet.js`）接上擷取到的聲音軌；聲音混成單聲道、重新取樣成 22050 Hz，切成與 Basic Pitch 的 `evaluateModel` 相同的窗口，每個窗口的聲音一到齊就交給轉譜 worker 跑。卡片上顯示「已轉譜到 m:ss」。停止後跑完剩下的窗口，並用開頭與結尾各 10 秒的互相關，把邊錄邊轉的時間軸對齊 `MediaRecorder` 的錄音檔。錄音期間會送一個聽不到的 −120 dB 直流訊號，避免 Chrome 把全靜音的 AudioContext 改成計時器驅動的假輸出（它會丟掉收進來的聲音）。接不上、比實際時間慢、掉了聲音或對不齊時，改成把錄音檔整段轉譜。`MediaRecorder` 的錄音檔照樣解碼，給「原音」試聽用。

**瀏覽器支援**

| 瀏覽器 | 錄下影片的聲音 |
|---|---|
| Chrome、Edge（電腦版） | 分頁音訊 |
| Firefox（電腦版） | 麥克風：分享畫面錄不到分頁音訊 |
| Safari（macOS） | 麥克風：分享畫面錄不到分頁音訊（沒有測過） |
| iPhone、iPad、Android | 麥克風：沒有 `getDisplayMedia`（沒有測過；開著麥克風時播放可能變小聲） |
| 用一般 `http` 開的頁面 | 不行：沒有 `navigator.mediaDevices` |

判斷在 `ytLink.ts` 的 `captureMode`：依 `navigator.userAgentData` 判斷是電腦版 Chromium 時是 `tab`（`canCaptureTabAudio`），有 `getUserMedia` 與 `MediaRecorder` 時是 `mic`，否則是 `none`，頁面改成上傳音檔。開始錄音 3 秒後影片還沒開始播（手機瀏覽器常擋掉不是由點擊開始的播放）時，頁面會請使用者按播放。

**隱私**

- 錄到的聲音（分頁音訊，或麥克風，可能也錄到周圍的聲音）只在頁面開著時存在瀏覽器的記憶體裡。邊錄邊轉只保留不到一個模型窗口，加上開頭與結尾各 10 秒，窗口交給 worker 後就不再持有。麥克風在使用者確認說明後才開啟，停止錄音就關閉。聲音不會存成檔案、不會放進 IndexedDB，也不會上傳。
- 本站伺服器不從 YouTube 下載任何東西；聲音來自使用者自己的分頁裡正在播放的官方嵌入播放器。
- 只有轉出的音符與 MIDI 會留下，而且只在使用者下載 MIDI 或存到「我的曲子」時；登入時會以私人方式同步到自己的帳號。伺服器上沒有依影片建立的共用音符資料庫。
- 跟彈練習分數用存下的 MIDI 檔案內容的雜湊值當曲子的識別碼，跟其他曲子一樣；分數附帶的曲名是影片標題（沒有標題時是含影片 ID 的名稱）。練習還在這一頁時留下的舊分數，識別碼是影片 ID 的雜湊值，知道影片 ID 的人可以算出同樣的識別碼。

**程式碼**：`web/src/transcribe/ytLink.ts`（網址格式、`isVideoId`、檔名、瀏覽器支援判斷），以及 `web/src/transcribe/` 裡的錄音元件。

**政策風險（站長已知並接受）。** YouTube API 服務開發者政策 III.E.1（不得下載、儲存或複製影音內容，也不得讓他人這麼做）與 III.I（不得分離、隔離或修改影片的音訊或視訊部分）可能被解讀為禁止這個功能，即使錄音是在使用者的瀏覽器裡進行、本站也不儲存聲音。本站的搜尋依賴 YouTube Data API key，實際的風險是 key 被停權。後續計畫向 YouTube 申請書面同意。另外，受著作權保護的歌曲轉出的譜可能構成音樂著作的重製或改作；服務條款第 4 條限定只供個人練習，並由使用者自行負責權利問題。

## 吉他與烏克麗麗：和弦模式

右上角的樂器切換（鋼琴、吉他、烏克麗麗三格並排，放不下時變成選單）決定整個網站的練習方式，每種樂器都有自己的頁面。鋼琴使用本文件其他段落說明的音符模式（`/midi`、`/find`、`/transcribe`、`/practice`）；吉他與烏克麗麗使用**和弦**模式（`/chords`、`/tab`、`/tuner`、`/transcribe`、`/practice`），沒有找 MIDI；鋼琴的 `/midi` 與 `/find` 只給鋼琴用，吉他、烏克麗麗在 `/tab` 練 MIDI 檔。導覽列（練習（和弦跟彈與 TAB 都在這裡）、找譜、調音器、紀錄（`/practice`）、介紹）、首頁、頁尾與介紹頁（`/intro`）都顯示和弦模式的功能。轉譜（`/transcribe`）兩個模式都能用：吉他、烏克麗麗模式從 `/tab` 的「從音檔或 YouTube 轉譜」進去，存好回到 `/tab` 練（見[音檔轉 MIDI](#音檔轉-miditranscribe原型)）。「練習紀錄」（`/practice`）也一樣，只顯示目前這把琴的紀錄。選擇存在 `localStorage` 的 `yt2midi.instrument`。

**找曲子與找譜。** 三種樂器的搜尋都在導覽列的第二個位置：鋼琴是「找曲子」（`/find?q=<歌名>`），吉他、烏克麗麗是「找譜」（`/chords/find?q=<歌名>`）。鋼琴首頁不搜尋，只有一個到 `/find` 的入口；鋼琴的其他頁面在寬螢幕時，導覽列有搜尋框。搜尋以前在鋼琴首頁：舊的連結 `/?q=<歌名>` 會轉到 `/find`，其他參數照樣保留。搜尋框、同意步驟與「沒有找到」的畫面共用；結果卡片依樂器各自不同（鋼琴：MIDI 連結與授權標記；吉他、烏克麗麗：拿到譜的難易度）。每次搜尋仍然只問一個樂器，因為每個樂器是不同的 YouTube 查詢與快取，每次新的搜尋都會用到網站的配額。結果頁的「換樂器再找」會用你按的那個樂器再搜同一個歌名，按了才搜：鋼琴到 `/find?q=`，吉他、烏克麗麗到 `/chords/find?q=<歌名>&in=guitar|ukulele`。它不會改變網站的樂器；想換時按「切換到…模式」。MIDI、TAB 或和弦譜連結通過「即將離開本站」的檢查之後，面板會顯示「下載後到練習開啟」，按鈕連到 `/midi`、`/tab` 或 `/chords/edit`；網站本身不下載任何第三方檔案。沒有結果或沒有 MIDI 時，鋼琴會提示「找不到 MIDI？把音檔轉成 MIDI」（Beta）。`/midi` 曲庫的「找曲子」按鈕打開 `/find`；`/chords`（「還沒有譜？」）連到 `/chords/find`，也可以帶著最近練過的歌名。

| 功能 | 狀態 |
|---|---|
| 調音器（`/tuner`） | 已提供。用麥克風調吉他標準定弦、烏克麗麗（高音 G 或低音 G）或半音階；聲音只在瀏覽器裡分析。定弦存在 `yt2midi.tuning`；打開時是目前樂器的弦（烏克麗麗是上次選的高音或低音 G），選過半音階會保留。選烏克麗麗定弦（高音 G 或低音 G）時也會設定 `/tab` 烏克麗麗練習與和弦跟彈刷弦聲的 4 弦（`yt2midi.ukuleleStrings`）；選吉他或半音階不會改它 |
| 和弦圖 | 已提供，在和弦模式的首頁（所選樂器的 C、F、G） |
| 和弦跟彈（`/chords/play`） | 已提供。和弦譜跟著節拍往前走，提示下一個和弦的按法與刷法，用合成的吉他或烏克麗麗音色照刷法刷出目前的和弦（「和弦聲」可以關掉），可以簡化和弦或建議移調夾位置。「試聽」（`?listen=1`）不數預備拍，直接彈出和弦伴奏給你聽（只有和弦，沒有旋律）。練習時蓋滿整個畫面：「大字」放大現在與下一個和弦（吉他）或要唱的歌詞（烏克麗麗），「整頁譜」看整份譜。播放設定（包括每把琴各自選的畫面）存在 `yt2midi.chordPlay` |
| 開始前準備（`/chords/play` 練習模式） | 已提供。「開始前準備」在播放鈕前面：吉他選木吉他／電吉他（`yt2midi.guitarKind`；沒插電的電吉他要接音箱或錄音介面），烏克麗麗選 4 弦高音或低音 G（`yt2midi.ukuleleStrings`）；一句說明加「開啟麥克風」按鈕（打開頁面時絕不自己開麥克風）；接著撥 6 弦（吉他）或 1 弦 A（烏克麗麗），檢查音量與音準（±15 音分），不準時有「音不準 → 開調音器」。麥克風被拒絕或沒有時提供「只看不判定」。通過一次以後縮成和弦舞台上方的一行狀態燈（按「開始聽」打開麥克風，之後顯示像「聽得到 · 已調音」；「重新檢查」重來），每把琴分開存在 `yt2midi.stringPrepare`。烏克麗麗每次進來都提醒調音；吉他只有上次測到不準時才提醒。彈完一首有「再練一次」與「放慢再練」（慢 5 BPM）重新開始；用麥克風判定的那一輪會把結果標在譜上，圈出最常沒對上的轉換，可以只循環那裡 |
| 我的和弦譜（`/chords`、`/chords/edit`） | 已提供。貼上或自己寫和弦譜，存在這台裝置（IndexedDB `arpeglow-chord-sheets`）；只有使用者登入時才會上傳，並以私人方式存在該帳號。編輯時會自動檢查，不用 AI（`packages/midi-core/src/sheetCheck.ts`）：可能寫錯的大小調、可能只彈半小節的和弦（字數少，而且改了之後那一段剛好是 4 小節的倍數）、看不懂的和弦、寫成註解的重複記號，以及缺少的調、速度、段落；也可以選用 [AI 校正](#ai-校正進階) |
| TAB 練習（`/tab`） | 已提供。吉他、烏克麗麗的 TAB 節奏遊戲，從練習頁的「TAB 指彈」卡片進入；見 [TAB 練習](#tab-練習tab) |
| 練習紀錄（`/practice`） | 已提供。存在這個瀏覽器的 TAB 節奏模式與等待模式成績（登入時同步到帳號），以及和弦跟彈的摘要；見 [TAB 練習](#tab-練習tab) |

和弦譜是純文字，取 ChordPro 的一小部分（完整語法見 `packages/midi-core/src/chordSheet.ts`）：

```text
{title: 小星星}
{key: C}
{capo: 0}
{tempo: 90}

[C]一閃一閃[F]亮[C]晶晶
| C | F C | G | C |
```

- `[C]歌詞`：和弦寫在方括號裡，放在換和弦的那個字前面。
- `[C:2]歌詞`：只有這個和弦彈 2 拍，蓋過 `{beats: …}`。只能寫在歌詞行；小節行照小節線分。
- `| C | F G |`：小節行；一小節兩個和弦就平分，空小節代表前一個和弦繼續。
- `{title: …}`、`{artist: …}`、`{key: …}`、`{capo: …}`、`{tempo: …}`、`{time: 3/4}`：歌曲資訊，一行一項。
- 段落標籤如 `[Chorus]`、`副歌：` 或 `{chorus}`；註解用 `# …` 或 `{comment: …}`。

### 每日目標、進步曲線與今天練什麼（`/practice`）

「練習紀錄」最上面每一種樂器都一樣，但只看目前這把琴的資料。

**今天練什麼。** 最多三個弱點，每一首先挑一個，最近 60 天練過的在前。成績低於 85% 才會建議。烏克麗麗的換和弦排在 TAB 前面。

| 樂器 | 資料 | 連結 |
|---|---|---|
| 鋼琴 | 段落熟練度（`yt2midi.sectionMastery`） | `/midi?song=<key>&section=<n>&part=<手>&mode=<wait\|rhythm>`（示範曲是 `?demo=1`） |
| 吉他、烏克麗麗：和弦 | 用麥克風判過的和弦跟彈裡最弱的換和弦（`yt2midi.weakSpots`）；以前的紀錄看那首最近一次的準時率 | `/chords/play?id=<和弦譜>&change=<n>`（或 `?demo=<id>`） |
| 吉他、烏克麗麗：TAB | 每首、每種練法最弱的一段（`yt2midi.weakSpots`）；以前的紀錄看最近一次的成績 | `/tab?song=<key>&section=<n>&part=<練法>&mode=<wait\|rhythm>`（或 `?file=`、`?demo=1`） |

`section` 與 `change` 從 1 開始數。連結只會設好循環、手或練法、模式，不會自己開始播放，也不會開麥克風。已經不在這台裝置上的曲子、檔案、和弦譜不列；練完之後改過的和弦譜只打開、不設循環，因為位置可能變了。

**今天練了多久。** 每把琴各自一個目標（預設 10 分鐘，可以選 5 到 60 分鐘或關閉）、連續達標的天數，以及最近 7 天。日期照瀏覽器的時區，跨過午夜的練習分到兩天。每一天記著當時的目標，之後提高目標不會讓以前的連續天數斷掉。

| 項目 | 算不算練習時間 |
|---|---|
| 鋼琴與 TAB 跟彈 | 進行中、沒有暫停時算；超過 30 秒沒彈的空檔只算 30 秒 |
| 鋼琴試玩（螢幕鍵盤、電腦鍵盤） | 算，但這一輪不計分，也不會列進建議 |
| 和弦跟彈的「練習」 | 播放中都算（含預備拍），有沒有開麥克風都一樣 |
| 試聽、`/tab` 的「只看不判定」、小練習（`/drills`） | 不算 |

一段最多算 60 分鐘。沒有循環、練到曲子結尾才算練完一輪。

**進步曲線。** 一首曲子、一種練法最近 30 次：節奏模式與和弦跟彈是準時率，等待模式是正確率。不同曲子、不同算法的數字不會畫在同一條線上。

練習時間（400 天）、目標與弱點（和弦 60 首、TAB 60 筆）只存在這個瀏覽器的 localStorage。這一版**不會同步**，登入也一樣；「登出並清除這台裝置上的資料」會一起刪除。程式：`packages/midi-core/src/` 的 `practiceDays.ts`、`practiceFocus.ts`；`web/src/` 的 `practiceDays.ts`、`practiceSpot.ts`、`components/{PracticeToday,ProgressCurve}.tsx`、`components/focusItems.ts`。

### TAB 練習（`/tab`）

「TAB 指彈」（`/tab`，從「練習」頁 `/chords` 的卡片進入）是吉他、烏克麗麗的練習頁。

**曲子。** 「先玩示範曲」（`/tab?demo=1`）載入內建的歡樂頌，編成目前的樂器。也可以開 Guitar Pro（`.gp`、`.gp3`–`.gp5`、`.gpx`）、MusicXML（`.musicxml`、`.xml`、`.mxl`）檔、MIDI 檔與「我的曲子」裡的一首（`/tab?song=<key>`）；「從音檔或 YouTube 轉譜」通往轉譜。MIDI 來源可以選旋律／和弦／照原譜，從旋律開始；TAB 檔照檔案的編排。檔案有寫弦與品、而且是所選樂器的標準定弦時照檔案；否則由程式推算指法，並標示「指法由程式推算」。開著的曲子記在網址（`?demo=1`、`?song=<key>`、`?file=<id>`）。檔案用 [alphaTab](https://github.com/CoderLine/alphaTab)（MPL-2.0，只用匯入功能，開 TAB 檔時才載入）讀取；最近開過的檔案存在這台裝置（IndexedDB `arpeglow-tab-files`，最多 20 個），使用者登入時以私人方式同步到帳號。

**換一首。** 練習台上面、暫停的那一條與成績旁邊的「換一首」會打開選單，裡面有示範曲、最近開過的檔案、我的曲子與「開檔案」；檔案也可以拖到頁面上任何地方。鋼琴練習（`/midi`：示範曲、我的曲子、MIDI 檔、曲庫）與和弦跟彈（`/chords/play`：我的和弦譜與示範曲）用同一個選單（`web/src/components/SongPicker.tsx`，原生的 modal `<dialog>`）。打開時會先暫停播放，練習台不會卸載，也不會自己出聲或開麥克風。

**捲軸。** 弦橫過整個畫面（吉他六條、烏克麗麗四條）。大大的格數滑向樂器色的判定線，旁邊寫手指號碼；下一小節是淡藍底，現在與接下來的位置另外用文字寫出來。格數不照手指上色，光軌與指板才用手指的顏色（青色食指、藍色中指、紫色無名指、粉紅小指）。節奏模式顯示準／早／晚／漏掉與時間差；等待模式每彈完一步有一圈光環，彈錯顯示「錯音」。分數、連擊與這一段的準確率來自 `@arpeglow/midi-core/gameScore`。**光軌**把你彈中的每一組音點亮在一條上升的弧線上，一段一段排（`@arpeglow/midi-core/lightTrail`；「顯示光軌」，`yt2midi.lightTrail`）。顯示捲軸時指板預設收起來；「顯示指板」（`yt2midi.showFretboard`）打開它，沒有麥克風或樂器時就點指板的格子彈。舞台上吉他是鞍褐色、烏克麗麗是木槿紅紫（`web/src/instrumentPalette.ts`）。

**好不好按與改指法。** 沒在播放時按「改指法」會打開面板（`web/src/tab/PlaceEditor.tsx`），把一個音換到同音高的另一根弦、另一格；直接點捲軸上的數字也可以。檢查的規則在 `web/src/tab/playCheck.ts`（不用 AI）：沒有地方彈的音、同一刻同一根弦有兩個音、手要張開超過 127 mm（吉他）或 100 mm（烏克麗麗）、以目前的速度換把位超過 3 格但時間少於 80 ms 加每格 20 ms。改過的位置（`web/src/tab/tabPlaces.ts`）只存在這台裝置的 `yt2midi.tabPlaces`，每首、每把琴、每種定弦、練法與移調各記一份，弦加格還是那個音高時才套用。

**準備與開始。** 開好曲子後，光軌、TAB 捲軸與指板就是主畫面，音軌、練法（旋律／和弦／照原譜）與模式（等待／節奏）在上面，播放列與檢視開關移到下面。開始之前是共用的「開始前準備」卡片（`web/src/prepare/`，和弦跟彈也用同一張）：吉他選木吉他或電吉他，烏克麗麗選 4 弦（見下面），接著一句話說明麥克風的用途，按「開啟麥克風」才詢問權限（打開頁面不會自己開）。撥測試的那根空弦（吉他 6 弦 E2、烏克麗麗 1 弦 A4）會顯示音量燈與音準，用的是跟練習同一套音高追蹤（`web/src/transcribe/micPitch.ts`，由 `web/src/tab/pitchProbe.ts` 對照）。卡片上的「開始練習」直接開始遊戲，不再另外按「跟彈練習」。「只看不判定」照常播放、不判定，麥克風被拒時也能用；這時節奏模式會先請你開麥克風，等待模式仍可點指板彈。通過過一次以後卡片收成一行狀態（「聽得到 · 已調音 · 重新檢查」），點一下再打開；烏克麗麗每次都提醒調音，吉他只在上次測到不準時提醒（`yt2midi.stringPrepare`，跟和弦跟彈共用）。練完有「再練一次」與「放慢再練」（慢一級速度重新開始）。「還沒有譜？找譜」連到 `/chords/find?q=<曲名>`。

**正在彈與暫停。** 跟彈時練習台蓋滿整個畫面。正在彈時弦上面只有一列（麥克風狀態與「開始聽」／「停止聽」、第幾組、等你彈什麼或剛才的判定；麥克風沒在聽時還有「顯示指板」），接著是光軌與捲軸，最下面是有播放鍵、位置與速度的控制列。寬 640 px 以下的畫面，光軌是 40 px 高的細條，成績暫停時才顯示；高 520 px 以下的畫面，跟彈中不顯示光軌。暫停時多出一條：「重新開始」「結束練習」「更多設定」（循環、節拍器、預備拍、移調、檢視、練法與模式）與麥克風的其他選項，光軌、手指、指板的開關也回來。按 `Esc` 結束練習。`MidiPreview` 把現在是哪一段寫在 `data-string-phase`（`ready`、`play`、`pause`、`done`），`web/src/tab/tab.css` 只管長相。

**模式。** 等待模式停在每一步，等你點指板、用 MIDI 鍵盤或麥克風（單音音高）彈對才往下。節奏模式不停，用麥克風判定：時間點來自和弦頁的起音偵測（音高的 note-on 比撥弦晚 100–200 ms），音高來自音高追蹤。和弦步只看起音時間；單音同時看音高與時間。判定寬度是 ±75／±110／±150 ms（嚴格／標準／寬鬆；鋼琴是 ±50／±80／±120 ms）。設定跟鋼琴分開（`yt2midi.stringPracticeMode`、`yt2midi.stringRhythmLevel`、`yt2midi.stringRhythmBacking`），麥克風延遲跟和弦跟彈共用（`yt2midi.chordLatency`）。

**烏克麗麗的 4 弦。** 開始前準備卡裡的「4 弦」切換（狀態列上的「4 弦：高音 G」小標籤可以再打開它）選高音 G（G4，預設）或低音 G（G3），記住最後一次在這裡或調音器選的烏克麗麗定弦（`yt2midi.ukuleleStrings`）；調音器停在烏克麗麗定弦時也一起改，吉他或半音階不改。低音 G 時編曲把 G3–B3 留在 4 弦，指板、TAB 捲軸、判定、播放、MusicXML 匯出與和弦跟彈的刷弦聲都用 G3。烏克麗麗 TAB 檔寫的是標準高音 G 或低音 G 時照檔案的定弦，跟切換不同時會說明。

**練習紀錄。** 吉他或烏克麗麗模式的「練習紀錄」（`/practice`）列出這個瀏覽器裡那把琴的紀錄：節奏模式成績（`yt2midi.pianoRhythmScores`，記著樂器與練法）與等待模式成績（`yt2midi.stringWaitScores`），每首、每種練法一列，顯示最佳與最近一次，展開看最近 10 次；下面是和弦跟彈的摘要。每把琴在每份成績各留最近 100 筆。沒登入時不送到伺服器，也不需要先同意；登入時兩份成績都私人同步到帳號。鋼琴等待模式的分數照舊送到 `/api/practice`。

**已知限制**
- 麥克風判定只用合成的聲音與假的麥克風測過：刷和弦的起音路徑有單元測試，瀏覽器測試（`e2e/string-rhythm.spec.ts`）用的是沒有聲音的串流加上模擬的音高，準備卡的測試（`e2e/tab-prepare.spec.ts`）餵的是純正弦波，不是真的琴弦。它同時開兩個麥克風串流（起音偵測與音高追蹤）；Safari 與 iOS 沒有測過。
- 喇叭放出的伴奏可能被麥克風聽到；頁面建議戴耳機。
- 在第一把位，格數常常跟旁邊的手指號碼是同一個數字。

## 選歌（`/midi`、`/chords`）

鋼琴的曲庫與吉他、烏克麗麗的練習頁用同一個版面（`web/src/components/songShelf/`）：

- **「接著練」**：一疊譜。最上面是上次練的那一首，寫著從哪裡接著練，只有一顆按鈕；最近的曲子和入門課程的下一課疊在後面。吉他有兩種譜時，第二張一定是另一種（和弦或 TAB）。
- **「全部」**：一條橫的，每一首都在，用隔板分組。索引標籤可以跳到那一組，捲動時也會跟著換。旁邊可以改隔板依什麼分：「熟悉度」、「來源」，吉他、烏克麗麗還有「種類」（和弦或 TAB）。不會篩掉任何一首，也沒有手動標籤。自己的曲子超過 12 首時多一個搜尋框。

兩列都可以用手指滑、用觸控板、按住滑鼠左右拖、按上一張／下一張，或用左右鍵、Home、End。滑鼠滾輪照樣捲頁面。釘選的排在那一組最前面。和弦譜、TAB 檔與課程的釘選只存在這台裝置（`yt2midi.shelfPins`）；「我的曲子」的釘選跟以前一樣會同步。

**熟悉度**從這台裝置上已有的練習紀錄算出來（`packages/midi-core/src/songShelf.ts`），不另外儲存：

| 狀態 | 規則 |
|---|---|
| 還沒練 | 沒有練習紀錄。只是打開不算 |
| 熟了 | 至少一種練整首的方式（鋼琴要兩手）最近一輪完整的成績、或每一段都在 85% 以上，而且沒有低於 85% 的段落或換和弦 |
| 練習中 | 有其他紀錄 |

紀錄包括段落熟練度、節奏與等待模式的成績、和弦跟彈的紀錄、弱點與課程進度。存在伺服器上的鋼琴成績不用，因為看不出練的是哪隻手。紀錄裡有最弱的段落或換和弦時，按鈕直接打開那裡；沒有就打開整首。

## 入門課程

每種樂器一份由淺到深的內建曲目，給還沒有譜的人。課程照順序列在鋼琴的曲庫（`/midi`）與吉他、烏克麗麗的練習頁（`/chords`），標出哪些完成了、接下來練哪一課；後面的課不鎖。每一課也是選歌畫面上的一張卡片，來源是「課程」。每一課用 `?lesson=<id>` 在原本的練習頁（`/midi`、`/tab`、`/chords/play`）打開，所以練習的功能都能用。打開的課不會存進「我的曲子」。

**怎樣算完成一課。** 從第一個音到最後彈完有判定的一輪，速度不限：

| 練習方式 | 門檻 |
|---|---|
| 等待模式（`/midi`、`/tab`） | 正確率 80% |
| 節奏模式（`/midi`、`/tab`） | 準時率 70% |
| 和弦跟彈，開麥克風 | 換和弦六成準時（漏掉的也算在內） |

循環的一段、從中間開始的都不算；兩手的鋼琴課要兩手一起彈。鋼琴用螢幕鍵盤或電腦鍵盤是試玩，跟網站其他地方一樣，不算完成。TAB 等待模式點指板算完成，因為網站原本就會記這種成績。麥克風只聽得出刷弦的時間，聽不出和弦對不對。進度（`yt2midi.courseProgress`）只存在這個瀏覽器，不同步。

**曲子與來源。** 都是公有領域的曲子，由本站用程式碼編寫，沒有用別人的 MIDI 或譜。

| # | 鋼琴 | 學什麼 | 來源 |
|---|---|---|---|
| 1 | 熱十字麵包 Hot Cross Buns | 右手三個音：Do、Re、Mi，用大拇指、食指、中指 | 英國傳統童謠（18 世紀街頭叫賣歌） |
| 2 | 瑪莉有隻小綿羊 Mary Had a Little Lamb | 右手五指位置：手不動，小指彈到 Sol | 美國傳統童謠（19 世紀） |
| 3 | 小蜜蜂 Lightly Row | 換左手：五根手指各管一個音，從小指 Do 到大拇指 Sol | 德國傳統民謠〈Hänschen klein〉的曲調 |
| 4 | 兩隻老虎 Frère Jacques | 兩手輪流：右手彈一句，左手低八度回一句 | 法國傳統輪唱曲（18 世紀） |
| 5 | 聖誕鈴聲 Jingle Bells（副歌） | 兩手一起：右手旋律，左手每小節只按一個長音 | James Lord Pierpont（1822–1893），1857 年 |
| 6 | 小星星 Twinkle Twinkle Little Star | 左手換得更快：一小節兩個音；右手小指伸到 La | 法國傳統曲調〈Ah ! vous dirai-je, maman〉（1761 年刊行） |
| 7 | 倫敦鐵橋 London Bridge | 附點節奏，左手一次按兩個音 | 英國傳統童謠（18 世紀） |
| 8 | 在月光下 Au clair de la lune | G 大調的第一個黑鍵 Fa♯，左手把和弦拆開一個一個彈 | 法國傳統民謠（18 世紀） |
| 9 | 當我們同在一起 O du lieber Augustin | 三拍子：左手「蹦、恰、恰」，右手要移位 | 奧地利傳統民謠（17–18 世紀，維也納） |
| 10 | G 大調小步舞曲 Minuet in G（前半） | 第一首真正的古典小品：左手也有自己的旋律 | Christian Petzold（1677–1733），收在《安娜・瑪格達萊娜・巴哈的音樂筆記》（1725 年） |

| # | 吉他 | 學什麼 | 來源 |
|---|---|---|---|
| 1 | 醉水手 Drunken Sailor | 兩個和弦 Em、D，每拍往下刷一下，大多兩小節才換一次 | 英國與愛爾蘭傳統水手歌（19 世紀初） |
| 2 | 倫敦鐵橋 London Bridge | 新和弦 G，和 D 互換，每小節都可能要換 | 英國傳統童謠（18 世紀） |
| 3 | 平安夜 Silent Night | 新和弦 C，三拍子慢慢刷 | Franz Xaver Gruber（1787–1863）曲，1818 年；英文詞 John Freeman Young（1820–1885） |
| 4 | 紅河谷 Red River Valley | G、C、D 加上「民謠」刷法：下、下上、上下上 | 北美傳統民謠（19 世紀） |
| 5 | 流浪的異鄉人 Wayfaring Stranger | 新和弦 Am，五個和弦都用上，換成華爾滋刷法 | 美國傳統民謠（19 世紀） |
| 6 | 兩隻老虎 Frère Jacques（TAB） | 第一首單音旋律：1 到 4 弦，前三格就夠 | 法國傳統輪唱曲（18 世紀） |
| 7 | 布拉姆斯搖籃曲 Wiegenlied（TAB） | 三拍子的長旋律，跨到 1 弦第 3 格 | Johannes Brahms（1833–1897），作品 49 之 4，1868 年 |
| 8 | 綠袖子 Greensleeves（TAB） | 附點節奏與小調的升記號，低到 4 弦第 2 格 | 英國傳統民謠（16 世紀） |

| # | 烏克麗麗 | 學什麼 | 來源 |
|---|---|---|---|
| 1 | 瑪莉有隻小綿羊 Mary Had a Little Lamb | 兩個和弦 C、G7，每拍往下刷一下，邊刷邊唱 | 美國傳統童謠；詞 Sarah Josepha Hale（1788–1879），1830 年 |
| 2 | 聖誕鈴聲 Jingle Bells（副歌） | 新和弦 F，三個和弦唱完一整段副歌 | James Lord Pierpont（1822–1893）詞曲，1857 年 |
| 3 | 友誼萬歲 Auld Lang Syne | 新和弦 Am，一小節裡換兩個和弦 | 蘇格蘭傳統曲調；詞 Robert Burns（1759–1796） |
| 4 | 奇異恩典 Amazing Grace | 三拍子的華爾滋刷法，把長音唱滿 | 曲調〈New Britain〉（1829 年刊行）；詞 John Newton（1725–1807） |
| 5 | 她將翻山越嶺而來 She'll Be Coming 'Round the Mountain | 「民謠」刷法：下、下上、上下上，速度也快一點 | 美國傳統民謠（19 世紀） |
| 6 | 小蜜蜂 Lightly Row（TAB） | 第一首單音旋律：只用 2、3 弦也彈得完 | 德國傳統民謠〈Hänschen klein〉的曲調 |
| 7 | 友誼萬歲 Auld Lang Syne（TAB） | 會唱的歌改用旋律彈：附點節奏，到 1 弦第 5 格 | 蘇格蘭傳統曲調（18 世紀） |

**程式**：`packages/midi-core/src/course*.ts`（課程、音符寫法、完成的規則與進度，測試檢查小節長度、調、音域與兩手不重疊）與 `web/src/course/`。一課的 MIDI 檔雜湊就是練習成績的 key，所以發布後不要改音符，測試有釘住雜湊。

**已知限制**：這些編曲還沒有人用真的樂器彈過，只用單元測試與模擬的輸入檢查。

## 小練習（`/drills`）

「小練習」不用先有曲子：每個約兩分鐘，練完有分數，並告訴你接下來練什麼。頁面跟著右上角的樂器，不會出現模式提示。鋼琴從首頁下緣的橫條進去，吉他與烏克麗麗從「練習」頁（`/chords`）的卡片進去。進行中的練習寫在網址（`/drills?d=notes&l=treble`），所以上一頁會回到清單。

| 樂器 | 練習 | 等級 |
|---|---|---|
| 鋼琴 | 「認音」，20 題 | 高音譜 C4–C5；低音譜 C3–C4；兩行譜；加線；升降記號 |
| 鋼琴 | 「打拍子」，6 個兩小節的節奏譜，每個拍兩遍 | 四分音符；八分音符；休止符；切分與附點；十六分音符 |
| 吉他 | 「刷弦拍子」，6 個一小節的刷法（上下箭頭），每個刷四遍 | 每拍下刷；上下刷；空一拍；民謠刷法；十六分刷法 |
| 吉他 | 「指板找音」，20 題 | 6、5 弦的根音；開放把位；第 5 到 9 格；升降音 |
| 烏克麗麗 | 「刷法拍子」，同上 | 每拍下刷；上下刷；島嶼刷法；切音；空一拍；十六分刷法 |
| 烏克麗麗 | 「四根弦找音」，20 題 | 1、2 弦的旋律音；四根弦；升降音 |

- **認音**可以用 MIDI 琴、螢幕鍵盤或電腦鍵盤（會自動移到題目所在的八度）。按錯時說出你按的音和正確的音，按到對的才到下一題；只算第一次的答案。看錯的音三題內會再出現，下次也比較常出現。跟 `/midi` 一樣，螢幕鍵盤與電腦鍵盤是試玩：最佳成績跟 MIDI 琴分開記。
- **打拍子**有一小節預備拍和節拍器，用空白鍵、頁面上的按鈕或接上的 MIDI 琴任何一個鍵拍。判定跟鋼琴節奏模式一樣（`RhythmPractice`，±80 毫秒內算準，十六分音符更嚴）。分數是「準」÷（該拍的＋多拍的）。延遲用鋼琴節奏模式校準過的（`yt2midi.pianoLatency`），沒有就用瀏覽器回報的輸出延遲。慢速（×0.75）與快速（×1.25）各有自己的最佳成績。
- **刷法**畫出一直上下擺的手，淡色的箭頭是沒刷到弦的那幾下。拍一下會發出吉他或烏克麗麗刷弦（或切音）的聲音。
- **找音**會說是哪根弦，同一個音在別根弦上不算對。烏克麗麗照高音 G 或低音 G 的設定（`yt2midi.ukuleleStrings`）。

成績存在 `localStorage`（`yt2midi.drills`：最多 80 個最佳成績、最近 60 次成績，和還不熟的音），不同步、不送到伺服器。等級、出題與算分是不碰 DOM 的模組，在 `packages/midi-core/src/`（`drillQuiz.ts`、`noteDrill.ts`、`fretDrill.ts`、`tapDrill.ts`、`drillRecords.ts`）；頁面在 `web/src/drills/`。

**已知限制**
- 小練習不會打開麥克風，所以聽不到真的吉他或烏克麗麗：練的是時間點，不是刷的動作，也分不出下刷和上刷。
- 只用模擬的 MIDI 與按鍵事件測過，沒有用真的樂器。藍牙耳機的延遲可能讓每一下都顯得晚；這一頁沒有校準。
- 只有 4/4 拍。

## 連接 MIDI 鋼琴（`/midi`，Web MIDI）

在鋼琴的練習頁（`/midi`）可以把數位鋼琴、電子琴或 MIDI 控制器接上電腦（USB 或藍牙 MIDI）一起使用，用的是瀏覽器的 [Web MIDI API](https://developer.mozilla.org/en-US/docs/Web/API/Web_MIDI_API)。MIDI 訊息**只在你的瀏覽器裡處理**，不會傳到伺服器。

頁面分三步，一步一個畫面。瀏覽器的返回鍵（或平板的返回手勢）一次退一步（`web/src/transcribe/pianoFlow.ts`，網址都是 `/midi`）。

1. **曲庫。** 接著練的曲子，以及全部的曲子和課程排成一條（見[選歌](#選歌midichords)）；還有「開 MIDI 檔」（拖到頁面任何地方也可以）、「接琴與錄音」與「找曲子」。
2. **歌曲頁。** 選雙手或單手、速度、「學（等待）」與「考（節奏）」，每首曲子各自記住（`yt2midi.pianoSongPrefs`）；旁邊可以先播放來聽。「練習設定」打開設定。
3. **練習。** 佔滿整個畫面，瀏覽器支援時螢幕不會自己關掉。畫面上只有暫停鈕、曲名、輸入燈與目前位置。暫停時可以換手、調速度、「循環這一小節」、「從頭」、開設定或離開；按 `Esc` 結束練習，回到歌曲頁。在五線譜上左右拖就循環那幾小節，用兩指或滑鼠滾輪捲動。彈完後成績蓋在練習畫面上。

設定是一個視窗，分成聲音、畫面、練法、琴與麥克風四頁。「畫面」裡的「練習時顯示」選五線譜（預設）、瀑布或兩個都要（`yt2midi.focusWaterfall`）。同一頁的「力度回饋」可以關掉成績裡的力度（`yt2midi.dynamicsFeedback`）。

第一次按開始時問一次用什麼彈（`yt2midi.pianoInput`）：接上的 MIDI 鋼琴（按一個鍵確認；同時問琴自己會不會出聲，會的話電腦就不重複發聲，之後可用設定裡的「電腦發聲」改）、麥克風（按了按鈕才開），或螢幕鍵盤／電腦鍵盤（試玩，不計分）；不支援 Web MIDI 的瀏覽器（Safari、iPhone / iPad）會在這裡說明。之後按「輸入」燈可以換。連接鋼琴的面板與錄音在視窗關掉後仍掛著，琴的發聲和進行中的錄音不會中斷。

**我的曲子**：開過的 MIDI 檔和錄好的彈奏，會自動存在瀏覽器的 IndexedDB，列在曲庫裡，下次直接點開就能播放、跟彈，不用再選一次檔案。「音檔轉 MIDI」的轉譜結果按「存到我的曲子並練習」才會存（存的是和下載相同的 MIDI 檔），不自動存，避免每調一次參數就多一首。
- 以檔案內容當 key：同一個檔案再開一次只更新名稱和開啟時間，不會重複。曲庫裡每一組依最近練習或開啟排序，釘選的在最前面，每首可以刪除。
- 錄音另外保留原始資料，重新開啟時預覽仍套用延音踏板，也能再下載 .mid。
- 最多 200 首；存滿時新的不會存，會顯示提示。
- 只存在這個瀏覽器，**不會上傳到伺服器**，除非使用者登入，那時曲子會以私人方式同步到自己的帳號。沒登入時，清除瀏覽器資料、換瀏覽器或用無痕模式都看不到。瀏覽器不支援或打不開 IndexedDB 時不顯示清單，其他功能照常。
- 瀏覽器可能自行清掉網站資料：儲存空間不足時會清除；**Safari** 在使用 Safari 的 7 天內沒有開過本站（有點擊或打字），就會刪除本站的 IndexedDB 等資料。重要的曲子請另外保留檔案。

| 功能 | 說明 |
|---|---|
| 連接 | 按「連接鋼琴 / 電子琴」才向瀏覽器要求 MIDI 權限，不會一進頁面就跳出詢問。列出輸入與輸出裝置，支援熱插拔。選的裝置記在 `localStorage`（`yt2midi.midiInput`、`yt2midi.midiOutput`），再次插上時自動接回。只有一個輸入裝置、之前也沒選過時，自動選它 |
| 即時顯示 | 琴上按著（或被延音踏板 CC64 延住）的鍵，在鍵盤上亮成琥珀色，瀑布底部也會亮起。預設也會用內建鋼琴音色發聲，沒有喇叭的控制器也聽得到；數位鋼琴本身會發聲時可以關掉 |
| 鋼琴音色 | 內建鋼琴會跟著觸鍵變：比力度 90 輕的音更暗也更小聲，更重的更亮。設定「聲音」頁的「觸鍵音色」（預設開，`yt2midi.pianoTouchTone`）可以關掉。「殘響」（`yt2midi.pianoReverb`）可以加上小房間或大廳，預設關。兩個都用在實體琴即時發聲、播放和節奏模式的伴奏，音還在響時也能改 |
| 用滑鼠彈 | 不接琴也能彈：用滑鼠或觸控按住螢幕上的琴鍵發聲，放開停止，按著滑過去可以刮奏。和實體琴一樣會亮鍵，也算進錄音與跟彈練習（滑鼠沒有力度，固定用 90）；但鋼琴跟彈用到它的那一輪是試玩，不計分。瀏覽器不支援 Web MIDI 時也能用 |
| 用電腦鍵盤彈 | 中間一排 A S D F G H J K L ; ' 是白鍵、上一排 W E T Y U O P 是黑鍵，A 是目前八度的 C，一共 1.5 個八度（預設 C4–F5）。對應的字母直接標在螢幕的琴鍵上；Z / X 或鍵盤下方的按鈕降 / 升八度。依實體按鍵位置判斷，注音輸入法開著也能彈；在輸入框打字或按著 Ctrl / ⌘ / Alt 時不會觸發。可以在鍵盤下方關掉（記在 `localStorage` 的 `yt2midi.computerKeys`）。只有觸控的裝置不顯示標示 |
| 用麥克風彈 | 沒有 MIDI 琴時，按「開啟麥克風」，哼唱、口哨，或吹奏直笛、長笛、單音弦樂。音高要穩定約 70 ms 才當成按鍵，然後走和實體琴同一條路：亮鍵、內建鋼琴、錄音、跟彈。一次只認一個音（音域約 C2–C7），和弦要一個一個彈；同一個音要再彈一次，中間要安靜約 70 ms。已經按住的音要偏離約 70 音分才會跳到隔壁鍵，顫音不會被算成錯音。預設用鋼琴音色發聲，請戴耳機，否則麥克風會聽到鋼琴再算成你彈的；可以關掉（記在 `localStorage` 的 `yt2midi.micMonitor`）。Safari、iPhone／iPad 也能用。需要允許麥克風，而且要在 HTTPS 或 localhost |
| 播放到琴 | 選了輸出裝置後，預覽播放可以用接上的琴、內建音色或兩個一起，音符照播放器的時間軸送出。暫停、拖動進度、停止、播完、換裝置或拔掉、離開頁面時，都會對每個還按著的音送 note off，再送放開踏板（CC64 = 0）和 all notes off（CC123） |
| 跟彈練習 | `/midi` 的「學（等待）」：播放會停在下一組音，等你在琴上彈對才繼續；和弦要整組都按過才算。彈錯的鍵標紅，放開才消失。可以練雙手、右手或左手：MIDI 檔的分軌看得出左右手時照分軌（軌名寫明，或兩軌鋼琴的平均音高差一個八度以上），看不出來才依兩手的音域猜；五線譜、瀑布的顏色、建議指法與下載的 MIDI 都是同一套分法。捲動的五線譜上，要彈的音會有閃動的圈並標出音名，彈過的音變綠，彈錯會畫出紅色的錯音，按住的長音有延音帶。節奏模式不停下來，判斷每一組準、早或晚。練完顯示正確率、一次就彈對的組數、彈對與彈錯的音數和用時。`/midi` 的譜下有一行提示要按哪些鍵，鍵盤縮成一條 |
| 力度回饋 | 用接上的琴練完一輪（等待或節奏模式），成績裡有「力度」：整體多大聲、每隻手平不平均、哪隻手比較大聲，以及最多四處特別的小節，點一下就循環那裡。「看對照」也會畫出每個音的力度。MIDI 檔真的有強弱時，整體和小節會跟檔案比；檔案的力度是平的，或是「我的曲子」裡的轉譜結果（力度是估的），就只說你自己彈得怎樣。只供參考：不影響分數、判定與段落熟練度，不儲存也不傳送。練完才算一次，按鍵時不多做事。限制見下方 |
| 練習紀錄 | 同意隱私權政策後，每次用等待模式練完的分數會存到伺服器（不需要登入），練完的結果下方列出這首曲子的最佳成績、正確率趨勢與最近幾次；節奏模式的成績與段落熟練度存在這個瀏覽器，登入時私人同步到帳號。鋼琴用螢幕鍵盤或電腦鍵盤彈的是試玩：結果只顯示，分數、節奏成績與段落熟練度都不存。一台電腦可以有多個練習人，暱稱選填；「練習紀錄」頁（`/practice`）看所有曲子（吉他或烏克麗麗模式改看那把琴自己的紀錄，見 [TAB 練習](#tab-練習tab)）。最後一次練習後保留 365 天，可在隱私權政策頁刪除。登入後，這個瀏覽器的練習人會歸到帳號（`POST /api/account/claim`），保留到刪除帳號為止 |
| 錄音 | 「錄下我的彈奏」會錄下音符、力度與延音踏板。錄完在預覽裡播放、看瀑布與樂譜，「下載 .mid」下載檔案：和轉譜下載一樣分左右手兩軌，兩軌都寫 CC64，速度用 `tempo.ts` 偵測（不可信時用 120；速度只決定檔案的拍子格線，音符時間不變） |

程式：`packages/midi-core/src/` 裡的 `midiDevice.ts`（訊息解析、按鍵與踏板狀態、裝置管理）、`pitchInput.ts`（麥克風單音：YIN 估頻與 note on / off）、`midiOut.ts`（輸出排程與全部放開）、`practice.ts`、`recording.ts`、`pianoTone.ts`（力度曲線、濾波器、殘響的脈衝響應）、`takeCompare.ts`（你彈的跟原曲對在一起）、`dynamics.ts`（力度回饋）、`songLibrary.ts`（我的曲子）；`web/src/transcribe/` 裡的 `midiAccess.ts`（Web MIDI 存取）、`songStore.ts`（IndexedDB 儲存）、`player.ts`（發聲與播放）、`pianoSound.ts`（音色設定）、`pianoRoom.ts`（共用的殘響）、`screenPiano.ts`（螢幕鍵盤）、`computerKeys.ts`（電腦鍵盤彈奏）、`micPitch.ts`（麥克風）、`MicPitchPanel.tsx`、`MidiDevicePanel.tsx`、`PracticePanel.tsx`、`MidiRecorder.tsx`、`PianoLibrary.tsx`、`PianoSongPage.tsx`、`PianoSettings.tsx`、`PianoPause.tsx`、`StaffLoopOverlay.tsx`（`/midi` 的各個畫面）、`MySongs.tsx`（`/tab` 的曲子清單）。純邏輯都有單元測試，用假的 `MIDIAccess` 和合成正弦波。
`pnpm dev` 時打開 `/midi?midimock` 可以用假的裝置：在 console 用 `window.midiMock.send([0x90, 60, 100])` 送 note on（`[0xb0, 64, 127]` 踩踏板），`window.midiMock.sent` 記錄送到輸出的訊息，`unplug()` / `plug()` 模擬拔插。`/midi?micmock` 則用 `window.micMock.tone(440)` 餵一個音高（不開麥克風），走和麥克風相同的穩定判斷。正式 build 不包含這兩個。

**限制**
- **連接實體琴支援 Chrome 與 Firefox（電腦版）。Safari 與所有 iPhone／iPad 上的瀏覽器不支援 Web MIDI，無法連接實體琴。** 這些瀏覽器會顯示說明，仍可用麥克風、滑鼠或螢幕上的鍵盤錄音與練習，網站其他功能照常可用。Edge 等 Chromium 系瀏覽器也有 Web MIDI，但沒有測試過。
- 麥克風一次只認一個音。鋼琴和弦、吉他掃弦不可靠，泛音會被當成另一個音。沒有用真的麥克風做自動化測試；音高判斷用合成波形，接上琴鍵與跟彈的路徑在開發模式用 `?micmock`。
- 需要在 **HTTPS（或 localhost）** 下使用；瀏覽器只在安全環境開放 Web MIDI。
- 第一次使用時，瀏覽器會詢問是否允許存取 MIDI 裝置。**Firefox**（108 以後）會請你替這個網站安裝一個**網站權限附加元件（site permission add-on）**，裝了才會開放 Web MIDI；依 MDN 的說明，有接上 MIDI 裝置時才會跳出這個詢問，所以請先接好琴再按「連接」。如果按了拒絕，請到瀏覽器的網站設定允許 MIDI，再重新整理。
- 內建鋼琴每個音只有一層取樣。觸鍵的音色差別是用濾波器做的：重彈是同一個錄音變亮，不是另外錄的重彈聲；最高音區幾乎沒有差別。殘響不影響接上的琴自己的聲音、節拍器，也不影響吉他與烏克麗麗的音色。聲音是用算出來的波形量測確認的，沒有人用耳朵聽過。
- 內建播放器不會播放匯入檔案的延音踏板；錄音的預覽改成把踏板延住的部分算進音長（下載的檔案保留 CC64）。
- 踏板只錄踩下／放開兩種狀態（中間的半踏板值不保留）。輸出只用 MIDI 第 1 聲道。
- 輸出的時間靠計時器；分頁在背景時瀏覽器會放慢計時器，送到琴的播放可能斷斷續續。
- 只有分軌明顯就是兩隻手時，才照 MIDI 檔的分軌分左右手（規則在 `trackHands.ts`）。只有一軌、三軌以上又沒寫明、錄音與轉譜都是依兩手的音域猜，兩手交錯的地方可能猜錯；以前下載的轉譜檔，分軌就是當時猜的結果。
- 力度回饋：
  - **門檻（`dynamics.ts` 的常數）是推理加合成資料定的，沒有在真的琴上量過。** 每台琴把觸鍵換成力度的方式不同，「比原曲大聲」也跟琴有關，所以容許範圍放得寬（127 裡的 14）。
  - 要用會送力度的琴。那一輪只要有螢幕鍵盤、電腦鍵盤或麥克風的音就不顯示；每一下力度都一樣時，會說這台琴沒有回報觸鍵。
  - 至少要 12 個彈對的音；平均度與兩手比較要每隻手 8 個音；要 4 個小節各有 3 個音才說哪一小節。不夠的部分就不顯示。錯音不算。
  - 平均度是跟前後的音比，漸強不算不平均；刻意彈的重音會算，除非檔案裡也有那個重音。
  - 只讀檔案裡音符的力度，不看音量與表情訊息（CC7、CC11）。轉譜結果下載後再用 .mid 打開，跟一般檔案分不出來，估的力度可能會被拿來比。
- 沒有用實體琴測試：自動化驗證用的是假的裝置（單元測試，以及用無頭 Chrome 跑 `?midimock`，這段腳本不在 repo 裡）。

## 管理後台（`/admin`）

管理介面在 `https://<網站>/admin`，用**帳號密碼 + TOTP 兩步驟驗證**登入（規格見 `docs/admin-design.md`）。
所有 `/api/admin/*`（除了初始化與登入）都需要登入後的 session cookie；沒有 session 一律回 401。

### 建立第一個管理者（網頁初始化）

1. 在 `infra/.env` 設定 `ADMIN_TOKEN`（隨機長字串），啟動服務。
   產生方式：`node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"`
2. 打開 `/admin`。資料庫裡還沒有任何管理者時，會出現「初始化管理者」表單：輸入初始化金鑰（= `ADMIN_TOKEN`）、帳號、密碼（至少 12 字）。
3. 用 Google Authenticator 等 App 掃 QR code，輸入一次 6 位數驗證碼，就會登入後台。

- 建立第一個管理者之後，初始化 API 永久停用（回 409）；其他管理者在後台「管理員」分頁新增。
- **`ADMIN_TOKEN` 只是初始化金鑰**，不能用來呼叫管理 API（`Authorization: Bearer` 會被忽略）。沒設定時初始化停用。
- 登入時可勾選「記住這台裝置 90 天」，之後在這台裝置只需要帳號密碼。改密碼、重設 TOTP、停用帳號或在「我的帳號」撤銷時失效。
- 連續 5 次密碼或驗證碼錯誤會鎖定帳號 15 分鐘（之後每多 5 次加倍，上限 24 小時）；每個 IP 15 分鐘最多 10 次登入嘗試。
- Session：閒置 2 小時或登入 12 小時後過期，存在資料庫，重啟服務不會登出。

### 救援用 CLI

忘記密碼、遺失 TOTP 裝置、所有管理者都被鎖定時使用（讀 `DATABASE_URL`；所有操作都寫進稽核紀錄，actor 為 `cli`）：

```bash
# VM 上：sudo docker exec -it yt2-midi-app-1 node server/dist/cli.js <command>
node server/dist/cli.js list-admins
node server/dist/cli.js create-admin <username>    # 有 TTY 時輸入密碼（不回顯）；沒有 TTY 時產生 24 字隨機密碼並印出一次
node server/dist/cli.js reset-password <username>  # 同上，並撤銷所有 session 與信任裝置
node server/dist/cli.js reset-totp <username>      # 下次登入重新設定 TOTP，並撤銷所有 session 與信任裝置
node server/dist/cli.js unlock <username>          # 清除失敗次數與鎖定
```

### 稽核紀錄與線上設定

- **稽核紀錄**（`admin_audit`）：每個修改操作、每次登入 / 登出都記一筆（誰、做了什麼、對象、前後值、結果）。
  已登入管理者的操作會記錄 IP；**未登入者的失敗登入只記嘗試的帳號名稱，不記 IP**。絕不記錄密碼、驗證碼、secret 或 token。
  保存 `AUDIT_RETENTION_DAYS` 天（預設 730）。
- **線上設定**（`settings`）：網站名稱、營運者、聯絡信箱、條款日期、同意版本、每日 YouTube 搜尋上限、快取時間、限流、搜尋查詢範本（`searchTemplates`，見[和弦譜搜尋](#和弦譜搜尋吉他與烏克麗麗)）等可以在後台修改，
  資料庫的值優先於 env。標示「重啟後生效」的設定（快取時間、保存天數、每 IP 限流）要重啟才會套用。
  `YOUTUBE_API_KEY`、資料庫密碼、`ADMIN_TOKEN` 不能從介面看或改。

### 管理相關環境變數

| 變數 | 說明 |
|---|---|
| `ADMIN_TOKEN` | 第一個管理者的初始化金鑰；留空 = 初始化停用 |
| `TRUST_PROXY` | 前面有反向代理時必須設定（見「防刷」）。設定後 CSRF 檢查會用 `X-Forwarded-Host` 比對 `Origin` |
| `COOKIE_SECURE` | 管理 cookie 是否加 `Secure`，預設 `true`。瀏覽器允許 `http://localhost` 用 Secure cookie，一般不用關；只有用非 localhost 的 http 測試時設 `false` |
| `ADMIN_ALLOWED_ORIGINS` | 額外允許的 `Origin`（逗號分隔），例如開發時 Vite 的 `http://localhost:5173` |
| `AUDIT_RETENTION_DAYS` | 稽核紀錄保存天數，預設 730 |

修改類請求（POST / PUT / PATCH / DELETE）必須帶與網站相同的 `Origin`，有 body 時 `Content-Type` 必須是 `application/json`，
否則回 403 `BAD_ORIGIN` / 415 `UNSUPPORTED_MEDIA_TYPE`。

## 資料庫 schema 變更（migration）

所有 schema 變更都放在 `server/migrations/`，一個變更一個檔案，app 啟動時自動依序套用（`server/src/migrate.ts`）。

| 規則 | 說明 |
|---|---|
| 檔名 | `NNN_說明.sql`，NNN 至少 3 位數，例如 `002_add_video_tags.sql`。檔名不符規則或版本重複，app 拒絕啟動 |
| 套用 | 每個檔案在自己的 transaction 裡執行，失敗就整個回滾；多個 instance 同時啟動也只會套用一次 |
| 紀錄 | 資料表 `schema_migrations`：版本、檔名、內容 SHA-256、套用時間、花費時間、由誰套用（`app@主機` / `cli@主機`） |
| 不可修改 | 已套用的檔案被改過（雜湊值不同）→ app 拒絕啟動。要改 schema 一律新增下一個編號的檔案 |
| 限制 | 不能用無法在 transaction 裡執行的語法（例如 `CREATE INDEX CONCURRENTLY`） |

`001_baseline.sql` 是導入 migration 前的完整 schema（全部 `IF NOT EXISTS`），既有的資料庫套用它不會有任何改變，只會被記錄成已套用。

查看狀態（不修改資料庫；有被修改的檔案時 exit code 為 2）：

```bash
node server/dist/cli.js migrations
# 正式環境
docker compose exec app node server/dist/cli.js migrations
```

### DDL 日誌

Postgres 設定 `log_statement=ddl`：所有 `CREATE` / `ALTER` / `DROP`，包含有人直接用 psql 執行的，都會寫進資料目錄的 `log/postgresql-YYYY-MM.log`。
日誌跟著資料 volume 保存，container 重建也不會消失。每一行會標示時間、使用者、資料庫、`app=`（`yt2-midi-app` / `yt2-midi-cli` / `psql`）與連線來源。

```bash
docker compose exec db sh -c 'cat "$PGDATA"/log/*.log'
```

## 搜尋與排序

- **每頁 50 部**：每次搜尋，不論是第一頁還是每次「載入更多」（帶 `pageToken`），後端最多回傳 50 部影片。數字由 `server/src/youtube.ts` 的 `PAGE_SIZE` 決定。`search.list` 不論取幾筆都是 100 units，`videos.list` 每 50 個 ID 1 unit，所以直接取 API 上限 50，同樣的配額拿到最多影片。
- **預設排序（推薦）**：依序比較以下條件，作者隱藏讚數的影片排在同組最後：
  1. 授權資訊明確（見「授權標記」）
  2. 有 MIDI 連結
  3. 讚數
  4. 觀看數
- 「載入更多」之後，前端會把整份清單重新排序。另外也可以切換成依讚數、觀看數或上傳時間排序。

## 搜尋快取（PostgreSQL）

搜尋結果分兩層快取，**不需要另外架快取伺服器**：

| 層 | 位置 | 預設保存 | 設定 |
|---|---|---|---|
| L1 | 程式記憶體（最多 500 筆，滿了先淘汰最久沒用到的） | 5 分鐘 | `MEMORY_CACHE_TTL_MINUTES` |
| L2 | PostgreSQL `search_cache` 資料表 | 24 小時內算新鮮，最多保留 30 天 | `CACHE_TTL_MINUTES`（上限 30 天，依 YouTube 政策） |

快取 key 以**實際送給 YouTube 的查詢**為準：關鍵字沒有「midi」或「synthesia」時後端會自動補上 ` midi`，所以「卡農」和「卡農 midi」共用同一筆快取，只花一次配額。

查詢順序：
1. 先查 L1；沒有就查 L2，L2 新鮮資料命中時會順便回填 L1。
2. L2 只有過了新鮮期限、但未滿 30 天的資料時，直接回傳舊資料（**stale-while-revalidate**），並在背景更新。
   背景更新會算進全站每日 YouTube 預算，但不算這位使用者的每 IP 新搜尋次數；預算用完時就繼續提供舊資料。更新成功後寫回 L1、L2 與 `videos` 表。每次背景更新都會記一筆 `search` 事件（`cached = false`、不帶訪客），重啟後配額計數才會一致；背景更新失敗後，同一個關鍵字 5 分鐘內不再重試。
3. 快取都沒有時，第一頁會先做**站內搜尋**（見下一節）；結果足夠就直接回傳，不打 YouTube。
4. 都沒有可用的資料才打 YouTube。結果會同時寫進 L1 和 L2。

其他行為：
- **合併同時進來的相同查詢**：同一時間有多個相同的查詢，只會打一次 YouTube。
- **資料庫掛掉時直接查 YouTube**：讀 L2 的逾時是 1.5 秒，超過就放棄 L2，搜尋不受影響。
- **自動清理**：每小時刪除超過 30 天的快取（以及舊版 key 的快取）。
- **命中計數**：L1 命中先累積在記憶體，每分鐘一次加進 `search_cache.hit_count`，管理後台的命中數會包含 L1。
- **大小**：一筆約 35–40 KB 的 JSON（每頁 50 部），Postgres 會自動壓縮。預設配額下，一天最多約 100 筆新快取，資料表只有幾 MB。

搜尋 API 回傳的 `cacheSource` 欄位說明這次結果的來源：

| 值 | 意義 | 是否花配額 |
|---|---|---|
| `memory` | L1 命中 | 否 |
| `database` | L2 命中 | 否 |
| `stale` | 過了新鮮期限、未滿 30 天的舊資料，背景更新中 | 否（背景更新花的是全站配額） |
| `shared` | 搭上同時進行的相同查詢 | 否 |
| `catalog` | 站內搜尋：本站 `videos` 表裡 30 天內更新過的影片 | 否 |
| `null` | 這次真的打了 YouTube | 是 |

快取狀態與今日配額用量在管理後台的「快取」分頁查看，也可以在那裡清除某個關鍵字（含所有分頁）或全部快取
（`GET / DELETE /api/admin/cache?q=`）。

### 站內搜尋（省配額）

每次打 YouTube 的結果都會存進 `videos` 表。搜尋快取沒有某個關鍵字時（L1、L2、過期舊資料、同時進行的查詢都沒有），第一頁會先在 `videos` 表找標題含關鍵字的影片，夠多就直接回傳（`cacheSource: "catalog"`），不花 YouTube 配額。

- **門檻**：套用封鎖清單後，至少要有 8 部「相關且附 MIDI 連結」的影片（`CATALOG_MIN_MIDI`，`server/src/catalog.ts`）。搜尋結果預設開在「有 MIDI 連結」篩選，8 部大約是一個畫面；少於這個數量時使用者很可能還得按「載入更多」，不如直接問 YouTube 拿 50 部。
- **相關度**：與 YouTube 結果用同一套 `relevance.ts`，但 `videos` 表沒有存影片說明，所以**只比對標題**，而且門檻較嚴：至少 3/4 的關鍵詞要出現在標題裡（`CATALOG_RELEVANCE`，一般搜尋是 1/2）。只回傳相關的影片，最多一頁（50 部），依推薦順序。查詢裡沒有可比對的字（例如只搜「piano」）時不做站內搜尋。
- **YouTube API 政策**：只使用 30 天內從 YouTube 更新過的影片（`videos.updated_at`），精選影片也一樣。站內搜尋的結果**不會**寫回 `videos` 或 `search_cache`，30 天的期限不會因為被站內搜尋用到而重設。
- **載入更多**：站內結果的 `nextPageToken` 是 `catalog:youtube`，按「到 YouTube 搜尋更多影片」會改問 YouTube 第一頁（走一般快取與配額規則），前端以影片 ID 去重後接在後面。
- **一致性**：封鎖清單、使用紀錄（`cached = true`，不算進 YouTube 配額）與快取命中一樣處理；不扣使用者的新搜尋次數。
- **資料庫不可用時**：站內搜尋丟錯或超過 1.5 秒都當作沒有結果，照常打 YouTube，搜尋不會失敗。
- **索引**：migration `002_videos_title_search.sql` 會嘗試啟用 `pg_trgm` 並在 `lower(title)` 建 GIN 索引，讓 3 個字以上的關鍵詞不用掃表。沒有權限建立 extension 時只會留下 NOTICE，migration 照樣成功、站內搜尋改用掃表。少於 3 個字的關鍵詞（例如中文 bigram「卡農」）本來就用不到 trigram 索引；`videos` 只保留 30 天，掃表成本不高。
- **已知限制**：
  - 只比對標題，標題沒寫歌名、只寫在說明裡的影片不會被站內搜尋找到；繁簡不同（告白氣球 vs 告白气球）也對不上。這些情況結果不夠門檻，就會改問 YouTube。
  - 只有一個關鍵詞的查詢（例如「告白」、「hello」）會把標題含這個詞的其他歌曲也算成相關（搜「告白」可能拿到「告白氣球」）。為了讓「卡農」、「canon」這類常見短查詢也能省配額，刻意不排除；使用者可以按「到 YouTube 搜尋更多影片」。
  - 站內結果不會在背景向 YouTube 更新，影片要等到 30 天沒被任何 YouTube 搜尋更新、從目錄過期後，該查詢才會回到 YouTube。

## Dashboard（「找曲子」的推薦影片）

還沒搜尋時，「找曲子」（`/find`）顯示：

| 區塊 | 來源 |
|---|---|
| 精選 | 管理者用 `/api/admin/featured` 加入的影片 |
| 近 7 天熱門 | 依「點開次數 + 2 × 點下載連結次數」排序 |
| 大家剛剛在看 | 最近被點開的影片 |
| 大家搜過的 MIDI | 曾出現在搜尋結果、附 MIDI 連結的影片，依讚數排序 |

- Dashboard **不會公開任何人搜尋的關鍵字**，只顯示影片。
- 結果在後端快取 60 秒。
- 資料庫沒設定或掛掉時，回傳空清單，前端只顯示搜尋說明。

### 管理精選

在管理後台的「精選影片」分頁新增（YouTube 網址或 11 碼影片 ID、備註、排序；數字小的排前面）或移除。

如果影片不在資料庫裡，加入時後端會向 YouTube 抓一次資料，花 1 unit。

### YouTube 資料保存規則

依照 YouTube API Services 開發者政策，從 API 取得的資料不能保存超過 30 天而不更新。後端每 6 小時會自動處理：
- 刪除 30 天未更新的影片（精選除外）。
- 精選影片超過 7 天沒更新，就重新向 YouTube 抓取。
- 已經被刪除或轉成私人的影片，會從精選中移除。

## 防刷與配額保護

| 限制 | 預設值 | 設定 |
|---|---|---|
| 每個 IP 的 `/api` 請求數 | 120 次 / 分鐘 | `RATE_LIMIT_API_PER_MIN` |
| 每個 IP 開始登入、登入導回的次數（選用登入） | 各 20 次 / 15 分鐘 | `RATE_LIMIT_AUTH_PER_15MIN` |
| 每個 IP 的搜尋次數（含快取命中） | 20 次 / 分鐘 | `RATE_LIMIT_SEARCH_PER_MIN` |
| 每個 IP **真的打到 YouTube** 的新搜尋 | 10 次 / 小時、30 次 / 天 | `RATE_LIMIT_YOUTUBE_PER_HOUR` / `_PER_DAY` |
| 每個 IP 的檢舉次數 | 5 次 / 小時 | `RATE_LIMIT_REPORT_PER_HOUR` |
| 每個 IP 的連結安全檢查 | 30 次 / 分鐘 | `RATE_LIMIT_LINK_CHECK_PER_MIN` |
| 每個 IP 真的連線去展開短網址（快取命中不算） | 15 次 / 分鐘 | `RATE_LIMIT_LINK_EXPAND_PER_MIN` |
| **全站**每天打 YouTube 的搜尋次數（太平洋時間切日） | 90 次 | `DAILY_YOUTUBE_SEARCH_BUDGET` |

細節：
- **只有真的打 YouTube 才扣額度**：快取命中、搭便車的請求都不扣。
- **失敗的呼叫只有送到 YouTube 才算**：YouTube 回了 API 錯誤（`QUOTA_EXCEEDED`、`API_KEY_INVALID`、`YOUTUBE_<reason>`）照算，因為 YouTube 仍可能扣配額；`YOUTUBE_UNREACHABLE`（連線失敗、逾時）和 `INTERNAL` 會退回。記憶體計數與啟動時從資料庫讀回採用同一條規則（`server/src/limits.ts` 的 `countsAgainstQuota` / `QUOTA_COUNTED_SQL`）。
- **全站額度用完時**：已經有人搜過的歌曲仍然可以搜，新歌會回 `DAILY_BUDGET_EXHAUSTED`（503），並說明多久後恢復。
- **YouTube 回報配額用完時**：到太平洋時間午夜前都不會再嘗試。
- **重啟後不歸零**：啟動時會從資料庫讀回今天已用的次數。
- **超過限制時**：回 429（或 503），帶 `Retry-After` header 和中文訊息，前端會顯示等待時間。

> ⚠️ **目前只能跑單一 instance**：頻率限制、每日額度的計數，以及搜尋的 L1 快取、in-flight 合併都存在**單一程式的記憶體**裡。開多個 instance 時，每個 instance 各算各的，頻率限制和每日額度實際上會變成設定值 × instance 數。
> 要水平擴充得先把這些計數搬到 PostgreSQL 或 Redis 等共用儲存。
> 全站每日額度啟動時會從資料庫讀回，所以重啟不會歸零。
>
> ⚠️ **反向代理一定要設定 `TRUST_PROXY`**。網站前面有 Nginx、Caddy、Cloudflare 時，沒設定的話所有人都會被當成同一個 IP，一起被限流。
> 可以設成 `true`（信任所有代理）、數字（信任幾層），或 IP/CIDR 清單。直接對外服務時請留空，否則使用者可以偽造 `X-Forwarded-For`。
>
> 公開上線時，建議再加一層 Cloudflare（WAF、Bot Fight Mode，或在異常時啟用 Turnstile 驗證）。這需要你的 Cloudflare 帳號，所以沒有寫在程式裡。

## Content-Security-Policy（`server/src/csp.ts`）

後端在每個前端檔案的回應加上 Content-Security-Policy：頁面只能執行自己的 script 與 YouTube 播放器 API，只能從清單上的網站載入內容、對它們連線。

- **前端要用新的外部網站**時，要加進 `csp.ts`。Vite 開發伺服器送同一份清單，漏加的話開發時和 e2e 就會失敗。只有 script 較寬，因為 Vite 會插入行內 script。
- **行內 script**（`web/index.html`）用 hash 放行，後端啟動時從 build 好的檔案算出來。不要在 `script-src` 加 `unsafe-inline`。
- **前面的反向代理**不能蓋掉這個標頭。別的網站不能把本站放進 iframe（`frame-ancestors 'none'`）。
- **限制**：行內樣式是允許的。擋不住瀏覽器擴充功能，也擋不住被植入惡意程式、又打包進本站的相依套件。

## 連結安全檢查（`server/src/linkSafety.ts`）

影片說明裡的連結不會直接連出去。使用者點連結時，前端先開「即將離開本站」確認視窗，呼叫 `GET /api/link-check?u=<網址>`，顯示真正的目的地與警告，使用者按「前往」才離開。`link_click` 使用紀錄改在按「前往」時記錄。

**1. 靜態規則**（套用在最終網址上）

| 代碼 | 等級 | 情況 |
|---|---|---|
| `executable` | ⛔ danger | 指向執行檔（`.exe`、`.msi`、`.apk`、`.bat`、`.scr`、`.dmg` …），包括 `song.mid.exe` 這種雙副檔名 |
| `userinfo` | ⛔ danger | 網址夾帶帳密格式，例如 `https://youtube.com@evil.example/` |
| `private-address` | ⛔ danger | 指向內網、本機、保留位址（含 `169.254.169.254`）或 `localhost` / `.local` / `.internal` |
| `ip-host` | ⚠️ warn | 直接使用公開 IP |
| `punycode` | ⚠️ warn | 網域含 `xn--`（可能用相似字元冒充其他網站） |
| `port` | ⚠️ warn | 非 80 / 443 的連接埠 |
| `http` | ℹ️ info | 未加密連線 |
| `known-host` / `trusted` | ℹ️ info | 常見分享站 / 自由授權網站 |

**2. 展開短網址**：只展開 `SHORTENER_HOSTS` 裡的純轉址服務（bit.ly、tinyurl、t.co、goo.gl …）。按「前往」時，前往的是**檢查過的最終網址**，不是原本的短網址（避免檢查後被改掉目的地）。

SSRF 防護：
- 伺服器**只會連線到短網址服務**。轉址目的地不是短網址服務時，只讀取 `Location` 網址，不會連過去。
- 每一跳都自己做 DNS 解析，**任何一個**解析結果是內網 / 本機 / 保留 / metadata 位址就拒絕（含 IPv4-mapped、NAT64、6to4 內嵌的 IPv4）。
- 連線固定使用剛檢查過的 IP（自訂 `lookup`），避免 DNS rebinding。
- 只允許 80 / 443、最多 5 跳、每跳 3 秒逾時、不帶 cookie、不讀取網頁內容。
- 使用者點擊時才展開；結果在記憶體快取 10 分鐘；有每 IP 頻率限制；同一個網址同時被多人檢查時只連線一次。

**3. 封鎖清單**：原始網址、每一跳、最終網址只要有一個在封鎖清單（`url` 或 `host`），就回 `verdict: "blocked"`，前端不提供「前往」。

`verdict`：`blocked` > `danger`（按鈕變成紅色「仍要前往」）> `warn` > `ok`。檢查失敗（例如超過頻率限制）時，前端顯示「無法完成安全檢查」，讓使用者自行決定。

> ⚠️ 這只是基本檢查，**沒有**查惡意網址資料庫（Google Safe Browsing / Web Risk 等，見後續規劃），也無法辨識放在正常網站（例如 Google Drive）上的惡意檔案。

要新增短網址服務，把網域加到 `SHORTENER_HOSTS`；smart link 類（`lnk.to`、`smarturl.it`）本身是落地頁，不要加入。

測試：`pnpm --filter ./server test`（含 SSRF 防護、轉址、逾時、靜態規則）。

## 檢舉與下架

- **使用者檢舉**：每部影片和每個連結旁邊都有「檢舉」按鈕，原因分成四類：侵權、失效、不當內容、其他，可以選填聯絡方式。
- **檢舉不會自動封鎖**：一律由人工審核，避免有人濫用檢舉來下架別人的內容。
- **封鎖清單**：可以依 `video`（影片）、`channel`（頻道）、`url`（單一連結）、`host`（整個網域）封鎖。
  - **在回應時過濾**：搜尋結果（包括快取裡的舊結果）、Dashboard、精選都會**立即**生效；瀏覽器端的 Dashboard 快取最多再延遲 1 分鐘。
  - **只封鎖連結時**：保留影片，移除那個連結，並重新計算 MIDI 和下載標記。
  - **多台 instance 同步**：每 60 秒從資料庫同步一次。

在管理後台處理：
- 「檢舉」分頁：依狀態（open / blocked / dismissed / all）列出檢舉，封鎖或駁回。
  封鎖預設：檢舉有指定連結就封鎖該連結，否則封鎖整部影片；也可以指定封鎖範圍（例如整個頻道）。
- 「封鎖清單」分頁：不經過檢舉直接封鎖（例如收到 Email 下架通知，value 可以填網址），或解除封鎖。

收到新檢舉時，後端會寫一筆 warn 等級的日誌 `[moderation] 收到新的檢舉`，可以用來接告警。

## 授權標記

所有標記都是**自動偵測的聲明**。介面上只會說「作者標示」，**不會說「合法」或「已授權」**。

| 標記 | 條件 |
|---|---|
| 作者標示：公有領域 | 說明提到 public domain、公有領域 |
| 作者標示：CC 授權 | 說明提到 Creative Commons、CC BY、CC0 |
| 作者標示：可自由使用 | 說明提到 free to use、royalty free、可自由使用 |
| YouTube 標示 CC BY | 影片在 YouTube 設定為 CC 授權。這是**影片本身**的授權，不一定涵蓋說明裡的 MIDI 檔 |
| 自由授權網站連結 | 說明中的 **MIDI 連結**指向 `TRUSTED_HOSTS` 的網站（只連到 IMSLP 樂譜不算） |

偵測規則刻意保持狹窄：「free download」「free MIDI」只代表免費下載，不算授權。

`TRUSTED_HOSTS` 只收錄**已查證網站本身授權聲明**的來源，查證日期 2026-12-04：

| 網站 | 是否收錄 | 原因 |
|---|---|---|
| **Mutopia Project** | ✅ 收錄 | 官網 legal 頁聲明所有作品採 CC BY / CC BY-SA 或公有領域，實際授權依各作品頁面 |
| **IMSLP** | ✅ 收錄 | 聲明收錄公有領域與自由授權（CC BY / BY-SA / CC0）作品，依加拿大著作權法判斷 |
| BitMidi | ❌ 不收錄 | 網站沒有授權聲明，檔案來源不明 |
| MuseScore | ❌ 不收錄 | 無法查證：網站拒絕存取 |
| piano-midi.de | ❌ 不收錄 | 無法查證 |

「自由授權網站」和連結種類分開判斷：這些網站不一定提供 MIDI 檔，所以連到它們的連結不會自動被當成「MIDI 連結」。

請注意：**曲子是公版，不代表 MIDI 檔是公版**。編曲或輸入 MIDI 的人可能對那個檔案擁有著作權。

## 法律頁面（草稿）

| 頁面 | 內容 |
|---|---|
| `/about` | 關於本站與免責聲明 |
| `/terms` | 服務條款：同意 YouTube 服務條款、第三方連結免責、音檔轉 MIDI 的使用者責任、檢舉下架程序 |
| `/privacy` | 隱私權政策：依 YouTube API 開發者政策 III.A.2 的要求項目撰寫，並提供自行刪除匿名紀錄的按鈕。也說明選用登入：帳號存什麼、私人同步、保存期限、匯出與刪除帳號 |

其他相關功能：
- **第一次搜尋**：會跳出同意視窗，要求同意本站條款、YouTube 服務條款，以及本站和 Google 的隱私權政策。同意前：
  - 不載入推薦影片、縮圖和播放器。
  - 不能搜尋。
  - 不在使用者裝置上產生匿名 ID，也不記錄任何使用紀錄。
  - 法律頁面可以正常閱讀。
  - `/transcribe?yt=<影片 ID>`（吉他、烏克麗麗模式貼上的 YouTube 網址，或任何模式打開別人分享的連結）在頁面上先顯示同一份條款的同意步驟，同意前不嵌入任何 YouTube 的東西。在那裡同意也算搜尋的同意，反之亦然。
- **頁尾**：一直顯示免責聲明和各政策連結。
- **條款有重大修改時**：遞增 `CONSENT_VERSION`，所有人會被要求重新同意。

### 登入與隱私

登入是選用的，要設定 `PUBLIC_ORIGIN` 與登入方式才會開啟（`docs/account-sync-design.md`）。隱私權政策與服務條款已經寫進去，用「如果你登入」的說法：
- **身分**：OpenID Connect，只要求 `openid` 權限。本站只拿到登入服務的帳號識別碼，不會收到 Email、姓名或大頭貼。帳號與 session 都不存 IP 或 User-Agent。
- **私人空間**：和弦譜、和弦練習紀錄、節奏模式的成績、吉他與烏克麗麗等待模式的成績、段落熟練度、「我的曲子」（MIDI 與音符資料，不存聲音）、TAB 檔與瀏覽紀錄會同步到帳號，只有本人讀得到。處理權利人通知時，管理者只能用完整的帳號代號查一個帳號，看到和弦譜、曲子、TAB 檔的標題、大小與時間，看不到內容。沒有分享、沒有公開網址、不跨帳號去重。沒登入時一切照舊只在裝置上。
- **鋼琴跟彈**：登入後，這個瀏覽器的匿名練習人會歸到帳號。登入時練習人屬於帳號（20 個上限以帳號計）；沒登入時只看得到這個瀏覽器的匿名練習人。
- **保存期限**：v1 帳號資料不會自動刪除（沒有 Email 可以事先通知）；365 天的跟彈練習清除只套用在匿名練習人。資料庫每天備份到 VM 以外，保留 7 天。
- **使用者自主**：匯出，以及刪除帳號（`POST /api/account/delete`）：在一個 transaction 裡刪除帳號、session、登入方式、同步資料與練習人。「刪除我的使用紀錄」只刪匿名的資料。
- **著作權**：條款加上使用者保證有權保存同步的內容、同步內容透過既有檢舉管道通知及取下，以及終止反覆侵權者的帳號。
- **上線前**：調高 `consentVersion` 線上設定（env `CONSENT_VERSION`，見[稽核紀錄與線上設定](#稽核紀錄與線上設定)），讓所有訪客重新同意新的政策。

營運者資訊從環境變數讀取。**沒有設定時，頁面會用紅字顯示「未設定」，程式不會自己編造：**
- `OPERATOR_NAME`：營運者名稱
- `CONTACT_EMAIL`：聯絡信箱
- `GOVERNING_LAW`：準據法
- `LEGAL_EFFECTIVE_DATE`：生效日期

> ⚠️ 法律頁面是**草稿**，上線前請由律師審閱。特別是：
> - 台灣《著作權法》網路服務提供者的安全港要件。
> - 音檔轉 MIDI：從受著作權保護的曲子轉出的 MIDI，可能構成音樂著作的重製或改作。條款第 4 條與 `/transcribe` 頁面的提醒把用途限於個人練習、責任歸使用者，請確認這些文字，以及工具本身不落入第 87 條第 1 項第 7 款（提供意圖供公眾侵權的程式）。
> - 錄下 YouTube 影片的聲音來轉譜（[錄下 YouTube 影片的聲音](#錄下-youtube-影片的聲音)）：YouTube 開發者政策 III.E.1（不得下載或儲存影音內容的副本，也不得讓他人這麼做）與 III.I（不得分離或隔離音訊部分）可能被解讀為禁止這個功能，會讓 YouTube Data API key 有被停權的風險。也要確認跟彈練習分數保留由影片 ID 算出的識別碼（可能還有影片標題）最多 365 天，與 III.E.4 的 30 天規定的關係。後續：向 YouTube 申請書面同意，並確認服務條款第 4 條與隱私權政策的用字。
> - 本站依 YouTube 資料做的分類和排序，是否符合 YouTube 開發者政策 III.C.5（不得修改搜尋結果）與 III.E.4.h（衍生指標）。
> - 連結層級的下架，與 III.I.4（不得移除 API Data 中的連結）之間的關係。
> - 檢舉紀錄與封鎖清單會**無限期**保留影片 ID 和連結（為了持續執行下架），這和 III.E.4 的 30 天規則之間的關係。
>   `events` 裡的影片 ID 和連結 30 天後會清除，只保留事件種類與時間。
> - 選用登入與雲端同步：服務條款第 5 條，以及第 7 條中使用者內容的下架與反覆侵權，是以我國《著作權法》第六章之一的網路服務提供者責任限制（安全港）為依據。開放登入前，請熟悉台灣著作權法的人確認文字。
> - 尚未處理 YouTube API 服務條款 9.2 要求的**歐盟使用者同意政策**（EU User Consent Policy）。如果服務對象包含歐盟使用者，需要另外處理。

## 公開上線檢查清單

- [ ] `infra/.env`：設定 `OPERATOR_NAME`、`CONTACT_EMAIL`、`GOVERNING_LAW`、`LEGAL_EFFECTIVE_DATE`。
- [ ] 在反向代理（Caddy / Nginx / Cloudflare）設定 HTTPS，並設定 `TRUST_PROXY`。
- [ ] 登入管理後台後用 `GET /api/admin/whoami` 從**另一台電腦**確認伺服器看到的是使用者的真實 IP。如果每個人都顯示同一個 IP，例如 Docker gateway 的 `172.x.x.x`，頻率限制會把所有人當成同一個人。
- [ ] 換一把新的 YouTube API key，限制只能用 YouTube Data API v3，並限制伺服器 IP。
- [ ] 產生新的 `ADMIN_TOKEN`（初始化金鑰）和資料庫密碼，並在 `/admin` 建立第一個管理者、設定 TOTP。
- [ ] 請律師審閱法律頁面。
- [ ] 接上 `[moderation] 收到新的檢舉` 日誌告警，確保能在承諾的工作天數內處理。
- [ ] 流量變大後，依 YouTube 政策申請擴充配額（需要隱私權政策頁面的公開網址）。

## 使用紀錄（PostgreSQL）

設定 `DATABASE_URL` 後，後端啟動時會自動建立資料表；舊版資料表也會自動補上新欄位，不用手動 migration。
資料庫連線逾時是 3 秒，資料庫恢復後約 30 秒內會自動重連。資料庫有問題時的行為如下：
- **沒有設定 `DATABASE_URL`**：只停止記錄，搜尋照常運作。
- **有設定但連不上**：
  - 封鎖清單**曾經載入成功**：沿用記憶體裡的清單，搜尋照常運作。
  - 封鎖清單**從沒載入成功**（例如啟動時資料庫就掛了）：已快取的搜尋照常回應，**新的 YouTube 搜尋會被拒絕**（`MODERATION_UNAVAILABLE`），避免已下架的內容又出現。

**怎麼算「多少人」**：瀏覽器第一次進站時會產生一組匿名 UUID，存在 localStorage，每次請求都會帶上。
同一個瀏覽器算同一人。系統記錄的資料：
- **IP**：不寫入資料庫，也不寫入日誌（日誌只記 method 和不含 query string 的路徑）；只在記憶體中用於頻率限制。
  例外：**管理後台會記錄管理者的操作與 IP**（稽核紀錄與 session），訪客不受影響。
- **個資**：唯一的個資是使用者在檢舉表單中**自願填寫**的聯絡方式，結案一年後自動清除。
- **保存期限**：使用紀錄保存 `EVENTS_RETENTION_DAYS` 天（預設 400）後自動刪除。
- **自行刪除**：使用者可在隱私權政策頁面按「刪除我的使用紀錄」，立即刪除自己的紀錄（`POST /api/privacy/delete`）。只刪**匿名**的資料（使用紀錄與沒有帳號的練習人）；帳號的資料要刪除帳號才會刪。
清除瀏覽器資料、換瀏覽器或用無痕模式，都會被算成新的訪客。

### 時間一律用 UTC

- 所有時間欄位都是 `timestamptz`，資料庫和連線 session 都設成 UTC（compose 裡設定 `-c timezone=UTC`）。
- API 回傳的時間一律是 ISO 8601 UTC 格式，例如 `2026-12-04T06:31:03.660Z`。
- 前端用 `Intl` 自動轉成使用者瀏覽器所在的時區顯示。

| 資料表 | 內容 |
|---|---|
| `visitors` | 每個匿名訪客的首次與最後造訪時間 |
| `events` | `page_view` 進站、`search` 搜尋（關鍵字、頁數、結果數、MIDI 數、是否快取、錯誤碼、耗時）、`video_select` 選影片、`link_click` 點下載連結 |
| `videos` | 搜尋結果出現過的影片：標題、讚數、觀看數、擷取出的連結 |
| `featured_videos` | 精選影片 |
| `search_cache` | 搜尋結果快取（L2） |
| `reports` | 使用者檢舉 |
| `blocklist` | 封鎖清單 |

### 統計 API

管理後台的「總覽」分頁使用 `GET /api/admin/stats?days=30&tz=Asia/Taipei`（需要登入）。
tz 用來決定「每日」怎麼切，預設 UTC；前端會帶使用者瀏覽器的時區。

會回傳以下資料：
- 總訪客數、今日訪客數、今日搜尋數。
- 今天（太平洋時間，也就是 YouTube 配額重置的那一天）實際打到 YouTube 搜尋 API 的次數。
- 每日訪客、進站、搜尋、點擊數。
- 熱門關鍵字、零結果的關鍵字、熱門影片。

### 常用 SQL

```sql
-- 每日不重複訪客（切日時區自己指定）
SELECT (created_at AT TIME ZONE 'Asia/Taipei')::date AS day, count(DISTINCT visitor_id)
FROM events GROUP BY 1 ORDER BY 1 DESC;

-- 熱門搜尋
SELECT lower(query), count(*) FROM events WHERE type = 'search' AND page = 1
GROUP BY 1 ORDER BY 2 DESC LIMIT 20;

-- 最常被點的下載網站
SELECT split_part(url, '/', 3) AS host, count(*) FROM events WHERE type = 'link_click'
GROUP BY 1 ORDER BY 2 DESC;
```

## API

| Method | Path | 說明 |
|---|---|---|
| GET | `/api/health` | 健康檢查，會回傳是否已設定 API key 和資料庫 |
| GET | `/api/search?q=歌名&pageToken=&page=` | 搜尋 MIDI 影片，每次最多 30 部，依推薦順序排序。header `X-Visitor-Id` 用來記錄訪客 |
| GET | `/api/search?q=歌名&instrument=guitar\|ukulele` | 搜尋吉他或烏克麗麗的教學影片，依拿得到和弦譜的難易度排序（見[和弦譜搜尋](#和弦譜搜尋吉他與烏克麗麗)）。沒帶 `instrument` 或 `instrument=piano` 就是上面的 MIDI 搜尋，完全不變 |
| GET | `/api/videos/:id/chords?instrument=guitar\|ukulele` | 從一部影片的說明取出和弦，每次即時查詢（1 unit），絕不儲存。回傳 `{videoId, title, channel, text, capo?, key?}`，沒有和弦回 404 `NO_CHORDS` |
| GET | `/api/dashboard` | 「找曲子」的推薦影片：精選、熱門、最近在看、大家搜過的 MIDI 影片 |
| POST | `/api/track` | 前端事件：`page_view`、`video_select`、`link_click` |
| GET | `/api/link-check?u=網址` | 連結安全檢查：展開短網址、回傳最終網址、警告與 `verdict` |
| GET | `/api/admin/stats?days=30&tz=` | 使用統計 🔒 |
| GET / POST | `/api/admin/featured` | 列出或加入精選 🔒 |
| DELETE | `/api/admin/featured/:videoId` | 移除精選 🔒 |
| GET / DELETE | `/api/admin/cache?q=` | 查看快取狀態與今日配額用量（回傳 `{cache, quota}`），或清除搜尋快取 🔒 |
| GET | `/api/admin/whoami` | 伺服器看到的用戶端 IP，用來檢查 `TRUST_PROXY` 🔒 |
| GET | `/api/config` | 網站與營運者設定（法律頁面用） |
| POST | `/api/reports` | 使用者檢舉 |
| POST | `/api/privacy/delete` | 使用者刪除自己的匿名使用紀錄（不含帳號資料） |
| POST | `/api/account/claim` | Header `X-Visitor-Id`。把這個瀏覽器的匿名練習人歸到登入的帳號；可重複呼叫。回傳 `{practicePlayers}` |
| POST | `/api/account/delete` | Body `{"confirm":"DELETE"}`。刪除登入的帳號與它擁有的一切，清掉 session cookie；204。沒帶確認字樣回 400 `CONFIRM_REQUIRED` |
| GET | `/api/account/notices` | 登入帳號的站內通知（下架等），`{items, unread}` |
| POST | `/api/account/notices/:id/read` | 把自己的一則通知標成已讀；204 |
| GET | `/api/admin/reports?status=open` | 檢舉清單 🔒 |
| POST | `/api/admin/reports/:id/resolve` | 結案（封鎖或駁回）🔒 |
| GET / POST | `/api/admin/blocklist` | 封鎖清單 / 直接封鎖 🔒 |
| DELETE | `/api/admin/blocklist/:id` | 解除封鎖 🔒 |
| GET / POST | `/api/admin/setup` | 第一個管理者的網頁初始化（只在沒有管理者時可用） |
| POST | `/api/admin/auth/login`、`/api/admin/auth/totp` | 登入（帳密 → TOTP） |
| GET / POST | `/api/admin/auth/me`、`logout`、`password`、`devices` | 我的帳號、登出、改密碼、信任裝置 🔒 |
| GET / POST | `/api/admin/users`… | 管理者帳號 🔒 |
| GET | `/api/admin/audit` | 稽核紀錄 🔒 |
| GET / PUT / DELETE | `/api/admin/settings/:key` | 線上設定 🔒 |
| GET | `/api/admin/accounts/:id` | 用完整的帳號代號查一個使用者帳號：同步的和弦譜、曲子、TAB 檔的 metadata（看不到內容）、下架紀錄、通知 🔒 |
| POST | `/api/admin/accounts/:id/takedown`、`lift`、`close` | 依權利人通知移除項目（使用者會收到站內通知）、解除移除、停用重複侵權的帳號 🔒 |

🔒 = 需要管理後台登入後的 session cookie（`docs/admin-design.md`）

錯誤碼：
- `YOUTUBE_API_KEY_MISSING` (503)：沒有設定 API key。
- `QUOTA_EXCEEDED` (429)：當日配額已用完。
- `API_KEY_INVALID` (500)：API key 無效。
- `YOUTUBE_UNREACHABLE` (502)：連不到 YouTube。
- `RATE_LIMITED` / `RATE_LIMITED_NEW_SEARCH` (429)：超過頻率限制。
- `DAILY_BUDGET_EXHAUSTED` (503)：全站今日新搜尋額度已用完。
- `MODERATION_UNAVAILABLE` (503)：封鎖清單無法載入，暫停新搜尋。
- `BAD_INSTRUMENT` (400)：`instrument` 不是 `piano`、`guitar` 或 `ukulele`（和弦端點只接受 `guitar`、`ukulele`）。
- `INVALID_VIDEO` (400)：影片 ID 不是 11 碼的 `[A-Za-z0-9_-]`。
- `NO_CHORDS` (404)：影片說明裡沒有可以匯入的和弦，或影片不存在、已被封鎖。

## 和弦譜搜尋（吉他與烏克麗麗）

每種樂器在 `server/src/searchProfiles.ts` 有自己的搜尋設定：查詢範本與「已經打了」的字、比對歌名時忽略的字、
從說明抽出什麼、排序方式、快取命名空間，以及要不要用站內目錄。路由只負責查表。鋼琴完全照舊：同樣的查詢
（`<q> midi`）、同樣的快取 key、站內目錄與 `videos` 表。吉他和烏克麗麗不讀也不寫站內目錄（那是 MIDI 影片）。

**查詢。** 輸入含中日韓文字時送出 `<q> 吉他 和弦` / `<q> 烏克麗麗 和弦`，其他輸入送出 `<q> guitar chords` /
`<q> ukulele chords`。使用者已經打了的字（吉他、guitar、烏克麗麗、ukulele、uke、和弦、chords）不重複補。
三種樂器的範本（包含鋼琴補的 ` midi`）都可以在後台「設定」→ 搜尋查詢範本修改（`searchTemplates` 設定，
`server/src/searchTemplates.ts`）：各樂器、各輸入語言依序補上的字與別名，以及比對歌名時忽略的字。管理者只填一般文字，
regex 由伺服器產生；「試算」可以看會送出的查詢，不會打 YouTube。快取 key 是 `v5:<樂器>:<查詢>|<pageToken>`，
鋼琴的 key 沒有樂器這一段。範本等於程式預設時，查詢與 key 都跟以前一樣；改過的範本會在樂器之後多一段 `@<hash>:`，
不會沿用舊的結果。使用紀錄跟鋼琴一樣只記使用者自己打的字，另外記下樂器（`events.instrument`，migration `005_events_instrument.sql`）：搜尋事件記這次搜尋用的樂器設定，進站事件記當時網站的樂器模式。加欄位以前的紀錄是 `NULL`，後台顯示「未記錄」。後台總覽的熱門關鍵字、沒有結果的關鍵字都會標出樂器，也可以只看某個樂器。

**譜的等級（tier）**（`server/src/sheetTiers.ts`、`server/src/chordText.ts`），只看說明，不開啟連結。和弦名稱用 `@arpeglow/midi-core/chords` 的 `parseChord` 判斷，跟網頁用的是同一份：

| Tier | 意思 |
|---|---|
| 1 | 說明裡就有可以匯入的和弦（和弦在歌詞上方、分段的和弦進行、小節線或行內 `[C]`），不只是「用到的和弦」清單 |
| 2 | 這首歌的免費和弦譜：和弦網站（91pu、Ultimate Guitar、U-FRET…）、PDF、Drive / Dropbox / Box 檔案、老師的單曲頁 |
| 3 | 這首歌的免費 TAB 或 Guitar Pro（Songsterr、gtp.tw、`.gp5`、只寫 TAB 的連結） |
| 4 | 付費或要留資料，標示「付費」：Patreon、樂譜商店、賣場、課程、會員、訂閱電子報，也包含日文的 会員、購入、ショップ 等字 |
| null | 什麼都沒有，或只有短網址（reurl.cc、bit.ly…），看不到目的地 |

首頁、目錄、和弦書與電子書、路徑寫的是別首歌的連結都不算。吉他、烏克麗麗搜尋的每部影片帶 `sheetTier`、
`descriptionChords`（tier 1）與 `sheets`（`{url, host, label, kind, tier, paid}`；`kind` 是 `chords`、`tab`、
`pdf`、`cloud`、`site` 或 `unknown`）。譜連結跟 MIDI 連結一樣經過連結安全的靜態規則與封鎖清單。結果先排相關的，
再依 tier 1、2、3、4、沒有排序，同一個 tier 保持 YouTube 的順序。規則來自
[`docs/research/chord-sheet-sources`](docs/research/chord-sheet-sources/README.md) 的研究。

**和弦端點。** `GET /api/videos/:id/chords` 每次都呼叫 `videos.list` 查一個 ID（1 unit）。說明裡常有歌詞，
所以取出的文字絕不快取、儲存或寫進日誌，也不寫使用紀錄。它跟搜尋共用頻率限制（每分鐘，以及每位訪客每小時、
每天的新搜尋次數），全站今日額度用完時也會停止。每日額度以搜尋次數計（一次約 101 units），所以每 100 次和弦查詢
算一次搜尋；這個計數只在記憶體裡，重啟後歸零。

## 連結判斷規則（`server/src/links.ts`）

| 分類 | 條件 |
|---|---|
| **MIDI** | 網址以 `.mid` / `.midi` 結尾；或來自 MIDI 分享站（musescore、onlinesequencer、bitmidi…）；或同一行、上一行文字提到 MIDI |
| **下載** | 來自檔案分享或創作者平台（Google Drive、MEGA、Dropbox、Patreon、Gumroad…） |
| **其他** | 其餘連結 |

要支援新的站點，把網域加到 `MIDI_HOSTS` 或 `DOWNLOAD_HOSTS` 即可。

## 授權條款

從 v3.0.0 起，本專案程式碼以 [Functional Source License 1.1（ALv2 未來授權，FSL-1.1-ALv2）](LICENSE) **公開原始碼**，著作權聲明與授權沿革見 [NOTICE](NOTICE)。這是「原始碼公開」授權，不是 OSI 認可的開源授權。

- 可以為任何目的使用、複製、修改及散佈，**唯一的例外是「競爭用途」**：把它放進商業產品或服務提供給他人，用來取代 Arpeglow，或提供實質相同的功能。
- 內部使用、非商業的教育與研究、自己架來自己用，都可以。
- 每個版本在**發布滿兩年後，也可以改依 Apache License 2.0 使用**。
- 散佈本專案或修改後的版本時，須附上 `LICENSE`（或其連結），並保留著作權聲明。
- 改用 FSL 之前已公開的程式碼（到 v2.0.0 為止）仍可依 Apache-2.0 使用；v1.0.0、v1.1.0 也仍可依 MIT 使用。
- 如果你使用了本專案，歡迎註明「基於 Arpeglow（原 yt2MIDI）」並附上本專案連結。這是請求，不是授權要求。
- 第三方套件依各自授權使用；其中 `@spotify/basic-pitch` 與 `@tensorflow/tfjs` 採 Apache-2.0，散佈打包後的前端時請保留其授權聲明。`@coderline/alphatab` 採 MPL-2.0，未經修改、以依賴套件的方式使用；原始碼可在它自己的儲存庫取得。
- 使用 YouTube Data API 仍須遵守 [YouTube API 服務條款](https://developers.google.com/youtube/terms/api-services-terms-of-service)。
- 本授權只涵蓋本專案程式碼，不涵蓋網站列出的影片或 MIDI 檔案。
