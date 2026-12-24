import { useId } from 'react';
import { SOURCE_INSTRUMENTS } from '@arpeglow/midi-core/songLibrary';
import { useMessages } from '../i18n';
import type { SourceInstrument } from './sourcePresets';
import type { StringKind } from './stringTranscribe';
import { transcribePageMessages } from './transcribePage.messages';

/** 「影片裡的樂器」：決定轉譜的後處理（sourcePresets.ts）。選音檔與修正兩個畫面各有一份，互不影響 */
export function SourcePicker({ source, stringKind, onChange, disabled = false }: { source: SourceInstrument; stringKind: StringKind | null; onChange: (s: SourceInstrument) => void; disabled?: boolean }) {
  const t = useMessages(transcribePageMessages);
  const name = useId();
  return (
    <div className="tx-source">
      <span className="tx-label">{t.sourceLabel}</span>
      <span className="toggle-group" role="radiogroup" aria-label={t.sourceLabel}>
        {SOURCE_INSTRUMENTS.map((s) => (
          <label key={s}>
            <input type="radio" name={name} checked={source === s} disabled={disabled} onChange={() => onChange(s)} />{' '}
            {/* 烏克麗麗模式：烏克麗麗也用吉他的設定 */}
            {s === 'guitar' && stringKind === 'ukulele' ? t.sourceStrings : t.sources[s]}
          </label>
        ))}
      </span>
      <span className="tx-hint">{source !== 'guitar' ? t.sourceHint : stringKind ? t.sourceHintStrings : t.sourceHintGuitar}</span>
    </div>
  );
}
