import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useMessages } from '../i18n';
import { adminMessages } from './messages';
import { toDataURL } from 'qrcode';
import { AdminApiError, adminApi } from './api';
import type { AdminUser } from './types';
import { rich } from '../i18n';
import { CopyButton, ErrorBox, localError } from './ui';

type Step =
  | { step: 'password' }
  | { step: 'totp'; challengeId: string }
  | { step: 'totp_setup'; challengeId: string; secret: string; otpauthUri: string };

/** login = 一般登入；setup = 還沒有任何管理者，用初始化金鑰建立第一個；setup_disabled = 需要但伺服器沒設 ADMIN_TOKEN */
export type LoginMode = 'login' | 'setup' | 'setup_disabled';

const USERNAME_RE = /^[a-z0-9_.-]{3,32}$/;
const MIN_PASSWORD = 12;
const code = (text: string) => <code>{text}</code>;

export function Login({
  onDone,
  notice,
  initialMode = 'login',
}: {
  onDone: (u: AdminUser) => void;
  notice?: string | null;
  initialMode?: LoginMode;
}) {
  const t = useMessages(adminMessages);
  const [mode, setMode] = useState<LoginMode>(initialMode);
  const [step, setStep] = useState<Step>({ step: 'password' });
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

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
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  function backToPassword(err?: unknown) {
    setMode('login'); // 初始化時帳號已建立：之後用帳密登入會再回到 TOTP 設定
    setStep({ step: 'password' }); // 也一併丟掉 secret
    setPassword('');
    setError(err ?? null);
  }

  return (
    <div className="adm-login">
      <div className="adm-login-card">
        <h1>{t.loginTitle}</h1>
        {notice && mode === 'login' && step.step === 'password' && !error && <div className="adm-info">{notice}</div>}
        {step.step !== 'password' ? (
          <TotpStep key={step.challengeId} step={step} onDone={onDone} onRestart={backToPassword} />
        ) : mode === 'setup' ? (
          <SetupForm
            onChallenge={(r) => setStep(r)}
            onCompleted={() => {
              setMode('login');
              setError(localError('SETUP_COMPLETED'));
            }}
          />
        ) : mode === 'setup_disabled' ? (
          <SetupDisabled onRecheck={setMode} />
        ) : (
          <form onSubmit={submitPassword} className="adm-form">
            <label className="adm-field">
              <span>{t.username}</span>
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
              <span>{t.password}</span>
              <input
                className="adm-input"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
              />
            </label>
            <ErrorBox error={error} />
            <button className="adm-btn primary block" disabled={busy || !username.trim() || !password}>
              {busy ? t.signingIn : t.next}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

/** 第一個管理者：初始化金鑰（= 伺服器 .env 的 ADMIN_TOKEN）＋帳號密碼 → 接著設定 TOTP */
function SetupForm({
  onChallenge,
  onCompleted,
}: {
  onChallenge: (r: Extract<Step, { step: 'totp_setup' }>) => void;
  onCompleted: () => void;
}) {
  const t = useMessages(adminMessages);
  const [setupKey, setSetupKey] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const name = username.trim().toLowerCase();
  const badName = !!name && !USERNAME_RE.test(name);
  const tooShort = password.length > 0 && password.length < MIN_PASSWORD;
  const mismatch = again.length > 0 && password !== again;
  const valid = !!setupKey && USERNAME_RE.test(name) && password.length >= MIN_PASSWORD && password === again;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await adminApi.setup(setupKey, name, password);
      setSetupKey('');
      setPassword('');
      setAgain('');
      onChallenge(r);
    } catch (err) {
      if (err instanceof AdminApiError && err.code === 'SETUP_COMPLETED') {
        onCompleted();
        return;
      }
      setError(err);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="adm-form">
      <div>
        <h2>{t.setupTitle}</h2>
        <p className="adm-muted adm-small">{t.setupLead}</p>
      </div>
      <label className="adm-field">
        <span>{t.setupKey}</span>
        <input
          className="adm-input"
          type="password"
          value={setupKey}
          onChange={(e) => setSetupKey(e.target.value)}
          autoComplete="off"
          autoFocus
        />
        <span className="adm-small">{rich(t.setupKeyHelp(code))}</span>
      </label>
      <label className="adm-field">
        <span>{t.setupUsername}</span>
        <input
          className="adm-input"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={32}
          aria-invalid={badName || undefined}
        />
      </label>
      <label className="adm-field">
        <span>{t.setupPassword(MIN_PASSWORD)}</span>
        <input
          className="adm-input"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password"
          aria-invalid={tooShort || undefined}
        />
      </label>
      <label className="adm-field">
        <span>{t.setupPasswordAgain}</span>
        <input
          className="adm-input"
          type="password"
          value={again}
          onChange={(e) => setAgain(e.target.value)}
          autoComplete="new-password"
          aria-invalid={mismatch || undefined}
        />
      </label>
      {badName && <div className="adm-small adm-bad">{t.badUsername}</div>}
      {tooShort && <div className="adm-small adm-bad">{t.passwordTooShort(MIN_PASSWORD)}</div>}
      {mismatch && <div className="adm-small adm-bad">{t.passwordMismatch}</div>}
      <ErrorBox error={error} />
      <button className="adm-btn primary block" disabled={busy || !valid}>
        {busy ? t.creating : t.setupNext}
      </button>
    </form>
  );
}

function SetupDisabled({ onRecheck }: { onRecheck: (m: LoginMode) => void }) {
  const t = useMessages(adminMessages);
  const [busy, setBusy] = useState(false);
  async function recheck() {
    setBusy(true);
    try {
      const s = await adminApi.setupStatus();
      onRecheck(s.needed ? (s.enabled ? 'setup' : 'setup_disabled') : 'login');
    } catch {
      /* 維持原畫面 */
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="adm-form">
      <h2>{t.setupOffTitle}</h2>
      <p>{t.setupOffLead}</p>
      <ol className="adm-steps">
        <li>{rich(t.setupOffStep1(code))}</li>
        <li>{t.setupOffStep2}</li>
        <li>{rich(t.setupOffStep3(code))}</li>
      </ol>
      <p className="adm-muted adm-small">{t.setupOffDatabase}</p>
      <button className="adm-btn block" onClick={recheck} disabled={busy}>
        {busy ? t.rechecking : t.recheck}
      </button>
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
  onRestart: (err?: unknown) => void;
}) {
  const t = useMessages(adminMessages);
  const [code, setCode] = useState('');
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState<unknown>(null);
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
      if (n >= 5) onRestart(localError('TOO_MANY_CODES'));
      else setError(err);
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
        <p className="adm-muted">{t.totpLead}</p>
      )}
      <label className="adm-check">
        <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
        {t.totpRemember}
      </label>
      <p className="adm-muted adm-small adm-tight">{t.totpRememberHelp}</p>
      <label className="adm-field">
        <span>{setup ? t.totpCodeSetup : t.totpCode}</span>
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
          aria-label={t.totpCodeLabel}
        />
      </label>
      <ErrorBox error={error} />
      <button className="adm-btn primary block" disabled={busy || code.length !== 6}>
        {busy ? t.totpVerifying : setup ? t.totpFinishSetup : t.signIn}
      </button>
      <button type="button" className="adm-link" onClick={() => onRestart()}>
        {t.totpRestart}
      </button>
    </form>
  );
}

function SetupInfo({ secret, otpauthUri }: { secret: string; otpauthUri: string }) {
  const t = useMessages(adminMessages);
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
      <p>{rich(t.totpSetupLead((text) => <b>{text}</b>))}</p>
      <div className="adm-qr">
        {qr ? <img src={qr} alt={t.qrAlt} width={220} height={220} /> : qrError ? <span>{t.qrFailed}</span> : <span>{t.qrWorking}</span>}
      </div>
      <div className="adm-secret">
        <code>{grouped}</code>
        <CopyButton text={secret} label={t.copyKey} />
      </div>
      <p className="adm-muted adm-small">{t.totpType}</p>
    </div>
  );
}
