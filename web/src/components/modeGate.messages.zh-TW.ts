/** 打開別的練習模式的頁面時的提示 */
export default {
  label: '練習模式提示',
  title: (owners: string[]) => `這是${owners.join('、')}模式的功能`,
  otherMode: (current: string, owners: string[]) =>
    `你現在是${current}模式，這一頁還是可以直接使用；切換後導覽列和首頁會換成${owners.join('、')}的練法。`,
  notChosen: (owners: string[]) => `這一頁可以直接使用。你彈${owners.join('或')}的話，切換後整個網站都會換成適合的練法。`,
  switchTo: (instrument: string) => `切換到${instrument}`,
  backHome: (current: string) => `回${current}首頁`,
  backToHome: '回首頁',
};
