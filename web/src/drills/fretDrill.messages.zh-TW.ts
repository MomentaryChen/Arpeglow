const string = (n: number) => `第 ${n} 弦`;
const fretName = (f: number) => (f === 0 ? '空弦' : `第 ${f} 格`);

export default {
  intro: '題目會說哪根弦、哪個音，在指板上點那一格，共 20 題。指板最上面是最細的 1 弦，跟六線譜的方向一樣。',
  string4: (lowG: boolean) => `4 弦目前是${lowG ? '低音 G' : '高音 G'}，要換可以到調音器選。`,
  /** 題目：open 是這根弦的空弦音，name 是要找的音（大字） */
  ask: <T>(n: number, open: string, name: string, big: (text: string) => T) => [`${string(n)}（${open} 弦）的`, big(name)],
  board: { guitar: '吉他指板', ukulele: '烏克麗麗指板' },
  /** 指板上方的格號，0 格；欄位很窄 */
  openColumn: '空',
  cell: (n: number, fret: number) => `${string(n)}，${fretName(fret)}`,

  prompt: '點出這一格',
  wrong: <T>(n: number, tapped: string, name: string, fret: number, strong: (text: string) => T) => [
    `你點的是 ${string(n)}的 ${tapped}。`,
    strong(name),
    ` 在${fretName(fret)}，點一次繼續`,
  ],
  right: <T>(name: string, n: number, fret: number, strong: (text: string) => T) => ['對，', strong(name), ` 在${string(n)}${fretName(fret)}`],

  adviceMissed: '拿起琴，把下面這幾格各彈一次，邊彈邊說音名。下次它們會多出現幾次。',
  adviceGood: {
    guitar: '全對！拿起吉他，不看指板再找一次。',
    ukulele: '全對！拿起烏克麗麗，試著把一首歌的旋律找出來。',
  },
  missed: '找錯的音',
};
