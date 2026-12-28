import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './aiProviders.messages.zh-TW';

const en: Catalog<typeof zh> = {
  providers: {
    openai: { note: 'A ChatGPT subscription does not include API credit; that is paid for separately on the OpenAI platform. If you only have a subscription, use “Copy prompt” instead.' },
    gemini: {
      keyHint: 'Key from AI Studio',
      note: 'gemini-helium has a free tier; on the free tier, Google uses what you send to improve its products. gemini-4-carbon and gemini-4-neon are paid.',
    },
    openrouter: { detail: 'one key, many models' },
    bailian: {
      label: 'Alibaba Cloud Bailian',
      detail: 'Zhipu GLM, Qwen',
      company: 'Alibaba Cloud',
      note: 'Use a Bailian key for the China North 2 (Beijing) region. A key from Zhipu itself does not work here, because Zhipu does not accept calls from web pages. If you have a Zhipu account, use “Copy prompt” and paste it into ChatGLM or another AI.',
    },
    deepseek: { company: 'DeepSeek' },
  },
  places: { us: 'the United States', cn: 'mainland China' },
  errors: {
    key: 'This API key does not work. Check that you pasted all of it and that it is still active.',
    model: 'This model was not found, or your key cannot use it. Check the model name.',
    quota: 'This key has run out of credit, or no payment method is set up.',
    region: 'This AI service is not available in your region. Choose another one.',
    busy: 'The AI service is busy or you have reached its rate limit. Try again in a moment.',
    network: 'Could not reach the AI service. Check your connection. A company network or policy may also block calls from the browser; if so, use “Copy prompt” instead.',
    cut: 'The AI’s reply was too long and got cut off. Try again or choose another model.',
    refused: 'The AI declined to answer this part. Try again or choose another model.',
    empty: 'The AI sent an empty reply. Try again.',
    other: 'The AI service reported an error. Please try again later.',
  },

  service: 'AI service',
  groups: { us: 'International', cn: 'Available in mainland China' },
  option: (label, detail) => (detail ? `${label} (${detail})` : label),
  model: 'Model',
  apiKey: (link, service) => ['API key (', link(`create one at ${service}`), ')'],
  remember: 'Remember this key',
  rememberHint: 'Stored in this browser, so leave it off on a shared computer. If off, the key is forgotten when you reload.',
};
export default en;
