/**
 * 精簡版的 `@tensorflow/tfjs`：只包含推論需要的部分。
 *
 * 完整的 @tensorflow/tfjs 會一起打包 tfjs-layers（訓練/Keras 模型）與 tfjs-data，
 * 但 Basic Pitch 只用到 core 的運算、converter 的 loadGraphModel，以及 webgl/cpu 兩個後端。
 * vite.config.ts 把 `@tensorflow/tfjs` alias 到這個檔案，連 @spotify/basic-pitch 內部的
 * `import * as tf from '@tensorflow/tfjs'` 也會用到這裡，整個 bundle 只會有一份 tfjs-core。
 */
export * from '@tensorflow/tfjs-core';
export { loadGraphModel } from '@tensorflow/tfjs-converter';
// Basic Pitch 用到 tensor.slice()、reshape()、array() 這類鏈式寫法，要另外註冊
import '@tensorflow/tfjs-core/dist/public/chained_ops/register_all_chained_ops';
// 後端：webgl 優先（priority 2），不支援時 tfjs 會自動退回 cpu（priority 1）
import '@tensorflow/tfjs-backend-webgl';
import '@tensorflow/tfjs-backend-cpu';
