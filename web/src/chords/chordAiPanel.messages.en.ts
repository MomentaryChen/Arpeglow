import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './chordAiPanel.messages.zh-TW';

const en: Catalog<typeof zh> = {
  title: 'AI correction',
  intro: 'Have your own AI look over the chords and beats. It cannot hear the song and only guesses from the surrounding chords and syllable counts, so it can be wrong. Play each suggestion and listen before you apply it.',
  noChords: 'No recognised chords yet. Write a few chords first.',
  tooMany: (n, max) => `This sheet has ${n} chords, which is too long. AI correction takes up to ${max} at a time.`,
  whatIsSent: (strong) => [
    strong('Your lyrics are not sent'),
    ', and neither are the title, the artist or comments. Only these are sent: chords, how many syllables are sung on each chord (numbers only), beats, bars, sections, key, capo, tempo, time signature and instrument.',
  ],
  showSent: 'See the chord data that will be sent',

  mode: 'How to use AI',
  modeKey: 'Use an API key',
  modePaste: 'Copy a prompt to your AI',

  keyForm: 'Correct chords with an API key',
  keyNotice: (service, company, inChina) =>
    `When you start, your browser sends the chord data above straight to ${service} (run by ${company} in ${inChina ? 'mainland China' : 'the United States'}), and the cost is charged to your account there. Your key is not sent to this site. We suggest a key with a spending limit.`,
  start: 'Start correction',
  running: 'AI is checking…',
  cancel: 'Cancel',
  badReply: 'The AI did not reply in the required format. Try again or choose another model.',

  pasteIntro: 'For chat subscriptions: paste the prompt into your AI, then paste its reply back here. The chord data goes to whichever AI you paste it into.',
  copyPrompt: (copied) => `Copy prompt${copied ? ' (copied)' : ''}`,
  copyByHand: 'The browser blocked copying. Select all the text below and copy it',
  reply: 'Paste the whole AI reply here',
  readReply: 'Read reply',
  replyErrors: {
    'too-long': 'This text is too long. Paste only the AI’s reply.',
    'no-json': 'No list of changes found. Copy the AI’s whole reply and paste it again.',
    'bad-json': 'The AI’s reply is incomplete or its format is broken.',
    'bad-shape': 'The AI did not reply in the required format.',
    'wrong-version': 'The AI did not reply in the required format.',
    'wrong-sheet': 'This reply is for a different set of chords. It may be the wrong reply, or the chords changed after you copied the prompt. Copy the prompt again.',
  },
  copyRepair: (copied) => `Copy “ask the AI to reply again”${copied ? ' (copied)' : ''}`,
  repairHint: 'Send it in the same chat, then paste the new reply here',

  review: 'Changes suggested by AI',
  suggested: (n) => (n === 0 ? 'The AI found nothing to change' : n === 1 ? 'The AI suggests changing 1 chord' : `The AI suggests changing ${n} chords`),
  skipped: (n) => ` (${n} more could not be used and ${n === 1 ? 'was' : 'were'} skipped)`,
  manyChanges: 'The AI wants to change an unusual number of chords and may have misjudged the song, so nothing is ticked. Look at each one before you decide.',
  edit: (line, from, to, beats, strong) => [
    `Line ${line}: `,
    strong(from),
    ' → ',
    strong([to, beats !== null && (beats === 1 ? '1 beat' : `${beats} beats`)].filter(Boolean).join(', ')),
  ],
  apply: (n) => `Apply ${n} selected`,
  discard: 'Discard all',
};
export default en;
