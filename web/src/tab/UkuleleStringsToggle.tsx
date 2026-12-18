import type { UkuleleStrings } from '@arpeglow/midi-core/tunings';
import { setUkuleleStrings, useUkuleleStrings } from '../ukuleleStrings';

const NAME: Record<UkuleleStrings, string> = { 'high-g': '高音 G', 'low-g': '低音 G' };

/**
 * /tab 練習的烏克麗麗 4 弦切換：高音 G（G4，預設）或低音 G（G3）。
 * 存在調音器的 yt2midi.tuning（同一個選擇，見 ukuleleStrings.ts）。
 * fileStrings：TAB 檔自己寫了定弦時照檔案，切換暫時停用，並說明原因（不改使用者的設定）。
 */
export function UkuleleStringsToggle({ fileStrings = null }: { fileStrings?: UkuleleStrings | null }) {
  const setting = useUkuleleStrings();
  const effective = fileStrings ?? setting;
  return (
    <div className="tab-strings">
      <div className="tab-strings-row">
        <span className="tool-label" id="tab-strings-label">
          4 弦
        </span>
        <div className="seg tab-strings-seg" role="group" aria-labelledby="tab-strings-label">
          {(['high-g', 'low-g'] as const).map((s) => (
            <button
              key={s}
              type="button"
              className={effective === s ? 'active' : ''}
              aria-pressed={effective === s}
              disabled={fileStrings !== null}
              onClick={() => s !== setting && setUkuleleStrings(s)}
              data-testid={`ukulele-strings-${s}`}
            >
              {NAME[s]}
            </button>
          ))}
        </div>
        <span className="muted small">
          {effective === 'low-g' ? '4 弦 G3，比 3 弦低' : '4 弦 G4，比 3 弦高'}
          {fileStrings === null ? '・跟調音器的選擇相同' : fileStrings === setting ? '・照檔案的定弦' : ''}
        </span>
      </div>
      {fileStrings !== null && fileStrings !== setting && (
        <p className="tab-note small" role="note">
          {`這個檔案寫的是${NAME[fileStrings]} 烏克麗麗，照檔案用${NAME[fileStrings]} 練；你的設定（${NAME[setting]}）沒有改。`}
        </p>
      )}
    </div>
  );
}
