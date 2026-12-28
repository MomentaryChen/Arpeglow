import type { CatalogLoader } from '@arpeglow/midi-core/i18n';

/** Metro 的 require.context 回傳的東西裡，這裡用到的部分 */
export interface CatalogFiles {
  (file: string): { default: unknown };
  keys(): string[];
}

/**
 * 照名稱找目錄檔，跟網頁同樣的規則（docs/i18n.md「Files and namespaces」）：
 * 'stage' → stage/messages.<語言>.ts；'screens/home' → screens/home.messages.<語言>.ts；'core/…' 在 midi-core。
 */
export const catalogLoader =
  (app: CatalogFiles, core: CatalogFiles): CatalogLoader =>
  async (ns, locale) => {
    const files = ns.startsWith('core/') ? core : app;
    const base = `./${ns.replace(/^core\//, '')}`;
    const file = files.keys().find((f) => f === `${base}/messages.${locale}.ts` || f === `${base}.messages.${locale}.ts`);
    if (!file) throw new Error(`no ${locale} catalog for ${ns}`);
    return files(file).default;
  };
