import { useSyncExternalStore } from 'react';

/**
 * 深色 / 淺色主題。
 * 預設跟隨系統（prefers-color-scheme）；使用者手動切換後記在 localStorage。
 * index.html 的 inline script 會在畫面出現前先套用，避免閃一下。
 */
export type Theme = 'light' | 'dark';

const KEY = 'yt2midi.theme';
const listeners = new Set<() => void>();

function systemTheme(): Theme {
  return matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

function storedTheme(): Theme | null {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : null;
  } catch {
    return null;
  }
}

export function currentTheme(): Theme {
  const t = document.documentElement.dataset.theme;
  return t === 'light' || t === 'dark' ? t : systemTheme();
}

/** 手機瀏覽器的網址列跟著桌面的顏色（主題或樂器換了都要重算） */
export function syncThemeColor() {
  const desk = getComputedStyle(document.body).backgroundColor;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', desk);
}

function apply(t: Theme) {
  const root = document.documentElement;
  root.dataset.theme = t;
  root.style.colorScheme = t;
  syncThemeColor();
  listeners.forEach((l) => l());
}

export function setTheme(t: Theme) {
  try {
    localStorage.setItem(KEY, t);
  } catch {}
  apply(t);
}

export function toggleTheme() {
  setTheme(currentTheme() === 'dark' ? 'light' : 'dark');
}

/** 沒有手動選過時，系統主題改變就跟著變 */
matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => {
  if (!storedTheme()) apply(systemTheme());
});
apply(storedTheme() ?? systemTheme());

export function useTheme(): Theme {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    currentTheme,
  );
}
