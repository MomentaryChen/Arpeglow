import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './modeGate.messages.zh-TW';

const or = (names: string[]) => names.join(' or ');

const en: Catalog<typeof zh> = {
  label: 'Practice mode notice',
  title: (owners) => `This page is for ${or(owners).toLowerCase()}`,
  otherMode: (current, owners) =>
    `You are in ${current.toLowerCase()} mode. The page still works as it is; if you switch, the menu and home page change to ${or(owners).toLowerCase()} practice.`,
  notChosen: (owners) => `You can use this page as it is. If you play ${or(owners).toLowerCase()}, switch and the whole site changes to suit it.`,
  switchTo: (instrument) => `Switch to ${instrument.toLowerCase()}`,
  backHome: (current) => `Back to ${current.toLowerCase()} home`,
  backToHome: 'Back to home',
};
export default en;
