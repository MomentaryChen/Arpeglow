import type { PracticeState } from './PracticePanel';
import type { PracticeLoopState } from './PracticeLoop';
import type { NoteNames, PracticeView } from './transportPrefs';

/** 一格一格調的值（速度、移調、瀑布速度、畫面大小）。text 是畫面上的字 */
export interface Stepper {
  text: string;
  canDown: boolean;
  canUp: boolean;
  step: (dir: -1 | 1) => void;
}

/** 停在第幾小節；沒有小節線就用時間 */
export type StagePlace = { bar: number; bars: number } | { time: string };
/** 循環第幾到第幾小節；沒有小節線就用時間，例如「0:03–0:08」 */
export type LoopRange = { from: number; to: number } | { time: string };

export interface Toggle {
  on: boolean;
  set: (on: boolean) => void;
}

/**
 * 鋼琴練習頁的控制項，由 MidiPreview 提供（狀態都在那裡），歌曲頁、暫停選單、設定彈窗只負責畫。
 * 分組就是設定彈窗的四頁：聲音、畫面、練法、琴與麥克風
 */
export interface PianoControls {
  /** 手、模式、判定寬嚴、伴奏、延遲校準、練習者 */
  practice: PracticeState;
  /** 自動加速、段落熟練度 */
  coach: PracticeLoopState;
  rate: Stepper;
  sound: {
    volume: number;
    setVolume: (v: number) => void;
    metronome: Toggle;
    countIn: Toggle;
    /** 播放音色；沒有接輸出是 null */
    out: { value: string; options: { id: string; label: string }[]; choose: (id: string) => void } | null;
    /** 鋼琴音色還在載入或載入失敗時的說明；好了是 null */
    note: string | null;
  };
  view: {
    /** 練習畫面看五線譜、瀑布或兩個都要 */
    practiceView: { value: PracticeView; options: [PracticeView, string][]; choose: (v: PracticeView) => void };
    /** 歌曲頁試聽時看什麼（可以多選） */
    songViews: { id: string; label: string; on: boolean; toggle: () => void }[];
    noteNames: { value: NoteNames; options: [NoteNames, string, string][]; choose: (v: NoteNames) => void };
    fingers: Toggle;
    /** 練完後的力度回饋 */
    dynamics: Toggle;
    fallSpeed: Stepper;
    /** 簡潔特效；auto = 畫面太慢自動打開的 */
    simpleFx: Toggle & { auto: boolean };
    /** 歌曲頁試聽的畫面大小 */
    zoom: Stepper;
  };
  method: { transpose: Stepper };
  input: {
    /** 選了麥克風：「考」不能用 */
    mic: boolean;
    /** 選了螢幕鍵盤：試玩，不計分 */
    trial: boolean;
    /** 有接琴（MIDI 輸入） */
    connected: boolean;
    /** 打開「用什麼彈」 */
    change: () => void;
    /** 打開「接琴與錄音」 */
    openDevices: () => void;
  };
}
