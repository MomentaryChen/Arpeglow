/**
 * 和弦跟彈「聽我彈」的設定，放在準備卡（prepare/PrepareCard.tsx）裡：耳機、判斷標準、校準延遲。
 * 麥克風的開關、說明與測試在準備卡；準 / 早 / 晚 / 漏掉的標示在練習舞台上（TimingBadge），統計在舞台下面那一行（ListenTally）。
 */
import { useMemo } from 'react';
import { CALIBRATION, TOLERANCE_LABEL, TOLERANCE_MS, type ToleranceId } from './listenTiming';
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
  const starting = listen.status === 'starting';
  const { calib, calibration } = listen;
  const running = calib.phase === 'running';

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
            我戴著耳機
            <small>{headphones ? '和弦聲照常播放' : chordSoundWanted ? '沒戴耳機：聽的時候先關掉和弦聲' : '建議戴耳機'}</small>
          </span>
        </button>
        <label className="cp-field">
          <span className="cp-field-label">判斷標準</span>
          <select
            className="cp-select"
            value={tolerance}
            onChange={(e) => onTolerance(e.target.value as ToleranceId)}
            data-testid="cp-tolerance"
          >
            {(['loose', 'normal', 'strict'] as const).map((t) => (
              <option key={t} value={t}>
                {TOLERANCE_LABEL[t]}（±{TOLERANCE_MS[t]} ms）
              </option>
            ))}
          </select>
        </label>
      </div>
      {!headphones && (
        <p className="cp-listen-note" data-testid="cp-bleed-note">
          喇叭放的和弦聲會被麥克風當成你在刷，所以沒戴耳機時，聽你彈的期間先關掉和弦聲；節拍器換成比較高的「嗶」，麥克風會自動忽略它。
        </p>
      )}
      {listen.stoppedInBackground && listen.status === 'off' && (
        <p className="cp-listen-note" role="note">
          切到別的分頁或 App 時已經關掉麥克風，要繼續請再按一次「開啟麥克風」。
        </p>
      )}

      <div className="cp-calib" data-testid="cp-calib">
        {running ? (
          <div className="cp-calib-run" role="status" aria-live="polite">
            <strong>校準中</strong>：
            {calib.step <= calib.lead
              ? `先聽 ${calib.lead} 下抓速度（${calib.step} / ${calib.lead}）`
              : `跟著嗶聲刷下去（${calib.step - calib.lead} / ${calib.count}）`}
            <span className="cp-calib-heard">聽到 {calib.heard} 下</span>
            <button type="button" className="btn" onClick={listen.cancelCalibration}>
              取消
            </button>
          </div>
        ) : (
          <>
            <span className="cp-calib-status" data-testid="cp-calib-status">
              {calibration
                ? `已校準：這台裝置的延遲約 ${Math.round(calibration.ms)} ms`
                : '還沒校準：校準後才會顯示準、早、晚'}
            </span>
            <button
              type="button"
              className="btn"
              onClick={() => void listen.startCalibration()}
              disabled={starting}
              data-testid="cp-calibrate"
            >
              {calibration ? '重新校準' : '校準延遲'}
            </button>
          </>
        )}
        {calib.phase === 'done' && (
          <p className={`cp-calib-result${calib.result.ok ? '' : ' is-fail'}`} role="status" data-testid="cp-calib-result">
            {calib.result.ok
              ? `校準好了：延遲 ${Math.round(calib.result.ms)} ms（${calib.result.used} 下，差異 ±${Math.round(calib.result.spreadMs)} ms）。`
              : calib.result.reason === 'tooFew'
                ? `只聽到 ${calib.result.used} 下，沒辦法校準。靠近麥克風一點、刷大聲一點，再試一次。`
                : `每一下差太多（±${Math.round(calib.result.spreadMs ?? 0)} ms），再試一次：跟著嗶聲穩穩地刷。`}
          </p>
        )}
        {!running && !calibration && (
          <p className="cp-listen-note">
            按「校準延遲」後會先響 {CALIBRATION.lead} 下嗶聲，接著跟著再響的 {CALIBRATION.count} 下刷下去（任何和弦都可以）。
            每台裝置的麥克風與喇叭延遲不同，校準一次就會記在這台裝置上。
          </p>
        )}
      </div>
    </div>
  );
}

/** 狀態燈旁的換和弦統計（麥克風開著、校準過才有） */
export function ListenTally({ listen }: { listen: PracticeListen }) {
  if (listen.status !== 'on' || !listen.calibration) return null;
  const t = listen.tally;
  return (
    <span className="cp-tally" data-testid="cp-tally">
      準 {t.onTime}・早 {t.early}・晚 {t.late}
      {t.missed ? `・漏掉 ${t.missed}` : ''}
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
