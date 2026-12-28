/**
 * VexFlow 的精簡入口：vite.config.ts 把 'vexflow/bravura' 指到這裡，只打包五線譜與全譜用到的類別。
 * 套件的 vexflow/bravura 會 export default 整個命名空間，也有掛滿所有類別的 Flow，沒用到的
 * （和弦記號、六線譜、EasyScore…）搖不掉。載入的字型與設定順序和原本的入口相同，排出來的譜一樣。
 *
 * 要用新的類別：在這裡多加一行 export。漏加的話 pnpm build 會直接失敗（"X" is not exported by …）。
 * 型別仍然來自 vexflow/bravura（tsc 不看 alias），所以這個檔案是 .js。
 */
import { Font } from 'vexflow-src/font.js';
import { loadBravura } from 'vexflow-src/fonts/load_bravura.js';
import { loadCustom } from 'vexflow-src/fonts/load_custom.js';
import { loadTextFonts } from 'vexflow-src/fonts/textfonts.js';
import { Glyph } from 'vexflow-src/glyph.js';
import { Tables } from 'vexflow-src/tables.js';

loadBravura();
loadCustom();
// 等於 Flow.setMusicFont('Bravura', 'Custom')，但不 import Flow
const names = ['Bravura', 'Custom'];
const fonts = names.map((name) => Font.load(name));
Tables.MUSIC_FONT_STACK = fonts;
Glyph.MUSIC_FONT_STACK = fonts.slice();
Glyph.CURRENT_CACHE_KEY = names.join(',');
loadTextFonts();

export { Accidental } from 'vexflow-src/accidental.js';
export { Beam } from 'vexflow-src/beam.js';
export { Dot } from 'vexflow-src/dot.js';
export { Formatter } from 'vexflow-src/formatter.js';
export { ModifierContext } from 'vexflow-src/modifiercontext.js';
export { Renderer } from 'vexflow-src/renderer.js';
export { Stave } from 'vexflow-src/stave.js';
export { StaveConnector } from 'vexflow-src/staveconnector.js';
export { StaveNote } from 'vexflow-src/stavenote.js';
export { StaveTie } from 'vexflow-src/stavetie.js';
export { TickContext } from 'vexflow-src/tickcontext.js';
export { Voice } from 'vexflow-src/voice.js';
