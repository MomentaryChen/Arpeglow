/**
 * 和弦跟彈「聽我彈」的設定，放在準備卡（prepare/PrepareCard.tsx）裡：耳機、判斷標準、校準延遲。
 * 麥克風的開關、說明與測試在準備卡；準 / 早 / 晚的標示在目前和弦的卡片上（TimingBadge），統計在狀態燈旁（ListenTally）。
 */
import { CALIBRATION, TOLERANCE_LABEL, TOLERANCE_MS, VERDICT_LABEL, type ToleranceId } from './listenTiming';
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
                : '還沒校準：校準後才會顯示準 / 早了 / 晚了'}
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
      換和弦：準 {t.onTime}・早了 {t.early}・晚了 {t.late}
      {t.missed ? `・沒聽到 ${t.missed}` : ''}
    </span>
  );
}

/** 目前和弦卡片上的「準 / 早了 / 晚了」：輕輕亮一下就淡掉 */
export function TimingBadge({ last }: { last: LastVerdict }) {
  const ms = last.deltaMs;
  const detail = ms === null ? '' : ms === 0 ? '0 ms' : `${ms > 0 ? '+' : '−'}${Math.abs(ms)} ms`;
  return (
    <div
      key={last.seq}
      className={`cp-timing is-${last.verdict}`}
      role="status"
      aria-live="polite"
      data-testid="cp-timing"
      data-verdict={last.verdict}
    >
      {VERDICT_LABEL[last.verdict]}
      {detail && <small>{detail}</small>}
    </div>
  );
}
