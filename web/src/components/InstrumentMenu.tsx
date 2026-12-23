import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { profilesByFamily, type InstrumentProfile, type ProfileId } from '@arpeglow/midi-core/instrumentProfiles';
import { Icon } from './Icon';
import { InstrumentIcon } from './InstrumentIcon';

/**
 * 頂部導覽列放不下三格樂器切換（InstrumentSwitch）時的選單：顯示目前的樂器（例如「鋼琴 ▾」），點開依家族分組列出所有樂器。
 * 鍵盤：上下鍵移動、Home / End、Esc 關閉並回到按鈕。
 */
export function InstrumentMenu({ current, onSelect }: { current: InstrumentProfile; onSelect: (id: ProfileId) => void }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const groups = profilesByFamily();

  const items = () => Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') ?? []);

  // 打開時把焦點放在目前的樂器上
  useEffect(() => {
    if (!open) return;
    const list = items();
    (list.find((el) => el.getAttribute('aria-checked') === 'true') ?? list[0])?.focus();
  }, [open]);

  // 點選單外面就關閉
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    addEventListener('pointerdown', onDown);
    return () => removeEventListener('pointerdown', onDown);
  }, [open]);

  function close(focusButton: boolean) {
    setOpen(false);
    if (focusButton) buttonRef.current?.focus();
  }

  function onMenuKey(e: KeyboardEvent) {
    const list = items();
    const i = list.indexOf(document.activeElement as HTMLButtonElement);
    const move = (to: number) => {
      e.preventDefault();
      list[(to + list.length) % list.length]?.focus();
    };
    if (e.key === 'ArrowDown') move(i + 1);
    else if (e.key === 'ArrowUp') move(i - 1);
    else if (e.key === 'Home') move(0);
    else if (e.key === 'End') move(list.length - 1);
    else if (e.key === 'Escape') {
      e.preventDefault();
      close(true);
    } else if (e.key === 'Tab') setOpen(false);
  }

  return (
    <div className="inst-menu" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className="inst-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`樂器：${current.label}，切換樂器`}
        title="切換樂器"
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        <span className="inst-btn-icon" aria-hidden>
          <InstrumentIcon id={current.id} fallback={current.icon} />
        </span>
        <span className="inst-btn-label">{current.label}</span>
      </button>
      {open && (
        <div className="inst-pop" id={menuId} role="menu" aria-label="選擇樂器" ref={menuRef} onKeyDown={onMenuKey}>
          <p className="inst-pop-hint">選你彈的樂器，整個網站會跟著換</p>
          {groups.map((g) => (
            <div key={g.family} role="group" aria-label={g.label} className="inst-group">
              <div className="inst-group-label" aria-hidden>
                {g.label}
              </div>
              {g.profiles.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={p.id === current.id}
                  tabIndex={-1}
                  className="inst-item"
                  data-score-inst={p.id}
                  onClick={() => {
                    close(true);
                    if (p.id !== current.id) onSelect(p.id as ProfileId);
                  }}
                >
                  <span aria-hidden className="inst-item-icon">
                    <InstrumentIcon id={p.id} fallback={p.icon} />
                  </span>
                  <span className="inst-item-label">{p.label}</span>
                  {p.id === current.id && (
                    <Icon name="check" size={18} />
                  )}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
