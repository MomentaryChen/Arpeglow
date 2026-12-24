/**
 * 從和弦猜調（不看歌詞、不聽聲音）。純邏輯。
 *
 * 流行歌常借用調外和弦（G 調的 B、F、Cm），小調常用大五級（Am 的 E7），所以不要求每個和弦都在調內，
 * 只比較 24 個調誰比較合：和弦合不合音階，加上主和弦的證據（出現次數、開頭、結尾、五級回一級）。
 * 分數太接近就說不知道；關係大小調（G 與 Em）分不出來時，音階仍然是確定的。
 */
import { QUALITIES, keyPrefersFlats, mod12, parseChord, pitchClassName, type Chord } from './chords';

export interface KeyGuess {
  /** 調，例如 'G'、'Em'；分不出是哪一個就是 null */
  key: string | null;
  /** 可能的調：確定時一個；分不出關係大小調時兩個（G、Em）；不知道是空的 */
  candidates: readonly string[];
  /** 音階（12 個音高類別各自在不在裡面，小調用自然小音階）；不確定就是 null */
  scale: ReadonlySet<number> | null;
  /** 音階的大調主音；scale 是 null 時也是 null */
  majorTonic: number | null;
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const FAMILY: Partial<Record<Chord['quality'], 'maj' | 'min'>> = {
  maj: 'maj', '7': 'maj', maj7: 'maj', '6': 'maj', add9: 'maj', '9': 'maj',
  m: 'min', m7: 'min', m6: 'min',
};

/** 大三度還是小三度；sus、5、dim、aug 不算 */
export const thirdOf = (c: Chord): 'maj' | 'min' | null => FAMILY[c.quality] ?? null;
/** 和弦音，不含斜線低音（C/D 的 D） */
export const chordTones = (c: Chord): number[] => QUALITIES[c.quality].intervals.map((i) => mod12(c.root + i));

export const majorScale = (tonic: number): ReadonlySet<number> => new Set(MAJOR.map((i) => mod12(tonic + i)));

/** 常見的調外和弦（相對主音的半音數＋大小）：借用小調的 bIII、iv、v、bVI、bVII，與副屬和弦 II、III、VI、I7、IV7 */
const BORROWED = new Set(['0maj', '2maj', '3maj', '4maj', '5maj', '5min', '7min', '8maj', '9maj', '10maj']);

/** 一個和弦合不合這個調：1 = 調內 */
function fit(c: Chord, next: Chord | undefined, tonic: number, minor: boolean, scale: ReadonlySet<number>): number {
  if (chordTones(c).every((p) => scale.has(p))) return 1;
  const step = mod12(c.root - tonic);
  const third = thirdOf(c);
  // 和聲小調的大五級、七級減和弦：真的回到小主和弦才算調內（G 調的 B 也是 Em 的五級，不能當成 Em 的證據）
  if (minor && ((step === 7 && third === 'maj' && c.quality !== 'maj7') || (step === 11 && c.quality.startsWith('dim')))) {
    return !next || (next.root === tonic && thirdOf(next) === 'min') ? 1 : 0.35;
  }
  // 大調的 III → vi（G 調的 B → Em）：最常見的借用，差不多算調內
  if (!minor && step === 4 && third === 'maj' && next && mod12(next.root - tonic) === 9 && thirdOf(next) === 'min') return 0.9;
  // 藍調：一級、四級也用七和弦
  if (!minor && c.quality === '7' && (step === 0 || step === 5)) return 0.6;
  if (!third) return scale.has(c.root) ? 0.6 : -0.3;
  const known = minor ? (step === 0 || step === 5 || step === 2 || step === 9) && third === 'maj' : BORROWED.has(`${step}${third}`);
  return known ? 0.35 : -0.5;
}

/** 一個調的總分 */
function score(chords: readonly Chord[], tonic: number, minor: boolean): number {
  const scale = majorScale(minor ? tonic + 3 : tonic);
  const n = chords.length;
  const isTonic = (c: Chord) => c.root === tonic && thirdOf(c) === (minor ? 'min' : 'maj');
  const isDominant = (c: Chord | undefined) => !!c && mod12(c.root - tonic) === 7 && thirdOf(c) !== 'min';
  let total = 0;
  let home = 0;
  let cadence = 0;
  let halfCadence = 0;
  chords.forEach((c, i) => {
    total += fit(c, chords[i + 1], tonic, minor, scale);
    if (isTonic(c)) {
      home++;
      if (isDominant(chords[i - 1])) cadence++;
    }
    // 五級的 sus4 → 大三和弦：很明確的「等著回主和弦」
    if (isDominant(c) && thirdOf(c) && chords[i - 1]?.root === c.root && chords[i - 1].quality.endsWith('sus4')) halfCadence++;
  });
  const last = chords[n - 1];
  // 大調常借 V/vi → vi（G 調的 B → Em），所以小調的五級回一級算少一點
  return (
    total / n + 0.4 * (home / n) + (minor ? 0.4 : 0.9) * (cadence / n) + 0.5 * (halfCadence / n) +
    (isTonic(chords[0]) ? 0.05 : 0) + (isTonic(last) ? 0.12 : isDominant(last) && thirdOf(last) ? 0.06 : 0)
  );
}

const NONE: KeyGuess = { key: null, candidates: [], scale: null, majorTonic: null };
/** 第一名要贏第二名多少才算確定 */
const MARGIN = 0.06;

/** 從依序的和弦名稱猜調。看不懂的和弦略過；和弦太少就說不知道 */
export function estimateKey(names: readonly string[]): KeyGuess {
  // 連著重複的同一個和弦只算一次：寫法（一小節寫幾次）不該影響結果
  const chords = names.map(parseChord).filter((c): c is Chord => c !== null).filter((c, i, all) => i === 0 || c.name !== all[i - 1].name);
  if (chords.length < 4 || new Set(chords.map((c) => c.root)).size < 3) return NONE;
  const ranked = Array.from({ length: 24 }, (_, i) => {
    const minor = i >= 12;
    const tonic = i % 12;
    return { tonic, minor, major: mod12(minor ? tonic + 3 : tonic), score: score(chords, tonic, minor) };
  }).sort((a, b) => b.score - a.score);
  const [best] = ranked;
  const rival = ranked.find((r) => r.major !== best.major)!;
  const relative = ranked.find((r) => r.major === best.major && r !== best)!;
  if (best.score < 0.6 || best.score - rival.score < MARGIN) return NONE;
  const name = (k: { tonic: number; minor: boolean }) => pitchClassName(k.tonic, keyPrefersFlats(k.tonic, k.minor)) + (k.minor ? 'm' : '');
  const sure = best.score - relative.score >= MARGIN;
  return {
    key: sure ? name(best) : null,
    // 兩個都列時大調在前，順序不隨分數跳動
    candidates: sure ? [name(best)] : [best, relative].sort((a, b) => Number(a.minor) - Number(b.minor)).map(name),
    scale: majorScale(best.major),
    majorTonic: best.major,
  };
}
