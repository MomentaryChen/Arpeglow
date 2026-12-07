/**
 * 搜尋相關度：判斷 YouTube 回傳的影片跟使用者輸入的歌名有沒有關係。
 *
 * YouTube 的相關度很寬鬆（我們會自動補上「midi」，只符合這個字的影片也會被排進來），
 * 所以拿使用者輸入的關鍵詞去比對影片標題與說明，對不上的標成「可能不相關」。
 * 前端只把它們收起來、不刪除：羅馬拼音 vs 假名、繁體 vs 簡體等寫法不同時會誤判。
 */

/** 搜尋時常加、但跟歌名無關的字，不列入比對 */
const GENERIC_TERMS = new Set([
  'midi', 'mid', 'synthesia', 'piano', 'tutorial', 'cover', 'easy', 'sheet', 'music', 'version',
  '鋼琴', '钢琴', 'ピアノ', '教學', '教学', '琴譜', '琴谱', '樂譜', '乐谱',
]);

/**
 * 英文常見短字：影片說明的套話裡到處都是（「be sure to subscribe」「check it out」），
 * 所以這些字只跟標題比對，不看說明。
 */
const STOPWORDS = new Set([
  'the', 'of', 'it', 'be', 'me', 'to', 'in', 'on', 'my', 'you', 'your', 'and', 'is', 'for', 'that', 'this',
  'we', 'us', 'so', 'do', 'no', 'oh', 'at', 'by', 'or', 'up', 'all', 'are', 'was', 'with', 'from', 'an',
]);

const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const CJK_RUN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}ー]+/gu;

/** 至少要對上多少比例的關鍵詞才算相關 */
export const RELEVANCE_THRESHOLD = 0.5;

/** 全形轉半形、轉小寫，標點符號換成空白 */
export function normalizeText(s: string): string {
  return s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}ー]+/gu, ' ').trim();
}

/**
 * 把查詢拆成要比對的關鍵詞。
 * 拉丁文字以空白分詞；中日韓文字沒有空格，改用相鄰兩字（bigram），單一個字就用那個字。
 */
export function queryTerms(input: string): string[] {
  const terms = new Set<string>();
  for (const token of normalizeText(input).split(' ')) {
    if (!token || GENERIC_TERMS.has(token)) continue;
    if (!CJK.test(token)) {
      // 單一字母（a、i）太常見，不比對；數字（例如 1989）保留
      if (token.length >= 2 || /\d/.test(token)) terms.add(token);
      continue;
    }
    // 「夜に駆けるpiano」這類混寫：中日韓部分做 bigram，其餘部分當一般單字
    for (const rest of token.replace(CJK_RUN, ' ').split(' ')) {
      if ((rest.length >= 2 || /\d/.test(rest)) && !GENERIC_TERMS.has(rest)) terms.add(rest);
    }
    for (let run of token.match(CJK_RUN) ?? []) {
      for (const g of GENERIC_TERMS) if (CJK.test(g)) run = run.split(g).join(' ');
      for (const part of run.split(' ').filter(Boolean)) {
        if (part.length === 1) terms.add(part);
        else for (let i = 0; i < part.length - 1; i++) terms.add(part.slice(i, i + 2));
      }
    }
  }
  return [...terms];
}

export interface Relevance {
  /** 對上的關鍵詞比例（0–1） */
  relevance: number;
  /** relevance 達到門檻；查詢裡沒有可比對的字時一律視為相關 */
  relevant: boolean;
}

export function scoreRelevance(terms: string[], title: string, description: string): Relevance {
  if (terms.length === 0) return { relevance: 1, relevant: true };
  const titleWords = new Set(normalizeText(title).split(' '));
  const text = normalizeText(`${title}\n${description}`);
  const words = new Set(text.split(' '));
  // 去掉空白再比一次：「yoasobi」對「YO ASOBI」、「夜に駆ける」被標點切開時也能對上
  const compact = text.replace(/ /g, '');
  const matches = (t: string) => {
    // 中日韓 bigram：沒有分詞，直接找子字串
    if (CJK.test(t)) return compact.includes(t);
    // 英文常見短字只看標題，而且要整個字對上
    if (STOPWORDS.has(t)) return titleWords.has(t);
    // 其他英文字要整個字對上（避免 it 對上 visit）；4 個字以上才允許忽略空白比對
    return words.has(t) || (t.length >= 4 && compact.includes(t));
  };
  const hit = terms.filter(matches).length;
  const relevance = Math.round((hit / terms.length) * 100) / 100;
  return { relevance, relevant: relevance >= RELEVANCE_THRESHOLD };
}
