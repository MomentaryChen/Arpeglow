import { lazy, Suspense, useState } from 'react';
import type { Finding, SheetCheck } from '@arpeglow/midi-core/sheetCheck';
import { applyTextEdits } from '@arpeglow/midi-core/chordTokens';
import type { SheetInstrument } from '@arpeglow/midi-core/chordSheetStore';
import { Icon } from '../components/Icon';
import './sheetCheck.css';
import { useMessages, withMessages } from '../i18n';
import { findingText, sheetCheckMessages } from './sheetCheck.messages';

/** 用到才下載 */
const ChordAiPanel = lazy(withMessages(() => import('./ChordAiPanel'), 'chords/chordAiPanel'));

/** 一次先列幾項要確認的，避免貼到壞掉的譜時整頁都是 */
const FIRST = 6;
/** 上下排的版面（手機、平板直放）先收成一行，不把儲存按鈕推遠 */
const STACKED = '(max-width: 860px)';

/** 改了什麼：按了哪一項的一鍵修改，或套用了幾項 AI 建議 */
export type SheetChange = { finding: Finding } | { aiEdits: number };

interface Props {
  text: string;
  check: SheetCheck;
  instrument?: SheetInstrument;
  /** 可以還原的上一次修改（一鍵修改或 AI 校正） */
  undo: { change: SheetChange; onUndo: () => void } | null;
  /** 換成改過的譜 */
  onChange: (next: string, change: SheetChange) => void;
  /** 在編輯框裡選取原文的一段 */
  onLocate: (start: number, end: number) => void;
}

/** 編輯頁預覽下面的「檢查」：先列自動檢查的結果，再讓使用者選擇要不要請 AI 看一次 */
export function SheetCheckPanel({ text, check, instrument, undo, onChange, onLocate }: Props) {
  const t = useMessages(sheetCheckMessages);
  const [startOpen] = useState(() => !matchMedia(STACKED).matches);
  const [all, setAll] = useState(false);
  const [ai, setAi] = useState(false);
  const checks = check.findings.filter((f) => f.level === 'check');
  const hints = check.findings.filter((f) => f.level === 'hint');
  const shown = all ? checks : checks.slice(0, FIRST);

  const row = (f: Finding) => {
    const { title, detail, fix } = findingText(t, f);
    return (
      <li key={f.id}>
        <div className="chk-text">
          <p className="chk-title">
            {f.place && (
              <button type="button" className="chk-place" onClick={() => onLocate(f.place!.start, f.place!.end)} aria-label={t.goToLine(f.place.lineNo)}>
                {t.line(f.place.lineNo)}
              </button>
            )}
            <strong>{title}</strong>
          </p>
          <p>{detail}</p>
        </div>
        {f.fix && (
          <button type="button" className="btn" onClick={() => onChange(applyTextEdits(text, f.fix!.edits), { finding: f })}>
            {fix}
          </button>
        )}
      </li>
    );
  };

  const undoAi = !!undo && 'aiEdits' in undo.change;
  const undoBar = undo && (
    <p className="chk-undo" role="status">
      {'aiEdits' in undo.change ? t.aiApplied(undo.change.aiEdits) : findingText(t, undo.change.finding).fixed}
      <button type="button" className="btn" onClick={undo.onUndo}>
        {t.undo}
      </button>
    </p>
  );

  return (
    <details className="sheet-check" open={startOpen} data-testid="sheet-check">
      <summary>
        {checks.length > 0 && <Icon name="warn" size={20} />}
        <strong>{t.heading}</strong>
        <span data-testid="sheet-check-summary">{t.summary(checks.length, hints.length)}</span>
        <span className="chk-arrow">
          <Icon name="down" size={18} />
        </span>
      </summary>
      <div className="chk-body">
        {!undoAi && undoBar}
        {checks.length > 0 && (
          <section aria-label={t.checks}>
            <ul className="chk-list" data-testid="sheet-check-checks">
              {shown.map(row)}
            </ul>
            {shown.length < checks.length && (
              <button type="button" className="btn chk-more" onClick={() => setAll(true)}>
                {t.more(checks.length - shown.length)}
              </button>
            )}
          </section>
        )}
        {hints.length > 0 && (
          <section aria-label={t.hints}>
            <ul className="chk-list chk-hints" data-testid="sheet-check-hints">
              {hints.map(row)}
            </ul>
          </section>
        )}
        <p className="chk-note">{t.note}</p>
        {ai ? (
          <Suspense fallback={<p role="status">{t.loading}</p>}>
            <ChordAiPanel text={text} instrument={instrument} onApply={(next, aiEdits) => onChange(next, { aiEdits })} />
            {/* 剛才按的「套用」在這裡，還原也放在旁邊 */}
            {undoAi && undoBar}
          </Suspense>
        ) : (
          <button type="button" className="btn" onClick={() => setAi(true)}>
            {t.askAi}
          </button>
        )}
      </div>
    </details>
  );
}
