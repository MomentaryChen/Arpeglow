import type { FormEvent, Ref } from 'react';

/** 搜尋框：首頁用大尺寸，其他頁面放在頂部導覽列 */
export function SearchBox({
  value,
  onChange,
  onSubmit,
  loading,
  size = 'md',
  autoFocus,
  inputRef,
}: {
  value: string;
  onChange: (v: string) => void;
  onSubmit: (q: string) => void;
  loading?: boolean;
  size?: 'md' | 'lg';
  autoFocus?: boolean;
  inputRef?: Ref<HTMLInputElement>;
}) {
  function submit(e: FormEvent) {
    e.preventDefault();
    const q = value.trim();
    if (q) onSubmit(q);
  }
  return (
    <form className={`search${size === 'lg' ? ' lg' : ''}`} role="search" onSubmit={submit}>
      <span className="search-icon" aria-hidden>
        🔍
      </span>
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={size === 'lg' ? '輸入想找的歌名或曲名' : '搜尋歌名…'}
        aria-label="搜尋歌名"
        maxLength={100}
        enterKeyHint="search"
        // 手機上自動聚焦會一進站就跳出鍵盤，只在桌面版自動聚焦
        autoFocus={autoFocus && !matchMedia('(pointer: coarse)').matches}
        ref={inputRef}
      />
      {value && (
        <button type="button" className="clear" onClick={() => onChange('')} aria-label="清除">
          ×
        </button>
      )}
      <button type="submit" disabled={loading || !value.trim()}>
        {loading ? '搜尋中…' : '搜尋'}
      </button>
    </form>
  );
}
