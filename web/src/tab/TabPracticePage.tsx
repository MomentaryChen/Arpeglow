import { Midi } from '@tonejs/midi';
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { Link } from '../router';
import { setInstrument, useInstrument } from '../instrumentMode';
import { MAX_MIDI_BYTES, parseMidiBytes } from '@arpeglow/midi-core/midiFile';
import { hashBytes, notesSongKey } from '@arpeglow/midi-core/songKey';
import { assumedTiming, type Timing } from '@arpeglow/midi-core/timing';
import { applySustain } from '@arpeglow/midi-core/recording';
import { DEMO_NAME, demoMidiBytes } from '@arpeglow/midi-core/demoSong'; // pragma: allowlist secret
import { practiceInstrumentForSource, sourceInstrumentOf, type SongMeta } from '@arpeglow/midi-core/songLibrary'; // pragma: allowlist secret
import type { InstrumentId } from '@arpeglow/midi-core/instrument'; // pragma: allowlist secret
import type { Lesson } from '@arpeglow/midi-core/course';
import { LessonContext } from '../course/LessonContext';
import type { Note } from '../transcribe/engine';
import { fmtTime } from '../transcribe/fmtTime';
import { MidiPreview, type StringStage } from '../transcribe/MidiPreview';
import { MySongs, SongBackupActions, useSongList } from '../transcribe/MySongs';
import { SongPicker, useSongPicker, type PickerSection } from '../components/SongPicker';
import { Icon } from '../components/Icon';
import { notifySongsChanged, songLibrary } from '../transcribe/songStore';
import { micMockEnabled, setMicMonitor, startMic, stopMic, useMicPitch } from '../transcribe/micPitch';
import { openPrepareCard, PrepareCard, PrepareStatus } from '../prepare/PrepareCard';
import { usePrepare, usePrepareTest, type PrepareProbe } from '../prepare/usePrepare';
import { probeFromMicPitch } from './pitchProbe';
import { defaultTrack, fileFingeringProblem, importTab, isMidiBytes, MAX_TAB_BYTES, TAB_ACCEPT, type TabFile, type TabTrack } from './importTab';
import { fileFingering, stripFrets, type StringKind, type TabNote } from './tabFingering';
import { tabFileStore, type TabFileKind, type TabFileMeta, type TabFileStore } from './tabFiles';
import { downloadFromCloud } from '../sync/hooks';
import { onSyncApplied, useCloudSynced } from '../sync/status';
import { recordOpen } from '../history/record';
import { SPOT_PARAMS, spotFromSearch } from '../practiceSpot';
import { StringTuningOverride, useUkuleleStrings } from '../ukuleleStrings';
import { ukuleleOpen, type UkuleleStrings } from '@arpeglow/midi-core/tunings';
import type { PrepareInstrument } from '../prepare/prepareState';
import { UkuleleStringsToggle } from './UkuleleStringsToggle';
import { LaneBars, laneBars } from './laneBars';
import { CloseIcon, FileIcon, LockIcon, WarnIcon } from './icons';
import { useStageHeight } from './useStageHeight';
import './tab.css';

/** 這一頁正在練的曲子從哪裡來：TAB／MIDI 檔（最近開過的檔案）、內建示範曲、我的曲子、入門課程 */
type LoadedKind = TabFileKind | 'demo' | 'song' | 'lesson';

type TabCourse = typeof import('../course/tabLesson');

interface Loaded {
  /** 檔案：內容的雜湊（最近開過的清單與練習紀錄用）；我的曲子：曲庫的 key；示範曲：'demo'；入門課程：那一課的 id */
  id: string;
  name: string;
  kind: LoadedKind;
  /** 練習紀錄用的曲子識別碼（跟鋼琴練習頁算法相同，同一首的紀錄歸在一起）；TAB 檔另外算（含音軌） */
  practiceKey: string;
  /** 原曲樂器（MIDI 的音色、或轉譜時選的來源樂器）：吉他譜在吉他上預設照原譜練 */
  sourceInstrument: InstrumentId | null;
  /** TAB 檔才有 */
  tab: TabFile | null;
  /** MIDI 檔的音 */
  midi: { notes: Note[]; duration: number; timing: Timing } | null;
  track: number;
  /** 入門課程：這一課與下載好的課程內容 */
  lesson?: { lesson: Lesson; course: TabCourse };
}

const KIND_LABEL: Record<StringKind, string> = { guitar: '吉他', ukulele: '烏克麗麗' };

function trackLabel(t: TabTrack): string {
  const kind = t.tuning?.kind
    ? `${KIND_LABEL[t.tuning.kind]}${t.tuning.ukulele === 'low-g' ? '・低音 G' : ''}`
    : t.tuning
      ? `${t.tuning.open.length} 弦`
      : t.percussion
        ? '鼓'
        : '沒有 TAB';
  return `${t.name}（${kind}${t.tuning && !t.tuning.standard && t.tuning.kind ? '・非標準定弦' : ''}，${t.notes.length} 個音）`;
}

/** 這一頁用網址記住的曲子：?demo=1 示範曲、?song=<key> 我的曲子、?file=<id> 最近開過的檔案、?lesson=<id> 入門課程（「最近看過」與首頁卡片連過來） */
const SONG_PARAMS = ['demo', 'song', 'file', 'lesson'];

/** 換了曲子：網址跟著換（不留瀏覽紀錄），重新整理後還是這一首。其他參數（例如開發用的 ?micmock）照留 */
function replaceUrl(params: Record<string, string> | null) {
  const q = new URLSearchParams(location.search);
  [...SONG_PARAMS, ...SPOT_PARAMS].forEach((k) => q.delete(k));
  Object.entries(params ?? {}).forEach(([k, v]) => q.set(k, v));
  const search = q.toString();
  const next = `${location.pathname}${search ? `?${search}` : ''}`;
  if (`${location.pathname}${location.search}` !== next) history.replaceState(history.state, '', next);
}

/** 檔名去掉副檔名 */
const baseName = (name: string) => name.replace(/\.(mid|midi|gp\d?|gpx|musicxml|xml|mxl)$/i, '');

const SONG_ICON = { file: 'file', recording: 'mic', transcription: 'headphones' } as const;
const TRANSCRIBED_FROM = { piano: '鋼琴轉譜', guitar: '吉他轉譜', other: '轉譜結果' } as const;

/** 我的曲子在選單裡的第二行：從哪裡來、多長 */
function songDetail(s: SongMeta): string {
  const kind = s.source === 'file' ? 'MIDI 檔' : s.source === 'recording' ? '我的錄音' : TRANSCRIBED_FROM[sourceInstrumentOf(s)];
  return `${kind}・${fmtTime(s.duration)}・${s.noteCount.toLocaleString()} 個音`;
}

async function readBytes(file: File): Promise<Uint8Array> {
  return new Uint8Array(await file.arrayBuffer());
}

/** 吉他、烏克麗麗模式的 TAB 指彈：開 TAB 檔（或 MIDI 檔），用指板與 TAB 捲軸跟彈 */
export default function TabPracticePage() {
  const { profile } = useInstrument();
  const synced = useCloudSynced();
  const instrument: StringKind | null = profile.id === 'guitar' || profile.id === 'ukulele' ? profile.id : null;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [store, setStore] = useState<TabFileStore | null>(null);
  const storeState = store;
  const [recent, setRecent] = useState<TabFileMeta[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const seq = useRef(0);
  const { songs, available: libraryAvailable } = useSongList();
  const [libNotice, setLibNotice] = useState<string | null>(null);
  const bootOnce = useRef(false);
  /** 從「今天練什麼」連過來：要練哪一段（practiceSpot.ts），只給網址指的那一首 */
  const [spot] = useState(() => {
    const at = spotFromSearch(location.search);
    const q = new URLSearchParams(location.search);
    return at && { at, id: q.get('song') ?? q.get('file') ?? q.get('lesson') ?? 'demo' };
  });
  const instName = instrument ? KIND_LABEL[instrument] : '';

  // 開始前準備：麥克風走音高那一路（micPitch，一次一個音），只有按了按鈕才開
  const mic = useMicPitch();
  const reading = probeFromMicPitch(mic);
  const probe: PrepareProbe = { ...reading, start: startMic, stop: stopMic };
  const prepInstrument: PrepareInstrument = instrument ?? 'guitar';
  /** 練習台在播放或跟彈：喇叭的聲音不算撥空弦的測試 */
  const [stageRunning, setStageRunning] = useState(false);
  /** 少用的設定（循環、節拍器、移調、檢視、捲軸速度…）收在一塊面板裡。只記在這次開頁，不存 */
  const [toolsOpen, setToolsOpen] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  /** 「換一首」選單（SongPicker）：練習台上面、暫停與成績都能打開 */
  const picker = useSongPicker(() => titleRef.current);
  const titleRef = useRef<HTMLDivElement>(null);
  /** 練習台剛好填滿視窗剩下的高度，播放鍵一直在畫面裡 */
  useStageHeight(stageRef, loaded !== null);
  const prep = usePrepare(prepInstrument, { playing: false, micOn: reading.status === 'on' && !stageRunning, micError: !!reading.error });
  usePrepareTest(prep, probe);

  // 換了一首：捲回最上面，練習台才在畫面裡
  const shownId = loaded ? `${loaded.kind}:${loaded.id}` : null;
  useEffect(() => {
    if (shownId) window.scrollTo({ top: 0 });
  }, [shownId]);

  // 播放中打開選單：先停下來。prepareOpen 是練習台「前面有東西擋著，先停」的訊號，亮一下就好（一直亮著會收掉開始鍵）；
  // 打開時還在數預備拍的，數完開始走的那一刻也會停
  const [hold, setHold] = useState(false);
  useEffect(() => {
    if (picker.open && stageRunning) setHold(true);
  }, [picker.open, stageRunning]);
  useEffect(() => {
    if (hold) setHold(false);
  }, [hold]);

  // 練完離開全螢幕的練習畫面後，成績不一定在畫面裡
  useEffect(() => {
    if (stageRunning) return;
    const id = requestAnimationFrame(() => stageRef.current?.querySelector('.practice-result')?.scrollIntoView({ block: 'nearest' }));
    return () => cancelAnimationFrame(id);
  }, [stageRunning]);

  // 離開頁面就關掉麥克風
  useEffect(() => stopMic, []);

  useEffect(() => {
    let alive = true;
    void tabFileStore().then(async (s) => {
      if (!alive) return;
      setStore(s);
      const list = await s.list();
      setRecent(list);
      // 從「最近看過」連過來（/tab?file=<id>）：直接打開那個檔案
      const want = new URLSearchParams(location.search).get('file');
      if (!want || !alive || seq.current > 0) return;
      const meta = list.find((f) => f.id === want);
      if (meta) void openRecent(meta, s);
      else setError('找不到這個檔案：可能已經從最近開過的檔案刪除，或還沒同步到這台裝置。');
    });
    // 雲端同步改了清單（別台開過的檔案）：重讀
    const off = onSyncApplied((c) => {
      if (c === 'tabFile') void tabFileStore().then(async (s) => alive && setRecent(await s.list()));
    });
    return () => {
      alive = false;
      off();
    };
  }, []);

  // 網址帶 ?demo=1 或 ?song=<key>（首頁卡片、「最近看過」、我的曲子）：直接打開。
  // 只在第一次曲庫就緒時跑；使用者在這之前已經自己開了別的（seq 動過）就不蓋掉
  useEffect(() => {
    if (!instrument || libraryAvailable === null || bootOnce.current) return;
    bootOnce.current = true;
    const q = new URLSearchParams(location.search);
    const song = q.get('song');
    if (seq.current > 0) return;
    if (song) {
      if (libraryAvailable) void openSong(song, true);
      else setLibNotice('這個瀏覽器無法使用我的曲子。');
    } else if (q.has('lesson')) void openLesson(q.get('lesson') ?? '');
    else if (q.has('demo')) loadDemo();
    // 只在曲庫第一次就緒時跑；openSong / loadDemo 用當下那次渲染
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [instrument, libraryAvailable]);

  /** 內建示範曲（跟鋼琴練習頁同一首）：不寫進最近開過的檔案、也不記進「最近看過」 */
  function loadDemo() {
    ++seq.current;
    setError(null);
    setBusy(false);
    try {
      const bytes = demoMidiBytes(Midi);
      const parsed = parseMidiBytes(bytes);
      setLoaded({
        id: 'demo',
        name: DEMO_NAME,
        kind: 'demo',
        practiceKey: hashBytes(bytes),
        sourceInstrument: null,
        tab: null,
        midi: { notes: parsed.notes, duration: parsed.duration, timing: parsed.timing },
        track: 0,
      });
      replaceUrl({ demo: '1' });
      picker.done();
    } catch (e) {
      console.warn('[tab] demo failed', e);
      setError('示範曲載入失敗，請改開自己的檔案。');
    }
  }

  /** 網址的 ?lesson=<id>：課程內容要用才下載。不認得的課照平常停在選曲 */
  async function openLesson(id: string) {
    const mine = ++seq.current;
    setBusy(true);
    try {
      const course = await import('../course/tabLesson');
      if (mine === seq.current) loadLesson(course.lessonById(id), course);
    } catch (e) {
      console.warn('[tab] lesson failed', e);
      if (mine === seq.current) setError('這一課下載不了。請檢查網路，再重新整理頁面。');
    } finally {
      if (mine === seq.current) setBusy(false);
    }
  }

  /** 入門課程的旋律課：跟示範曲一樣不寫進最近開過的檔案 */
  function loadLesson(lesson: Lesson | undefined, course: TabCourse): boolean {
    if (lesson?.kind !== 'tab') return false;
    ++seq.current;
    setError(null);
    setLibNotice(null);
    setBusy(false);
    const { bytes, parsed } = course.lessonSong(lesson, Midi);
    setLoaded({
      id: lesson.id,
      name: lesson.title,
      kind: 'lesson',
      lesson: { lesson, course },
      practiceKey: hashBytes(bytes),
      sourceInstrument: null,
      tab: null,
      midi: { notes: parsed.notes, duration: parsed.duration, timing: parsed.timing },
      track: 0,
    });
    replaceUrl({ lesson: lesson.id });
    picker.done();
    return true;
  }

  /** 從「我的曲子」開：用網站目前的吉他或烏克麗麗練（want：從網址連過來的，失敗時說找不到） */
  async function openSong(key: string, want = false) {
    const mine = ++seq.current;
    setError(null);
    setLibNotice(null);
    setBusy(true);
    try {
      const lib = await songLibrary();
      const got = lib && (await lib.open(key));
      if (mine !== seq.current) return;
      if (!got) {
        setLibNotice(want ? '找不到這首曲子：可能已經刪除，或還沒同步到這台裝置。' : '找不到這首曲子，可能已經在別的分頁刪除了。');
        notifySongsChanged();
        return;
      }
      const { meta, data } = got;
      // 錄下的彈奏：站內播放不會播踏板，用踏板延長後的音長（跟鋼琴練習頁一樣）
      const midi = data.recording
        ? {
            notes: applySustain(data.recording.rec.notes, data.recording.rec.pedal),
            duration: data.recording.rec.duration,
            timing: assumedTiming(data.recording.bpm),
            source: null,
            practiceKey: notesSongKey(data.recording.rec.notes),
          }
        : (() => {
            const parsed = parseMidiBytes(data.bytes);
            return { notes: parsed.notes, duration: parsed.duration, timing: parsed.timing, source: parsed.sourceInstrument ?? null, practiceKey: hashBytes(data.bytes) };
          })();
      // 轉譜時選了吉他的曲子（轉出的 MIDI 一律是鋼琴音色，看檔案猜不出來）：當成吉他譜
      const source: InstrumentId | null = practiceInstrumentForSource(sourceInstrumentOf(meta)) ?? midi.source;
      setLoaded({
        id: key,
        name: meta.name,
        kind: 'song',
        practiceKey: midi.practiceKey,
        sourceInstrument: source,
        tab: null,
        midi: { notes: midi.notes, duration: midi.duration, timing: midi.timing },
        track: 0,
      });
      replaceUrl({ song: key });
      picker.done();
      notifySongsChanged();
      recordOpen('song', key, meta.name);
    } catch (e) {
      console.warn('[songs] open failed', e);
      if (mine === seq.current) setLibNotice(`無法開啟這首曲子：${(e as Error).message}`);
    } finally {
      if (mine === seq.current) setBusy(false);
    }
  }

  async function pinSong(song: SongMeta) {
    try {
      const lib = await songLibrary();
      await lib?.togglePin(song.key);
      notifySongsChanged();
    } catch (e) {
      console.warn('[songs] pin failed', e);
      setLibNotice('釘選失敗，請重新整理頁面再試一次。');
    }
  }

  async function deleteSong(song: SongMeta) {
    if (!window.confirm(`從我的曲子刪除「${song.name}」？`)) return;
    try {
      const lib = await songLibrary();
      await lib?.remove(song.key);
      notifySongsChanged();
    } catch (e) {
      console.warn('[songs] delete failed', e);
      setLibNotice('刪除失敗，請重新整理頁面再試一次。');
    }
  }

  async function refresh(s = store) {
    if (s) setRecent(await s.list());
  }

  /** 讀進來的位元組 → 可以練的曲子。track 是上次選的音軌 */
  async function load(bytes: Uint8Array, name: string, track: number | null): Promise<Loaded & { kind: TabFileKind }> {
    const id = hashBytes(bytes);
    if (isMidiBytes(bytes)) {
      if (bytes.byteLength > MAX_MIDI_BYTES) throw new Error(`檔案太大（上限 ${MAX_MIDI_BYTES / 1024 / 1024} MB）。`);
      const parsed = parseMidiBytes(bytes);
      return {
        id,
        name,
        kind: 'midi',
        practiceKey: id,
        sourceInstrument: parsed.sourceInstrument ?? null,
        tab: null,
        midi: { notes: parsed.notes, duration: parsed.duration, timing: parsed.timing },
        track: 0,
      };
    }
    const tab = await importTab(bytes);
    const pick = track !== null && track >= 0 && track < tab.tracks.length ? track : defaultTrack(tab.tracks, instrument ?? 'guitar');
    if (pick < 0) throw new Error('這個檔案裡沒有能練的音軌（只有鼓或沒有音符）。');
    return { id, name, kind: 'tab', practiceKey: id, sourceInstrument: null, tab, midi: null, track: pick };
  }

  async function show(bytes: Uint8Array, name: string, track: number | null, given = storeState) {
    const mine = ++seq.current;
    setBusy(true);
    setError(null);
    try {
      const next = await load(bytes, name, track);
      if (mine !== seq.current) return;
      setLoaded(next);
      picker.done();
      // 先清掉示範曲、我的曲子的參數；存進最近開過的檔案（而且存得住）之後網址改成 ?file=<id>，重新整理還是這個檔案
      replaceUrl(null);
      recordOpen('tab', next.id, name);
      // 頁面剛打開、清單還沒讀好就選了檔案：等它好了再存（不然這個檔案不會進最近開過的檔案）
      const store = given ?? (await tabFileStore().catch(() => null));
      if (store) {
        try {
          await store.remember({ id: next.id, name, kind: next.kind, bytes, track: next.kind === 'tab' ? next.track : null });
          if (store.persistent && mine === seq.current) replaceUrl({ file: next.id });
          await refresh(store);
        } catch (e) {
          console.warn('[tab-files] save failed', e);
        }
      }
    } catch (e) {
      if (mine === seq.current) setError((e as Error).message);
    } finally {
      if (mine === seq.current) setBusy(false);
    }
  }

  async function openFile(file: File) {
    if (file.size > Math.max(MAX_TAB_BYTES, MAX_MIDI_BYTES)) {
      setError('檔案太大。');
      return;
    }
    await show(await readBytes(file), file.name, null);
  }

  async function openRecent(meta: TabFileMeta, s = store) {
    const rec = await s?.get(meta.id);
    if (!rec) {
      setError('找不到這個檔案，可能已經在別的分頁刪除了。');
      await refresh();
      return;
    }
    if (rec.cloud) {
      // 內容只在雲端（§7.4）：先下載，show() 存回本機
      setBusy(true);
      const bytes = await downloadFromCloud('tabFile', rec.id);
      setBusy(false);
      if (!bytes) {
        setError('這個檔案在雲端，請登入並連上網路後再開。');
        return;
      }
      await show(bytes, rec.name, rec.track, s);
      return;
    }
    await show(new Uint8Array(rec.bytes), rec.name, rec.track, s);
  }

  async function removeRecent(meta: TabFileMeta) {
    if (!window.confirm(`從最近開過的檔案刪除「${meta.name}」？`)) return;
    await store?.delete(meta.id);
    await refresh();
  }

  function pickTrack(track: number) {
    setLoaded((l) => (l ? { ...l, track } : l));
    if (loaded?.kind === 'tab') void store?.setTrack(loaded.id, track);
  }

  function pick(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (f) void openFile(f);
  }

  function drop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f) void openFile(f);
  }

  /** 開了曲子之後沒有拖曳框：檔案拖到這一頁（或「換一首」選單）的任何地方都能開 */
  const pageDrop = {
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes('Files')) return;
      e.preventDefault();
      setDragging(true);
    },
    onDragLeave: (e: DragEvent) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setDragging(false),
    onDrop: (e: DragEvent) => e.dataTransfer.types.includes('Files') && drop(e),
  };

  function closePicker() {
    // 訊息在選單裡看過了，不要關掉之後又出現在練習台上面
    setError(null);
    setLibNotice(null);
    picker.close();
  }

  const track = loaded?.tab ? loaded.tab.tracks[loaded.track] : null;
  /** 不能用檔案指法的原因；null = 可以用（或是 MIDI 檔，本來就沒有） */
  const problem = track && instrument ? fileFingeringProblem(track, instrument) : null;
  const useFile = !!track && !!instrument && problem === null;
  const notes = useMemo<Note[]>(() => {
    if (!loaded) return [];
    if (loaded.midi) return loaded.midi.notes;
    if (!track) return [];
    return useFile ? track.notes : stripFrets(track.notes);
  }, [loaded, track, useFile]);
  /** TAB 檔自己寫了烏克麗麗定弦（高音 G 或低音 G）：照檔案，蓋過使用者的設定；其他（MIDI、示範曲）照設定 */
  const fileStrings: UkuleleStrings | null = instrument === 'ukulele' && track?.tuning?.kind === 'ukulele' ? (track.tuning.ukulele ?? null) : null;
  const ukuleleSetting = useUkuleleStrings();
  const strings = fileStrings ?? ukuleleSetting;
  const fingeringFor = useCallback(
    (stage: Note[]) => (instrument ? fileFingering(stage as TabNote[], instrument, instrument === 'ukulele' ? ukuleleOpen(strings) : undefined) : null),
    [instrument, strings],
  );
  const duration = loaded?.midi?.duration ?? loaded?.tab?.duration ?? 0;
  const timing = loaded?.midi?.timing ?? loaded?.tab?.timing;
  const bars = useMemo(() => laneBars(notes, duration, timing), [notes, duration, timing]);
  const title = loaded ? loaded.tab?.title || baseName(loaded.name) : '';
  const course = loaded?.lesson?.course;
  const lesson = loaded?.lesson?.lesson;
  /** TAB 檔照檔案的譜練（不選練法）；MIDI 來源（示範曲、我的曲子、MIDI 檔）由程式編成這把琴的版本，可以選旋律、和弦或照原譜 */
  const fixedMethod = loaded?.kind === 'tab';
  const practiceKey = loaded?.kind === 'tab' ? hashBytes(new TextEncoder().encode(`${loaded.id}:${loaded.track}`)) : loaded?.practiceKey;

  /** 還沒有譜：到找譜搜尋這首（有曲名就帶著） */
  const findHref = `/chords/find${title ? `?${new URLSearchParams({ q: title.slice(0, 100) })}` : ''}`;

  const notSaved = store && !store.persistent ? '這個瀏覽器不能把檔案存在裝置上（可能是隱私模式），重新整理後清單就會不見。' : null;
  const nowDetail = loaded ? { demo: '示範曲', lesson: '入門課程', song: '我的曲子', tab: 'TAB 檔', midi: 'MIDI 檔' }[loaded.kind] : undefined;
  /** 「換一首」選單的清單：這一頁能用這把琴練的都在裡面 */
  const sections: PickerSection[] = [
    {
      id: 'demo',
      title: '示範曲',
      items: [{ id: 'demo', title: baseName(DEMO_NAME), detail: `編成${instName}的旋律`, icon: 'score', current: loaded?.kind === 'demo', onPick: loadDemo }],
    },
    {
      id: 'recent',
      title: '最近開過的檔案',
      items: recent.map((f) => ({
        id: f.id,
        title: baseName(f.name),
        detail: `${f.kind === 'midi' ? 'MIDI 檔' : 'TAB 檔'}${f.cloud ? '・雲端' : ''}`,
        icon: 'file',
        current: (loaded?.kind === 'tab' || loaded?.kind === 'midi') && loaded.id === f.id,
        onPick: () => openRecent(f),
        onDelete: () => void removeRecent(f),
      })),
      note: recent.length > 0 && notSaved,
    },
    {
      id: 'songs',
      title: '我的曲子',
      items: songs.map((s) => ({
        id: s.key,
        title: baseName(s.name),
        detail: songDetail(s),
        icon: SONG_ICON[s.source],
        current: loaded?.kind === 'song' && loaded.id === s.key,
        onPick: () => openSong(s.key),
        pin: { on: !!s.pinned, toggle: () => void pinSong(s) },
        onDelete: () => void deleteSong(s),
      })),
      empty: libraryAvailable ? '轉好的曲子、在鋼琴模式開過的 MIDI 檔和錄音會出現在這裡。' : undefined,
      note: libraryAvailable && (
        <>
          <SongBackupActions />
          <p>{synced ? '私人同步到你的帳號，只有你看得到。' : '只存在這個瀏覽器，不會上傳；清除瀏覽器資料或換瀏覽器就看不到。'}</p>
        </>
      ),
    },
  ];

  const stringsName = (s: UkuleleStrings) => (s === 'low-g' ? '低音 G' : '高音 G');
  // 4 弦的選擇在準備卡裡：收起來時留一個小標籤，點了打開
  const stringsChip =
    instrument === 'ukulele' && prep.view !== 'full' ? (
      <button type="button" className="pc-chip" onClick={() => openPrepareCard(prep)} data-testid="tab-strings-chip">
        4 弦：{stringsName(strings)}
        {fileStrings ? '（照檔案）' : ''}
      </button>
    ) : null;
  const stage: StringStage = {
    status: <PrepareStatus prep={prep} probe={probe} extra={stringsChip} />,
    playStatus: <PrepareStatus prep={prep} probe={probe} part="line" />,
    pauseTools: (
      <>
        <PrepareStatus prep={prep} probe={probe} part="tools" extra={stringsChip} />
        <button type="button" className="btn" onClick={picker.show}>
          換一首
        </button>
      </>
    ),
    listening: reading.status === 'on',
    settings: { open: toolsOpen, setOpen: setToolsOpen },
    prepare: ({ start, watch }) =>
      prep.view === 'full' ? (
        <PrepareCard
          prep={prep}
          probe={probe}
          onStart={start}
          onWatchOnly={watch}
          stringsStep={instrument === 'ukulele' ? <UkuleleStringsToggle fileStrings={fileStrings} /> : undefined}
        >
          <label className="tab-monitor small">
            <input type="checkbox" checked={mic.monitor} onChange={(e) => setMicMonitor(e.target.checked)} /> 把聽到的音用鋼琴音色彈出來（請戴耳機，不然麥克風會把喇叭的鋼琴聲也當成你彈的）
          </label>
          {micMockEnabled() && <p className="muted small">開發用：在 console 呼叫 micMock.tone(82.41) 餵一個音，不開啟麥克風。</p>}
        </PrepareCard>
      ) : null,
    prepareOpen: prep.view === 'full' || hold,
    noMic: prep.watchOnly || (!!reading.error && reading.status !== 'on'),
    openPrepare: () => openPrepareCard(prep),
    onRunning: setStageRunning,
    capo: useFile ? (track?.capo ?? 0) : 0,
  };

  const rights = (
    <div className="tab-rights small">
      <p>
        <LockIcon />
        {synced ? '檔案在這台裝置上讀取；最近開過的檔案私人同步到你的帳號，只有你看得到。' : '檔案只在這台裝置上讀取與儲存，不會上傳。'}
      </p>
      <p>請只開你有權使用的檔案（自己寫的、或作者允許你使用的譜）。</p>
    </div>
  );

  return (
    <div className="transcribe tab-page" data-loaded={loaded ? '' : undefined} data-score-inst={instrument ?? 'guitar'} {...(loaded ? pageDrop : null)}>
      <input ref={inputRef} type="file" accept={`${TAB_ACCEPT},.mid,.midi`} hidden onChange={pick} data-testid="tab-file-input" />
      <div className="tx-head">
        <h1>TAB 指彈</h1>
        {!loaded && <p>{instrument ? `${instName}照著 TAB 一個音一個音彈。` : ''}數字沿著弦滑過來，到線上時彈。</p>}
      </div>

      {!instrument ? (
        <section className="tx-card tab-mode">
          <p>TAB 指彈是吉他、烏克麗麗的練習。你彈哪一種？</p>
          <div className="tab-mode-actions">
            <button type="button" className="btn primary" onClick={() => setInstrument('guitar')}>
              吉他
            </button>
            <button type="button" className="btn" onClick={() => setInstrument('ukulele')}>
              烏克麗麗
            </button>
          </div>
        </section>
      ) : (
        <>
          {/* 烏克麗麗主要練和弦，TAB 是第二條路 */}
          {!loaded && instrument === 'ukulele' && (
            <section className="tx-card tab-uke">
              <p className="tab-uke-chords">
                烏克麗麗先從和弦彈唱開始比較快上手。<Link to="/chords">去練和弦</Link>
              </p>
              <UkuleleStringsToggle />
            </section>
          )}

          {/* 還沒開曲子：示範曲放最前面，按一下就能玩 */}
          {!loaded && (
            <section className="tx-card tab-demo" aria-labelledby="tab-demo-title">
              <div className="tab-demo-body">
                <h2 id="tab-demo-title">先玩示範曲</h2>
                <p className="muted">
                  歡樂頌，編成{instName}的旋律。先讓麥克風聽得到你的琴，再按「開始練習」；沒有麥克風也能點指板上亮的格子。
                </p>
              </div>
              <div className="tab-demo-actions">
                <button type="button" className="btn primary lg" onClick={loadDemo} disabled={busy}>
                  先玩示範曲
                </button>
              </div>
            </section>
          )}

          {!picker.open && libNotice && <p className="my-songs-notice small"><WarnIcon /> {libNotice}</p>}
          {loaded && !picker.open && error && <div className="error"><WarnIcon /> {error}</div>}

          {loaded && (
            <section className="tx-card song-stage">
              <div className="midi-info">
                <div>
                  <div className="count" ref={titleRef}>{title}</div>
                  <div className="muted small">
                    {notes.length.toLocaleString()} 個音 · {fmtTime(duration)}
                    {loaded.tab?.artist ? ` · ${loaded.tab.artist}` : ''}
                    {track && track.capo > 0 ? ` · 移調夾第 ${track.capo} 格（品數從琴頭算）` : ''}
                    {loaded.kind === 'song' ? ' · 我的曲子' : ''}
                    {course && lesson && ` · 入門課程第 ${course.lessonNumber(lesson)} 課：${lesson.teaches}`}
                  </div>
                </div>
                <div className="midi-info-actions">
                  <button type="button" className="btn" onClick={picker.show} aria-haspopup="dialog" data-testid="change-song">
                    換一首
                  </button>
                </div>
              </div>
              {loaded.tab && loaded.tab.tracks.length > 1 && (
                <label className="tab-track">
                  <span className="tool-label">音軌</span>
                  <select value={loaded.track} onChange={(e) => pickTrack(Number(e.target.value))}>
                    {loaded.tab.tracks.map((t, i) => (
                      <option key={t.index} value={i} disabled={t.percussion || t.notes.length === 0}>
                        {trackLabel(t)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {problem && (
                <p className="tab-note small" role="note">
                  {problem}這一軌改用程式推算的指法{track?.tuning && !track.tuning.standard ? '，音照檔案' : ''}。
                </p>
              )}
              {useFile && track?.hasFingers && (
                <p className="muted small tab-fingers-hint">檔案有寫左手手指（1 食指、2 中指、3 無名指、4 小指）：指板圓點和 TAB 的手指照檔案，沒寫的由程式推算。</p>
              )}
              {notes.length > 0 && (
                <StringTuningOverride.Provider value={fileStrings}>
                <LaneBars.Provider value={bars}>
                {/* 用別的樂器彈這一課：可以彈，但不記進課程 */}
                <LessonContext.Provider value={course && lesson?.instrument === instrument ? { lesson, open: (next) => loadLesson(next, course), Run: course.LessonRun } : null}>
                <div className="tab-stage" ref={stageRef}>
                  <MidiPreview
                    key={`${loaded.kind}:${loaded.id}:${loaded.track}:${instrument}:${useFile}:${instrument === 'ukulele' ? strings : ''}`}
                    notes={notes}
                    duration={duration}
                    timing={timing}
                    title={title}
                    practiceKey={practiceKey}
                    instrument={instrument}
                    sourceInstrument={loaded.sourceInstrument}
                    fixedMethod={fixedMethod}
                    fingeringFor={useFile ? fingeringFor : null}
                    stringStage={stage}
                    spot={spot?.id === loaded.id ? spot.at : null}
                  />
                </div>
                </LessonContext.Provider>
                </LaneBars.Provider>
                </StringTuningOverride.Provider>
              )}
            </section>
          )}

          {!loaded && (
            <section className="tx-card tab-pick" aria-label="開自己的譜">
              <div className="tab-pick-head">
                <h2>開自己的譜</h2>
              </div>
              <div className={`tab-open${recent.length || libraryAvailable ? ' with-recent' : ''}`}>
                <div
                  className={`dropzone${dragging ? ' over' : ''}${busy ? ' busy' : ''}`}
                  onDragOver={(e) => (e.preventDefault(), setDragging(true))}
                  onDragLeave={() => setDragging(false)}
                  onDrop={drop}
                  onClick={() => inputRef.current?.click()}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && inputRef.current?.click()}
                >
                  {busy ? (
                    <div className="main">讀取中…</div>
                  ) : (
                    <div>
                      <div className="big" aria-hidden>
                        <FileIcon />
                      </div>
                      <div className="main">
                        拖曳 TAB 檔到這裡，或<u>點此選擇檔案</u>
                      </div>
                      <div className="muted small">Guitar Pro（.gp、.gp3–.gp5、.gpx）、MusicXML（.musicxml、.xml、.mxl）或 MIDI 檔</div>
                      <div className="muted small">檔案有寫弦、品和手指就照檔案，沒寫的由程式推算</div>
                    </div>
                  )}
                </div>
                {(recent.length > 0 || libraryAvailable) && (
                  <div className="tab-lists">
                    {recent.length > 0 && (
                      <div className="tab-recent">
                        <h2 className="tab-recent-title">最近開過的檔案</h2>
                        <ul>
                          {recent.map((f) => (
                            <li key={f.id}>
                              <button type="button" className="tab-recent-open" onClick={() => void openRecent(f)} title={`開啟「${f.name}」`}>
                                <span className="tab-recent-name">{f.name}</span>
                                <span className="muted small">
                                  {f.kind === 'midi' ? 'MIDI 檔' : 'TAB'}
                                  {f.cloud && '・雲端'}
                                </span>
                              </button>
                              <button type="button" className="btn tab-recent-del" onClick={() => void removeRecent(f)} aria-label={`刪除「${f.name}」`}>
                                <CloseIcon />
                              </button>
                            </li>
                          ))}
                        </ul>
                        {notSaved && <p className="muted small">{notSaved}</p>}
                      </div>
                    )}
                    {libraryAvailable && (
                      <MySongs
                        songs={songs}
                        currentKey={null}
                        onOpen={(k) => void openSong(k)}
                        onDelete={(song) => void deleteSong(song)}
                        onPin={(song) => void pinSong(song)}
                        emptyHint={`在「從音檔或 YouTube 轉譜」轉好的曲子、開過的 MIDI 檔和錄音會存在「我的曲子」，點一首就用${instName}練。`}
                      />
                    )}
                  </div>
                )}
              </div>
              {error && <div className="error"><WarnIcon /> {error}</div>}
              {/* 沒有譜：自己把音檔或 YouTube 影片轉成譜（轉譜頁在吉他、烏克麗麗模式存好就回到這裡練） */}
              <p className="tab-transcribe">
                <Link to="/transcribe" className="btn">
                  從音檔或 YouTube 轉譜
                </Link>
                <span className="muted small">沒有譜？用 AI 把錄音轉成譜，存到我的曲子後直接在這裡用{instName}練。</span>
              </p>
              <p className="tab-find small">
                <Link to={findHref} data-testid="tab-find-link">
                  還沒有譜？找譜
                </Link>
                <span className="muted">：輸入歌名，找{instName}的教學影片與譜</span>
              </p>
              {rights}
            </section>
          )}

          <SongPicker
            open={picker.open}
            onClose={closePicker}
            now={loaded && { title, detail: nowDetail }}
            sections={sections}
            dropping={dragging}
            actions={
              <>
                <button type="button" className="sp-btn is-main" onClick={() => inputRef.current?.click()}>
                  <Icon name="file" />
                  {busy ? '讀取中…' : '開檔案'}
                </button>
                <small>TAB 檔（Guitar Pro、MusicXML）或 MIDI 檔，也可以直接拖進來。</small>
              </>
            }
            message={(error || libNotice) && <p>{error ?? libNotice}</p>}
            foot={
              <>
                <div className="sp-foot-links">
                  <Link to={findHref} className="sp-btn" data-testid="tab-find-link">
                    <Icon name="search" />
                    找譜
                  </Link>
                  <Link to="/transcribe" className="sp-btn">
                    <Icon name="headphones" />
                    從音檔或 YouTube 轉譜
                  </Link>
                </div>
                {rights}
              </>
            }
          />
        </>
      )}

      <p className="muted small credits">
        TAB 檔用 <a href="https://www.alphatab.net/" target="_blank" rel="noreferrer">alphaTab</a>（MPL-2.0）讀取。和弦跟彈在
        <Link to="/chords">練習</Link>，調弦用<Link to="/tuner">調音器</Link>，練過的成績在<Link to="/practice">練習紀錄</Link>。
      </p>
    </div>
  );
}
