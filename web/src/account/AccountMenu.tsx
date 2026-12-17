import { lazy, Suspense, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from '../router';
import { signIn, useAccount, type SigninResult } from './session';
import { signinMessage, signInLabel } from './messages';
import { useUnreadNotices } from './noticeBadge';
import './account.css';

/**
 * 頂部導覽列的帳號入口（docs/account-sync-design.md §5.7.1，G1）。
 * - 功能關閉（providers 是空的）時什麼都不顯示
 * - 沒登入：「登入」按鈕，點開說明登入是選用的，列出可用的登入方式
 * - 已登入：「帳號」選單（帳號與資料、登出）；有未讀的站內通知（下架等）時按鈕上有紅點、選單多一項
 * - 登入導回來時（state.signin）顯示一次提示
 * 首頁入口 JS 有大小預算，登出對話框另外打包，按下「登出」才下載。
 * 對話框與提示用 portal 放到 body：.topbar 有 backdrop-filter，裡面的 position: fixed 會以導覽列為準而不是整個畫面。
 */

const SignOutDialog = lazy(() => import('./SignOutDialog'));

export function AccountMenu() {
  const account = useAccount();
  const unread = useUnreadNotices();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popId = useId();

  // 點選單外面就關閉
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    addEventListener('pointerdown', onDown);
    return () => removeEventListener('pointerdown', onDown);
  }, [open]);

  // 登入、登出後選單收起來
  useEffect(() => setOpen(false), [account.status]);

  if (account.status === 'off') return null;
  const signedIn = account.status === 'signedIn';

  return (
    <div className="acct-menu" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className={`acct-btn${signedIn ? ' signed-in' : ''}`}
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={open ? popId : undefined}
        aria-label={signedIn ? '帳號' : '登入'}
        title={signedIn ? '帳號' : '登入（選用）'}
        onClick={() => setOpen((o) => !o)}
      >
        <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21c0-4 4-6 8-6s8 2 8 6" />
        </svg>
        <span className="acct-btn-label">{signedIn ? '帳號' : '登入'}</span>
        {signedIn && unread > 0 && <span className="acct-dot" role="img" aria-label="有未讀通知" />}
      </button>
      {open && (
        <div
          className="acct-pop"
          id={popId}
          role="group"
          aria-label={signedIn ? '帳號選單' : '登入'}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              setOpen(false);
              buttonRef.current?.focus();
            }
          }}
        >
          {signedIn ? (
            <>
              <p className="acct-pop-hint">已登入，資料會在你的裝置之間同步。</p>
              {unread > 0 && (
                <Link to="/account" className="acct-item" onClick={() => setOpen(false)}>
                  有 {unread} 則未讀通知
                </Link>
              )}
              <Link to="/account" className="acct-item" onClick={() => setOpen(false)}>
                帳號與資料
              </Link>
              <button
                type="button"
                className="acct-item"
                onClick={() => {
                  setOpen(false);
                  setSigningOut(true);
                }}
              >
                登出…
              </button>
            </>
          ) : (
            <>
              <p className="acct-pop-hint">登入是選用的，只用來在不同裝置之間同步你的資料。不登入一樣可以使用所有功能。</p>
              {account.providers.map((p) => (
                <button key={p} type="button" className="acct-item acct-provider" onClick={() => signIn(p)}>
                  {signInLabel(p)}
                </button>
              ))}
            </>
          )}
        </div>
      )}
      {signingOut &&
        createPortal(
          <Suspense fallback={null}>
            <SignOutDialog onClose={() => setSigningOut(false)} />
          </Suspense>,
          document.body,
        )}
      {account.signin && createPortal(<SigninToast result={account.signin} />, document.body)}
    </div>
  );
}

/** 登入導回來的結果：成功幾秒後自動消失，錯誤要自己關 */
function SigninToast({ result }: { result: SigninResult }) {
  const [shown, setShown] = useState<SigninResult | null>(result);
  useEffect(() => {
    setShown(result);
    if (!result.ok) return;
    const t = setTimeout(() => setShown(null), 5000);
    return () => clearTimeout(t);
  }, [result]);
  if (shown !== result) return null;
  return (
    <div className={`acct-toast${result.ok ? '' : ' error'}`} role={result.ok ? 'status' : 'alert'}>
      <span>{signinMessage(result)}</span>
      <button type="button" className="acct-toast-close" aria-label="關閉提示" onClick={() => setShown(null)}>
        ✕
      </button>
    </div>
  );
}
