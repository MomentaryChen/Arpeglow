/** 網頁與手機 App 共用的用詞。只放兩邊都會用到的 */
export default {
  instruments: { piano: '鋼琴', guitar: '吉他', ukulele: '烏克麗麗' },
  judgement: { onTime: '準', early: '早', late: '晚', missed: '漏掉' },
  modes: { wait: '等待', rhythm: '節奏' },
  notes: (n: number) => `${n} 個音`,
  beats: (n: number) => `${n} 拍`,
};
