import { useEffect, useRef, useState, type ReactNode } from 'react';
import { formatList } from '../../format';
import { getMessages, rich, useMessages } from '../../i18n';
import { demoMediaUrl } from '../../demoMedia';
import { REPO_URL } from '../GitHubIcon';
import { PROVIDERS, type ProviderId } from '../../transcribe/aiProviders';
import { introMessages } from './messages';

/** 介紹頁三種樂器、每種語言共用的零件：步驟、示範短片、目錄、「示意」標籤、第三方元件的表格 */

/** 執行時用到的第三方元件，用途在目錄的 thirdParty；更新依賴時請一併確認授權 */
const THIRD_PARTY = [
  { id: 'basicPitch', name: 'Spotify Basic Pitch', url: 'https://github.com/spotify/basic-pitch-ts', license: 'Apache-2.0' },
  { id: 'tensorflow', name: 'TensorFlow.js', url: 'https://github.com/tensorflow/tfjs', license: 'Apache-2.0' },
  { id: 'react', name: 'React', url: 'https://react.dev/', license: 'MIT' },
  { id: 'vexflow', name: 'VexFlow', url: 'https://www.vexflow.com/', license: 'MIT' },
  { id: 'bravura', name: 'Bravura', url: 'https://github.com/steinbergmedia/bravura', license: 'SIL OFL 1.1' },
  { id: 'toneMidi', name: '@tonejs/midi', url: 'https://github.com/Tonejs/Midi', license: 'MIT' },
  { id: 'alphaTab', name: 'alphaTab', url: 'https://github.com/CoderLine/alphaTab', license: 'MPL-2.0' },
  { id: 'qrcode', name: 'node-qrcode', url: 'https://github.com/soldair/node-qrcode', license: 'MIT' },
  { id: 'fastify', name: 'Fastify', url: 'https://fastify.dev/', license: 'MIT' },
  { id: 'postgres', name: 'node-postgres', url: 'https://node-postgres.com/', license: 'MIT' },
  { id: 'salamander', name: 'Salamander Grand Piano V3', by: 'Alexander Holm', url: 'https://github.com/Tonejs/audio/tree/master/salamander', license: 'CC BY 3.0' },
] as const;

export function ext(href: string, children: ReactNode) {
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}

/**
 * GitHub raw 把 mp4 回成 application/octet-stream，而且帶 nosniff，瀏覽器不會當影片播。
 * 檔案不大，整份抓下來改成 video/mp4 的 Blob 再播。海報圖是 jpg，raw 會給正確的圖片類型，可以直接當 poster。
 */
export function DemoClip({ file, label }: { file: string; label: string }) {
  const t = useMessages(introMessages);
  const ref = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const src = demoMediaUrl(REPO_URL, `${file}.mp4`);
  const poster = demoMediaUrl(REPO_URL, `${file}.jpg`);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const ac = new AbortController();
    let objectUrl = '';
    let alive = true;
    (async () => {
      try {
        const res = await fetch(src, { signal: ac.signal, referrerPolicy: 'no-referrer' });
        if (!res.ok) throw new Error(String(res.status));
        const buf = await res.arrayBuffer();
        if (!alive) return;
        objectUrl = URL.createObjectURL(new Blob([buf], { type: 'video/mp4' }));
        video.src = objectUrl;
        setState('ready');
      } catch (e) {
        if ((e as Error).name === 'AbortError') return;
        if (alive) setState('failed');
      }
    })();
    return () => {
      alive = false;
      ac.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src]);

  return (
    <figure className="intro-demo">
      <video ref={ref} poster={poster} controls muted loop playsInline preload="none" aria-label={label} />
      {state === 'failed' && (
        <p className="intro-demo-status muted small">
          {rich(t.clipFailed((text) => ext(src, text)))}
        </p>
      )}
    </figure>
  );
}

export function Steps({ items }: { items: [title: string, body: ReactNode][] }) {
  return (
    <ol className="intro-steps">
      {items.map(([title, body]) => (
        <li key={title}>
          <strong>{title}</strong>
          <div>{body}</div>
        </li>
      ))}
    </ol>
  );
}

export type TocItem = [id: string, label: string];

/** 本頁目錄：桌面上的一排書籤 */
export function Toc({ items }: { items: TocItem[] }) {
  return (
    <nav className="in-toc" aria-label={useMessages(introMessages).toc}>
      {items.map(([id, label]) => (
        <a key={id} href={`#${id}`}>
          {label}
        </a>
      ))}
    </nav>
  );
}

/** 編出來的成績、判定一定要掛這個 */
export function Sample({ children }: { children?: ReactNode }) {
  return (
    <p className="in-sample">
      <b>{useMessages(introMessages).sample}</b> {children}
    </p>
  );
}

export function Faq({ items }: { items: [q: string, a: ReactNode][] }) {
  return (
    <section id="faq" className="in-sheet">
      <h2>{useMessages(introMessages).faq}</h2>
      {items.map(([q, a]) => (
        <details key={q}>
          <summary>{q}</summary>
          <p>{a}</p>
        </details>
      ))}
    </section>
  );
}

export function ThirdPartyTable() {
  const t = useMessages(introMessages);
  return (
    <div className="os-table-wrap">
      <table className="os-table">
        <thead>
          <tr>
            <th>{t.thirdPartyName}</th>
            <th>{t.thirdPartyUse}</th>
            <th>{t.thirdPartyLicense}</th>
          </tr>
        </thead>
        <tbody>
          {THIRD_PARTY.map((p) => (
            <tr key={p.id}>
              <td>{ext(p.url, 'by' in p ? t.nameBy(p.name, p.by) : p.name)}</td>
              <td>{t.thirdParty[p.id]}</td>
              <td>
                <code>{p.license}</code>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** 「AI 校正」能選的服務，讀 PROVIDERS：加減服務時不用改介紹頁 */
export function aiServiceNames(): string {
  const names: Partial<Record<ProviderId, string>> = getMessages(introMessages).aiNames;
  return formatList(PROVIDERS.map((p) => names[p.id] ?? p.label));
}
