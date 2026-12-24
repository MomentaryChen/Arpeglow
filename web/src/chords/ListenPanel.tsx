/**
 * 和弦跟彈「聽我彈」的設定，放在準備卡（prepare/PrepareCard.tsx）裡：耳機、判斷標準、校準延遲。
 * 麥克風的開關、說明與測試在準備卡；準 / 早 / 晚 / 漏掉的標示在練習舞台上（TimingBadge），統計在舞台下面那一行（ListenTally）。
 */
import { useMemo } from 'react';
import { rich, useMessages } from '../i18n';
import { listenPanelMessages } from './listenPanel.messages';
import { CALIBRATION, TOLERANCE_MS, type ToleranceId } from './listenTiming';
import { VerdictMark } from './marks';
import type { LastVerdict, PracticeListen } from './practiceListen';

export function ListenSettings({
  listen,
  headphones,
  tolerance,
  chordSoundWanted,
  onHeadphones,
  onTolerance,
}: {
  listen: PracticeListen;
  headphones: boolean;
  tolerance: ToleranceId;
  /** 使用者設定裡和弦聲是開的（聽的時候沒戴耳機會先關掉） */
  chordSoundWanted: boolean;
  onHeadphones: (v: boolean) => void;
  onTolerance: (v: ToleranceId) => void;
}) {
  const t = useMessages(listenPanelMessages);
  const starting = listen.status === 'starting';
  const { calib, calibration } = listen;
  const running = calib.phase === 'running';
  const strong = (text: string) => <strong>{text}</strong>;

  return (
    <div className="cp-listen" data-testid="cp-listen-panel" data-mic={listen.status}>
      <div className="cp-listen-row cp-listen-options">
        <button
          type="button"
          className={`cp-toggle${headphones ? ' is-on' : ''}`}
          aria-pressed={headphones}
          onClick={() => onHeadphones(!headphones)}
          data-testid="cp-headphones"
        >
          <span className="cp-toggle-box" aria-hidden />
          <span className="cp-toggle-text">
            {t.headphones}
            <small>{headphones ? t.headphonesOn : chordSoundWanted ? t.headphonesMuted : t.headphonesAdvice}</small>
          </span>
        </button>
        <label className="cp-field">
          <span className="cp-field-label">{t.tolerance}</span>
          <select
            className="cp-select"
            value={tolerance}
            onChange={(e) => onTolerance(e.target.value as ToleranceId)}
            data-testid="cp-tolerance"
          >
            {(['loose', 'normal', 'strict'] as const).map((id) => (
              <option key={id} value={id}>
                {t.toleranceOption(id, TOLERANCE_MS[id])}
              </option>
            ))}
          </select>
        </label>
      </div>
      {!headphones && (
        <p className="cp-listen-note" data-testid="cp-bleed-note">
          {t.bleedNote}
        </p>
      )}
      {listen.stoppedInBackground && listen.status === 'off' && (
        <p className="cp-listen-note" role="note">
          {t.stoppedInBackground}
        </p>
      )}

      <div className="cp-calib" data-testid="cp-calib">
        {running ? (
          <div className="cp-calib-run" role="status" aria-live="polite">
            <span>
              {rich(
                calib.step <= calib.lead
                  ? t.calibratingLead(strong, calib.lead, calib.step)
                  : t.calibratingStrum(strong, calib.step - calib.lead, calib.count),
              )}
            </span>
            <span className="cp-calib-heard">{t.heard(calib.heard)}</span>
            <button type="button" className="btn" onClick={listen.cancelCalibration}>
              {t.cancel}
            </button>
          </div>
        ) : (
          <>
            <span className="cp-calib-status" data-testid="cp-calib-status">
              {calibration
                ? t.calibrated(Math.round(calibration.ms))
                : t.notCalibrated}
            </span>
            <button
              type="button"
              className="btn"
              onClick={() => void listen.startCalibration()}
              disabled={starting}
              data-testid="cp-calibrate"
            >
              {calibration ? t.recalibrate : t.calibrate}
            </button>
          </>
        )}
        {calib.phase === 'done' && (
          <p className={`cp-calib-result${calib.result.ok ? '' : ' is-fail'}`} role="status" data-testid="cp-calib-result">
            {calib.result.ok
              ? t.calibrationDone(Math.round(calib.result.ms), calib.result.used, Math.round(calib.result.spreadMs))
              : calib.result.reason === 'tooFew'
                ? t.calibrationTooFew(calib.result.used)
                : t.calibrationUneven(Math.round(calib.result.spreadMs ?? 0))}
          </p>
        )}
        {!running && !calibration && (
          <p className="cp-listen-note">
            {t.calibrationHelp(CALIBRATION.lead, CALIBRATION.count)}
          </p>
        )}
      </div>
    </div>
  );
}

/** 狀態燈旁的換和弦統計（麥克風開著、校準過才有） */
export function ListenTally({ listen }: { listen: PracticeListen }) {
  const t = useMessages(listenPanelMessages);
  if (listen.status !== 'on' || !listen.calibration) return null;
  const n = listen.tally;
  return (
    <span className="cp-tally" data-testid="cp-tally">
      {t.tally(n.onTime, n.early, n.late, n.missed)}
    </span>
  );
}

/** 舞台上的「準 / 早 / 晚 / 漏掉」：大大地亮約 0.8 秒就不見（留在 DOM 裡，下一次換和弦再亮） */
export function TimingBadge({ last }: { last: LastVerdict }) {
  // 換大字 / 整頁譜會重新掛上：已經亮過的不要再亮一次
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stale = useMemo(() => performance.now() - last.at > 800, [last.seq]);
  const ms = last.deltaMs;
  const detail = ms === null ? '' : ms === 0 ? '0 ms' : `${ms > 0 ? '+' : '−'}${Math.abs(ms)} ms`;
  return (
    <div
      key={last.seq}
      className={`cp-timing${stale ? ' is-stale' : ''}`}
      role="status"
      aria-live="polite"
      data-testid="cp-timing"
      data-verdict={last.verdict}
    >
      <VerdictMark verdict={last.verdict}>{detail && <small>{detail}</small>}</VerdictMark>
    </div>
  );
}
