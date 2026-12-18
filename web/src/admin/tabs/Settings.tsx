import { useEffect, useState, type FormEvent } from 'react';
import { adminApi } from '../api';
import type { SettingItem, SettingsResponse, SettingValue } from '../types';
import { SearchTemplatesEditor } from '../SearchTemplatesEditor';
import { PageHeader, ErrorBox, errorText, fmtTime, useConfirm, useLoad } from '../ui';

const SOURCE_TEXT: Record<SettingItem['source'], string> = { db: '後台設定', env: '環境變數', default: '程式預設' };

const SECRET_TEXT: [keyof SettingsResponse['secrets'], string][] = [
  ['youtubeApiKey', 'YouTube API 金鑰（YOUTUBE_API_KEY）'],
  ['adminToken', '初始化金鑰（ADMIN_TOKEN）'],
  ['database', '資料庫（DATABASE_URL）'],
];

export function Settings() {
  const data = useLoad(() => adminApi.settings(), []);

  function replace(item: SettingItem) {
    data.setData((d) => (d ? { ...d, items: d.items.map((x) => (x.key === item.key ? item : x)) } : d));
  }

  return (
    <div className="adm-stack">
      <PageHeader tab="settings">
        <button className="adm-btn" onClick={() => void data.reload()}>
          重新整理
        </button>
      </PageHeader>
      <p className="adm-muted adm-small adm-tight">
        環境變數是預設值，在這裡修改的值優先。標示「重啟後生效」的設定要重新啟動伺服器才會套用。
      </p>
      <ErrorBox>{data.error}</ErrorBox>
      {data.loading && !data.data && <div className="adm-muted">載入中…</div>}
      {data.data && (
        <>
          <div className="adm-settings">
            {data.data.items
              .filter((item) => item.type !== 'json')
              .map((item) => (
                <SettingRow key={item.key} item={item} onSaved={replace} />
              ))}
          </div>
          {data.data.items
            .filter((item) => item.key === 'searchTemplates')
            .map((item) => (
              <SearchTemplatesEditor key={item.key} item={item} onSaved={replace} />
            ))}
          <section className="adm-panel">
            <h3>機密設定</h3>
            <p className="adm-muted adm-small">機密只能由伺服器的環境變數設定，後台無法查看或修改。</p>
            <ul className="adm-secrets">
              {SECRET_TEXT.map(([k, label]) => (
                <li key={k}>
                  <span>{label}</span>
                  {data.data!.secrets[k] ? <span className="adm-tag ok">已設定</span> : <span className="adm-tag">未設定</span>}
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}

function toInput(v: SettingValue): string {
  return v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
}

function SettingRow({ item, onSaved }: { item: SettingItem; onSaved: (i: SettingItem) => void }) {
  const confirm = useConfirm();
  const [value, setValue] = useState(toInput(item.value));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => setValue(toInput(item.value)), [item.value]);
  useEffect(() => {
    if (!saved) return;
    const t = setTimeout(() => setSaved(false), 2000);
    return () => clearTimeout(t);
  }, [saved]);

  const dirty = value !== toInput(item.value);
  const isInt = item.type === 'int';
  const n = Number(value);
  const invalid =
    isInt &&
    (value.trim() === '' ||
      !Number.isInteger(n) ||
      (item.min != null && n < item.min) ||
      (item.max != null && n > item.max));

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!dirty || invalid || busy) return;
    if (item.key === 'consentVersion') {
      const ok = await confirm({
        title: '變更同意版本',
        message: '變更後，所有訪客下次造訪時都要重新同意服務條款與隱私權政策。確定要變更嗎？',
        confirmLabel: '變更',
      });
      if (!ok) return;
    }
    setBusy(true);
    setError(null);
    try {
      // 後端不接受空字串：清空 = 恢復 env / 預設值
      onSaved(
        !isInt && value.trim() === ''
          ? await adminApi.resetSetting(item.key)
          : await adminApi.updateSetting(item.key, isInt ? n : value.trim()),
      );
      setSaved(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function reset() {
    const ok = await confirm({
      title: '恢復預設',
      message: (
        <>
          確定要把「{item.label}」恢復成{item.default == null ? '未設定' : <>預設值「<code>{String(item.default)}</code>」</>}嗎？
        </>
      ),
      confirmLabel: '恢復預設',
    });
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      onSaved(await adminApi.resetSetting(item.key));
      setSaved(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const inputType = isInt ? 'number' : item.type === 'date' ? 'date' : item.type === 'email' ? 'email' : 'text';
  // string 型別的 min / max 當作長度限制
  const lenProps = item.type === 'string' && item.max != null ? { maxLength: item.max } : {};
  const numProps = isInt ? { min: item.min, max: item.max, step: 1 } : {};

  return (
    <form className="adm-panel adm-setting" onSubmit={save}>
      <div className="adm-setting-head">
        <label htmlFor={`setting-${item.key}`} className="adm-setting-label">
          {item.label}
        </label>
        <span className={`adm-tag src-${item.source}`}>{SOURCE_TEXT[item.source] ?? item.source}</span>
        {!item.live && <span className="adm-tag warn">重啟後生效</span>}
        <code className="adm-muted adm-small">{item.key}</code>
      </div>
      {item.description && <p className="adm-muted adm-small adm-tight">{item.description}</p>}
      <div className="adm-row">
        <input
          id={`setting-${item.key}`}
          className="adm-input grow"
          type={inputType}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-invalid={invalid || undefined}
          {...lenProps}
          {...numProps}
        />
        <button className="adm-btn primary" disabled={!dirty || invalid || busy}>
          {busy ? '儲存中…' : saved ? '已儲存' : '儲存'}
        </button>
        {dirty && (
          <button type="button" className="adm-btn" onClick={() => setValue(toInput(item.value))} disabled={busy}>
            取消
          </button>
        )}
        {item.source === 'db' && (
          <button type="button" className="adm-btn" onClick={reset} disabled={busy}>
            恢復預設
          </button>
        )}
      </div>
      <div className="adm-small adm-muted">
        預設值：{item.default == null || item.default === '' ? '（未設定）' : String(item.default)}
        {isInt && (item.min != null || item.max != null) && ` · 範圍 ${item.min ?? '…'}–${item.max ?? '…'}`}
        {item.source === 'db' && item.updatedAt && ` · ${item.updatedBy ?? '?'} 於 ${fmtTime(item.updatedAt)} 修改`}
      </div>
      <ErrorBox>{error}</ErrorBox>
    </form>
  );
}
