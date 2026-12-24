import { useEffect, useState, type FormEvent } from 'react';
import { useMessages } from '../../i18n';
import { adminMessages } from '../messages';
import { adminApi } from '../api';
import { rich } from '../../i18n';
import type { SettingItem, SettingsResponse, SettingValue } from '../types';
import { SearchTemplatesEditor } from '../SearchTemplatesEditor';
import { PageHeader, ErrorBox, fmtTime, textOf, useConfirm, useLoad } from '../ui';

const SECRETS: (keyof SettingsResponse['secrets'])[] = ['youtubeApiKey', 'adminToken', 'database'];

export function Settings() {
  const t = useMessages(adminMessages);
  const data = useLoad(() => adminApi.settings(), []);

  function replace(item: SettingItem) {
    data.setData((d) => (d ? { ...d, items: d.items.map((x) => (x.key === item.key ? item : x)) } : d));
  }

  return (
    <div className="adm-stack">
      <PageHeader tab="settings">
        <button className="adm-btn" onClick={() => void data.reload()}>
          {t.refresh}
        </button>
      </PageHeader>
      <p className="adm-muted adm-small adm-tight">{t.settingsHelp}</p>
      <ErrorBox error={data.error} />
      {data.loading && !data.data && <div className="adm-muted">{t.loading}</div>}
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
            <h3>{t.secretsTitle}</h3>
            <p className="adm-muted adm-small">{t.secretsHelp}</p>
            <ul className="adm-secrets">
              {SECRETS.map((k) => (
                <li key={k}>
                  <span>{t.secrets[k]}</span>
                  {data.data!.secrets[k] ? <span className="adm-tag ok">{t.secretSet}</span> : <span className="adm-tag">{t.secretUnset}</span>}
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
  const t = useMessages(adminMessages);
  const confirm = useConfirm();
  // 名稱與說明照 key 查；目錄還沒有的設定用伺服器給的
  const { label, description } = (t.settings as Record<string, { label: string; description: string } | undefined>)[item.key] ?? item;
  const [value, setValue] = useState(toInput(item.value));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => setValue(toInput(item.value)), [item.value]);
  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(false), 2000);
    return () => clearTimeout(timer);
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
        title: t.consentTitle,
        message: t.consentConfirm,
        confirmLabel: t.consentButton,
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
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function reset() {
    const ok = await confirm({
      title: t.settingReset,
      message: item.default == null ? t.settingResetToUnset(label) : rich(t.settingResetConfirm(label, <code>{String(item.default)}</code>)),
      confirmLabel: t.settingReset,
    });
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      onSaved(await adminApi.resetSetting(item.key));
      setSaved(true);
    } catch (err) {
      setError(err);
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
          {label}
        </label>
        <span className={`adm-tag src-${item.source}`}>{textOf(t.sources, item.source)}</span>
        {!item.live && <span className="adm-tag warn">{t.needsRestart}</span>}
        <code className="adm-muted adm-small">{item.key}</code>
      </div>
      {description && <p className="adm-muted adm-small adm-tight">{description}</p>}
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
          {busy ? t.saving : saved ? t.saved : t.save}
        </button>
        {dirty && (
          <button type="button" className="adm-btn" onClick={() => setValue(toInput(item.value))} disabled={busy}>
            {t.cancel}
          </button>
        )}
        {item.source === 'db' && (
          <button type="button" className="adm-btn" onClick={reset} disabled={busy}>
            {t.settingReset}
          </button>
        )}
      </div>
      <div className="adm-small adm-muted">
        {t.settingDefault(item.default == null || item.default === '' ? null : String(item.default))}
        {isInt && (item.min != null || item.max != null) && ` · ${t.settingRange(String(item.min ?? '…'), String(item.max ?? '…'))}`}
        {item.source === 'db' && item.updatedAt && ` · ${t.changedBy(item.updatedBy ?? '?', fmtTime(item.updatedAt))}`}
      </div>
      <ErrorBox error={error} />
    </form>
  );
}
