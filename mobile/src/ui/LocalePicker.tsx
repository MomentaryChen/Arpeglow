/* global __DEV__ -- React Native 的全域，ESLint 設定裡沒有 */
/** 語言選單，放在兩個首頁的最下面。每種語言用自己的說法，看不懂目前語言的人也找得到。開放之前只有開發版看得到（i18n/rollout.ts） */
import { LOCALES } from '@arpeglow/midi-core/i18n';
import { View } from 'react-native';
import { chooseLocale, useLocale, useMessages } from '../i18n';
import { showLocalePicker } from '../i18n/rollout';
import { Segmented } from './controls';
import { uiMessages } from './messages';

const OPTIONS = LOCALES.map((l) => ({ id: l.id as string, label: l.name }));

export function LocalePicker({ accent }: { accent?: { soft: string } }) {
  const t = useMessages(uiMessages);
  const locale = useLocale();
  if (!showLocalePicker(__DEV__)) return null;
  return (
    <View style={{ alignSelf: 'flex-start' }}>
      <Segmented label={t.language} options={OPTIONS} value={locale} onChange={(id) => void chooseLocale(id)} accent={accent} />
    </View>
  );
}
