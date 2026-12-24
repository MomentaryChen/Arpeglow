import { lazy, Suspense, type ComponentProps } from 'react';
import { useInstrument } from '../instrumentMode';
import { pageModeOf } from '../modePaths';
import { withMessages } from '../i18n';
import type Notice from './ModeGateNotice';

/** 多半的人不會看到，另外打包。下載不到（離線）就不提示，頁面照樣能用 */
const ModeGateNotice = lazy(() =>
  withMessages(() => import('./ModeGateNotice'), 'components/modeGate')().catch(() => ({ default: () => null as never })),
);

/** 打開別的練習模式的頁面時，頁面上方的提示（ModeGateNotice）；模式一致或頁面不屬於任何模式時不顯示 */
export function ModeGate(props: ComponentProps<typeof Notice>) {
  const { profile } = useInstrument();
  const pageMode = pageModeOf(props.path, { notes: props.notesPaths, chords: props.chordsPaths });
  if (!pageMode || pageMode === profile.mode) return null;
  return (
    <Suspense fallback={null}>
      <ModeGateNotice {...props} />
    </Suspense>
  );
}
