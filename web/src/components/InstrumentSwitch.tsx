import { lazy, Suspense, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { INSTRUMENT_PROFILES, type InstrumentProfile, type ProfileId } from '@arpeglow/midi-core/instrumentProfiles';
import { instrumentName } from '@arpeglow/midi-core/music/messages';
import { useMessages, withMessages } from '../i18n';
import { shellMessages } from '../shell/messages';

/** 目前三種樂器幾乎都放得下，用到才下載。下載不到（離線）就先不顯示，不要讓整個網站出錯 */
const InstrumentMenu = lazy(() =>
  withMessages(() => import('./InstrumentMenu'), 'components/instrumentMenu')().catch(() => ({ default: () => null as never })),
);

/**
 * 導覽列右上角的樂器切換：每種樂器一格（INSTRUMENT_PROFILES 有幾種就幾格），各自帶著自己的顏色
 * （data-score-inst → scoreTokens.css 的 --sc-inst），目前的那一格整格填色。
 * 放不下時（樂器變多、螢幕很窄）改用一顆按鈕的選單 InstrumentMenu；放不放得下是量出來的，不是固定的斷點。
 *
 * 語意跟選單版一樣（menubar 裡的 menuitemradio），兩種樣子對螢幕閱讀器是同一組選項。
 * 鍵盤：Tab 停在目前的樂器，左右鍵（Home / End）只移動焦點，按 Enter 或空白鍵才切換，
 * 因為切換會換掉整個網站，可能還會離開這一頁。
 */
export function InstrumentSwitch({ current, onSelect }: { current: InstrumentProfile; onSelect: (id: ProfileId) => void }) {
  const t = useMessages(shellMessages);
  const rootRef = useRef<HTMLDivElement>(null);
  /** 放不下時的導覽列寬度：比這個寬了才再試一次，不會來回閃 */
  const [tooNarrow, setTooNarrow] = useState<number | null>(null);

  useLayoutEffect(() => {
    const end = rootRef.current?.parentElement;
    const bar = end?.parentElement;
    if (!end || !bar) return;
    const check = () => {
      const w = bar.clientWidth;
      if (tooNarrow !== null) {
        if (w > tooNarrow) setTooNarrow(null);
      } else if (bar.scrollWidth > w + 1 || end.scrollWidth > end.clientWidth + 1) setTooNarrow(w);
    };
    check();
    const ro = new ResizeObserver(check);
    ro.observe(bar);
    // 帳號按鈕晚一點才出現，也會擠到
    ro.observe(end);
    return () => ro.disconnect();
  }, [tooNarrow]);

  function onKey(e: KeyboardEvent) {
    const list = Array.from(rootRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') ?? []);
    const i = list.indexOf(document.activeElement as HTMLButtonElement);
    const to =
      e.key === 'ArrowRight' || e.key === 'ArrowDown'
        ? i + 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
          ? i - 1
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? list.length - 1
              : null;
    if (to === null) return;
    e.preventDefault();
    list[(to + list.length) % list.length]?.focus();
  }

  return (
    <div className="inst-switch" ref={rootRef}>
      {tooNarrow !== null ? (
        <Suspense fallback={null}>
          <InstrumentMenu current={current} onSelect={onSelect} />
        </Suspense>
      ) : (
        <div className="inst-seg" role="menubar" aria-label={t.instrument} onKeyDown={onKey}>
          {INSTRUMENT_PROFILES.map((p) => (
            <button
              key={p.id}
              type="button"
              role="menuitemradio"
              aria-checked={p.id === current.id}
              tabIndex={p.id === current.id ? 0 : -1}
              data-score-inst={p.id}
              title={t.switchTo(instrumentName(p.id))}
              onClick={() => p.id !== current.id && onSelect(p.id)}
            >
              {instrumentName(p.id)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
