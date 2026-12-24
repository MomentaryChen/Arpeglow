import { stepFlow } from './stepFlow';

/**
 * 音檔轉 MIDI 的三個畫面：選音檔（null）→ 結果（result）→ 修正（fix）。網址都是 /transcribe（?yt= 留著），畫面記在 history.state。
 * 轉譜結果、解碼的聲音、改過的音只在記憶體裡，沒有自己的網址；重新整理就回到選音檔。
 */
export type TranscribeStep = 'result' | 'fix';

export const { currentStep, pushStep, backTo, resetStep, onStepChange } = stepFlow<TranscribeStep>('transcribeStep', ['result', 'fix']);
