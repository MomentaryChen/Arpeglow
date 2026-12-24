import { useEffect, useRef, useState } from 'react';
import {
  centsFrom,
  IN_TUNE_CENTS,
  nearestNote,
  nearestString,
  stringNumber,
  tuneVerdict,
  tuningById,
  TUNINGS,
  type Tuning,
  type TuningId,
  type TuneVerdict,
} from '@arpeglow/midi-core/tunings';
import { noteLabel } from '@arpeglow/midi-core/noteNames';
import { playReference, stopReference, type ReferenceVoice } from './referenceTone';
import { startTuner, stopTuner, tunerMockEnabled, useTunerMic } from './tunerMic';
import { useInstrument } from '../instrumentMode';
import { saveTuningId, tuningIdFor } from '../ukuleleStrings';
import './tuner.css';
import { Icon } from '../components/Icon';

/** 跟 computerKeys.ts 的一樣；不從那裡 import，調音器才不會連內建鋼琴的播放器一起下載 */
const pitchName = (p: number) => noteLabel(p, { ascii: true });

/** 低於這個音量算「沒有聲音」；介於它和偵測門檻之間算「太小聲」 */
const SOUND_RMS = 0.002;

/** 參考音用哪種音色：吉他、烏克麗麗用合成撥弦，半音階用簡單的音 */
function referenceVoice(id: TuningId): ReferenceVoice {
  if (id === 'guitar-standard') return 'guitar';
  if (id === 'ukulele-standard' || id === 'ukulele-low-g') return 'ukulele';
  return 'tone';
}

/** 半音階模式的參考音 */
const CHROMATIC_REFERENCE = 69;

/** 存進 yt2midi.tuning；選烏克麗麗定弦時也記成烏克麗麗練習的 4 弦（yt2midi.ukuleleStrings，見 ukuleleStrings.ts） */
function saveTuning(id: TuningId) {
  saveTuningId(id);
}

/** 「偏低 12 音分」「準」 */
function centsText(cents: number, verdict: TuneVerdict): string {
  if (verdict === 'in') return '準';
  const n = Math.abs(Math.round(cents));
  return cents < 0 ? `偏低 ${n} 音分` : `偏高 ${n} 音分`;
}


export default function TunerPage() {
  const s = useTunerMic();
  const { profile } = useInstrument();
  const [tuning, setTuning] = useState<Tuning>(() => tuningById(tuningIdFor(profile.id))!);
  const shownFor = useRef(profile.id);
  /** 鎖定的弦；null 是自動（聽到哪根就是哪根） */
  const [locked, setLocked] = useState<number | null>(null);
  /** 正在播的參考音（MIDI 音高）；null 是沒有在播 */
  const [refPitch, setRefPitch] = useState<number | null>(null);

  // 離開頁面就關掉麥克風、停掉參考音
  useEffect(
    () => () => {
      stopReference();
      stopTuner();
    },
    [],
  );

  function toggleReference(pitch: number) {
    if (refPitch === pitch) {
      stopReference();
      setRefPitch(null);
      return;
    }
    playReference(pitch, referenceVoice(tuning.id), () => setRefPitch(null));
    setRefPitch(pitch);
  }

  useEffect(() => {
    const prev = document.title;
    document.title = '調音器 — Arpeglow';
    return () => {
      document.title = prev;
    };
  }, []);

  function showTuning(t: Tuning) {
    stopReference();
    setRefPitch(null);
    setTuning(t);
    setLocked(null);
  }

  function pickTuning(t: Tuning) {
    showTuning(t);
    saveTuning(t.id);
  }

  // 在這一頁換樂器（右上角的切換）：跟著換成那把琴的弦
  useEffect(() => {
    if (shownFor.current === profile.id) return;
    shownFor.current = profile.id;
    showTuning(tuningById(tuningIdFor(profile.id))!);
  }, [profile.id]);

  const strings = tuning.strings;
  const hasStrings = strings.length > 0;
  const hz = s.status === 'on' ? s.hz : null;
  const detected = hz != null && hasStrings ? nearestString(hz, strings) : -1;
  const active = locked ?? detected;

  let target: number | null = null;
  let cents: number | null = null;
  if (hz != null) {
    if (hasStrings) {
      target = strings[active];
      cents = centsFrom(hz, target);
    } else {
      const n = nearestNote(hz);
      target = n.pitch;
      cents = n.cents;
    }
  } else if (locked != null) {
    target = strings[locked];
  }

  const verdict = cents != null ? tuneVerdict(cents) : null;
  const shown = cents != null ? Math.max(-50, Math.min(50, cents)) : 0;
  const offScale = cents != null && Math.abs(cents) > 50;
  const fading = hz != null && !s.live;

  let hint: string;
  if (s.status !== 'on') hint = '';
  else if (s.paused) hint = '播放參考音時暫停聆聽，播完再撥你的弦';
  else if (hz != null) {
    if (verdict === 'in') hint = hasStrings ? '這根弦準了，換下一根' : '音準了';
    else if (hasStrings) hint = verdict === 'low' ? '把弦轉緊一點（音會變高）' : '把弦放鬆一點（音會變低）';
    else hint = verdict === 'low' ? '音要再高一點' : '音要再低一點';
  } else if (s.rms > SOUND_RMS) hint = '聲音太小或不夠清楚：靠近麥克風一點，撥一根弦讓它響著';
  else hint = hasStrings ? '沒有聲音：撥一根弦' : '沒有聲音：彈或唱一個音';

  // 給螢幕閱讀器的摘要：只在弦或判斷改變時更新，不跟著每一個音分念
  const spoken =
    s.status !== 'on' || s.paused
      ? ''
      : target != null && verdict != null
        ? `${pitchName(target)}，${verdict === 'in' ? '準' : verdict === 'low' ? '偏低' : '偏高'}`
        : '沒有聲音';

  return (
    <section className="tuner">
      <h1>調音器</h1>
      <p className="muted">
        選樂器和定弦，開啟麥克風後撥一根弦：會自動認出是哪一根，指針在中間的綠色區就準了。聲音只在你的瀏覽器裡分析，不會上傳。
      </p>

      <div className="tuner-tunings" role="radiogroup" aria-label="樂器與定弦">
        {TUNINGS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="radio"
            aria-checked={tuning.id === t.id}
            className={`tuner-choice${tuning.id === t.id ? ' active' : ''}`}
            onClick={() => pickTuning(t)}
          >
            <span className="tuner-choice-name">{t.name}</span>
            <span className="tuner-choice-detail">{t.detail}</span>
          </button>
        ))}
      </div>

      <div className="tuner-mic">
        {s.status === 'unsupported' ? null : s.status === 'on' ? (
          <button type="button" className="btn" onClick={stopTuner}>
            關閉麥克風
          </button>
        ) : (
          <button type="button" className="btn primary" onClick={() => void startTuner()} disabled={s.status === 'requesting'}>
            {s.status === 'requesting' ? '等待瀏覽器授權…' : s.status === 'denied' ? '再試一次' : '開啟麥克風'}
          </button>
        )}
        {s.status === 'on' && (
          <span className="tuner-level" aria-hidden>
            <span style={{ width: `${Math.min(100, Math.round((s.rms / 0.1) * 100))}%` }} />
          </span>
        )}
      </div>
      {s.error && (
        <div className="error" role="alert">
          <Icon name="warn" /> {s.error}
        </div>
      )}
      {s.status === 'off' && !s.error && <p className="muted small">按「開啟麥克風」後，瀏覽器會詢問是否允許使用麥克風。</p>}

      <div
        className={`tuner-display${verdict ? ` is-${verdict}` : ' is-idle'}${fading ? ' fading' : ''}`}
        data-testid="tuner-display"
      >
        <div className="tuner-note" aria-hidden={s.status !== 'on'}>
          <span className="tuner-note-name" data-testid="tuner-note">
            {target != null ? pitchName(target).replace(/\d+$/, '') : '–'}
            {target != null && <sub>{Math.floor(target / 12) - 1}</sub>}
          </span>
          {/* 準了才在音名旁打勾；偏高偏低不放 ♯ ♭，免得看成升降記號 */}
          {verdict === 'in' && (
            <span className="tuner-mark" aria-hidden>
              <Icon name="check" size="0.7em" />
            </span>
          )}
        </div>
        <div className="tuner-hz muted small">{hz != null ? `${hz.toFixed(1)} Hz` : ' '}</div>

        <div
          className="tuner-meter"
          role="meter"
          aria-label="音準"
          aria-valuemin={-50}
          aria-valuemax={50}
          aria-valuenow={cents != null ? Math.round(shown) : 0}
          aria-valuetext={cents != null && verdict ? centsText(cents, verdict) : '沒有聲音'}
        >
          <div className="tuner-scale">
            <span className="tuner-zone" style={{ left: `${50 - IN_TUNE_CENTS}%`, width: `${IN_TUNE_CENTS * 2}%` }} />
            {[-50, -25, 0, 25, 50].map((c) => (
              <span key={c} className={`tuner-tick${c === 0 ? ' center' : ''}`} style={{ left: `${50 + c}%` }} />
            ))}
            {cents != null && (
              <span className={`tuner-needle${offScale ? ' off-scale' : ''}`} style={{ left: `${50 + shown}%` }} />
            )}
          </div>
          <div className="tuner-scale-labels muted small" aria-hidden>
            <span>−50</span>
            <span>低</span>
            <span>0</span>
            <span>高</span>
            <span>+50</span>
          </div>
        </div>

        <div className="tuner-verdict" data-testid="tuner-verdict">
          {cents != null && verdict ? (
            <>
              {verdict === 'low' && <Icon name="back" size={18} />}
              {centsText(cents, verdict)}
              {verdict === 'in' && <Icon name="check" size={22} />}
              {verdict === 'high' && <Icon name="play" size={18} />}
            </>
          ) : s.status === 'on' && s.paused ? (
            <span className="muted">參考音播放中</span>
          ) : s.status === 'on' ? (
            <span className="muted">在聽…</span>
          ) : (
            <span className="muted">麥克風未開啟</span>
          )}
        </div>
        <p className="tuner-hint small" data-testid="tuner-hint">
          {hint || ' '}
        </p>
        <span className="sr-only" role="status" aria-live="polite">
          {spoken}
        </span>
      </div>

      {hasStrings && (
        <div className="tuner-strings" role="group" aria-label="弦">
          <button
            type="button"
            className={`tuner-string${locked == null ? ' active' : ''}`}
            aria-pressed={locked == null}
            onClick={() => setLocked(null)}
          >
            <span className="tuner-string-note">自動</span>
            <span className="tuner-string-num">聽到哪根</span>
          </button>
          {strings.map((pitch, i) => (
            <button
              key={i}
              type="button"
              className={`tuner-string${locked === i ? ' active' : ''}${active === i && hz != null ? ' detected' : ''}`}
              aria-pressed={locked === i}
              aria-label={`${stringNumber(tuning, i)} 弦 ${pitchName(pitch)}${locked === i ? '（已鎖定）' : ''}`}
              onClick={() => setLocked(locked === i ? null : i)}
            >
              <span className="tuner-string-note">{pitchName(pitch)}</span>
              <span className="tuner-string-num">{stringNumber(tuning, i)} 弦</span>
            </button>
          ))}
        </div>
      )}
      {hasStrings && (
        <p className="muted small tuner-lock-hint">
          {locked == null ? '自動：撥哪根弦就調哪根。點一根弦可以鎖定，差很多時也不會跳到隔壁弦。' : `已鎖定 ${stringNumber(tuning, locked)} 弦，再點一次或按「自動」解除。`}
        </p>
      )}

      <div className="tuner-ref" role="group" aria-label="參考音">
        <span className="tuner-ref-label" aria-hidden>
          參考音
        </span>
        {(hasStrings ? strings.map((pitch, i) => ({ pitch, i })) : [{ pitch: CHROMATIC_REFERENCE, i: -1 }]).map(({ pitch, i }) => (
          <button
            key={i}
            type="button"
            className={`tuner-ref-btn${refPitch === pitch ? ' playing' : ''}`}
            aria-pressed={refPitch === pitch}
            aria-label={`聽 ${pitchName(pitch)}${i >= 0 ? `（${stringNumber(tuning, i)} 弦的音）` : '（440 Hz）'}`}
            onClick={() => toggleReference(pitch)}
          >
            <Icon name={refPitch === pitch ? 'stop' : 'play'} size={14} /> {pitchName(pitch)}
          </button>
        ))}
      </div>
      <p className="muted small" data-testid="tuner-ref-status">
        {refPitch != null
          ? `正在播放 ${pitchName(refPitch)}。這段時間調音器暫停聆聽，不會把喇叭的聲音當成你的弦。`
          : hasStrings
            ? `點音名旁的播放鈕，聽那根弦該有的音（${tuning.id === 'guitar-standard' ? '吉他' : '烏克麗麗'}音色），再撥自己的弦對照。播放時調音器會暫停聆聽。`
            : '點「A4」聽 440 Hz 的 A。播放時調音器會暫停聆聽。'}
      </p>

      <p className="muted small">
        判斷標準：與目標音相差 ±{IN_TUNE_CENTS} 音分以內算準（100 音分 = 半音）。以 A4 = 440 Hz 為準。安靜的地方效果最好；手機請把麥克風朝向音孔。
      </p>
      {tunerMockEnabled() && (
        <p className="muted small">開發用：在 console 呼叫 tunerMock.tone(82.41) 合成一段撥弦聲，不開啟麥克風。</p>
      )}
    </section>
  );
}
