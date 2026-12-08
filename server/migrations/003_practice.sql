-- 跟彈練習的分數紀錄（不需要登入）
--
-- 擁有者是匿名訪客 ID（瀏覽器 localStorage 的 yt2midi.visitorId），不另外建帳號。
-- visitor_id 刻意不加 FK 到 visitors：visitors 依 eventsRetentionDays 每天清除，
-- 練習紀錄有自己的保存期限（最後一次練習後 365 天，見 practice.ts startRetention）。
--
-- 一台電腦可以有多個練習人（例如家長和小孩），暱稱選填。id 由前端產生（UUID）。
CREATE TABLE IF NOT EXISTS practice_players (
  id                 uuid PRIMARY KEY,
  visitor_id         uuid NOT NULL,
  nickname           text,
  created_at         timestamptz NOT NULL DEFAULT now(),
  last_practiced_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS practice_players_visitor_idx ON practice_players (visitor_id);

-- 每練完一次一筆。id 由前端產生，重送（重試、重新渲染）用 ON CONFLICT DO NOTHING 去重。
-- song_key：曲子來源的雜湊值（匯入的 MIDI 檔 / 轉譜的音檔 / 錄音內容），同一首曲子的紀錄靠它歸在一起。
CREATE TABLE IF NOT EXISTS practice_sessions (
  id           uuid PRIMARY KEY,
  player_id    uuid NOT NULL REFERENCES practice_players(id) ON DELETE CASCADE,
  song_key     text NOT NULL,
  song_title   text,
  hand         text NOT NULL CHECK (hand IN ('both', 'right', 'left')),
  -- 從第幾組開始練（0 = 從頭）、這次彈完幾組、這首曲子（這隻手）總共幾組
  start_step   integer NOT NULL CHECK (start_step >= 0),
  steps        integer NOT NULL CHECK (steps > 0),
  total_steps  integer NOT NULL CHECK (total_steps > 0),
  clean_steps  integer NOT NULL CHECK (clean_steps >= 0),
  correct      integer NOT NULL CHECK (correct >= 0),
  wrong        integer NOT NULL CHECK (wrong >= 0),
  elapsed_ms   integer NOT NULL CHECK (elapsed_ms >= 0),
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS practice_sessions_player_song_idx ON practice_sessions (player_id, song_key, created_at);
