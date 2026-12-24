import { useEffect, useState } from 'react';
import { Icon } from '../components/Icon';
import { signinMessage } from './messages';
import type { SigninResult } from './session';

/** 登入導回來的結果：成功幾秒後自動消失，錯誤要自己關 */
export default function SigninToast({ result }: { result: SigninResult }) {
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
        <Icon name="close" size={16} />
      </button>
    </div>
  );
}
