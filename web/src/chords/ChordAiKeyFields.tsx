/**
 * AI 服務、模型、API key 的欄位。音符校正也有一份一樣的；共用元件（transcribe/AiServiceFields.tsx）進 develop 之後，
 * 這個檔案就換成它。
 */
import { useState } from 'react';
import { loadAiKey, loadAiSettings, providerOf, PROVIDERS, saveAiKey, saveAiSettings, type ProviderId } from '../transcribe/aiProviders';

export function useAiKey() {
  const [settings, setSettings] = useState(loadAiSettings);
  const provider = providerOf(settings.provider);
  const [saved] = useState(() => loadAiKey(settings.provider));
  const [key, setKey] = useState(saved.key);
  const [remember, setRemember] = useState(saved.remembered);
  const model = settings.models[provider.id] ?? provider.defaultModel;
  return {
    provider,
    model,
    key,
    remember,
    ready: !!key.trim() && !!model.trim(),
    setKey,
    setModel: (m: string) => setSettings({ ...settings, models: { ...settings.models, [provider.id]: m } }),
    setRemember: (on: boolean) => {
      setRemember(on);
      // 取消記住要馬上清掉，不等下一次送出
      if (!on) saveAiKey(provider.id, key.trim(), false);
    },
    choose: (id: ProviderId) => {
      const next = { ...settings, provider: id };
      setSettings(next);
      saveAiSettings(next);
      const k = loadAiKey(id);
      setKey(k.key);
      setRemember(k.remembered);
    },
    /** 送出前存起來，回傳要用的值（貼上時常帶空白） */
    commit: () => {
      saveAiKey(provider.id, key.trim(), remember);
      saveAiSettings(settings);
      return { provider: provider.id, key: key.trim(), model: model.trim() };
    },
  };
}

export function ChordAiKeyFields({ ai, disabled }: { ai: ReturnType<typeof useAiKey>; disabled: boolean }) {
  const { provider } = ai;
  return (
    <>
      <label className="chk-field">
        AI 服務
        <select value={provider.id} disabled={disabled} onChange={(e) => ai.choose(e.target.value as ProviderId)}>
          {PROVIDERS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </label>
      <label className="chk-field">
        模型
        <input list={`chk-models-${provider.id}`} value={ai.model} disabled={disabled} spellCheck={false} onChange={(e) => ai.setModel(e.target.value)} />
        <datalist id={`chk-models-${provider.id}`}>
          {provider.models.map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>
      </label>
      <label className="chk-field">
        <span>
          API key（
          <a href={provider.keyUrl} target="_blank" rel="noreferrer">
            到 {provider.label} 建立
          </a>
          ）
        </span>
        <input type="password" value={ai.key} disabled={disabled} placeholder={provider.keyHint} autoComplete="off" spellCheck={false} onChange={(e) => ai.setKey(e.target.value)} />
      </label>
      <label className="chk-tick">
        <input type="checkbox" checked={ai.remember} disabled={disabled} onChange={(e) => ai.setRemember(e.target.checked)} />
        <span>
          記住這把 key
          <small>存在這個瀏覽器裡，共用的電腦請不要勾。沒勾的話，重新整理就會忘記</small>
        </span>
      </label>
    </>
  );
}
