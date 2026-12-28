// ESLint 規則：程式裡的字串、樣板字串與 JSX 文字不能有漢字，介面文字要放進文字目錄（docs/i18n.md）。
// 註解、正規式與 console 的訊息不管。
const HAN = /\p{Script=Han}/u;

const inConsole = (node) => {
  for (let n = node.parent; n; n = n.parent) {
    if (n.type === 'CallExpression') return n.callee.type === 'MemberExpression' && n.callee.object.name === 'console';
  }
  return false;
};

module.exports = {
  meta: {
    type: 'problem',
    schema: [],
    messages: { han: 'Text belongs in a message catalog (docs/i18n.md): {{text}}' },
  },
  create(context) {
    const check = (node, text) => {
      if (HAN.test(text) && !inConsole(node)) context.report({ node, messageId: 'han', data: { text: text.trim().slice(0, 40) } });
    };
    return {
      Literal: (node) => typeof node.value === 'string' && check(node, node.value),
      TemplateElement: (node) => check(node, node.value.raw),
      JSXText: (node) => check(node, node.value),
    };
  },
};
