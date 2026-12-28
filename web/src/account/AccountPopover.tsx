import { useMessages } from '../i18n';
import { Link } from '../router';
import { signIn, type AccountState } from './session';
import { signinMessages } from './signin.messages';
import { providerName, signInLabel } from './signinText';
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
  const t = useMessages(signinMessages);
  // 登入要離開這一頁：離線時按下去只會看到瀏覽器的錯誤頁，裝到主畫面後還沒有上一頁可按
  if (account.status !== 'signedIn' && !navigator.onLine) return <p className="acct-pop-hint">{t.offline}</p>;
  if (account.status !== 'signedIn')
    return (
      <>
        <p className="acct-pop-hint">{t.optional}</p>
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
              : t.signedInNow}
          </div>
          <p className="acct-pop-hint">{t.syncs}</p>
        </div>
      </div>
      {unread > 0 && (
        <Link to="/account" className="acct-item" onClick={onClose}>
          {t.unread(unread)}
        </Link>
      )}
      <Link to="/account" className="acct-item" onClick={onClose}>
        {t.accountAndData}
      </Link>
      <button type="button" className="acct-item" onClick={onSignOut}>
        {t.signOut}
      </button>
    </>
  );
}
