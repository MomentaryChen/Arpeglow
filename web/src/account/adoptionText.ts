import type { Collection } from '@arpeglow/midi-core/sync/types';
import { getMessages } from '../i18n';
import { adoptionMessages } from './adoption.messages';

/** 合併資料對話框列出的順序 */
const ORDER: readonly Collection[] = ['chordSheet', 'chordPractice', 'song', 'tabFile', 'history', 'rhythmScore', 'waitScore', 'sectionMastery'];

/** 合併資料對話框的筆數（只列有資料的種類，§7.5） */
export function countLines(counts: Partial<Record<Collection, number>>): string[] {
  const t = getMessages(adoptionMessages);
  return ORDER.filter((c) => (counts[c] ?? 0) > 0).map((c) => t.counts[c](counts[c]!));
}
