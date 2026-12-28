/** 伺服器回的代碼 → 目錄裡的句子（docs/i18n.md「Codes and parameters」） */
export type Params = Record<string, string | number>;

/** 伺服器附加的欄位：detail 比代碼更明確，params 是句子裡的數字或名稱。舊的伺服器沒有 */
export interface Coded {
  detail?: string;
  params?: Params;
}

/** 先找 detail 再找 code；都沒有、或句子要的 params 沒給，回 undefined（由呼叫的地方用伺服器的 message） */
export function codeText(table: Record<string, string | ((p: Params) => string)>, code = '', { detail = '', params }: Coded = {}): string | undefined {
  const text = table[detail] ?? table[code];
  return typeof text === 'function' ? params && text(params) : text;
}
