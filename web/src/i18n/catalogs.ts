import type { CatalogLoader } from '@arpeglow/midi-core/i18n';

/**
 * 所有預設語言以外的目錄：照檔名自動收集，加目錄或加語言都不用改這裡。
 * 只有用其他語言的人會下載這個檔案（index.ts 用動態 import），每個目錄再各自下載。
 */
const files = import.meta.glob<unknown>(
  [
    '../**/*messages.*.ts',
    '../../../packages/midi-core/src/**/*messages.*.ts',
    '!../**/*messages.zh-TW.ts',
    '!../../../packages/midi-core/src/**/*messages.zh-TW.ts',
    '!**/*.test.ts',
  ],
  { import: 'default' },
);

/** 'tuner' → tuner/messages.<語言>.ts；'chords/sheetCheck' → chords/sheetCheck.messages.<語言>.ts；'core/…' 在 midi-core */
export const loadCatalog: CatalogLoader = (ns, locale) => {
  const base = ns.startsWith('core/') ? `../../../packages/midi-core/src/${ns.slice(5)}` : `../${ns}`;
  const file = files[`${base}/messages.${locale}.ts`] ?? files[`${base}.messages.${locale}.ts`];
  return file ? file() : Promise.reject(new Error(`no ${locale} catalog for ${ns}`));
};
