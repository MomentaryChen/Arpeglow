import { stepFlow } from './stepFlow';

/**
 * 鋼琴練習的三個畫面：曲庫 → 歌曲頁（song）→ 練習（practice）。網址都是 /midi，畫面記在 history.state（stepFlow.ts）。
 * 示範曲和剛開的檔案沒有 songKey，所以不能只靠網址記。頁面元件一直掛著：接琴、錄音、麥克風不會被拆掉。
 */
export type PianoStep = 'song' | 'practice';

export const { currentStep, pushStep, backTo, resetStep, onStepChange } = stepFlow<PianoStep>('pianoStep', ['song', 'practice']);
