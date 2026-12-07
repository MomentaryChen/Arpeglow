-- 站內搜尋（catalog.search）：videos.title 的 trigram 索引，讓 ILIKE '%關鍵詞%' 預篩不用每次掃表。
--
-- 這個索引只是加速，查詢本身不依賴 pg_trgm：
--   - 建不了 extension（權限不足、映像沒有 contrib）時只留下 NOTICE，migration 照樣成功，
--     不能因為一個加速用的索引讓整個 app 起不來（migration 失敗會停止程式）
--   - 少於 3 個字的關鍵詞（例如中文 bigram「卡農」）用不到 trigram 索引，會改掃表；
--     videos 只保留 30 天內更新過的影片，資料量不大
DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS pg_trgm;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'pg_trgm 無法啟用（%），站內搜尋改用掃表', SQLERRM;
END
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_trgm') THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS videos_title_trgm_idx ON videos USING gin (lower(title) gin_trgm_ops)';
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'videos_title_trgm_idx 無法建立（%），站內搜尋改用掃表', SQLERRM;
END
$$;
