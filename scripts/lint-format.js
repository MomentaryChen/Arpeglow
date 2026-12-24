// pnpm lint 的輸出：還沒搬進文字目錄的字有幾千個，只列各區的數目，免得蓋掉其他問題。
// 要看是哪幾行：pnpm lint:i18n <路徑>。規則改成 error 之後就照平常列出來。
const path = require('node:path');
const { ESLint } = require('eslint');

const RULE = 'arpeglow/han-text';

module.exports = async (results, context) => {
  const areas = new Map();
  const rest = results.map((r) => {
    const messages = r.messages.filter((m) => m.ruleId !== RULE || m.severity === 2);
    const hidden = r.messages.length - messages.length;
    if (!hidden) return r;
    // web/src/tuner/TunerPage.tsx → web/src/tuner；web/src/App.tsx → web/src
    const parts = path.relative(context.cwd, r.filePath).split(path.sep);
    const area = parts.slice(0, Math.min(parts.length - 1, parts.indexOf('src') + 2)).join('/');
    areas.set(area, (areas.get(area) ?? 0) + hidden);
    return { ...r, messages, warningCount: r.warningCount - hidden };
  });
  const text = await (await new ESLint().loadFormatter('stylish')).format(rest);
  if (!areas.size) return text;
  const rows = [...areas].sort((a, b) => b[1] - a[1]).map(([area, n]) => `${String(n).padStart(6)}  ${area}`);
  const total = [...areas.values()].reduce((a, b) => a + b, 0);
  return `${text}\nText not yet in a message catalog (${RULE}, docs/i18n.md): ${total}\n${rows.join('\n')}\n`;
};
