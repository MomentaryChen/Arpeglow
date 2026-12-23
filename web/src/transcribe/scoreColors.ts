/** canvas 和 VexFlow 不吃 CSS 變數：把 scoreTokens.css 的 --sc-* 讀成實際的顏色。主題換了要重讀 */
export function readScoreColors(el: Element) {
  const css = getComputedStyle(el);
  const v = (name: string) => css.getPropertyValue(`--sc-${name}`).trim();
  /** "r,g,b"，方便配不同透明度 */
  const rgb = (name: string) => {
    const hex = v(name);
    return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(',');
  };
  return { v, rgb };
}
