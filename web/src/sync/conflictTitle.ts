import { getMessages } from '../i18n';
import { syncMessages } from './messages';

/** 已經存進譜裡的標示，每種語言的都要認得：副本再衝突一次時不重複加，另一台裝置可能用別的語言。比對的是使用者的資料，不是介面文字 */
const MARKED = /(（衝突副本）| \(conflict copy\))$/;

/** 衝突副本的標題（docs/account-sync-design.md §7.4），標示用目前的介面語言 */
export const conflictTitle = (title: string): string => (MARKED.test(title) ? title : getMessages(syncMessages).conflictCopy(title));
