import { useCallback, useEffect, useState } from 'react';
import { CONSENT_EVENT, getConfig, giveConsent, hasConsent } from '../api';
import { Link } from '../router';

/**
 * 使用 YouTube API 服務之前的同意（YouTube 政策要求）：首頁搜尋的同意視窗、找譜頁、轉譜頁開影片前都用這一份條款清單，
 * 同意的紀錄也是同一個（api.ts 的 yt2midi.consent），在任何一處同意過，其他地方就不再問。
 */
export function ConsentTerms() {
  return (
    <>
      <ul>
        <li>
          本站<Link to="/terms">服務條款</Link>，以及{' '}
          <a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">
            YouTube 服務條款
          </a>
        </li>
        <li>
          本站<Link to="/privacy">隱私權政策</Link>，以及{' '}
          <a href="http://www.google.com/policies/privacy" target="_blank" rel="noreferrer">
            Google 隱私權政策
          </a>
        </li>
      </ul>
      <p className="muted small">本站會在你的瀏覽器儲存一組匿名 ID，並記錄搜尋與點擊，用於統計使用情況。這個選擇只需要做一次。</p>
    </>
  );
}

/**
 * 目前是否已同意：consented 是 null 表示還在讀設定。設定讀不到（例如離線）時跟首頁一樣用版本 '1'。
 * 在別的頁面同意的（CONSENT_EVENT）也會跟著更新。
 */
export function useConsent() {
  const [version, setVersion] = useState<string | null>(null);
  const [consented, setConsented] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    getConfig()
      .then((c) => c.consentVersion)
      .catch(() => '1')
      .then((v) => {
        if (!alive) return;
        setVersion(v);
        setConsented(hasConsent(v));
      });
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    if (!version) return;
    const on = () => setConsented(hasConsent(version));
    addEventListener(CONSENT_EVENT, on);
    return () => removeEventListener(CONSENT_EVENT, on);
  }, [version]);
  const agree = useCallback(() => {
    if (!version) return;
    giveConsent(version);
    setConsented(true);
  }, [version]);
  return { consented, agree };
}
