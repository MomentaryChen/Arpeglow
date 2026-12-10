-- 使用紀錄記下當時的樂器（piano / guitar / ukulele）：搜尋事件依搜尋用的樂器設定，進站事件依網站目前的樂器模式。
-- 舊資料不回填（NULL = 加這個欄位以前的紀錄），後台顯示成「未記錄」。
-- 不加 CHECK：新增樂器時不需要再改 schema，寫入前由程式驗證（searchProfiles.ts 的 PROFILES）。
-- 已套用的 001–004 不再修改。
ALTER TABLE events
  ADD COLUMN IF NOT EXISTS instrument text;
