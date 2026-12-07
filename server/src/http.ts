import type { FastifyInstance } from 'fastify';

/**
 * Fastify 的 ajv 設定（傳給 Fastify({ ajv })）。
 * 關掉預設的型別轉換、移除多餘欄位與填預設值：JSON Schema 只用來「驗證」，不能偷偷改 body
 * （例如 coerceTypes 會把數字 12345678901 或 ['abc'] 轉成字串而通過檢查）。
 */
export const ajvOptions = {
  customOptions: { coerceTypes: false, removeAdditional: false, useDefaults: false },
} as const;

/** 修改類請求一律帶 Content-Type: application/json；沒有 body 的（登出、停用…）也要能通過 */
export function allowEmptyJsonBody(app: FastifyInstance) {
  const defaultJsonParser = app.getDefaultJsonParser('error', 'error');
  app.removeContentTypeParser('application/json');
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (req, body, done) => {
    if (body === '') return done(null, undefined);
    defaultJsonParser(req, body as string, done);
  });
}
