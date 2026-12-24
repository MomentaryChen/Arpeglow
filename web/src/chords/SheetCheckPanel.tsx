import { lazy, Suspense, useState } from 'react';
import { placeText, type Finding, type SheetCheck } from '@arpeglow/midi-core/sheetCheck';
import { applyTextEdits } from '@arpeglow/midi-core/chordTokens';
import type { SheetInstrument } from '@arpeglow/midi-core/chordSheetStore';
import { Icon } from '../components/Icon';
import './sheetCheck.css';
import { withMessages } from '../i18n';
import { findingText } from './sheetCheck.messages';

/** 用到才下載 */
const ChordAiPanel = lazy(withMessages(() => import('./ChordAiPanel')));

/** 一次先列幾項要確認的，避免貼到壞掉的譜時整頁都是 */
const FIRST = 6;
/** 上下排的版面（手機、平板直放）先收成一行，不把儲存按鈕推遠 */
const STACKED = '(max-width: 860px)';

interface Props {
  text: string;
  check: SheetCheck;
  instrument?: SheetInstrument;
  /** 可以還原的上一次修改（一鍵修改或 AI 校正） */
  undo: { label: string; ai: boolean; onUndo: () => void } | null;
  /** 換成改過的譜；label 是「改了什麼」 */
  onChange: (next: string, label: string, ai: boolean) => void;
  /** 在編輯框裡選取原文的一段 */
  onLocate: (start: number, end: number) => void;
}

/** 編輯頁預覽下面的「檢查」：先列自動檢查的結果，再讓使用者選擇要不要請 AI 看一次 */
export function SheetCheckPanel({ text, check, instrument, undo, onChange, onLocate }: Props) {
  const [startOpen] = useState(() => !matchMedia(STACKED).matches);
  const [all, setAll] = useState(false);
  const [ai, setAi] = useState(false);
  const checks = check.findings.filter((f) => f.level === 'check');
  const hints = check.findings.filter((f) => f.level === 'hint');
  const shown = all ? checks : checks.slice(0, FIRST);
  const summary = [checks.length && `${checks.length} 個地方要確認`, hints.length && `${hints.length} 個小提醒`].filter(Boolean).join('、') || '沒有發現問題';

  const row = (f: Finding) => (
    <li key={f.id}>
      <div className="chk-text">
        <p className="chk-title">
          {f.place && (
            <button type="button" className="chk-place" onClick={() => onLocate(f.place!.start, f.place!.end)} aria-label={`到${placeText(f)}`}>
              {placeText(f)}
            </button>
          )}
          <strong>{findingText(f).title}</strong>
        </p>
        <p>{findingText(f).detail}</p>
      </div>
      {f.fix && (
        <button type="button" className="btn" onClick={() => onChange(applyTextEdits(text, f.fix!.edits), f.fix!.label, false)}>
          {f.fix.label}
        </button>
      )}
    </li>
  );

  const undoBar = undo && (
    <p className="chk-undo" role="status">
      已{undo.label}
      <button type="button" className="btn" onClick={undo.onUndo}>
        還原
      </button>
    </p>
  );

  return (
    <details className="sheet-check" open={startOpen} data-testid="sheet-check">
      <summary>
        {checks.length > 0 && <Icon name="warn" size={20} />}
        <strong>檢查</strong>
        <span data-testid="sheet-check-summary">{summary}</span>
        <span className="chk-arrow">
          <Icon name="down" size={18} />
        </span>
      </summary>
      <div className="chk-body">
        {undo && !undo.ai && undoBar}
        {checks.length > 0 && (
          <section aria-label="要確認的地方">
            <ul className="chk-list" data-testid="sheet-check-checks">
              {shown.map(row)}
            </ul>
            {shown.length < checks.length && (
              <button type="button" className="btn chk-more" onClick={() => setAll(true)}>
                看其他 {checks.length - shown.length} 個
              </button>
            )}
          </section>
        )}
        {hints.length > 0 && (
          <section aria-label="小提醒">
            <ul className="chk-list chk-hints" data-testid="sheet-check-hints">
              {hints.map(row)}
            </ul>
          </section>
        )}
        <p className="chk-note">自動檢查只看和弦、字數和寫法，聽不到歌曲。沒有列出來的也可能是錯的，請邊彈邊聽。</p>
        {ai ? (
          <Suspense fallback={<p role="status">載入中…</p>}>
            <ChordAiPanel text={text} instrument={instrument} onApply={(next, label) => onChange(next, label, true)} />
            {/* 剛才按的「套用」在這裡，還原也放在旁邊 */}
            {undo?.ai && undoBar}
          </Suspense>
        ) : (
          <button type="button" className="btn" onClick={() => setAi(true)}>
            用自己的 AI 再檢查一次
          </button>
        )}
      </div>
    </details>
  );
}
