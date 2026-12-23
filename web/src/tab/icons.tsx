/** TAB 頁用的線條圖示。都是裝飾，旁邊一定有字或 aria-label */
import type { ReactNode } from 'react';

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg className="tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

export const LockIcon = () => (
  <Icon>
    <path d="M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4" />
  </Icon>
);
export const WarnIcon = () => (
  <Icon>
    <path d="M12 3L2 20h20zM12 10v4M12 17v.5" />
  </Icon>
);
export const CloseIcon = () => (
  <Icon>
    <path d="M6 6l12 12M18 6L6 18" />
  </Icon>
);
/** 一張折角的 TAB 譜 */
export const FileIcon = () => (
  <Icon>
    <path d="M5 2h10l4 4v16H5zM15 2v4h4M8 11h8M8 14h8M8 17h8" />
  </Icon>
);
export const SlidersIcon = () => (
  <Icon>
    <path d="M3 7h10M19 7h2M3 17h4M13 17h8" />
    <circle cx="16" cy="7" r="3" />
    <circle cx="10" cy="17" r="3" />
  </Icon>
);
