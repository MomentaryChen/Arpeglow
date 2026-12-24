import { useId } from 'react';
import { SOURCE_INSTRUMENTS } from '@arpeglow/midi-core/songLibrary';
import { SOURCE_LABELS, type SourceInstrument } from './sourcePresets';
import type { StringKind } from './stringTranscribe';

/** 「影片裡的樂器」：決定轉譜的後處理（sourcePresets.ts）。選音檔與修正兩個畫面各有一份，互不影響 */
export function SourcePicker({ source, stringKind, onChange, disabled = false }: { source: SourceInstrument; stringKind: StringKind | null; onChange: (s: SourceInstrument) => void; disabled?: boolean }) {
  const name = useId();
  return (
    <div className="tx-source">
      <span className="tx-label">影片裡的樂器</span>
      <span className="toggle-group" role="radiogroup" aria-label="影片裡的樂器">
        {SOURCE_INSTRUMENTS.map((s) => (
          <label key={s}>
            <input type="radio" name={name} checked={source === s} disabled={disabled} onChange={() => onChange(s)} />{' '}
            {/* 烏克麗麗模式：烏克麗麗也用吉他的設定 */}
            {s === 'guitar' && stringKind === 'ukulele' ? '吉他、烏克麗麗' : SOURCE_LABELS[s]}
          </label>
        ))}
      </span>
      <span className="tx-hint">
        {source === 'guitar'
          ? stringKind
            ? '會移除較弱的八度、十二度泛音；轉完也能切換，不用重跑'
            : '會移除較弱的八度、十二度泛音；存到我的曲子後，在吉他模式的 TAB 指彈打開會照原譜彈'
          : '依樂器調整轉譜的後處理，轉完也能切換，不用重跑'}
      </span>
    </div>
  );
}
