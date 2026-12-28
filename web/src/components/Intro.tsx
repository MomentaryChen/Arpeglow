import { useEffect, type ComponentType } from 'react';
import type { InstrumentProfile } from '@arpeglow/midi-core/instrumentProfiles';
import { lazyByLocale } from '../i18n/localeFiles';
import { useInstrument } from '../instrumentMode';
import type { SiteConfig } from '../types';

/** 內文每種語言一份（intro/Intro.<語言>.tsx），只下載目前語言的那一份 */
const IntroContent = lazyByLocale(import.meta.glob<{ default: ComponentType<{ name: string; profile: InstrumentProfile }> }>('./intro/Intro.*.tsx'));
// 這個檔案一到就接著下載內文，不等畫面
IntroContent.preload();

/**
 * 網站介紹（/intro）。譜就是頁面：第一眼是這把琴的練習畫面，不是一段說明。
 * 三種樂器各有自己的開頭、順序與示意圖（intro/ 的 PianoIntro、StringIntro，每種語言一份）；隱私、常見問題與原始碼公開在後面。
 * 各段的 id 是別的頁面會連過來的錨點（例如 /intro#open-source），不要改。
 */
export function IntroPage({ config }: { config: SiteConfig }) {
  const { profile } = useInstrument();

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
      <IntroContent name={config.siteName} profile={profile} />
    </article>
  );
}
