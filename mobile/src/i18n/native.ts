/// <reference types="expo/types/metro-require" />
import { I18nManager, Platform, Settings } from 'react-native';
import { setCatalogLoader } from '@arpeglow/midi-core/i18n';
import { appSettings } from '../storage/appStorage';
import { initLocale } from './index';
import { catalogLoader } from './loader';
import { languageTag } from './rollout';

/**
 * 多國語言跟原生環境有關的部分，單元測試不 import 這個檔。
 *
 * 目錄用 Metro 的 require.context 照檔名收集，加目錄或加語言都不用改這裡。它們都在 App 的 bundle 裡（不必上網下載），
 * 用到那種語言時才執行。參數要直接寫成字面值，Metro 才看得懂；catalogs.test.ts 會讀這兩行，檢查每個目錄都收得到。
 */
setCatalogLoader(
  catalogLoader(
    require.context('../', true, /messages\.(?!zh-TW\.)[\w-]+\.ts$/),
    require.context('../../../packages/midi-core/src', true, /messages\.(?!zh-TW\.)[\w-]+\.ts$/),
  ),
);

/** 裝置的語言，照使用者排的順序。只用 React Native 內建的 API，不另外裝原生模組；Android 只給得到第一個 */
function deviceLanguages(): string[] {
  const ids: unknown = Platform.OS === 'ios' ? Settings.get('AppleLanguages') : [I18nManager.getConstants().localeIdentifier];
  return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string').map(languageTag) : [];
}

/** loadAppStorage() 之後呼叫一次 */
export const initAppLocale = (): Promise<void> => initLocale(appSettings(), deviceLanguages());
