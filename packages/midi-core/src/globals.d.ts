// 這個套件不載入 DOM 型別（見 tsconfig.json），但瀏覽器、Node 與 React Native（Hermes）都有 TextEncoder。
// 只宣告用到的部分；web 的型別檢查有 DOM，不會讀到這個檔案。
declare class TextEncoder {
  encode(input?: string): Uint8Array;
}

// 事件的時間基準跟 MIDIMessageEvent.timeStamp 一樣；瀏覽器、Node 與 React Native 都有
declare const performance: { now(): number };
