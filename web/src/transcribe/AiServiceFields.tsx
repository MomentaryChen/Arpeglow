import { useState } from 'react';
import { rich, useMessages } from '../i18n';
import { loadAiKey, loadAiSettings, providerOf, PROVIDERS, saveAiKey, saveAiSettings, type ProviderId, type Region } from './aiProviders';
import { aiProvidersMessages } from './aiProviders.messages';
import './aiCorrection.css';

/** 使用者選的 AI 服務、模型與 key；各頁共用同一份保存的設定 */
export function useAiService() {
  const [settings, setSettings] = useState(loadAiSettings);
  const [saved] = useState(() => loadAiKey(settings.provider));
  const [key, setKey] = useState(saved.key);
  const [remember, setRemember] = useState(saved.remembered);
  const provider = providerOf(settings.provider);
  const model = settings.models[provider.id] ?? provider.defaultModel;

  return {
    provider,
    model,
    key,
    remember,
    ready: !!key.trim() && !!model.trim(),
    setKey,
    setModel: (m: string) => setSettings({ ...settings, models: { ...settings.models, [provider.id]: m } }),
    setProvider(id: ProviderId) {
      const s = { ...settings, provider: id };
      setSettings(s);
      saveAiSettings(s);
      const k = loadAiKey(id);
      setKey(k.key);
      setRemember(k.remembered);
    },
    setRemember(on: boolean) {
      setRemember(on);
      // 取消記住要馬上清掉，不等下一次送出
      if (!on) saveAiKey(provider.id, key.trim(), false);
    },
    /** 送出前呼叫：保存設定，回傳給 askAi 的參數 */
    save() {
      // 瀏覽器自動填入、貼上時常帶空白
      const k = key.trim();
      saveAiKey(provider.id, k, remember);
      saveAiSettings(settings);
      return { provider: provider.id, key: k, model: model.trim() };
    },
  };
}

const REGIONS: readonly Region[] = ['us', 'cn'];

interface Props {
  service: ReturnType<typeof useAiService>;
  disabled?: boolean;
  onSwitch?: () => void;
}

/** 選服務、模型、填 key 的欄位。放在 .ai-fix 裡的 form.ai-fix-key（aiCorrection.css） */
export default function AiServiceFields({ service, disabled, onSwitch }: Props) {
  const t = useMessages(aiProvidersMessages);
  const { provider } = service;
  return (
    <>
      <label>
        {t.service}
        <select
          value={provider.id}
          disabled={disabled}
          onChange={(e) => {
            service.setProvider(e.target.value as ProviderId);
            onSwitch?.();
          }}
        >
          {REGIONS.map((region) => (
            <optgroup key={region} label={t.groups[region]}>
              {PROVIDERS.filter((p) => p.region === region).map((p) => (
                <option key={p.id} value={p.id}>
                  {t.option(p.label, p.detail ?? '')}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      <label>
        {t.model}
        <input list={`ai-fix-models-${provider.id}`} value={service.model} disabled={disabled} spellCheck={false} onChange={(e) => service.setModel(e.target.value)} />
        <datalist id={`ai-fix-models-${provider.id}`}>
          {provider.models.map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>
      </label>
      {provider.note && <p className="small ai-fix-wide">{provider.note}</p>}
      <label className="ai-fix-wide">
        <span>
          {rich(
            t.apiKey(
              (text) => (
                <a href={provider.keyUrl} target="_blank" rel="noreferrer">
                  {text}
                </a>
              ),
              provider.label,
            ),
          )}
        </span>
        <input type="password" value={service.key} disabled={disabled} placeholder={provider.keyHint} autoComplete="off" spellCheck={false} onChange={(e) => service.setKey(e.target.value)} />
      </label>
      <label className="check ai-fix-wide">
        <input type="checkbox" checked={service.remember} disabled={disabled} onChange={(e) => service.setRemember(e.target.checked)} />
        {t.remember}
        <span className="muted small">{t.rememberHint}</span>
      </label>
    </>
  );
}
