import type { ReactNode } from 'react';
import { GLYPHS, type GlyphName } from './glyphs';
import './art.css';

/** 示範譜共用的小零件。座標單位都是「譜線的一格」，由外層 SVG 的 viewBox 放大到紙的寬度 */

export function Glyph({ name, x, y }: { name: GlyphName; x: number; y: number }) {
  return <path className="art-ink" transform={`translate(${x} ${y})`} d={GLYPHS[name]} />;
}

export function Lines({ x, y, w, n = 5, gap = 1 }: { x: number; y: number; w: number; n?: number; gap?: number }) {
  return (
    <>
      {Array.from({ length: n }, (_, i) => (
        <line key={i} className="art-staff" x1={x} x2={x + w} y1={y + i * gap} y2={y + i * gap} />
      ))}
    </>
  );
}

export function Bar({ x, y1, y2, final }: { x: number; y1: number; y2: number; final?: boolean }) {
  if (!final) return <line className="art-bar" x1={x} x2={x} y1={y1} y2={y2} />;
  return (
    <>
      <line className="art-bar" x1={x - 0.95} x2={x - 0.95} y1={y1} y2={y2} />
      <rect className="art-ink" x={x - 0.5} y={y1} width={0.5} height={y2 - y1} />
    </>
  );
}

/** 一整張示範譜：寬度跟著紙，內容給螢幕閱讀器一句話 */
export function Sheet({ w, h, label, className, children }: { w: number; h: number; label: string; className?: string; children: ReactNode }) {
  return (
    <svg className={`art${className ? ` ${className}` : ''}`} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label}>
      {children}
    </svg>
  );
}
