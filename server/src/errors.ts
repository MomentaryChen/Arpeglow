import type { FastifyReply, FastifyRequest, FastifySchemaValidationError } from 'fastify';
import { LimitError } from './limits.js';
import { YouTubeError } from './youtube.js';

/**
 * 給介面翻譯用的附加欄位（docs/i18n.md「Codes and parameters」）。只增加、不取代：舊的網頁只看 error 與 message。
 * detail：同一個 error 有好幾種意思時更明確的代碼；params：句子裡的數字或名稱
 */
export interface ErrorExtra {
  detail?: string;
  params?: Record<string, string | number>;
}

declare module 'fastify' {
  interface FastifyContextConfig {
    /**
     * 未預期錯誤只回 { error: 'INTERNAL' }、不帶 message。
     * 這些路由以前用 try/catch + dbError() 處理錯誤，保留當時的回應格式（前端會顯示「請求失敗（500）」）。
     */
    bareInternalError?: boolean;
  }
}

/**
 * 可預期的錯誤：路由直接 throw，由全域錯誤處理器回 { error: code, message? }。
 * 沒給 message 時回應裡就沒有 message 欄位（例如 INVALID_VISITOR_ID）。
 */
export class AppError extends Error {
  readonly status: number;
  /** Fastify 處理 schema 驗證錯誤時會讀寫 statusCode / code，所以要是一般可寫屬性 */
  statusCode: number;
  code: string;
  readonly publicMessage: string | undefined;
  readonly extra: ErrorExtra;

  constructor(status: number, code: string, message?: string, extra: ErrorExtra = {}) {
    super(message ?? code);
    this.name = 'AppError';
    this.status = status;
    this.statusCode = status;
    this.code = code;
    this.publicMessage = message;
    this.extra = extra;
  }

  body(): { error: string; message?: string } & ErrorExtra {
    return { error: this.code, ...this.extra, ...(this.publicMessage === undefined ? {} : { message: this.publicMessage }) };
  }
}

/** 資料庫與 YouTube 的既有錯誤（以 message 當代碼的 Error、YouTubeError）轉成 AppError；其他回 null */
export function toAppError(err: unknown): AppError | null {
  if (err instanceof AppError) return err;
  if (err instanceof YouTubeError) return new AppError(err.status, err.code, err.message, err.extra);
  const msg = (err as Error | undefined)?.message;
  if (msg === 'DATABASE_DISABLED' || msg === 'DATABASE_UNAVAILABLE') return new AppError(503, msg, '資料庫未設定或無法連線');
  if (msg === 'VIDEO_NOT_FOUND') return new AppError(404, msg, '找不到這部影片');
  if (msg === 'YOUTUBE_API_KEY_MISSING') return new AppError(503, msg);
  return null;
}

/** 全域錯誤處理器（index.ts 以 app.setErrorHandler 註冊） */
export function errorHandler(
  err: Error & { statusCode?: number; code?: string },
  req: FastifyRequest,
  reply: FastifyReply,
) {
  if (err instanceof LimitError) {
    reply.header('Retry-After', String(err.retryAfterSec));
    return reply.code(err.status).send({ error: err.code, ...(err.detail ? { detail: err.detail } : {}), message: err.message, retryAfterSec: err.retryAfterSec });
  }
  // YouTubeError 的 API_KEY_INVALID 是 500，所以要在下面「< 500」判斷之前處理
  const known = toAppError(err);
  if (known) return reply.code(known.status).send(known.body());
  const status = err.statusCode;
  if (status && status < 500) return reply.code(status).send({ error: err.code ?? 'BAD_REQUEST', message: err.message });
  req.log.error(err);
  if (req.routeOptions?.config?.bareInternalError) return reply.code(500).send({ error: 'INTERNAL' });
  return reply.code(500).send({ error: 'INTERNAL', message: '伺服器發生錯誤' });
}

/**
 * 路由層級的 schemaErrorFormatter：把 JSON Schema 驗證失敗轉成既有的錯誤代碼與訊息（前端依賴這些代碼）。
 * fields 依「原本手寫檢查的順序」排列；失敗的欄位找不到對應時（例如 body 不是物件）用第一個。
 * schema 要用 allOf 依同樣順序逐欄檢查，ajv 才會回報「第一個」失敗的欄位。
 */
export function fieldErrors(fields: Array<[field: string, error: () => AppError]>) {
  return (errors: FastifySchemaValidationError[]): Error => {
    const e = errors[0];
    const params = (e?.params ?? {}) as { missingProperty?: string };
    const field = e?.instancePath ? e.instancePath.split('/')[1] : params.missingProperty;
    const hit = fields.find(([f]) => f === field) ?? fields[0];
    return hit[1]();
  };
}
