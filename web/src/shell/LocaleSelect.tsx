import { LOCALES } from '@arpeglow/midi-core/i18n';
import { Icon } from '../components/Icon';
import { chooseLocale, useLocale, useMessages } from '../i18n';
import { shellMessages } from './messages';

/** 頁尾的語言選單。每種語言用自己的說法，看不懂目前語言的人也找得到 */
export function LocaleSelect() {
  const t = useMessages(shellMessages);
  return (
    <label className="locale-select">
      <Icon name="globe" size={18} />
      <span className="sr-only">{t.language}</span>
      <select value={useLocale()} onChange={(e) => void chooseLocale(e.target.value)}>
        {LOCALES.map((l) => (
          <option key={l.id} value={l.id} lang={l.id}>
            {l.name}
          </option>
        ))}
      </select>
    </label>
  );
}
