import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './aiCorrection.messages.zh-TW';

const notes = (n: number) => (n === 1 ? '1 note' : `${n} notes`);

const en: Catalog<typeof zh> = {
  nothing: 'There are no notes to correct.',
  intro:
    'Uses your own AI to find extra and missing notes. The AI cannot hear the recording; it judges from the notes and how strongly each was detected. It can only remove notes, or add ones that were heard faintly. It makes mistakes, so listen before you apply.',
  applied: (n) => (n === 1 ? 'Applied 1 correction.' : `Applied ${n} corrections.`),
  undo: 'Undo correction',
  mode: 'How to use AI',
  modeKey: 'Automatic, with an API key',
  modePaste: 'Copy a prompt to your own AI',

  review: 'Changes suggested by the AI',
  suggestion: (deletes, adds, done, total) =>
    `${deletes + adds === 0 ? 'The AI suggests no changes' : `The AI suggests removing ${notes(deletes)} and adding ${notes(adds)}`}${done < total ? ` (${done} of ${total} parts done)` : ''}`,
  skipped: (n) => `${n} more could not be read and ${n === 1 ? 'was' : 'were'} skipped`,
  manyDeletes: (percent) => `The AI wants to remove a lot of notes (${percent}%). It may be wrong, so the removals are not ticked. Listen and decide for yourself.`,
  listen: 'Listen',
  listenBefore: 'Before',
  listenAfter: 'After',
  apply: (n) => `Apply ${n} ticked`,
  discard: 'Discard all',
  listenHint: 'Press play in the player to listen. Until you apply the changes, downloading and saving use the notes from before the correction.',
  deletes: (n) => `Remove ${notes(n)}`,
  adds: (n) => `Add ${notes(n)}`,
  selectAll: 'Select all',
  selectNone: 'Select none',

  keyForm: 'Correct with an API key',
  privacy: (service, place, company, parts, thousandChars) =>
    `When you press start, the note data goes straight from your browser to ${service} (run by ${company} in ${place}), without the recording or the song title. The cost is charged to your account. Your key is never sent to this site. A key with a spending limit is safest.${
      parts > 0 ? ` This will send ${parts === 1 ? '1 part' : `${parts} parts`}, about ${thousandChars},000 characters.` : ''
    }`,
  running: (done, total) => `AI correction running… ${done} of ${total} parts`,
  cancel: 'Cancel',
  start: 'Start correction',
  resume: 'Continue with the rest',
  finished: 'Finished',
  partFailed: (part) => `Part ${part}: the AI did not reply in the right format. Try again or choose another model.`,

  pasteIntro: (parts) =>
    `Works with chat services such as Claude, ChatGPT, Gemini and ChatGLM. The prompt contains only note data, not the recording or the song title. The data goes to whichever AI you paste it into.${
      parts > 1 ? ` This song is long, so it is split into ${parts} parts. You can paste them one by one in the same chat.` : ''
    }`,
  pasteCopy: 'Copy the prompt and send it to your AI',
  copyPrompt: (part, state) => `${part === null ? 'Copy prompt' : `Copy part ${part}`}${state === 'done' ? ' (done)' : state === 'copied' ? ' (copied)' : ''}`,
  copyManually: 'The browser does not allow automatic copying. Select all the text below and copy it.',
  pasteReply: 'Paste the AI’s whole reply here',
  readReply: 'Read reply',
  replyRead: (part) => (part === null ? 'Reply read' : `Part ${part} read`),
  copyRepair: (copied) => `Copy “ask the AI to reply again”${copied ? ' (copied)' : ''}`,
  repairHint: 'Send it in the same chat, then paste the new reply here',
  replyErrors: {
    'too-long': 'That is too long. Paste only the AI’s reply.',
    'no-json': 'No list of changes was found. Copy the AI’s whole reply and paste it again.',
    'bad-json': 'The AI’s reply is incomplete or badly formatted.',
    'bad-shape': 'The AI did not reply in the right format.',
    'wrong-version': 'The AI did not reply in the right format.',
    'wrong-song': 'This reply is for a different transcription. It may belong to another song, or the settings or notes changed after you copied the prompt. Copy the prompt again.',
    'wrong-part': 'The part number in this reply is wrong. Check that it belongs to this song.',
  },
};
export default en;
