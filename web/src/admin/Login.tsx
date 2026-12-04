import { useEffect, useRef, useState, type FormEvent } from 'react';
import { toDataURL } from 'qrcode';
import { adminApi } from './api';
import type { AdminUser } from './types';
import { CopyButton, ErrorBox, errorText } from './ui';

type Step =
  | { step: 'password' }
  | { step: 'totp'; challengeId: string }
  | { step: 'totp_setup'; challengeId: string; secret: string; otpauthUri: string };

export function Login({ onDone, notice }: { onDone: (u: AdminUser) => void; notice?: string | null }) {
  const [step, setStep] = useState<Step>({ step: 'password' });
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submitPassword(e: FormEvent) {
    e.preventDefault();
    if (busy || !username.trim() || !password) return;
    setBusy(true);
    setError(null);
    try {
      const r = await adminApi.login(username.trim(), password);
      setPassword('');
      if (r.step === 'done') onDone(r.user);
      else setStep(r);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  function backToPassword(msg?: string) {
    setStep({ step: 'password' }); // 也一併丟掉 secret
    setPassword('');
    setError(msg ?? null);
  }

  return (
    <div className="adm-login">
      <div className="adm-login-card">
        <h1>🎹 管理後台</h1>
        {notice && step.step === 'password' && !error && <div className="adm-info">{notice}</div>}
        {step.step === 'password' ? (
          <form onSubmit={submitPassword} className="adm-form">
            <label className="adm-field">
              <span>帳號</span>
              <input
                className="adm-input"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                autoFocus
                maxLength={64}
              />
            </label>
            <label className="adm-field">
              <span>密碼</span>
              <input
                className="adm-input"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
              />
            </label>
            <ErrorBox>{error}</ErrorBox>
            <button className="adm-btn primary block" disabled={busy || !username.trim() || !password}>
              {busy ? '登入中…' : '下一步'}
            </button>
          </form>
        ) : (
          <TotpStep key={step.challengeId} step={step} onDone={onDone} onRestart={backToPassword} />
        )}
      </div>
    </div>
  );
}

function TotpStep({
  step,
  onDone,
  onRestart,
}: {
  step: Exclude<Step, { step: 'password' }>;
  onDone: (u: AdminUser) => void;
  onRestart: (msg?: string) => void;
}) {
  const [code, setCode] = useState('');
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [fails, setFails] = useState(0);
  const inflight = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);

  async function submit(c: string) {
    if (inflight.current || c.length !== 6) return;
    inflight.current = true;
    setBusy(true);
    setError(null);
    try {
      const r = await adminApi.totp(step.challengeId, c, remember);
      onDone(r.user);
    } catch (err) {
      const n = fails + 1;
      setFails(n);
      setCode('');
      // challenge 最多試 5 次、5 分鐘過期，之後一定要重新輸入帳密
      if (n >= 5) onRestart('驗證碼錯誤次數過多，請重新輸入帳號密碼');
      else setError(errorText(err));
      setTimeout(() => inputRef.current?.focus(), 0);
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  function onChange(v: string) {
    const digits = v.replace(/\D/g, '').slice(0, 6);
    setCode(digits);
    if (digits.length === 6) void submit(digits);
  }

  const setup = step.step === 'totp_setup';
  return (
    <form
      className="adm-form"
      onSubmit={(e) => {
        e.preventDefault();
        void submit(code);
      }}
    >
      {setup ? (
        <SetupInfo secret={step.secret} otpauthUri={step.otpauthUri} />
      ) : (
        <p className="adm-muted">請開啟驗證器 App（Google Authenticator、1Password 等），輸入 6 位數驗證碼。</p>
      )}
      <label className="adm-check">
        <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
        記住這台裝置 90 天
      </label>
      <p className="adm-muted adm-small adm-tight">勾選後，這台裝置 90 天內登入只需要帳號密碼。公用電腦請勿勾選。</p>
      <label className="adm-field">
        <span>{setup ? '輸入 App 顯示的驗證碼完成設定' : '驗證碼'}</span>
        <input
          ref={inputRef}
          className="adm-input adm-otp"
          value={code}
          onChange={(e) => onChange(e.target.value)}
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="one-time-code"
          maxLength={6}
          placeholder="000000"
          autoFocus
          readOnly={busy}
          aria-label="6 位數驗證碼"
        />
      </label>
      <ErrorBox>{error}</ErrorBox>
      <button className="adm-btn primary block" disabled={busy || code.length !== 6}>
        {busy ? '驗證中…' : setup ? '完成設定並登入' : '登入'}
      </button>
      <button type="button" className="adm-link" onClick={() => onRestart()}>
        ← 重新輸入帳號密碼
      </button>
    </form>
  );
}

function SetupInfo({ secret, otpauthUri }: { secret: string; otpauthUri: string }) {
  const [qr, setQr] = useState<string | null>(null);
  const [qrError, setQrError] = useState(false);
  useEffect(() => {
    let alive = true;
    // 在瀏覽器本機產生 QR code：secret 絕對不能送到任何外部服務
    toDataURL(otpauthUri, { margin: 1, width: 220, errorCorrectionLevel: 'M' })
      .then((url) => alive && setQr(url))
      .catch(() => alive && setQrError(true));
    return () => {
      alive = false;
    };
  }, [otpauthUri]);
  const grouped = secret.replace(/(.{4})/g, '$1 ').trim();
  return (
    <div className="adm-setup">
      <p>
        <b>第一次登入：設定兩步驟驗證。</b>請用驗證器 App 掃描下方 QR code，或手動輸入金鑰。
      </p>
      <div className="adm-qr">
        {qr ? <img src={qr} alt="TOTP QR code" width={220} height={220} /> : qrError ? <span>QR code 產生失敗，請手動輸入金鑰</span> : <span>產生中…</span>}
      </div>
      <div className="adm-secret">
        <code>{grouped}</code>
        <CopyButton text={secret} label="複製金鑰" />
      </div>
      <p className="adm-muted adm-small">類型：依時間（TOTP）、SHA1、6 位數、30 秒。</p>
    </div>
  );
}
