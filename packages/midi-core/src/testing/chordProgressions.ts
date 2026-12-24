/** 常見的和弦進行（只有和弦）：[說明, 和弦, 調]；null = 分不出大小調，不說 */
export const PROGRESSIONS: [string, string, string | null][] = [
  ['I V vi IV', 'C G Am F C G Am F C G F G C', 'C'],
  ['卡農', 'D A Bm F#m G D G A D A Bm F#m G D G A D', 'D'],
  ['4536251', 'Fmaj7 G7 Em7 Am7 Dm7 G7 C C7 Fmaj7 G7 Em7 Am7 Dm7 G7 C', 'C'],
  ['借用 III 與 iv', 'G B C Cm G B C Cm G D G', 'G'],
  ['借用 bVII', 'D C G D D C G D A D C G D', 'D'],
  ['副屬和弦', 'C E7 Am C7 F D7 G C A7 Dm G7 C', 'C'],
  ['bVI bVII I', 'E A E B E C D E A E C D E', 'E'],
  ['降記號調', 'Bb F Gm Eb Bb F Eb F Bb Gm Eb F Bb', 'Bb'],
  ['小調，大五級', 'Am Dm E7 Am F Dm E Am Am Dm E7 Am', 'Am'],
  ['小調，安達魯西亞', 'Am G F E Am G F E Am Dm E Am', 'Am'],
  ['小調，自然小音階', 'Em D C D Em Am C D Em G Am B7 Em', 'Em'],
  ['三和弦民謠', 'G C G D G C D G', 'G'],
  ['藍調', 'A7 D7 A7 E7 D7 A7 E7 A7 D7 A7 E7 D7 A7', 'A'],
  ['sus 與斜線', 'G D/F# Em7 Dsus4 D Cadd9 G/B Am7 D G', 'G'],
];
