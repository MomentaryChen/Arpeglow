import type { Catalog } from '../i18n';
import type zh from './messages.zh-TW';

const en: Catalog<typeof zh> = {
  instruments: { piano: 'Piano', guitar: 'Guitar', ukulele: 'Ukulele' },
  judgement: { onTime: 'On time', early: 'Early', late: 'Late', missed: 'Missed' },
  modes: { wait: 'Wait', rhythm: 'Rhythm' },
  notes: (n) => (n === 1 ? '1 note' : `${n} notes`),
  beats: (n) => (n === 1 ? '1 beat' : `${n} beats`),
};
export default en;
