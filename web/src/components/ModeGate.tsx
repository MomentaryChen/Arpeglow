import type { ProfileId } from '@arpeglow/midi-core/instrumentProfiles';
import { useInstrument } from '../instrumentMode';
import { modeGateFor, type ModePaths } from '../modeGate';
import { InstrumentIcon } from './InstrumentIcon';
import './modeGate.css';

/**
 * 打開別的練習模式的頁面時，頁面上方的提示：「這是鋼琴模式的功能」＋「切換到鋼琴」「回吉他首頁」。
 * 不擋畫面、不自動轉走（分享的連結要能直接用）；模式一致或頁面不屬於任何模式時不顯示。
 */
export function ModeGate({
  path,
  notesPaths,
  chordsPaths,
  onSwitch,
  onHome,
}: {
  path: string;
  notesPaths: ModePaths['notes'];
  chordsPaths: ModePaths['chords'];
  /** 切換樂器；切換後停留在這一頁 */
  onSwitch: (id: ProfileId) => void;
  onHome: () => void;
}) {
  const state = useInstrument();
  const gate = modeGateFor(path, state, { notes: notesPaths, chords: chordsPaths });
  if (!gate) return null;
  return (
    <aside className="mode-gate" aria-label="練習模式提示" data-page-mode={gate.pageMode}>
      <div className="mode-gate-text">
        <strong>{gate.title}</strong>
        <span>{gate.detail}</span>
      </div>
      <div className="mode-gate-actions">
        {gate.targets.map((p) => (
          <button key={p.id} type="button" className="btn small primary" onClick={() => onSwitch(p.id as ProfileId)}>
            <InstrumentIcon id={p.id} fallback={p.icon} /> 切換到{p.label}
          </button>
        ))}
        <button type="button" className="btn small" onClick={onHome}>
          {gate.homeLabel}
        </button>
      </div>
    </aside>
  );
}
