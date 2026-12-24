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
import { useMessages } from '../i18n';
import { usePageTitle } from '../pageTitle';
import { tunerMessages } from './messages';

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

export default function TunerPage() {
  const t = useMessages(tunerMessages);
  usePageTitle(t.pageTitle);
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

  function showTuning(next: Tuning) {
    stopReference();
    setRefPitch(null);
    setTuning(next);
    setLocked(null);
  }

  function pickTuning(next: Tuning) {
    showTuning(next);
    saveTuning(next.id);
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

  /** 「偏低 12 音分」「準」 */
  function centsText(c: number, v: TuneVerdict): string {
    if (v === 'in') return t.inTune;
    const n = Math.abs(Math.round(c));
    return c < 0 ? t.flatBy(n) : t.sharpBy(n);
  }

  let hint: string;
  if (s.status !== 'on') hint = '';
  else if (s.paused) hint = t.hintPaused;
  else if (hz != null) {
    if (verdict === 'in') hint = hasStrings ? t.hintStringIn : t.hintNoteIn;
    else if (hasStrings) hint = verdict === 'low' ? t.hintTighten : t.hintLoosen;
    else hint = verdict === 'low' ? t.hintHigher : t.hintLower;
  } else if (s.rms > SOUND_RMS) hint = t.hintQuiet;
  else hint = hasStrings ? t.hintPluck : t.hintPlay;

  // 給螢幕閱讀器的摘要：只在弦或判斷改變時更新，不跟著每一個音分念
  const spoken =
    s.status !== 'on' || s.paused
      ? ''
      : target != null && verdict != null
        ? (verdict === 'in' ? t.spokenIn : verdict === 'low' ? t.spokenLow : t.spokenHigh)(pitchName(target))
        : t.noSound;

  return (
    <section className="tuner">
      <h1>{t.title}</h1>
      <p className="muted">{t.lead}</p>

      <div className="tuner-tunings" role="radiogroup" aria-label={t.tuningGroup}>
        {TUNINGS.map((x) => (
          <button
            key={x.id}
            type="button"
            role="radio"
            aria-checked={tuning.id === x.id}
            className={`tuner-choice${tuning.id === x.id ? ' active' : ''}`}
            onClick={() => pickTuning(x)}
          >
            <span className="tuner-choice-name">{t.tunings[x.id].name}</span>
            <span className="tuner-choice-detail">{t.tunings[x.id].detail}</span>
          </button>
        ))}
      </div>

      <div className="tuner-mic">
        {s.status === 'unsupported' ? null : s.status === 'on' ? (
          <button type="button" className="btn" onClick={stopTuner}>
            {t.micOff}
          </button>
        ) : (
          <button type="button" className="btn primary" onClick={() => void startTuner()} disabled={s.status === 'requesting'}>
            {s.status === 'requesting' ? t.micWaiting : s.status === 'denied' ? t.micRetry : t.micOn}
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
          <Icon name="warn" /> {t.micErrors[s.error]}
        </div>
      )}
      {s.status === 'off' && !s.error && <p className="muted small">{t.micAsk}</p>}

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
          aria-label={t.meter}
          aria-valuemin={-50}
          aria-valuemax={50}
          aria-valuenow={cents != null ? Math.round(shown) : 0}
          aria-valuetext={cents != null && verdict ? centsText(cents, verdict) : t.noSound}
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
            <span>{t.low}</span>
            <span>0</span>
            <span>{t.high}</span>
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
            <span className="muted">{t.refPlaying}</span>
          ) : s.status === 'on' ? (
            <span className="muted">{t.listening}</span>
          ) : (
            <span className="muted">{t.micIsOff}</span>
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
        <div className="tuner-strings" role="group" aria-label={t.strings}>
          <button
            type="button"
            className={`tuner-string${locked == null ? ' active' : ''}`}
            aria-pressed={locked == null}
            onClick={() => setLocked(null)}
          >
            <span className="tuner-string-note">{t.auto}</span>
            <span className="tuner-string-num">{t.autoDetail}</span>
          </button>
          {strings.map((pitch, i) => (
            <button
              key={i}
              type="button"
              className={`tuner-string${locked === i ? ' active' : ''}${active === i && hz != null ? ' detected' : ''}`}
              aria-pressed={locked === i}
              aria-label={t.stringLabel(stringNumber(tuning, i), pitchName(pitch), locked === i)}
              onClick={() => setLocked(locked === i ? null : i)}
            >
              <span className="tuner-string-note">{pitchName(pitch)}</span>
              <span className="tuner-string-num">{t.string(stringNumber(tuning, i))}</span>
            </button>
          ))}
        </div>
      )}
      {hasStrings && (
        <p className="muted small tuner-lock-hint">
          {locked == null ? t.autoHelp : t.lockedHelp(stringNumber(tuning, locked))}
        </p>
      )}

      <div className="tuner-ref" role="group" aria-label={t.reference}>
        <span className="tuner-ref-label" aria-hidden>
          {t.reference}
        </span>
        {(hasStrings ? strings.map((pitch, i) => ({ pitch, i })) : [{ pitch: CHROMATIC_REFERENCE, i: -1 }]).map(({ pitch, i }) => (
          <button
            key={i}
            type="button"
            className={`tuner-ref-btn${refPitch === pitch ? ' playing' : ''}`}
            aria-pressed={refPitch === pitch}
            aria-label={i >= 0 ? t.listenString(pitchName(pitch), stringNumber(tuning, i)) : t.listenA4}
            onClick={() => toggleReference(pitch)}
          >
            <Icon name={refPitch === pitch ? 'stop' : 'play'} size={14} /> {pitchName(pitch)}
          </button>
        ))}
      </div>
      <p className="muted small" data-testid="tuner-ref-status">
        {refPitch != null
          ? t.refNow(pitchName(refPitch))
          : !hasStrings
            ? t.refHelpChromatic
            : tuning.id === 'guitar-standard'
              ? t.refHelpGuitar
              : t.refHelpUkulele}
      </p>

      <p className="muted small">{t.accuracy(IN_TUNE_CENTS)}</p>
      {tunerMockEnabled() && (
        <p className="muted small" data-i18n-skip>
          Dev only: call tunerMock.tone(82.41) in the console to synthesise a plucked string without the microphone.
        </p>
      )}
    </section>
  );
}
