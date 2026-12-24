import { Midi } from '@tonejs/midi';
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { navigate } from '../router';
import { setInstrument } from '../instrumentMode';
import { dismissMoved, movedInstrument } from '../practiceMove';
import { LiveKeys, MidiDevicePanel } from './MidiDevicePanel';
import { micPitchState, startMic, stopMic } from './micPitch';
import { connectMidi, midiHub } from './midiAccess';
import { InputLight, PianoInputChooser } from './PianoInputSetup';
import { loadPianoInput, savePianoInput, webMidiAvailable, type PianoInput } from './pianoInput';
import { PianoKeyboard } from './PianoKeyboard';
import { parseMidiBytes, readMidiFile, type ParsedMidi } from '@arpeglow/midi-core/midiFile';
import { fmtTime } from './fmtTime';
import { MidiPreview } from './MidiPreview';
import { MidiRecorder } from './MidiRecorder';
import { useSongList } from './MySongs';
import { PianoDialog } from './PianoDialog';
import { backTo, currentStep, onStepChange, pushStep, resetStep, type PianoStep } from './pianoFlow';
import { PianoIcon } from './PianoIcons';
import { PianoLibrary } from './PianoLibrary';
import './pianoFlow.css';
import { transposeNotes } from '@arpeglow/midi-core/playback'; // pragma: allowlist secret
import { loadTranspose } from './transportPrefs';
import { applySustain, encodeRecording, type Recording } from '@arpeglow/midi-core/recording';
import { hashBytes, notesSongKey } from '@arpeglow/midi-core/songKey';
import { MAX_SONGS, type SaveInput, type SongMeta } from '@arpeglow/midi-core/songLibrary';
import { notifySongsChanged, songLibrary } from './songStore';
import { detectTempo } from '@arpeglow/midi-core/tempo';
import { assumedTiming } from '@arpeglow/midi-core/timing';
import { DEMO_NAME, demoMidiBytes } from '@arpeglow/midi-core/demoSong'; // pragma: allowlist secret
import { lessonById, lessonNumber, type Lesson } from '@arpeglow/midi-core/course';
import { lessonSong } from '@arpeglow/midi-core/courseNotation';
import { LessonContext } from '../course/LessonContext';
import { LessonRun } from '../course/LessonRun';
import { Icon } from '../components/Icon';
import { SongPicker, useSongPicker, type PickerSection } from '../components/SongPicker';
import { useCloudSynced } from '../sync/status';
import { recordOpen } from '../history/record';
import { spotFromSearch } from '../practiceSpot';

interface Loaded extends ParsedMidi {
  name: string;
  /** 每次載入都換一個，讓試聽元件重新掛載、從頭開始 */
  id: number;
  /** 自己錄的彈奏（可以下載 .mid） */
  recording?: { rec: Recording; bpm: number };
  /** 轉譜結果：音符的力度是估的 */
  velocityGuessed?: boolean;
  /** 在「我的曲子」裡的 key（存好之後才有） */
  songKey?: string;
  /**
   * 跟彈練習記分數用的曲子識別碼（songKey.ts 的 practice key，和上面「我的曲子」的 key 不同）：
   * MIDI 檔用檔案內容、錄音用錄到的音算，直接開檔或從「我的曲子」開都一樣，紀錄才不會分開。
   */
  practiceKey: string;
  /** 入門課程的一課 */
  lesson?: Lesson;
}

/** 錄音的檔名：Arpeglow-錄音-20261207-1530 */
function recordingName(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `Arpeglow-錄音-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

/**
 * 錄音轉成預覽用的曲子：站內播放不會播踏板（CC64），預覽用踏板延長後的音長（只在這裡套用一次）；
 * 下載的檔案保留原本的音長加 CC64。重新開啟錄音走這條路，不把存下來的檔案再丟給 parseMidiBytes。
 */
function fromRecording(rec: Recording, bpm: number, name: string): Omit<Loaded, 'id'> {
  return {
    notes: applySustain(rec.notes, rec.pedal),
    pedal: rec.pedal,
    duration: rec.duration,
    tracks: 1,
    drumNotes: 0,
    timing: assumedTiming(bpm),
    name,
    recording: { rec, bpm },
    practiceKey: notesSongKey(rec.notes),
  };
}

const SONG_ICON = { file: 'file', recording: 'mic', transcription: 'headphones' } as const;
const SONG_KIND = { file: 'MIDI 檔', recording: '我的錄音', transcription: '轉譜結果' } as const;
const plainName = (name: string) => name.replace(/\.midi?$/i, '');

const NO_NOTES: ParsedMidi['notes'] = [];

/**
 * 鋼琴練習頁，一步一個畫面：曲庫 → 歌曲頁（試聽、手、速度、學／考）→ 整頁練習 → 成績。網址都是 /midi，
 * 每一步是一筆瀏覽紀錄（pianoFlow.ts），返回鍵一步步退。這個元件一直掛著，接琴、錄音、麥克風不會因為換畫面被拆掉。
 * 曲庫最上面是最近開過的一首（沒有就用示範曲）。第一次按學或考時問一次用什麼彈（PianoInputSetup.tsx）。
 * 檔案只在瀏覽器裡，不會上傳
 */
export default function MidiPreviewPage() {
  const synced = useCloudSynced();
  const [midi, setMidi] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<PianoStep | null>(null);
  const [recording, setRecording] = useState(false);
  const seq = useRef(0);
  const { songs, available: libraryAvailable } = useSongList();
  const [libNotice, setLibNotice] = useState<string | null>(null);
  /** 用什麼彈（記在這台裝置）；null = 還沒選，第一次按學或考時先問 */
  const [input, setInput] = useState<PianoInput | null>(loadPianoInput);
  const [chooserOpen, setChooserOpen] = useState(false);
  /** 按了學或考、等選好輸入才開始的那一下 */
  const pendingGo = useRef<(() => void) | null>(null);
  /** 「接琴與錄音」面板：一直掛著、只切換顯示，接琴的發聲與進行中的錄音不會被拆掉 */
  const [devicesOpen, setDevicesOpen] = useState(false);
  /** 使用者已經自己選了曲子（開檔、拖曳、錄音、從清單開啟）：開場載入不要蓋掉 */
  const userChose = useRef(false);
  const bootOnce = useRef(false);
  /** 開場載入結束才拿掉「正在準備」 */
  const [bootDone, setBootDone] = useState(false);
  /** 「換一首」選單（SongPicker）：歌曲頁、練習的暫停與成績都能打開 */
  const picker = useSongPicker(() => document.querySelector<HTMLElement>('[data-testid="song-title"]'));
  const pickFile = useRef<HTMLInputElement>(null);
  /** 以前在這頁選過吉他或烏克麗麗：提示一次練習搬到吉他模式了 */
  const [moved, setMoved] = useState(movedInstrument);
  /** 從「今天練什麼」連過來：要練哪一段（practiceSpot.ts），只給網址指的那一首 */
  const [spot, setSpot] = useState(() => {
    const at = spotFromSearch(location.search);
    return at && { at, song: new URLSearchParams(location.search).get('song') };
  });

  /** 搬家提示：換到那把琴的模式並到 TAB 指彈，或只是知道了。兩種都刪掉舊的設定，之後不再提示 */
  function handleMoved(go: boolean) {
    const inst = moved;
    dismissMoved();
    setMoved(null);
    if (go && inst) {
      setInstrument(inst);
      navigate('/tab');
    }
  }

  function claim() {
    userChose.current = true;
    setBootDone(true);
  }

  /** 換到歌曲頁（選了一首、開了檔、錄完音）。練習中換一首：退回下面那一筆歌曲頁，不要再疊一筆，返回鍵才會到曲庫 */
  function showSong() {
    if (currentStep() === 'practice') backTo('song');
    else pushStep('song');
    setStep('song');
    picker.done();
    scrollTo(0, 0);
  }

  // 重新整理後從曲庫開始；返回鍵照瀏覽紀錄退。「下一頁」回不到練習（練習已經停了），停在歌曲頁
  useEffect(() => {
    resetStep();
    return onStepChange((s) => {
      if (s === 'practice') return backTo('song');
      setStep(s);
    });
  }, []);

  // 回到曲庫：建議的那一段用過了，再開同一首就練整首
  const leftLibrary = useRef(false);
  useEffect(() => {
    if (step !== null) leftLibrary.current = true;
    else if (leftLibrary.current) setSpot(null);
  }, [step]);

  // 麥克風只在練習時開著：離開練習就關
  const inPractice = step === 'practice';
  const wasInPractice = useRef(false);
  useEffect(() => {
    if (wasInPractice.current && !inPractice) stopMic();
    wasInPractice.current = inPractice;
  }, [inPractice]);

  /** 選好輸入（琴按了一個鍵、麥克風聽到一個音、按了試玩）：記下來，剛才按的學或考接著開始 */
  function chooseInput(c: PianoInput) {
    // 從麥克風換成別的：按「學」時開的麥克風也要關掉（不在用的輸入不留著聽）
    if (c !== 'mic') stopMic();
    savePianoInput(c);
    setInput(c);
    setChooserOpen(false);
    const go = pendingGo.current;
    pendingGo.current = null;
    go?.();
  }

  function cancelChooser() {
    pendingGo.current = null;
    setChooserOpen(false);
  }

  function askInput(go: (() => void) | null) {
    pendingGo.current = go;
    setChooserOpen(true);
  }

  /**
   * 學或考按下去：還沒選過輸入就先問；選過就照選的準備好（都在這次點擊裡：接琴要的權限、開麥克風）再開始。
   * 選了琴但這次連不上、沒偵測到琴：打開選擇，琴按一個鍵或改選別的之後再開始
   */
  function requestStart(start: () => void) {
    // 輸入確認好才換畫面：選到一半取消就留在歌曲頁
    const go = () => {
      pushStep('practice');
      setStep('practice');
      start();
    };
    if (input === null) return askInput(go);
    if (input === 'mic') {
      if (micPitchState().status !== 'on') void startMic();
      return go();
    }
    if (input === 'screen') return go();
    const s = midiHub().getSnapshot();
    if (!webMidiAvailable(s.status)) return askInput(go);
    if (s.status === 'ready' && s.inputId) return go();
    void connectMidi().then(() => {
      if (midiHub().getSnapshot().inputId) go();
      else askInput(go);
    });
  }

  /** 存進「我的曲子」：在背景做，失敗也不影響已經載入的預覽 */
  async function remember(id: number, input: SaveInput) {
    try {
      const lib = await songLibrary();
      if (!lib) return;
      const r = await lib.save(input);
      if (r.status === 'full') {
        setLibNotice(`我的曲子已經存滿 ${MAX_SONGS} 首，這首沒有存進去；刪掉一些舊的再開一次就會存。`);
        return;
      }
      setLibNotice(null);
      setMidi((m) => (m && m.id === id ? { ...m, songKey: r.meta.key } : m));
      notifySongsChanged();
      recordOpen('song', r.meta.key, r.meta.name);
    } catch (e) {
      console.warn('[songs] save failed', e);
      setLibNotice('這首沒有存進我的曲子（瀏覽器的儲存空間可能不足）。');
    }
  }

  async function open(f: File) {
    claim();
    setError(null);
    try {
      const { parsed, bytes } = await readMidiFile(f);
      const id = ++seq.current;
      setMidi({ ...parsed, name: f.name, id, practiceKey: hashBytes(bytes) });
      showSong();
      void remember(id, { name: f.name, source: 'file', bytes, noteCount: parsed.notes.length, duration: parsed.duration });
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function recorded(rec: Recording) {
    claim();
    // 速度只影響 MIDI 檔裡的拍子格線（樂譜軟體的小節線），偵測不到可信的速度就用 120
    const t = detectTempo(rec.notes);
    const bpm = t?.reliable ? Math.round(t.bpm) : 120;
    setError(null);
    const name = `${recordingName()}.mid`;
    const id = ++seq.current;
    const loaded = { ...fromRecording(rec, bpm, name), id };
    setMidi(loaded);
    setDevicesOpen(false);
    showSong();
    const bytes = encodeRecording(rec, name.replace(/\.mid$/, ''), bpm, Midi);
    void remember(id, { name, source: 'recording', bytes, noteCount: loaded.notes.length, duration: loaded.duration, recording: { rec, bpm } });
  }

  /**
   * 從「我的曲子」開啟。
   * boot：開場自動開最近一首。途中使用者自己選了就停手，失敗時不顯示錯誤（改載入示範曲）。
   * 使用者自己開的（不是開場自動開的、或從「最近看過」連過來的 want）記進「最近看過」。
   */
  async function openSong(key: string, boot = false, want = false): Promise<boolean> {
    if (!boot) claim();
    if (!boot) setError(null);
    try {
      const lib = await songLibrary();
      if (boot && userChose.current) return false;
      const got = lib && (await lib.open(key));
      if (boot && userChose.current) return false;
      if (!got) {
        if (boot) console.warn('[practice] recent song missing');
        else {
          setLibNotice('找不到這首曲子，可能已經在別的分頁刪除了。');
          notifySongsChanged();
        }
        return false;
      }
      const { meta, data } = got;
      const base = data.recording ? fromRecording(data.recording.rec, data.recording.bpm, meta.name) : { ...parseMidiBytes(data.bytes), name: meta.name, practiceKey: hashBytes(data.bytes) };
      if (boot && userChose.current) return false;
      // 鋼琴練習頁一律用鋼琴練（吉他轉譜的曲子在吉他模式的 TAB 指彈頁開）
      setMidi({ ...base, velocityGuessed: meta.source === 'transcription', id: ++seq.current, songKey: key });
      setLibNotice(null);
      notifySongsChanged();
      if (!boot || want) recordOpen('song', key, meta.name);
      if (!boot || want) showSong();
      return true;
    } catch (e) {
      console.warn('[songs] open failed', e);
      if (!boot) setLibNotice(`無法開啟這首曲子：${(e as Error).message}`);
      return false;
    }
  }

  /** 內建示範曲。不呼叫 remember()：不寫進「我的曲子」。chosen：使用者自己選的（不是開場自動載入） */
  function loadDemo(chosen = false) {
    if (chosen) claim();
    else if (userChose.current) return;
    try {
      const bytes = demoMidiBytes(Midi);
      const parsed = parseMidiBytes(bytes);
      setError(null);
      setMidi({ ...parsed, name: DEMO_NAME, id: ++seq.current, practiceKey: hashBytes(bytes) });
      if (chosen) {
        setLibNotice(null);
        showSong();
      }
    } catch (e) {
      console.warn('[practice] demo failed', e);
      setError('示範曲載入失敗，請改開自己的 MIDI 檔。');
    }
  }

  /** 入門課程的一課（曲庫、成績的「下一課」、網址 ?lesson=<id>）。跟示範曲一樣不寫進「我的曲子」 */
  function loadLesson(lesson: Lesson | undefined): boolean {
    if (lesson?.kind !== 'piano') return false;
    claim();
    const { bytes, parsed } = lessonSong(lesson, Midi);
    setError(null);
    setLibNotice(null);
    setMidi({ ...parsed, name: lesson.title, id: ++seq.current, practiceKey: hashBytes(bytes), lesson });
    showSong();
    return true;
  }

  // 曲庫就緒後只自動開一次：網址有 ?lesson=<id> 就開那一課，有 ?song=<key>（從「最近看過」連過來）就開那首；
  // 否則有存過就開最近一首（songs[0]，list 已依 openedAt 由新到舊），再不然示範曲。
  // 使用者在這之前或載入途中選了檔案、錄音或清單裡的曲子，userChose 會讓這次放棄，不蓋掉。
  useEffect(() => {
    if (libraryAvailable === null || bootOnce.current) return;
    bootOnce.current = true;
    const recent = libraryAvailable ? songs[0] : undefined;
    const want = libraryAvailable ? new URLSearchParams(location.search).get('song') : null;
    void (async () => {
      try {
        if (userChose.current || loadLesson(lessonById(new URLSearchParams(location.search).get('lesson')))) return;
        let ok = false;
        if (want) ok = await openSong(want, true, true);
        const missing = !!want && !ok;
        // ?demo=1（今天練什麼）：示範曲
        if (!want && new URLSearchParams(location.search).has('demo')) return loadDemo(true);
        if (!ok && recent && !userChose.current) ok = await openSong(recent.key, true);
        if (userChose.current) return;
        if (!ok) loadDemo();
        if (missing) setLibNotice('找不到這首曲子：可能已經刪除，或還沒同步到這台裝置。');
      } finally {
        setBootDone(true);
      }
    })();
    // 只在曲庫第一次就緒時跑；openSong / loadDemo 用當下那次渲染
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [libraryAvailable, songs]);

  // 離開練習頁就關掉麥克風。麥克風面板可能同時掛兩份（輸入選擇、接琴與錄音），只在這裡關一次
  useEffect(() => stopMic, []);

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
      // 正在預覽的曲子不關掉，只是不再標示為已存
      setMidi((m) => (m && m.songKey === song.key ? { ...m, songKey: undefined } : m));
      notifySongsChanged();
    } catch (e) {
      console.warn('[songs] delete failed', e);
      setLibNotice('刪除失敗，請重新整理頁面再試一次。');
    }
  }

  function downloadRecording() {
    if (!midi?.recording) return;
    const base = midi.name.replace(/\.midi?$/i, '');
    const semi = loadTranspose();
    const rec = semi ? { ...midi.recording.rec, notes: transposeNotes(midi.recording.rec.notes, semi) } : midi.recording.rec;
    const bytes = encodeRecording(rec, base, midi.recording.bpm, Midi);
    const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/midi' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${base}.mid`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const toLibrary = () => (currentStep() ? backTo(null) : setStep(null));

  /** 打開「換一首」。歌曲頁正在試聽就先停（播放器在 MidiPreview 裡，按它自己的暫停鍵）；練習的暫停選單與成績本來就停著 */
  function openPicker(e: MouseEvent<HTMLElement>) {
    document.querySelector<HTMLElement>('[data-testid="song-page"] .pf-song-player button[aria-label="暫停"]')?.click();
    picker.show(e);
  }

  function closePicker() {
    setError(null);
    setLibNotice(null);
    picker.close();
  }

  /** 「換一首」選單的清單 */
  const sections: PickerSection[] = [
    {
      id: 'demo',
      title: '示範曲',
      items: [{ id: 'demo', title: plainName(DEMO_NAME), detail: '內建，右手旋律加左手伴奏', icon: 'score', current: midi?.name === DEMO_NAME && !midi.songKey, onPick: () => loadDemo(true) }],
    },
    {
      id: 'songs',
      title: '我的曲子',
      items: songs.map((s) => ({
        id: s.key,
        title: plainName(s.name),
        detail: `${SONG_KIND[s.source]}・${fmtTime(s.duration)}・${s.noteCount.toLocaleString()} 個音符`,
        icon: SONG_ICON[s.source],
        current: midi?.songKey === s.key,
        onPick: () => openSong(s.key),
      })),
      empty: libraryAvailable ? '開過的 MIDI 檔和錄音會留在這裡，下次點一下就能練。' : undefined,
    },
  ];

  const title = midi ? plainName(midi.name) : '';
  const info = midi?.lesson
    ? `入門課程第 ${lessonNumber(midi.lesson)} 課：${midi.lesson.teaches}`
    : midi
    ? `${midi.notes.length.toLocaleString()} 個音符，${fmtTime(midi.duration)}${midi.recording ? `，你的錄音，速度 ${midi.recording.bpm} BPM` : `，${midi.tracks} 軌${midi.drumNotes > 0 ? `，略過鼓組 ${midi.drumNotes.toLocaleString()} 個音` : ''}`}`
    : '';

  return (
    <div className="transcribe pf-page on-desk">
      {moved && (
        <section className="tx-card practice-moved" role="region" aria-label="練習搬家了">
          <p>
            <strong>{moved === 'guitar' ? '吉他' : '烏克麗麗'}的練習搬到{moved === 'guitar' ? '吉他' : '烏克麗麗'}模式了。</strong>
            這一頁只練鋼琴；{moved === 'guitar' ? '吉他' : '烏克麗麗'}的跟彈（指板、TAB 捲軸、示範曲和我的曲子）在「TAB 指彈」。
          </p>
          <div className="practice-moved-actions">
            <button type="button" className="btn primary" onClick={() => handleMoved(true)}>
              換到{moved === 'guitar' ? '吉他' : '烏克麗麗'}模式，去 TAB 指彈
            </button>
            <button type="button" className="btn" onClick={() => handleMoved(false)}>
              知道了
            </button>
          </div>
        </section>
      )}

      {step === null && (
        <PianoLibrary
          current={midi && { title, info }}
          loading={!bootDone}
          songs={songs}
          available={libraryAvailable}
          currentKey={midi?.songKey ?? null}
          synced={synced}
          error={error}
          notice={libNotice}
          onContinue={showSong}
          onOpen={(k) => void openSong(k)}
          onPin={(s) => void pinSong(s)}
          onDelete={(s) => void deleteSong(s)}
          onFile={(f) => void open(f)}
          onLesson={loadLesson}
          onDevices={() => setDevicesOpen(true)}
          recording={recording}
        />
      )}

      {/* 歌曲頁上也要看得到存檔失敗之類的訊息 */}
      {step === 'song' && !picker.open && libNotice && <p className="my-songs-notice small">{libNotice}</p>}

      {step !== null && midi && (
        <LessonContext.Provider value={midi.lesson ? { lesson: midi.lesson, open: loadLesson, Run: LessonRun } : null}>
        <MidiPreview
          key={midi.id}
          notes={midi.notes}
          duration={midi.duration}
          timing={midi.timing}
          title={title}
          practiceKey={midi.practiceKey}
          pedal={midi.pedal}
          spot={spot && (spot.song ? midi.songKey === spot.song : midi.name === DEMO_NAME && !midi.songKey) ? spot.at : null}
          velocityGuessed={midi.velocityGuessed}
          startScreen={{
            trial: input === 'screen',
            mic: input === 'mic',
            step,
            requestStart,
            toSong: () => backTo('song'),
            toLibrary,
            info,
            inputLight: input !== null && <InputLight choice={input} open={chooserOpen} onToggle={() => askInput(null)} />,
            changeSong: openPicker,
            actions: (
              <>
                <button type="button" className="pf-btn" onClick={openPicker} aria-haspopup="dialog" data-testid="change-song">
                  <PianoIcon name="list" />
                  換一首
                </button>
                {midi.recording && (
                  <button type="button" className="pf-btn" onClick={downloadRecording}>
                    <PianoIcon name="download" />
                    下載 .mid
                  </button>
                )}
              </>
            ),
            changeInput: () => askInput(null),
            openDevices: () => setDevicesOpen(true),
          }}
        />
        </LessonContext.Provider>
      )}

      <SongPicker
        open={picker.open}
        onClose={closePicker}
        now={midi && { title, detail: info }}
        sections={sections}
        actions={
          <>
            <button type="button" className="sp-btn is-main" onClick={() => pickFile.current?.click()}>
              <Icon name="file" />
              開 MIDI 檔
            </button>
            <button
              type="button"
              className="sp-btn is-main"
              onClick={() => {
                closePicker();
                toLibrary();
              }}
            >
              <Icon name="score" />
              回曲庫
            </button>
            <input
              ref={pickFile}
              type="file"
              accept=".mid,.midi,audio/midi,audio/x-midi"
              hidden
              data-testid="picker-midi-file"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void open(f);
              }}
            />
          </>
        }
        message={(error || libNotice) && <p>{error ?? libNotice}</p>}
      />

      <PianoDialog open={chooserOpen} onClose={cancelChooser} title="你要用什麼彈" className="pf-chooser">
        <PianoInputChooser current={input} onChoose={chooseInput} onCancel={cancelChooser} />
      </PianoDialog>

      {/* 一直掛著、只切換顯示：接琴的發聲與進行中的錄音不會被拆掉 */}
      <PianoDialog open={devicesOpen} onClose={() => setDevicesOpen(false)} title="接琴與錄音" className="pf-devices" keepMounted>
        <MidiDevicePanel embedded />
        <div className="midi-play-rec">
          <MidiRecorder
            onDone={recorded}
            onRecordingChange={(on) => {
              setRecording(on);
              if (on) claim();
            }}
            replaces={midi !== null}
          />
          {devicesOpen && (
            <>
              <p className="muted small">在琴上彈、開麥克風哼一個音、用電腦鍵盤，或用滑鼠按住下面的琴鍵（可以按著滑過去），鍵盤會跟著亮。</p>
              <LiveKeys>{(live) => <PianoKeyboard notes={NO_NOTES} position={0} live={live} />}</LiveKeys>
            </>
          )}
        </div>
      </PianoDialog>
    </div>
  );
}
