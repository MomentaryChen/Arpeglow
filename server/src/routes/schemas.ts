/**
 * 路由共用的 JSON Schema 片段。
 * Fastify 的 ajv 已關掉型別轉換（見 http.ts），所以 type: 'string' 不會把數字或 ['x'] 轉成字串。
 */

/** 訪客 ID：UUID，大小寫皆可（與 analytics.isVisitorId 相同） */
export const visitorIdSchema = {
  type: 'string',
  pattern: '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$',
} as const;

/** YouTube 影片 ID：11 碼 [A-Za-z0-9_-] */
export const videoIdSchema = { type: 'string', pattern: '^[A-Za-z0-9_-]{11}$' } as const;

/**
 * 依序檢查的必填欄位：body 必須是物件，欄位依陣列順序逐一檢查，第一個失敗的欄位就是回報的錯誤。
 * （ajv 會先檢查所有 required 再檢查 properties，所以用 allOf 拆開才能保留手寫檢查的順序）
 * 沒列出的欄位不檢查、不移除。
 */
export function orderedRequired(fields: Array<[name: string, schema: object]>) {
  return {
    type: 'object',
    allOf: fields.map(([name, schema]) => ({ required: [name], properties: { [name]: schema } })),
  };
}
