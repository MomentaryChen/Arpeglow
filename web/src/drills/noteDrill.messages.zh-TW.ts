export default {
  intro: '譜上一次出現一個音，在琴上按出同一個音，共 20 題。按錯時會告訴你答案，照著按一次再往下。',
  noPiano: '沒有琴也能用螢幕鍵盤或電腦鍵盤試玩，成績分開記。',
  question: (staff: 'treble' | 'bass') => `${staff === 'treble' ? '高音譜' : '低音譜'}上的一個音`,
  ask: '這是哪個音？',
  wrong: <T>(pressed: string, name: string, strong: (text: string) => T) => [`你按的是 ${pressed}，譜上是 `, strong(name), `。按一次 ${name} 繼續`],
  right: <T>(name: string, strong: (text: string) => T) => ['對，', strong(name)],

  adviceMissed: '下次再練這一級時，這些音會多出現幾次。',
  adviceSlow: '全對！再練一次，試著看到就按，不用從中央 C 數。',
  adviceFast: '全對，而且很快。',
  screenNote: '這一輪用了螢幕鍵盤或電腦鍵盤，算試玩：最佳成績跟接上的琴分開記。',
  missed: '看錯的音',
  staff: { treble: '高音譜', bass: '低音譜' },
};
