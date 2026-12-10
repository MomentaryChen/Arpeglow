/**
 * 跟彈頁練習模式的「聽我彈（麥克風）」面板：開關、第一次的說明、耳機、容許範圍、校準延遲。
 * 準 / 早 / 晚的標示在目前和弦的卡片上（TimingBadge）。
 */
import { useState } from 'react';
import { CALIBRATION, TOLERANCE_LABEL, TOLERANCE_MS, VERDICT_LABEL, type ToleranceId } from './listenTiming';
import type { LastVerdict, PracticeListen } from './practiceListen';

export function ListenPanel({
  listen,
  headphones,
  tolerance,
  introSeen,
  chordSoundWanted,
  onHeadphones,
  onTolerance,
  onIntroSeen,
}: {
  listen: PracticeListen;
  headphones: boolean;
  tolerance: ToleranceId;
  introSeen: boolean;
  /** 使用者設定裡和弦聲是開的（聽的時候沒戴耳機會先關掉） */
  chordSoundWanted: boolean;
  onHeadphones: (v: boolean) => void;
  onTolerance: (v: ToleranceId) => void;
  onIntroSeen: () => void;
}) {
  /** 第一次開麥克風前先說明；說明完要接著做什麼 */
  const [intro, setIntro] = useState<null | 'mic' | 'calibrate'>(null);
  const on = listen.status === 'on';
  const starting = listen.status === 'starting';
  const { calib, calibration } = listen;
  const running = calib.phase === 'running';

  const toggle = () => {
    if (on || starting) {
      listen.stopMic();
      return;
    }
    if (!introSeen) {
      setIntro('mic');
      return;
    }
    void listen.startMic();
  };
  const calibrate = () => {
    if (!on && !introSeen) {
      setIntro('calibrate');
      return;
    }
    void listen.startCalibration();
  };
  const acceptIntro = () => {
    const next = intro;
    setIntro(null);
    onIntroSeen();
    if (next === 'calibrate') void listen.startCalibration();
    else void listen.startMic();
  };

  return (
    <section className="cp-listen" aria-label="聽我彈" data-testid="cp-listen-panel" data-mic={listen.status}>
      <div className="cp-listen-row">
        <button
          type="button"
          className={`cp-btn cp-mic${on ? ' is-on' : ''}`}
          aria-pressed={on}
          onClick={toggle}
          disabled={starting}
          data-testid="cp-mic"
        >
          🎤 <span className="cp-btn-text">{on ? '停止聽我彈' : starting ? '開啟麥克風…' : '聽我彈（麥克風）'}</span>
        </button>
        {on && (
          <span className="cp-heard" key={listen.heard} data-heard={listen.heard} aria-hidden>
            ●
          </span>
        )}
        {on && <span className="cp-listen-state">在聽你刷弦</span>}
      </div>

      {intro && (
        <div className="cp-listen-intro" role="dialog" aria-label="聽我彈的說明" data-testid="cp-mic-intro">
          <p>
            <strong>麥克風只用來聽你刷弦的時間點</strong>，看你換和弦有沒有跟上拍子，顯示「準」「早了」「晚了」。
            不會判斷和弦按得對不對，也不打分數。
          </p>
          <p>聲音只在這台裝置上即時分析：不錄音、不存檔、不上傳。換到「試聽」或離開這一頁就關掉麥克風。</p>
          <div className="cp-listen-actions">
            <button type="button" className="btn primary" onClick={acceptIntro} data-testid="cp-mic-accept">
              開始聽
            </button>
            <button type="button" className="btn" onClick={() => setIntro(null)}>
              先不要
            </button>
          </div>
        </div>
      )}

      {listen.error && (
        <p className="cp-warn" role="alert" data-testid="cp-mic-error">
          {listen.error}
        </p>
      )}
      {listen.stoppedInBackground && !on && (
        <p className="cp-listen-note" role="note">
          切到別的分頁或 App 時已經關掉麥克風，要繼續請再按一次。
        </p>
      )}

      {on && (
        <>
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
        </>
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
              onClick={calibrate}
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

      {on && calibration && (
        <p className="cp-tally" data-testid="cp-tally">
          換和弦：準 {listen.tally.onTime}・早了 {listen.tally.early}・晚了 {listen.tally.late}
          {listen.tally.missed ? `・沒聽到 ${listen.tally.missed}` : ''}
        </p>
      )}
    </section>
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
