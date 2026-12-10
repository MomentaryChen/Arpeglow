/**
 * App 文件資料夾裡的文字檔（expo-file-system）。原生模組，單元測試不 import 這個檔。
 * 文件資料夾不會被系統清掉；移除 App 時一起刪除。
 */
import { File, Paths } from 'expo-file-system';
import type { TextFileLike } from '@arpeglow/midi-core/chordSheetStore';

export function documentFile(name: string): TextFileLike {
  const file = new File(Paths.document, name);
  return {
    async read() {
      return file.exists ? await file.text() : null;
    },
    async write(text: string) {
      if (!file.exists) file.create();
      await file.write(text);
    },
  };
}
