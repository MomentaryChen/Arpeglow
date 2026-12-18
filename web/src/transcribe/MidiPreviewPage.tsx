import { Midi } from '@tonejs/midi';
import { useEffect, useRef, useState, type ChangeEvent, type DragEvent, type KeyboardEvent } from 'react';
import { Link, navigate } from '../router';
import { setInstrument } from '../instrumentMode';
import { dismissMoved, movedInstrument } from '../practiceMove';
import { MidiDevicePanel, useMidiHub } from './MidiDevicePanel';
import { MicPitchPanel } from './MicPitchPanel';
import { stopMic } from './micPitch';
import { PianoKeyboard } from './PianoKeyboard';
import { MAX_MIDI_BYTES, parseMidiBytes, readMidiFile, type ParsedMidi } from '@arpeglow/midi-core/midiFile';
import { fmtTime, MidiPreview } from './MidiPreview';
import { MidiRecorder } from './MidiRecorder';
import { MySongs, useSongList } from './MySongs';
import { transposeNotes } from '@arpeglow/midi-core/playback'; // pragma: allowlist secret
import { loadTranspose } from './transportPrefs';
import { applySustain, encodeRecording, type Recording } from '@arpeglow/midi-core/recording';
import { hashBytes, notesSongKey } from '@arpeglow/midi-core/songKey';
import { MAX_SONGS, type SaveInput, type SongMeta } from '@arpeglow/midi-core/songLibrary';
import { notifySongsChanged, songLibrary } from './songStore';
import { detectTempo } from '@arpeglow/midi-core/tempo';
import { assumedTiming } from '@arpeglow/midi-core/timing';
import { DEMO_NAME, demoMidiBytes } from '@arpeglow/midi-core/demoSong'; // pragma: allowlist secret
import { useCloudSynced } from '../sync/status';
import { recordOpen } from '../history/record';

interface Loaded extends ParsedMidi {
  name: string;
  /** 每次載入都換一個，讓試聽元件重新掛載、從頭開始 */
  id: number;
  /** 自己錄的彈奏（可以下載 .mid） */
  recording?: { rec: Recording; bpm: number };
  /** 在「我的曲子」裡的 key（存好之後才有） */
  songKey?: string;
  /**
   * 跟彈練習記分數用的曲子識別碼（songKey.ts 的 practice key，和上面「我的曲子」的 key 不同）：
   * MIDI 檔用檔案內容、錄音用錄到的音算，直接開檔或從「我的曲子」開都一樣，紀錄才不會分開。
   */
  practiceKey: string;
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

const NO_NOTES: ParsedMidi['notes'] = [];

type Tab = 'file' | 'play';
const TAB_KEY = 'yt2midi.midiTab';
const TABS: { id: Tab; label: string }[] = [
  { id: 'file', label: '📂 開啟檔案' },
  { id: 'play', label: '🎹 彈奏 / 錄音' },
];

function loadTab(): Tab {
  try {
    return localStorage.getItem(TAB_KEY) === 'play' ? 'play' : 'file';
  } catch {
    return 'file';
  }
}

/** 練習頁：進來就開最近開過的一首（沒有就用示範曲），先聽，要跟彈再按。檔案只在瀏覽器裡，不會上傳 */
export default function MidiPreviewPage() {
  const synced = useCloudSynced();
  const [midi, setMidi] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [recording, setRecording] = useState(false);
  const [tab, setTabState] = useState<Tab>(loadTab);
  const inputRef = useRef<HTMLInputElement>(null);
  const seq = useRef(0);
  const hub = useMidiHub();
  const { songs, available: libraryAvailable } = useSongList();
  const [libNotice, setLibNotice] = useState<string | null>(null);
  const inputName = hub.inputs.find((p) => p.id === hub.inputId)?.name ?? null;
  /** 使用者已經自己選了曲子（開檔、拖曳、錄音、從清單開啟）：開場載入不要蓋掉 */
  const userChose = useRef(false);
  const bootOnce = useRef(false);
  const sourceRef = useRef<HTMLDetailsElement>(null);
  /** 換曲面板是否展開。跟 details 的 toggle 同步，按鈕才知道要寫「換一首」還是「收合」 */
  const [sourceOpen, setSourceOpen] = useState(false);
  /** 開場載入結束才拿掉「正在準備」 */
  const [bootDone, setBootDone] = useState(false);
  /** 以前在這頁選過吉他或烏克麗麗：提示一次練習搬到吉他模式了 */
  const [moved, setMoved] = useState(movedInstrument);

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

  function setTab(t: Tab) {
    setTabState(t);
    try {
      localStorage.setItem(TAB_KEY, t);
    } catch {}
  }

  /** 方向鍵在兩個分頁之間切換（tablist 的標準操作） */
  function tabKey(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const next = TABS[(TABS.findIndex((t) => t.id === tab) + 1) % TABS.length].id;
    setTab(next);
    document.getElementById(`midi-tab-${next}`)?.focus();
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
      setMidi({ ...base, id: ++seq.current, songKey: key });
      setLibNotice(null);
      notifySongsChanged();
      if (!boot || want) recordOpen('song', key, meta.name);
      return true;
    } catch (e) {
      console.warn('[songs] open failed', e);
      if (!boot) setLibNotice(`無法開啟這首曲子：${(e as Error).message}`);
      return false;
    }
  }

  /** 內建示範曲。不呼叫 remember()：不寫進「我的曲子」 */
  function loadDemo() {
    if (userChose.current) return;
    try {
      const bytes = demoMidiBytes(Midi);
      const parsed = parseMidiBytes(bytes);
      if (userChose.current) return;
      setError(null);
      setMidi({ ...parsed, name: DEMO_NAME, id: ++seq.current, practiceKey: hashBytes(bytes) });
    } catch (e) {
      console.warn('[practice] demo failed', e);
      setError('示範曲載入失敗，請改開自己的 MIDI 檔。');
    }
  }

  // 曲庫就緒後只自動開一次：網址有 ?song=<key>（從「最近看過」連過來）就開那首；
  // 否則有存過就開最近一首（songs[0]，list 已依 openedAt 由新到舊），再不然示範曲。
  // 使用者在這之前或載入途中選了檔案、錄音或清單裡的曲子，userChose 會讓這次放棄，不蓋掉。
  useEffect(() => {
    if (libraryAvailable === null || bootOnce.current) return;
    bootOnce.current = true;
    const recent = libraryAvailable ? songs[0] : undefined;
    const want = libraryAvailable ? new URLSearchParams(location.search).get('song') : null;
    void (async () => {
      try {
        if (userChose.current) return;
        let ok = false;
        if (want) ok = await openSong(want, true, true);
        const missing = !!want && !ok;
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

  // 有曲子就收合來源；還沒有（開場失敗，或選的檔打不開）就打開，方便選檔。
  // 不把 open 交給 React 控制，使用者打開之後不會被下一次無關的渲染蓋回去。
  useEffect(() => {
    const el = sourceRef.current;
    if (!el || !bootDone) return;
    el.open = midi == null;
    setSourceOpen(el.open);
  }, [bootDone, midi?.id]);

  // 離開練習頁就關掉麥克風。面板可能同時掛兩份（收合時一份、彈奏分頁裡一份），只在這裡關一次
  useEffect(() => stopMic, []);

  function toggleSource() {
    const el = sourceRef.current;
    if (!el) return;
    el.open = !el.open;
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

  function pick(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = ''; // 同一個檔案可以再選一次
    if (f) void open(f);
  }

  function drop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f) void open(f);
  }

  return (
    <div className="transcribe">
      <div className="tx-head">
        <h1>練習</h1>
        <p>先聽一遍，再按「跟彈練習」。會先開你最近開過的一首；這個瀏覽器還沒有存過曲子時，先放示範曲「歡樂頌」。
          {synced ? '「我的曲子」存在這個瀏覽器，並私人同步到你的帳號。' : '檔案只在這個瀏覽器裡，不會上傳。'}
        </p>
        <span className="privacy-pill">
          {synced ? '🔒 檔案在你的瀏覽器裡讀取；「我的曲子」私人同步到你的帳號，只有你看得到' : '🔒 檔案只在你的瀏覽器裡讀取與儲存，不會上傳到伺服器'}
        </span>
        <p className="cross">
          找曲子在<Link to="/">首頁</Link>。想把錄音轉成 MIDI？請用 <Link to="/transcribe">音檔轉 MIDI</Link>。
        </p>
      </div>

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

      {!midi && !bootDone && (
        <p className="muted small" role="status">
          正在準備曲子…
        </p>
      )}

      {/* 存檔滿了、失敗等訊息放在曲子外面：收起來時也看得到 */}
      {libNotice && <p className="my-songs-notice small">⚠️ {libNotice}</p>}

      {/* 換曲面板在曲名下面、播放器上面。分頁一直掛著，只收合不卸載：錄音與 MIDI 連線不會被拆掉 */}
      <section className="tx-card song-stage">
        {midi && (
          <div className="midi-info">
            <div>
              <div className="count">{midi.name.replace(/\.midi?$/i, '')}</div>
              <div className="muted small">
                {midi.notes.length.toLocaleString()} 個音符 · {fmtTime(midi.duration)}
                {midi.recording
                  ? ` · 你的錄音 · 速度 ${midi.recording.bpm} BPM（只用在 MIDI 檔的拍子格線）`
                  : ` · ${midi.tracks} 軌${midi.drumNotes > 0 ? `，略過鼓組 ${midi.drumNotes.toLocaleString()} 個音` : ''}`}
              </div>
            </div>
            <div className="midi-info-actions">
              <button
                type="button"
                className="btn"
                aria-expanded={sourceOpen}
                aria-controls="song-switch"
                onClick={toggleSource}
                title="從我的曲子選一首，或開啟 MIDI 檔、自己彈"
              >
                {sourceOpen ? '收合' : '換一首'}
                {recording && <span className="rec-dot" aria-label="錄音中" />}
              </button>
              {midi.recording && (
                <button className="btn primary" onClick={downloadRecording}>
                  ⬇ 下載 .mid
                </button>
              )}
            </div>
          </div>
        )}
        <details id="song-switch" ref={sourceRef} className="midi-source" onToggle={(e) => setSourceOpen(e.currentTarget.open)}>
          <summary className={midi ? 'sr-only' : undefined}>換一首曲子或自己彈</summary>
        <div className="midi-tabs">
          <div className="seg" role="tablist" aria-label="怎麼取得曲子" onKeyDown={tabKey}>
            {TABS.map((t) => (
              <button
                key={t.id}
                id={`midi-tab-${t.id}`}
                role="tab"
                aria-selected={tab === t.id}
                aria-controls={`midi-panel-${t.id}`}
                tabIndex={tab === t.id ? 0 : -1}
                className={tab === t.id ? 'active' : ''}
                onClick={() => setTab(t.id)}
              >
                {t.label}
                {t.id === 'play' && recording && <span className="rec-dot" aria-label="錄音中" />}
              </button>
            ))}
          </div>
          <div className="midi-chips">
            {/* 我的曲子在「開啟檔案」分頁：在「彈奏 / 錄音」時用這個切過去 */}
            {libraryAvailable && tab === 'play' && (
              <button className="midi-status-chip" onClick={() => setTab('file')} title="我的曲子在「開啟檔案」分頁">
                🎼 我的曲子 {songs.length}
              </button>
            )}
            {/* 接琴狀態：兩個分頁都看得到，點了切到「彈奏 / 錄音」 */}
            {hub.status !== 'unsupported' && hub.status !== 'insecure' && (
              <button className={`midi-status-chip${inputName ? ' on' : ''}`} onClick={() => setTab('play')} title="連接鋼琴的設定在「彈奏 / 錄音」">
                <span className={`midi-dot${inputName ? ' on' : ''}`} aria-hidden />
                {inputName ? `已連接：${inputName}` : '未接琴'}
              </button>
            )}
          </div>
        </div>

        {/* 兩個分頁都保持掛載、只切換顯示：切走時接琴的發聲與進行中的錄音不會中斷 */}
        <div id="midi-panel-file" role="tabpanel" aria-labelledby="midi-tab-file" hidden={tab !== 'file'}>
          <div className={libraryAvailable ? 'midi-file-body with-songs' : 'midi-file-body'}>
            <div
              className={`dropzone${dragging ? ' over' : ''}${midi && !midi.recording ? ' has-file' : ''}`}
              onDragOver={(e) => (e.preventDefault(), setDragging(true))}
              onDragLeave={() => setDragging(false)}
              onDrop={drop}
              onClick={() => inputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && inputRef.current?.click()}
            >
              <input ref={inputRef} type="file" accept=".mid,.midi,audio/midi,audio/x-midi" hidden onChange={pick} />
              {midi && !midi.recording ? (
                <div>
                  <div className="main">🎹 {midi.name}</div>
                  <div className="muted small">點這裡或拖曳換一個檔案</div>
                </div>
              ) : (
                <div>
                  <div className="big" aria-hidden>
                    🎹
                  </div>
                  <div className="main">
                    拖曳 MIDI 檔到這裡，或<u>點此選擇檔案</u>
                  </div>
                  <div className="muted small">.mid / .midi，最大 {MAX_MIDI_BYTES / 1024 / 1024} MB</div>
                </div>
              )}
            </div>
            {libraryAvailable && (
              <MySongs songs={songs} currentKey={midi?.songKey ?? null} onOpen={(k) => void openSong(k)} onDelete={(s) => void deleteSong(s)} onPin={(s) => void pinSong(s)} />
            )}
          </div>
          {error && <div className="error">⚠️ {error}</div>}
        </div>

        <div id="midi-panel-play" role="tabpanel" aria-labelledby="midi-tab-play" hidden={tab !== 'play'} className="midi-play-panel">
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
            {/* 還沒有曲子、或錄音中：在這裡顯示即時鍵盤（有曲子時下方預覽也有鍵盤） */}
            {(!midi || recording) && (
              <>
                <p className="muted small">在琴上彈、開麥克風哼一個音、用電腦鍵盤，或用滑鼠按住下面的琴鍵（可以按著滑過去），鍵盤會跟著亮。</p>
                <PianoKeyboard notes={NO_NOTES} position={0} live={hub.sounding} />
              </>
            )}
          </div>
        </div>
        </details>
        <div hidden={sourceOpen}>
          <MicPitchPanel />
        </div>
        {midi && (
          <MidiPreview
            key={midi.id}
            notes={midi.notes}
            duration={midi.duration}
            timing={midi.timing}
            title={midi.name.replace(/\.midi?$/i, '')}
            practiceKey={midi.practiceKey}
            pedal={midi.pedal}
          />
        )}
      </section>

      <p className="muted small credits">
        所有樂器都用鋼琴音色播放；延音踏板目前不會播放，音會照 MIDI 記錄的長度結束。鋼琴音色：Salamander Grand Piano（Alexander
        Holm，CC BY 3.0）。
      </p>
    </div>
  );
}
