import type { UkuleleStrings } from '@arpeglow/midi-core/tunings';
import { useMessages } from '../i18n';
import { setUkuleleStrings, useUkuleleStrings } from '../ukuleleStrings';
import { tabMessages } from './messages';

/**
 * /tab 練習的烏克麗麗 4 弦切換：高音 G（G4，預設）或低音 G（G3）。
 * 記在 yt2midi.ukuleleStrings（最後一次選的烏克麗麗定弦，調音器選烏克麗麗時也會改；見 ukuleleStrings.ts）。
 * fileStrings：TAB 檔自己寫了定弦時照檔案，切換暫時停用，並說明原因（不改使用者的設定）。
 */
export function UkuleleStringsToggle({ fileStrings = null }: { fileStrings?: UkuleleStrings | null }) {
  const t = useMessages(tabMessages);
  const setting = useUkuleleStrings();
  const effective = fileStrings ?? setting;
  return (
    <div className="tab-strings">
      <div className="tab-strings-row">
        <span className="tool-label" id="tab-strings-label">
          {t.string4}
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
              {t.strings[s]}
            </button>
          ))}
        </div>
        <span className="muted small">
          {t.stringsDetail(effective, fileStrings === null ? 'setting' : fileStrings === setting ? 'file' : 'override')}
        </span>
      </div>
      {fileStrings !== null && fileStrings !== setting && (
        <p className="tab-note small" role="note">
          {t.stringsOverride(fileStrings, setting)}
        </p>
      )}
    </div>
  );
}
