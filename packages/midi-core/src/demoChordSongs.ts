/**
 * 和弦跟彈的內建示範曲。純資料，用 chordSheet.ts 的語法寫。
 * 網址 /chords/play?demo=<id> 用 id 找曲子，所以 id 不要改。
 */
export interface DemoChordSong {
  id: string;
  title: string;
  /** 和弦譜原始文字 */
  sheet: string;
}

/**
 * 〈小星星〉：傳統兒歌（旋律為法國民謠，公有領域）。C 調，只用 C、F、G。
 * 歌詞行每個和弦 2 拍，每行兩小節；前奏是小節行。
 */
const TWINKLE = `{title: 小星星}
{key: C}
{tempo: 80}
{time: 4/4}
{beats: 2}

前奏：
| C | G C |

主歌：
[C]一閃[C]一閃[F]亮晶[C]晶
[F]滿天[C]都是[G]小星[C]星
[C]掛在[F]天上[C]放光[G]明
[C]好像[F]許多[C]小眼[G]睛
[C]一閃[C]一閃[F]亮晶[C]晶
[F]滿天[C]都是[G]小星[C]星`;

export const DEMO_CHORD_SONGS: DemoChordSong[] = [{ id: 'twinkle', title: '小星星', sheet: TWINKLE }];

export function demoChordSong(id: string | null | undefined): DemoChordSong | undefined {
  return id ? DEMO_CHORD_SONGS.find((s) => s.id === id) : undefined;
}
