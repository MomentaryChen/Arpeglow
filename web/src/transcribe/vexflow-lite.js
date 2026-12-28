/**
 * VexFlow 的精簡入口：vite.config.ts 把 'vexflow/bravura' 指到這裡，只打包五線譜與全譜用到的類別。
 * 套件的 vexflow/bravura 會 export 所有類別，也把字型（Bravura、Academico）用 base64 包進 JS，gzip 多好幾百 kB。
 * 音樂字型改成另外的檔案，由 musicFont.ts 載入；這裡只設定字型名稱。
 *
 * 要用新的類別：在這裡多加一行 export。漏加的話 pnpm build 會直接失敗（"X" is not exported by …）。
 * 型別仍然來自 vexflow/bravura（tsc 不看 alias），所以這個檔案是 .js。
 */
import { MetricsDefaults } from 'vexflow-src/metrics.js';

// 等於 VexFlow.setFonts('Bravura')，但不 import VexFlow（它帶進所有類別）
MetricsDefaults.fontFamily = 'Bravura';
// 文字用系統字型，和 VexFlow 4 的預設一樣：速度記號是襯線體，小節號是無襯線體
MetricsDefaults.textFontFamily = 'Times New Roman, serif';
MetricsDefaults.Stave.fontFamily = 'Arial, sans-serif';
// 符桿用 context 目前的顏色，和符頭同色（預設固定是黑的，深色主題看不到）
delete MetricsDefaults.Stem.strokeStyle;
// 不要每個音符都多畫一個透明、可以點的方塊：點譜面只看座標
MetricsDefaults.StaveNote.pointerRect = false;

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
