import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './sheetCheck.messages.zh-TW';

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
const beats = (n: number) => (n === 1 ? '1 beat' : `${n} beats`);

const en: Catalog<typeof zh> = {
  quality: {
    title: (p) => `“${p.chord}” may be “${p.to}”`,
    detail: (p) =>
      `The rest of the song uses ${p.usual} ${times(p.count)}, and the ${p.third} in ${p.chord} is outside the key, so ${p.missingMinor ? 'an “m” may be missing' : 'the “m” may be a mistake'}. Play both and keep the one that fits the song.`,
    fix: (p) => `Change to ${p.to}`,
    fixed: (p) => `Changed to ${p.to}`,
  },
  invalid: {
    title: (p) => (p.chord ? `“${p.chord}” is not recognised` : 'No chord inside the square brackets'),
    detail: (p) =>
      p.simpler
        ? `This chord is not supported yet, so play-along skips it. ${p.to} leaves out a note or two and sounds very close.`
        : 'Play-along skips it. Check the spelling, for example Am, G7, C/E or F#m. If it is not a chord, remove the square brackets.',
    fix: (p) => `Change to ${p.to}`,
    fixed: (p) => `Changed to ${p.to}`,
  },
  repeat: {
    title: (p) => `“${p.comment}” does not repeat anything`,
    detail: (p) =>
      p.times !== null
        ? `It is read as a comment, so the line of bars above is played only once. To play it ${times(p.times)}, write that line ${times(p.times)}.`
        : 'It is read as a comment, so the bars above are played only once. To repeat them, write those lines again.',
    fix: (p) => `Write the bars ${times(p.times ?? 1)}`,
    fixed: (p) => `Bars written ${times(p.times ?? 1)}`,
  },
  beats: {
    title: (p) => `${p.chords.join(', ')} may last only ${beats(p.beats)} each`,
    detail: (p) =>
      `These chords carry fewer syllables than the others in the section, so two of them may share a bar. The change takes the section from ${p.barsBefore} to ${p.barsAfter} bars. This is a guess from the lyrics: count along with the song to be sure.`,
    fix: (p) => `Change to ${beats(p.beats)} each`,
    fixed: (p) => `Changed to ${beats(p.beats)} each`,
  },
  key: {
    title: (p) => `No key given; it looks like ${p.candidates.join(' or ')}`,
    detail: (p) =>
      `Worked out from the chords${p.capo ? ' as written, without the capo' : ''}. ${p.key ? 'Add it, and your list and the transpose buttons will show this key.' : `Both keys use the same notes. Listen for the chord where the song comes to rest, then add a line such as {key: ${p.candidates[0]}}.`}`,
    fix: (p) => `Add {key: ${p.key}}`,
    fixed: (p) => `Added {key: ${p.key}}`,
  },
  tempo: {
    title: 'No tempo given',
    detail: (p) => `Play-along starts at ${p.bpm} BPM, and you can change it while you practise. If you know the tempo, add a line such as {tempo: 72}.`,
  },
  sections: {
    title: (p) => (p.only === null ? 'No sections' : `The whole song is under “${p.only}”`),
    detail: (p) =>
      p.only === null
        ? 'Add a line such as “Verse:” or “Chorus:” before each part. It is easier to find your place, and you can practise one part on its own.'
        : 'There is only one section label, so everything after it belongs to it. Add “Verse:” and “Chorus:” on their own lines to split the song.',
  },

  heading: 'Check',
  summary: (checks, hints) =>
    [checks && `${checks} to check`, hints && (hints === 1 ? '1 tip' : `${hints} tips`)].filter(Boolean).join(', ') || 'No problems found',
  checks: 'Worth checking',
  hints: 'Tips',
  more: (n) => `Show ${n} more`,
  line: (n) => `Line ${n}`,
  goToLine: (n) => `Go to line ${n}`,
  aiApplied: (n) => (n === 1 ? 'Applied 1 AI suggestion' : `Applied ${n} AI suggestions`),
  undo: 'Undo',
  note: 'The automatic check looks only at chords, syllable counts and spelling. It cannot hear the song, so there may be mistakes it does not list. Play along and listen.',
  askAi: 'Check again with your own AI',
  loading: 'Loading…',
};
export default en;
