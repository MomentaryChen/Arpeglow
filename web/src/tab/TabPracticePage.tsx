import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { Link } from '../router';
import { setInstrument, useInstrument } from '../instrumentMode';
import { MAX_MIDI_BYTES, parseMidiBytes } from '@arpeglow/midi-core/midiFile';
import { hashBytes } from '@arpeglow/midi-core/songKey';
import type { Timing } from '@arpeglow/midi-core/timing';
import type { Note } from '../transcribe/engine';
import { fmtTime, MidiPreview } from '../transcribe/MidiPreview';
import { MicPitchPanel } from '../transcribe/MicPitchPanel';
import { stopMic } from '../transcribe/micPitch';
import { defaultTrack, fileFingeringProblem, importTab, isMidiBytes, MAX_TAB_BYTES, TAB_ACCEPT, type TabFile, type TabTrack } from './importTab';
import { fileFingering, stripFrets, type StringKind, type TabNote } from './tabFingering';
import { tabFileStore, type TabFileKind, type TabFileMeta, type TabFileStore } from './tabFiles';
import { downloadFromCloud } from '../sync/hooks';
import { onSyncApplied, useCloudSynced } from '../sync/status';
import { recordOpen } from '../history/record';
import './tab.css';

interface Loaded {
  /** 檔案內容的雜湊：最近開過的清單與練習紀錄用 */
  id: string;
  name: string;
  kind: TabFileKind;
  /** TAB 檔才有 */
  tab: TabFile | null;
  /** MIDI 檔的音 */
  midi: { notes: Note[]; duration: number; timing: Timing } | null;
  track: number;
}

const KIND_LABEL: Record<StringKind, string> = { guitar: '吉他', ukulele: '烏克麗麗' };

function trackLabel(t: TabTrack): string {
  const kind = t.tuning?.kind ? KIND_LABEL[t.tuning.kind] : t.tuning ? `${t.tuning.open.length} 弦` : t.percussion ? '鼓' : '沒有 TAB';
  return `${t.name}（${kind}${t.tuning && !t.tuning.standard && t.tuning.kind ? '・非標準定弦' : ''}，${t.notes.length} 個音）`;
}

/** 檔名去掉副檔名 */
const baseName = (name: string) => name.replace(/\.(mid|midi|gp\d?|gpx|musicxml|xml|mxl)$/i, '');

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
      if (!want || !alive) return;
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

  async function refresh(s = store) {
    if (s) setRecent(await s.list());
  }

  /** 讀進來的位元組 → 可以練的曲子。track 是上次選的音軌 */
  async function load(bytes: Uint8Array, name: string, track: number | null): Promise<Loaded> {
    const id = hashBytes(bytes);
    if (isMidiBytes(bytes)) {
      if (bytes.byteLength > MAX_MIDI_BYTES) throw new Error(`檔案太大（上限 ${MAX_MIDI_BYTES / 1024 / 1024} MB）。`);
      const parsed = parseMidiBytes(bytes);
      return { id, name, kind: 'midi', tab: null, midi: { notes: parsed.notes, duration: parsed.duration, timing: parsed.timing }, track: 0 };
    }
    const tab = await importTab(bytes);
    const pick = track !== null && track >= 0 && track < tab.tracks.length ? track : defaultTrack(tab.tracks, instrument ?? 'guitar');
    if (pick < 0) throw new Error('這個檔案裡沒有能練的音軌（只有鼓或沒有音符）。');
    return { id, name, kind: 'tab', tab, midi: null, track: pick };
  }

  async function show(bytes: Uint8Array, name: string, track: number | null, store = storeState) {
    const mine = ++seq.current;
    setBusy(true);
    setError(null);
    try {
      const next = await load(bytes, name, track);
      if (mine !== seq.current) return;
      setLoaded(next);
      recordOpen('tab', next.id, name);
      if (store) {
        try {
          await store.remember({ id: next.id, name, kind: next.kind, bytes, track: next.kind === 'tab' ? next.track : null });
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
    if (loaded) void store?.setTrack(loaded.id, track);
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
  const fingeringFor = useCallback((stage: Note[]) => (instrument ? fileFingering(stage as TabNote[], instrument) : null), [instrument]);
  const duration = loaded?.midi?.duration ?? loaded?.tab?.duration ?? 0;
  const timing = loaded?.midi?.timing ?? loaded?.tab?.timing;
  const title = loaded ? loaded.tab?.title || baseName(loaded.name) : '';

  return (
    <div className="transcribe tab-page">
      <div className="tx-head">
        <h1>TAB 指彈</h1>
        <p>
          開一份 TAB 譜，看著指板和往左走的 TAB 一個音一個音練。支援 Guitar Pro（.gp、.gp3–.gp5、.gpx）與 MusicXML（.musicxml、.xml、.mxl）；也可以開 MIDI 檔。
          檔案有寫弦、品和手指就照檔案，沒寫的由程式推算。
        </p>
        <span className="privacy-pill">
          {synced ? '🔒 檔案在這台裝置上讀取；最近開過的檔案私人同步到你的帳號，只有你看得到' : '🔒 檔案只在這台裝置上讀取與儲存，不會上傳'}
        </span>
        <p className="tab-rights small">請只開你有權使用的檔案（自己寫的、或作者允許你使用的譜）。</p>
      </div>

      {!instrument ? (
        <section className="tx-card tab-mode">
          <p>TAB 指彈是吉他、烏克麗麗的練習。你彈哪一種？</p>
          <div className="tab-mode-actions">
            <button type="button" className="btn primary" onClick={() => setInstrument('guitar')}>
              🎸 吉他
            </button>
            <button type="button" className="btn" onClick={() => setInstrument('ukulele')}>
              烏克麗麗
            </button>
          </div>
        </section>
      ) : (
        <>
          <section className="tx-card">
            <div className={`tab-open${recent.length ? ' with-recent' : ''}`}>
              <div
                className={`dropzone${dragging ? ' over' : ''}${busy ? ' busy' : ''}${loaded ? ' has-file' : ''}`}
                onDragOver={(e) => (e.preventDefault(), setDragging(true))}
                onDragLeave={() => setDragging(false)}
                onDrop={drop}
                onClick={() => inputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && inputRef.current?.click()}
              >
                <input ref={inputRef} type="file" accept={`${TAB_ACCEPT},.mid,.midi`} hidden onChange={pick} data-testid="tab-file-input" />
                {busy ? (
                  <div className="main">讀取中…</div>
                ) : loaded ? (
                  <div>
                    <div className="main">🎸 {loaded.name}</div>
                    <div className="muted small">點這裡或拖曳換一個檔案</div>
                  </div>
                ) : (
                  <div>
                    <div className="big" aria-hidden>
                      🎸
                    </div>
                    <div className="main">
                      拖曳 TAB 檔到這裡，或<u>點此選擇檔案</u>
                    </div>
                    <div className="muted small">Guitar Pro、MusicXML；也可以開 MIDI 檔</div>
                  </div>
                )}
              </div>
              {recent.length > 0 && (
                <div className="tab-recent">
                  <h2 className="tab-recent-title">最近開過的檔案</h2>
                  <ul>
                    {recent.map((f) => (
                      <li key={f.id} className={loaded?.id === f.id ? 'current' : undefined}>
                        <button type="button" className="tab-recent-open" onClick={() => void openRecent(f)} title={`開啟「${f.name}」`}>
                          <span className="tab-recent-name">{f.name}</span>
                          <span className="muted small">
                            {f.kind === 'midi' ? 'MIDI 檔' : 'TAB'}
                            {f.cloud && '・雲端'}
                          </span>
                        </button>
                        <button type="button" className="btn tab-recent-del" onClick={() => void removeRecent(f)} aria-label={`刪除「${f.name}」`}>
                          ✕
                        </button>
                      </li>
                    ))}
                  </ul>
                  {store && !store.persistent && <p className="muted small">這個瀏覽器不能把檔案存在裝置上（可能是隱私模式），重新整理後清單就會不見。</p>}
                </div>
              )}
            </div>
            {error && <div className="error">⚠️ {error}</div>}
          </section>

          {loaded && (
            <section className="tx-card song-stage">
              <div className="midi-info">
                <div>
                  <div className="count">{title}</div>
                  <div className="muted small">
                    {notes.length.toLocaleString()} 個音 · {fmtTime(duration)}
                    {loaded.tab?.artist ? ` · ${loaded.tab.artist}` : ''}
                    {track && track.capo > 0 ? ` · 移調夾第 ${track.capo} 格（品數從琴頭算）` : ''}
                  </div>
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
                <MidiPreview
                  key={`${loaded.id}:${loaded.track}:${instrument}:${useFile}`}
                  notes={notes}
                  duration={duration}
                  timing={timing}
                  title={title}
                  practiceKey={loaded.kind === 'tab' ? hashBytes(new TextEncoder().encode(`${loaded.id}:${loaded.track}`)) : loaded.id}
                  fixedInstrument={instrument}
                  fingeringFor={useFile ? fingeringFor : null}
                />
              )}
              {/* 沒接琴時用麥克風聽你彈（一次一個音），跟彈判定照樣算 */}
              <div className="tab-mic">
                <MicPitchPanel />
              </div>
            </section>
          )}
        </>
      )}

      <p className="muted small credits">
        TAB 檔用 <a href="https://www.alphatab.net/" target="_blank" rel="noreferrer">alphaTab</a>（MPL-2.0）讀取。找和弦譜在
        <Link to="/chords">和弦練習</Link>，調弦用<Link to="/tuner">調音器</Link>。
      </p>
    </div>
  );
}
