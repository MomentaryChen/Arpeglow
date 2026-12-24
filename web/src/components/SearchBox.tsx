import type { FormEvent, Ref } from 'react';
import { Icon } from './Icon';
import { useMessages } from '../i18n';
import { shellMessages } from '../shell/messages';

/**
 * 搜尋框：鋼琴找曲子（/find 大尺寸、其他頁面放在頂部導覽列）與吉他、烏克麗麗找譜共用。
 * 文字（提示、按鈕、無障礙名稱）由各頁決定，送出時去掉前後空白。
 */
export function SearchBox({
  value,
  onChange,
  onSubmit,
  loading,
  size = 'md',
  autoFocus,
  inputRef,
  placeholder,
  ariaLabel,
  submitLabel,
  describedBy,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  onSubmit: (q: string) => void;
  loading?: boolean;
  size?: 'md' | 'lg';
  autoFocus?: boolean;
  inputRef?: Ref<HTMLInputElement>;
  placeholder?: string;
  ariaLabel?: string;
  submitLabel?: string;
  /** 搜尋框下方提示文字的 id */
  describedBy?: string;
  className?: string;
}) {
  const t = useMessages(shellMessages);
  function submit(e: FormEvent) {
    e.preventDefault();
    const q = value.trim();
    if (q) onSubmit(q);
  }
  return (
    <form className={`search${size === 'lg' ? ' lg' : ''}${className ? ` ${className}` : ''}`} role="search" onSubmit={submit}>
      <span className="search-icon" aria-hidden>
        <Icon name="search" />
      </span>
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder ?? (size === 'lg' ? t.searchHintLarge : t.searchHint)}
        aria-label={ariaLabel ?? t.searchLabel}
        aria-describedby={describedBy}
        maxLength={100}
        enterKeyHint="search"
        // 手機上自動聚焦會一進站就跳出鍵盤，只在桌面版自動聚焦
        autoFocus={autoFocus && !matchMedia('(pointer: coarse)').matches}
        ref={inputRef}
      />
      {value && (
        <button type="button" className="clear" onClick={() => onChange('')} aria-label={t.clear}>
          <Icon name="close" size={16} />
        </button>
      )}
      <button type="submit" disabled={loading || !value.trim()}>
        {loading ? t.searching : (submitLabel ?? t.search)}
      </button>
    </form>
  );
}
