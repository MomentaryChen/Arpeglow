import { useEffect, useState } from 'react';
import { Icon } from '../components/Icon';
import { useMessages } from '../i18n';
import type { SigninResult } from './session';
import { signinMessages } from './signin.messages';
import { signinMessage } from './signinText';

/** 登入導回來的結果：成功幾秒後自動消失，錯誤要自己關 */
export default function SigninToast({ result }: { result: SigninResult }) {
  const t = useMessages(signinMessages);
  const [shown, setShown] = useState<SigninResult | null>(result);
  useEffect(() => {
    setShown(result);
    if (!result.ok) return;
    const timer = setTimeout(() => setShown(null), 5000);
    return () => clearTimeout(timer);
  }, [result]);
  if (shown !== result) return null;
  return (
    <div className={`acct-toast${result.ok ? '' : ' error'}`} role={result.ok ? 'status' : 'alert'}>
      <span>{signinMessage(result)}</span>
      <button type="button" className="acct-toast-close" aria-label={t.closeNotice} onClick={() => setShown(null)}>
        <Icon name="close" size={16} />
      </button>
    </div>
  );
}
