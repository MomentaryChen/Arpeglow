// 整個 workspace 共用的 ESLint 設定（pnpm lint）。只抓正確性問題，不管排版與風格。
// 根目錄的 package.json 沒有 "type": "module"，所以這裡用 require
const js = require('@eslint/js');
const { defineConfig } = require('eslint/config');
const reactHooks = require('eslint-plugin-react-hooks');
const globals = require('globals');
const tseslint = require('typescript-eslint');
const hanText = require('./scripts/eslint-han-text.js');

// 沒有開需要型別資訊的規則（no-floating-promises 等）：整個 repo 從約 20 秒變成 70 秒以上，抓到的又都是刻意不等的 promise

const SOURCES = ['web/src/**/*.{ts,tsx}', 'server/src/**/*.ts', 'packages/*/src/**/*.{ts,tsx}', 'mobile/src/**/*.{ts,tsx}'];
const TESTS = ['**/*.test.{ts,tsx}'];

/** 介面文字要放進文字目錄（docs/i18n.md）。全部都搬完了，新寫死的中文字過不了 CI */
const HAN_TEXT = 'error';
/** 可以有漢字的檔案：文字目錄、每種語言一份的長文、內容本身就是中文的資料 */
const HAN_TEXT_ALLOWED = [
  ...TESTS,
  '**/*messages.*.ts',
  '**/*.zh-TW.tsx',
  'packages/midi-core/src/i18n.ts', // 語言清單：每種語言用自己的說法
  'packages/midi-core/src/testing/**',
  'packages/midi-core/src/demoChordSongs.ts', // 示範曲的歌名與歌詞
];

/** Node 與 React Native（Hermes）都有、但不屬於 ECMAScript 的 */
const RN_GLOBALS = {
  ...globals['shared-node-browser'],
  requestAnimationFrame: 'readonly',
  cancelAnimationFrame: 'readonly',
  require: 'readonly', // Metro 的圖片、音檔資源只能用 require 載入
};

module.exports = defineConfig(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '.claude/**', // 主 checkout 裡可能有其他 worktree
      'web/public/**',
      'mobile/{android,ios}/**',
      'packages/*/{android,ios}/**',
    ],
  },
  {
    files: SOURCES,
    extends: [js.configs.recommended, tseslint.configs.recommended],
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    // TypeScript 的全域型別命名空間：只當型別用
    languageOptions: { globals: { React: 'readonly', NodeJS: 'readonly', RequestInit: 'readonly' } },
    rules: {
      // typescript-eslint 對 .ts 預設關掉；這裡打開，各區能用的全域由下面的 globals 決定（例如 mobile 裝了 Node 的型別，用了 process 也過得了 tsc）
      'no-undef': 'error',
      // `catch {}` 是刻意略過（localStorage 不能用、節點已經斷開）
      'no-empty': ['error', { allowEmptyCatch: true }],
      // 底線開頭、解構時拿掉的欄位、呼叫端規定的前幾個參數，都是刻意不用
      '@typescript-eslint/no-unused-vars': [
        'error',
        { args: 'none', varsIgnorePattern: '^_', destructuredArrayIgnorePattern: '^_', ignoreRestSiblings: true, caughtErrors: 'none' },
      ],
      // 和弦譜的內容與正規式會刻意用到全形空白
      'no-irregular-whitespace': ['error', { skipStrings: true, skipTemplates: true, skipRegExps: true, skipComments: true, skipJSXText: true }],
      // 以下幾條在這個 repo 都是雜訊：
      'no-control-regex': 'off', // 命中的都是刻意濾掉控制字元（檔名、使用者輸入）
      '@typescript-eslint/no-explicit-any': 'off', // 命中的都是 YouTube API 的 JSON 與測試的假物件
      '@typescript-eslint/no-unused-expressions': 'off', // 命中的都是 `if (x) (a = 1), (b = 2);`，屬於寫法
      '@typescript-eslint/no-require-imports': 'off', // 命中的都是 Metro 的資源載入
      'prefer-const': 'off', // 屬於寫法
      'no-regex-spaces': 'off', // 屬於寫法
    },
  },

  // ───── React ─────
  // 只開這兩條，不用 recommended：v7 的 recommended 另外帶了 React Compiler 的規則（refs、immutability、purity…），
  // 這個專案沒有用 React Compiler，而「render 時把最新值寫進 ref 給 rAF／音訊迴圈讀」是刻意的寫法，會報兩百多個
  {
    files: ['web/src/**/*.{ts,tsx}', 'mobile/src/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      // 只警告：照著補依賴會改變 effect 執行的時機，音訊與 rAF 迴圈會壞掉，要一個一個看
      'react-hooks/exhaustive-deps': 'warn',
    },
  },

  // ───── 介面文字 ─────
  {
    files: ['web/src/**/*.{ts,tsx}', 'mobile/src/**/*.{ts,tsx}', 'packages/midi-core/src/**/*.ts'],
    ignores: HAN_TEXT_ALLOWED,
    plugins: { arpeglow: { rules: { 'han-text': hanText } } },
    rules: { 'arpeglow/han-text': HAN_TEXT },
  },

  // ───── 各區能用的全域 ─────
  // web 不開 no-undef：tsc 已經用 DOM 型別查過，而 globals 套件沒有 DOM 的型別名稱（BodyInit、Transferable…），會一直誤報
  { files: ['web/src/**/*.{ts,tsx}'], languageOptions: { globals: globals.browser }, rules: { 'no-undef': 'off' } },
  { files: ['server/src/**/*.ts'], languageOptions: { globals: globals.node } },
  { files: ['mobile/src/**/*.{ts,tsx}', 'packages/expo-midi/src/**/*.ts'], languageOptions: { globals: RN_GLOBALS } },
  // midi-core 不能用 DOM 也不能用 Node 的全域，只有 src/globals.d.ts 宣告的那兩個
  { files: ['packages/midi-core/src/**/*.ts'], languageOptions: { globals: { TextEncoder: 'readonly', performance: 'readonly' } } },
  { files: TESTS, languageOptions: { globals: globals.node } },
);
