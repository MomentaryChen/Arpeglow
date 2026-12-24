import { useMemo, useRef, useState } from 'react';
import type { PracticeMethod } from '@arpeglow/midi-core/instrument'; // pragma: allowlist secret
import type { Note } from '../transcribe/engine';
import { noteGroups, type Fingering } from '../transcribe/instrumentNotes';
import { checkFingering, groupFindings, type Finding } from './playCheck';
import { applyPlaces, loadPlaces, placeOptions, savePlaces, setKey, songPlacesKey, withChoice, withoutNote, type PlaceOption, type Places, type SaveResult } from './tabPlaces';
import type { StringKind } from './tabFingering';

interface Options {
  /** null = 這一頁不能改（鋼琴、轉譜頁）：什麼都不做，fingering 原樣回傳 */
  instrument: StringKind | null;
  /** 練習紀錄用的曲子識別碼；還沒算好（null）時只記在畫面上 */
  songKey: string | null | undefined;
  open?: readonly number[];
  method: PracticeMethod;
  semitones: number;
  /** 編好、移調後的音 */
  notes: Note[];
  /** 檔案的指法或程式推算的 */
  base: Fingering | null;
  rate: number;
  capo: number;
}

const NONE: Places = new Map();
const NO_FINDINGS: Finding[] = [];
/** 復原最多記幾步 */
const MAX_UNDO = 100;

/** 使用者改過的位置（tabPlaces.ts）和好不好按的檢查（playCheck.ts），接在練習頁的指法後面 */
export function useTabPlaces({ instrument, songKey, open, method, semitones, notes, base, rate, capo }: Options) {
  const song = instrument && songKey ? songPlacesKey(songKey, instrument, open) : null;
  const set = setKey(method, semitones);
  const scope = `${song} ${set}`;
  /** 這次開頁改了什麼：換練法、移調時重讀那一份 */
  const [edit, setEdit] = useState<{ scope: string; places: Places; result: SaveResult } | null>(null);
  const stored = useMemo(() => (song ? loadPlaces(song, set) : { places: NONE, others: 0 }), [song, set]);
  const current = edit?.scope === scope ? edit : null;
  const places = current?.places ?? stored.places;
  const undo = useRef<{ scope: string; places: Places }[]>([]);

  const fingering = useMemo(() => (instrument && base ? applyPlaces(base, notes, places, instrument, open) : base), [instrument, base, notes, places, open]);
  const findings = useMemo(() => (instrument && fingering ? checkFingering(notes, fingering, { instrument, rate, capo }) : NO_FINDINGS), [instrument, fingering, notes, rate, capo]);
  const grouped = useMemo(() => groupFindings(findings), [findings]);
  const groups = useMemo(() => (instrument ? noteGroups(notes) : []), [instrument, notes]);

  function commit(next: Places, remember = true) {
    const result = song ? savePlaces(song, set, next) : 'memory';
    if (result !== 'full' && remember) undo.current = [...undo.current.slice(1 - MAX_UNDO), { scope, places }];
    setEdit({ scope, places: result === 'full' ? places : next, result });
  }

  return {
    fingering,
    findings,
    grouped,
    /** 同時彈的音，依時間排好 */
    groups,
    /** 現在這個練法改過幾個音 */
    count: fingering?.edited?.size ?? 0,
    /** 在其他練法、移調下改過幾個：切回去就會出現 */
    others: stored.others,
    /** 上一次改有沒有存進這個瀏覽器；還沒改過是 null */
    result: current?.result ?? null,
    options: (note: Note): PlaceOption[] => (instrument && base && fingering ? placeOptions({ notes, base, fingering, places, instrument, open, rate, capo }, note) : []),
    choose: (note: Note, option: PlaceOption) => base && !option.current && commit(withChoice(places, base, note, option)),
    reset: (group: number, note: Note) => base && commit(withoutNote(places, base, groups[group], note)),
    resetAll: () => commit(NONE),
    canUndo: undo.current.some((u) => u.scope === scope),
    undo: () => {
      const i = undo.current.map((u) => u.scope).lastIndexOf(scope);
      if (i < 0) return;
      const { places: before } = undo.current[i];
      undo.current = undo.current.filter((_, k) => k !== i);
      commit(before, false);
    },
  };
}

export type TabPlaces = ReturnType<typeof useTabPlaces>;
