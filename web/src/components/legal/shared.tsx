import { useState, type ReactNode } from 'react';
import { deleteMyData, peekVisitorId } from '../../api';
import { formatList } from '../../format';
import { getMessages, rich, useMessages } from '../../i18n';
import { Link } from '../../router';
import { PROVIDERS, type ProviderId } from '../../transcribe/aiProviders';
import type { SiteConfig } from '../../types';
import { legalMessages } from './messages';
import './legal.css';

/**
 * 法律頁面每種語言共用的零件。
 * 營運者名稱、聯絡信箱、準據法一律從後端設定讀取，未設定時顯示明顯的「未設定」，不自行編造。
 */

export const YT_TERMS = 'https://www.youtube.com/t/terms';
export const GOOGLE_PRIVACY = 'http://www.google.com/policies/privacy';

export function Missing({ what }: { what: 'contactEmail' | 'operatorName' | 'effectiveDate' | 'governingLaw' }) {
  return <span className="missing">{useMessages(legalMessages).missing[what]}</span>;
}

export function Contact({ config }: { config: SiteConfig }) {
  return config.contactEmail ? <a href={`mailto:${config.contactEmail}`}>{config.contactEmail}</a> : <Missing what="contactEmail" />;
}

export function Operator({ config }: { config: SiteConfig }) {
  return config.operatorName ? <>{config.operatorName}</> : <Missing what="operatorName" />;
}

/** 外框。translated：這一份是譯文，最上面說明以中文版為準 */
export function Page({ title, config, translated, children }: { title: string; config: SiteConfig; translated?: boolean; children: ReactNode }) {
  const t = useMessages(legalMessages);
  return (
    <article className="legal">
      <h1>{title}</h1>
      {translated && (
        <p className="legal-translation" role="note">
          {rich(
            t.translationNotice((text) => (
              <a href={`${location.pathname}?lang=zh-TW`} hrefLang="zh-TW">
                {text}
              </a>
            )),
          )}
        </p>
      )}
      <p className="muted small">{rich(t.effectiveDate<ReactNode>(config.legalEffectiveDate ?? <Missing what="effectiveDate" />))}</p>
      {children}
      <p className="muted small">
        <Link to="/">{t.backHome}</Link>
      </p>
    </article>
  );
}

/** 「AI 校正」每個服務由哪裡的公司營運：政策分開列出，加服務時一定要填 */
const OPERATED_IN: Record<ProviderId, 'us' | 'cn'> = {
  anthropic: 'us',
  openai: 'us',
  gemini: 'us',
  xai: 'us',
  openrouter: 'us',
  bailian: 'cn',
  deepseek: 'cn',
};

/** 「AI 校正」能選的服務，依營運地列出 */
export function aiServicesIn(place: 'us' | 'cn'): string {
  const t = getMessages(legalMessages);
  const names: Partial<Record<ProviderId, { label: string; company: string }>> = t.aiNames;
  return formatList(
    PROVIDERS.filter((p) => OPERATED_IN[p.id] === place).map((p) => {
      const { label, company } = names[p.id] ?? p;
      return label === company ? label : t.aiService(label, company);
    }),
  );
}

/** 記住的 API key 存在哪些 localStorage 項目 */
export function AiKeyNames({ separator }: { separator: string }) {
  return PROVIDERS.map((p, i) => (
    <span key={p.id}>
      {i > 0 && separator}
      <code>yt2midi.aiKey.{p.id}</code>
    </span>
  ));
}

/** 隱私權政策第 7 條：這個瀏覽器的匿名 ID 與刪除它的紀錄 */
export function useDeleteMyData() {
  const t = useMessages(legalMessages);
  const [result, setResult] = useState<{ events: number; players: number } | 'failed' | null>(null);
  const [vid, setVid] = useState(() => peekVisitorId());

  async function onDelete() {
    if (!confirm(t.deleteConfirm)) return;
    try {
      const r = await deleteMyData();
      setResult({ events: r.events, players: r.practicePlayers ?? 0 });
      setVid(peekVisitorId());
    } catch {
      setResult('failed');
    }
  }

  const note = result && (result === 'failed' ? t.deleteFailed : t.deleteDone(result.events, result.players));
  return { vid, note, onDelete };
}

export function DeleteButton({ onClick }: { onClick: () => void }) {
  return <button onClick={onClick}>{useMessages(legalMessages).deleteMine}</button>;
}
