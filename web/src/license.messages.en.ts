import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './license.messages.zh-TW';

// Wording is deliberate: only "creator states", never "legal" or "licensed" (README, "License badges")
const DISCLAIMER =
  'Detected automatically from the video description or YouTube’s own marking. It is only what the creator states, and this site cannot confirm that it is correct. Check the licence terms at the original source before use.';

const en: Catalog<typeof zh> = {
  badges: {
    'public-domain': { label: 'Creator states: public domain', why: 'The description mentions public domain' },
    'creative-commons': { label: 'Creator states: CC licence', why: 'The description mentions Creative Commons, CC BY or CC0' },
    'free-use': { label: 'Creator states: free to use', why: 'The description mentions free to use or royalty free' },
    youtube: { label: 'YouTube marks CC BY', why: 'This is the licence set for the video itself on YouTube and does not necessarily cover MIDI files in the description' },
    trusted: {
      label: 'Link to a free-licence site',
      why: 'A MIDI link in the description points to a site that states a free-licence or public-domain policy (Mutopia Project, IMSLP)',
    },
  },
  disclaimer: DISCLAIMER,
  explain: (why) => `${why}. ${DISCLAIMER}`,
};
export default en;
