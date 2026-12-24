import { useEffect } from 'react';
import { useInstrument } from '../instrumentMode';
import type { SiteConfig } from '../types';
import { PianoIntro } from './intro/PianoIntro';
import { StringIntro } from './intro/StringIntro';
import './intro/intro.css';

/**
 * 網站介紹（/intro）。譜就是頁面：第一眼是這把琴的練習畫面，不是一段說明。
 * 三種樂器各有自己的開頭、順序與示意圖（intro/PianoIntro、intro/StringIntro）；隱私、常見問題與原始碼公開在後面。
 * 各段的 id 是別的頁面會連過來的錨點（例如 /intro#open-source），不要改。
 */
export function IntroPage({ config }: { config: SiteConfig }) {
  const { profile } = useInstrument();
  const name = config.siteName;

  // 從其他頁面連到 /intro#xxx 時，捲到該段落（navigate 會先捲回頂端）
  useEffect(() => {
    const toHash = () => {
      const id = decodeURIComponent(location.hash.slice(1));
      if (id) requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView());
    };
    toHash();
    addEventListener('popstate', toHash);
    return () => removeEventListener('popstate', toHash);
  }, []);

  // .on-desk：這一頁自己在桌面上擺紙（styles.css 的 .page）
  return (
    <article className="intro on-desk" data-instrument={profile.id}>
      {profile.mode === 'chords' ? <StringIntro name={name} profile={profile} /> : <PianoIntro name={name} />}
    </article>
  );
}
