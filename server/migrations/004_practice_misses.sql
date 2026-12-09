-- 跟彈練習：記下按錯的音高（MIDI），結果卡用來統計常錯的音。
-- 沒有錯音時是空陣列。已套用的 001–003 不再修改。
ALTER TABLE practice_sessions
  ADD COLUMN IF NOT EXISTS misses jsonb NOT NULL DEFAULT '[]'::jsonb;
