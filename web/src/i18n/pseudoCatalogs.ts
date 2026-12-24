import { pseudo } from '@arpeglow/midi-core/i18nPseudo';

/** 測試用的假語言：由 zh-TW 目錄產生。只有開發伺服器會載入（見 index.ts） */
const files = import.meta.glob<unknown>(['../**/*messages.zh-TW.ts', '../../../packages/midi-core/src/**/*messages.zh-TW.ts'], {
  import: 'default',
});

export async function loadPseudo(ns: string): Promise<unknown> {
  const base = ns.startsWith('core/') ? `../../../packages/midi-core/src/${ns.slice(5)}` : `../${ns}`;
  const file = files[`${base}/messages.zh-TW.ts`] ?? files[`${base}.messages.zh-TW.ts`];
  return pseudo(await file());
}
