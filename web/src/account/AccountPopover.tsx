import { Link } from '../router';
import { signIn, type AccountState } from './session';
import { providerName, signInLabel } from './messages';
import { AccountAvatar } from './avatar';
import { ProviderIcon } from './providerIcon';

/** 帳號選單的內容（AccountMenu 點開才 lazy 載入，不進首頁入口） */
export default function AccountPopover({
  account,
  unread,
  onClose,
  onSignOut,
}: {
  account: AccountState;
  unread: number;
  onClose: () => void;
  onSignOut: () => void;
}) {
  // 登入要離開這一頁：離線時按下去只會看到瀏覽器的錯誤頁，裝到主畫面後還沒有上一頁可按
  if (account.status !== 'signedIn' && !navigator.onLine) return <p className="acct-pop-hint">目前離線，連上網路後才能登入。</p>;
  if (account.status !== 'signedIn')
    return (
      <>
        <p className="acct-pop-hint">登入是選用的，只用來在不同裝置之間同步你的資料。不登入一樣可以使用所有功能。</p>
        {account.providers.map((p) => (
          <button key={p} type="button" className="acct-item acct-provider" onClick={() => signIn(p)}>
            <ProviderIcon id={p} />
            {signInLabel(p)}
          </button>
        ))}
      </>
    );
  return (
    <>
      <div className="acct-who">
        {account.accountId && <AccountAvatar id={account.accountId} size={32} />}
        <div>
          <div className="acct-who-via">
            {account.linked?.length
              ? account.linked.map((p) => (
                  <span key={p}>
                    <ProviderIcon id={p} size={14} />
                    {providerName(p)}
                  </span>
                ))
              : '已登入'}
          </div>
          <p className="acct-pop-hint">資料會在你的裝置之間同步。</p>
        </div>
      </div>
      {unread > 0 && (
        <Link to="/account" className="acct-item" onClick={onClose}>
          有 {unread} 則未讀通知
        </Link>
      )}
      <Link to="/account" className="acct-item" onClick={onClose}>
        帳號與資料
      </Link>
      <button type="button" className="acct-item" onClick={onSignOut}>
        登出…
      </button>
    </>
  );
}
