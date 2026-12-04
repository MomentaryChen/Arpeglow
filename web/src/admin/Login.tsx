import { useEffect, useRef, useState, type FormEvent } from 'react';
import { toDataURL } from 'qrcode';
import { AdminApiError, adminApi } from './api';
import type { AdminUser } from './types';
import { CopyButton, ErrorBox, errorText } from './ui';

type Step =
  | { step: 'password' }
  | { step: 'totp'; challengeId: string }
  | { step: 'totp_setup'; challengeId: string; secret: string; otpauthUri: string };

/** login = 一般登入；setup = 還沒有任何管理者，用初始化金鑰建立第一個；setup_disabled = 需要但伺服器沒設 ADMIN_TOKEN */
export type LoginMode = 'login' | 'setup' | 'setup_disabled';

const USERNAME_RE = /^[a-z0-9_.-]{3,32}$/;
const MIN_PASSWORD = 12;

export function Login({
  onDone,
  notice,
  initialMode = 'login',
}: {
  onDone: (u: AdminUser) => void;
  notice?: string | null;
  initialMode?: LoginMode;
}) {
  const [mode, setMode] = useState<LoginMode>(initialMode);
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
    setMode('login'); // 初始化時帳號已建立：之後用帳密登入會再回到 TOTP 設定
    setStep({ step: 'password' }); // 也一併丟掉 secret
    setPassword('');
    setError(msg ?? null);
  }

  return (
    <div className="adm-login">
      <div className="adm-login-card">
        <h1>🎹 管理後台</h1>
        {notice && mode === 'login' && step.step === 'password' && !error && <div className="adm-info">{notice}</div>}
        {step.step !== 'password' ? (
          <TotpStep key={step.challengeId} step={step} onDone={onDone} onRestart={backToPassword} />
        ) : mode === 'setup' ? (
          <SetupForm
            onChallenge={(r) => setStep(r)}
            onCompleted={(msg) => {
              setMode('login');
              setError(msg);
            }}
          />
        ) : mode === 'setup_disabled' ? (
          <SetupDisabled onRecheck={setMode} />
        ) : (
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
  onCompleted: (msg: string) => void;
}) {
  const [setupKey, setSetupKey] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
        onCompleted('已經有管理者了，請直接登入');
        return;
      }
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="adm-form">
      <div>
        <h2>初始化管理者</h2>
        <p className="adm-muted adm-small">
          目前還沒有任何管理者。請建立第一個管理者帳號，建立後這個頁面就會關閉，之後的管理者由後台「管理員」分頁新增。
        </p>
      </div>
      <label className="adm-field">
        <span>初始化金鑰</span>
        <input
          className="adm-input"
          type="password"
          value={setupKey}
          onChange={(e) => setSetupKey(e.target.value)}
          autoComplete="off"
          autoFocus
        />
        <span className="adm-small">伺服器 <code>.env</code> 裡 <code>ADMIN_TOKEN</code> 的值。</span>
      </label>
      <label className="adm-field">
        <span>帳號（3–32 字，小寫英數與 _ . -）</span>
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
        <span>密碼（至少 {MIN_PASSWORD} 字）</span>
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
        <span>確認密碼</span>
        <input
          className="adm-input"
          type="password"
          value={again}
          onChange={(e) => setAgain(e.target.value)}
          autoComplete="new-password"
          aria-invalid={mismatch || undefined}
        />
      </label>
      {badName && <div className="adm-small adm-bad">帳號只能用 3–32 個小寫英數與 _ . -</div>}
      {tooShort && <div className="adm-small adm-bad">密碼至少需要 {MIN_PASSWORD} 字</div>}
      {mismatch && <div className="adm-small adm-bad">兩次輸入的密碼不一樣</div>}
      <ErrorBox>{error}</ErrorBox>
      <button className="adm-btn primary block" disabled={busy || !valid}>
        {busy ? '建立中…' : '下一步：設定兩步驟驗證'}
      </button>
    </form>
  );
}

function SetupDisabled({ onRecheck }: { onRecheck: (m: LoginMode) => void }) {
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
      <h2>尚未設定管理者</h2>
      <p>目前還沒有任何管理者，但網頁初始化功能未啟用。</p>
      <ol className="adm-steps">
        <li>
          在伺服器的 <code>.env</code> 設定 <code>ADMIN_TOKEN</code>（一組夠長的隨機字串）。
        </li>
        <li>重新啟動伺服器。</li>
        <li>回到這個頁面，用 <code>ADMIN_TOKEN</code> 的值當作初始化金鑰建立第一個管理者。</li>
      </ol>
      <p className="adm-muted adm-small">資料庫無法連線時也會出現這個畫面，請一併確認 DATABASE_URL。</p>
      <button className="adm-btn block" onClick={recheck} disabled={busy}>
        {busy ? '檢查中…' : '重新檢查'}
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
