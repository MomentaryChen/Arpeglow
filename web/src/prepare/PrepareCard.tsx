/**
 * 吉他、烏克麗麗練習前的「準備卡」與練習台上方的一行狀態燈。
 *
 * 順序：吉他選木吉他 / 電吉他、烏克麗麗選 4 弦高音 G / 低音 G → 一句說明 + 按鈕開麥克風
 * （絕不在打開頁面時自己開）→ 撥一根空弦測試（音量燈、音準）→ 頁面自己的設定（耳機、判斷標準、校準…，用 children 放進來）。
 * 第一次整張打開；通過過一次以後只留一行「聽得到 · 已調音 · 重新檢查」。
 *
 * 狀態在 usePrepare.ts；麥克風由頁面用 PrepareProbe 提供（起音管線或 micPitch 都可以）。
 */
import type { ReactNode } from 'react';
import { Icon } from '../components/Icon';
import { rich, useMessages } from '../i18n';
import { Link } from '../router';
import { isUkuleleTuning, readStoredTuning, saveTuningId, setUkuleleStrings, useUkuleleStrings } from '../ukuleleStrings';
import { prepareMessages } from './messages';
import { statusText, type MicState } from './prepareState';
import { LEVEL_ON, type PrepareProbe, type PrepareState } from './usePrepare';
import './prepare.css';

/** 打開調音器前先把調音器切到這把琴（烏克麗麗照 4 弦的設定） */
function tunerFor(instrument: 'guitar' | 'ukulele', strings: 'high-g' | 'low-g') {
  if (instrument === 'ukulele') {
    saveTuningId(strings === 'low-g' ? 'ukulele-low-g' : 'ukulele-standard');
  } else if (isUkuleleTuning(readStoredTuning())) {
    saveTuningId('guitar-standard');
  }
}

function TunerLink({ prep, children, testId }: { prep: PrepareState; children: ReactNode; testId?: string }) {
  const strings = useUkuleleStrings();
  return (
    <Link to="/tuner" className="btn pc-tuner" onClick={() => tunerFor(prep.instrument, strings)} data-testid={testId}>
      {children}
    </Link>
  );
}

/** 打開準備卡並捲過去（它可能不在畫面裡） */
export function openPrepareCard(prep: PrepareState) {
  prep.setExpanded(true);
  requestAnimationFrame(() => document.querySelector('.pc-card')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
}

function micState(prep: PrepareState, probe: PrepareProbe): MicState {
  if (probe.status === 'on') return 'on';
  if (probe.status === 'starting') return 'starting';
  if (prep.watchOnly) return 'watchOnly';
  if (probe.error) return 'error';
  return 'off';
}

export function PrepareCard({
  prep,
  probe,
  onStart,
  onWatchOnly,
  stringsStep,
  children,
}: {
  prep: PrepareState;
  probe: PrepareProbe;
  /** 「開始練習」：收起來並開始播放（沒有就不顯示這顆） */
  onStart?: () => void;
  /** 「只看不判定」之後要做的事；沒給就跟「開始練習」一樣（呼叫 onStart） */
  onWatchOnly?: () => void;
  /** 烏克麗麗的 4 弦那一步換成頁面自己的（例如 TAB 檔寫了定弦時照檔案、停用切換）；沒給用內建的高音 G／低音 G */
  stringsStep?: ReactNode;
  /** 頁面自己的設定：耳機、判斷標準、校準延遲… */
  children?: ReactNode;
}) {
  const t = useMessages(prepareMessages);
  const strings = useUkuleleStrings();
  const { instrument, target, lastCheck } = prep;
  const targetName = t.testString[instrument];
  const help = probe.errorKind && probe.errorKind !== 'other' ? t.micErrorHelp[probe.errorKind] : null;
  const on = probe.status === 'on';
  const starting = probe.status === 'starting';
  const loud = on && probe.level >= LEVEL_ON;

  const start = () => {
    prep.setWatchOnly(false);
    void probe.start();
  };
  const watchOnly = () => {
    probe.stop();
    prep.setWatchOnly(true);
    prep.setExpanded(false);
    (onWatchOnly ?? onStart)?.();
  };
  const begin = () => {
    prep.setExpanded(false);
    onStart?.();
  };

  let result: ReactNode;
  if (!prep.heardThisVisit) {
    result = <span className="pc-muted">{t.notHeard}</span>;
  } else if (lastCheck && lastCheck.verdict === 'in') {
    result = (
      <span className="pc-ok" data-testid="prepare-tune" data-tune="in">
        <Icon name="check" size={18} /> {t.heardInTune(Math.abs(lastCheck.cents))}
      </span>
    );
  } else if (lastCheck && (lastCheck.verdict === 'low' || lastCheck.verdict === 'high')) {
    result = (
      <span className="pc-warn" data-testid="prepare-tune" data-tune="out">
        {(lastCheck.verdict === 'low' ? t.heardLow : t.heardHigh)(Math.abs(lastCheck.cents))}
        <TunerLink prep={prep} testId="prepare-tuner">
          {t.fixTuning}
        </TunerLink>
      </span>
    );
  } else if (lastCheck && lastCheck.verdict === 'other') {
    result = (
      <span className="pc-muted" data-testid="prepare-tune" data-tune="other">
        <Icon name="check" size={18} /> {t.heardOther(target.string, target.note, targetName)}
      </span>
    );
  } else {
    result = (
      <span className="pc-ok" data-testid="prepare-tune" data-tune="unknown">
        <Icon name="check" size={18} /> {t.heard}
      </span>
    );
  }

  return (
    <section className="pc-card" aria-label={t.title} data-testid="prepare-card" data-instrument={instrument}>
      <div className="pc-head">
        <h2>{t.title}</h2>
        <button type="button" className="btn pc-close" onClick={() => prep.setExpanded(false)} data-testid="prepare-close">
          {t.collapse}
        </button>
      </div>
      <ol className="pc-steps">
        {instrument === 'guitar' ? (
          <li className="pc-step">
            <span className="pc-step-label" id="pc-kind-label">
              {t.yourGuitar}
            </span>
            <div className="pc-seg" role="radiogroup" aria-labelledby="pc-kind-label">
              {(['acoustic', 'electric'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={prep.guitarKind === k}
                  className={prep.guitarKind === k ? 'active' : ''}
                  onClick={() => prep.setGuitarKind(k)}
                  data-testid={`prepare-kind-${k}`}
                >
                  {t.guitarKinds[k]}
                </button>
              ))}
            </div>
            {prep.guitarKind === 'electric' && (
              <p className="pc-note" data-testid="prepare-electric-hint">
                {t.electricHint}
              </p>
            )}
          </li>
        ) : stringsStep ? (
          <li className="pc-step">{stringsStep}</li>
        ) : (
          <li className="pc-step">
            <span className="pc-step-label" id="pc-strings-label">
              {t.string4}
            </span>
            <div className="pc-seg" role="radiogroup" aria-labelledby="pc-strings-label">
              {(['high-g', 'low-g'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={strings === s}
                  className={strings === s ? 'active' : ''}
                  onClick={() => s !== strings && setUkuleleStrings(s)}
                  data-testid={`prepare-strings-${s}`}
                >
                  {t.strings[s]}
                </button>
              ))}
            </div>
            <span className="pc-muted">{t.stringsDetail[strings]}</span>
          </li>
        )}

        <li className="pc-step">
          <span className="pc-step-label">{t.mic}</span>
          <p className="pc-note pc-why">{t.micWhy}</p>
          {on ? (
            <span className="pc-ok">
              <Icon name="check" size={18} /> {t.micIsOn}
              <button type="button" className="btn" onClick={() => probe.stop()} data-testid="prepare-mic-stop">
                {t.micStop}
              </button>
            </span>
          ) : (
            <button type="button" className="btn primary pc-mic" onClick={start} disabled={starting} data-testid="prepare-mic">
              <Icon name="mic" /> {starting ? t.micStarting : t.micStart}
            </button>
          )}
          {probe.error && !on && (
            <div className="pc-error" role="alert" data-testid="prepare-mic-error">
              <p>{probe.error}</p>
              {help && <p className="pc-muted">{help}</p>}
              <p>{t.noMicOk}</p>
            </div>
          )}
        </li>

        {on && (
          <li className="pc-step" data-testid="prepare-test">
            <span className="pc-step-label">{t.test}</span>
            <span>{rich(t.pluck(targetName, instrument === 'ukulele', (text) => <strong>{text}</strong>))}</span>
            <span className={`pc-level${loud ? ' is-on' : ''}`} data-testid="prepare-level" data-on={loud ? 'true' : 'false'}>
              <span className="pc-level-dot" aria-hidden />
              {loud ? t.loud : t.quiet}
            </span>
            <div className="pc-result" role="status" aria-live="polite" data-testid="prepare-result" data-heard={prep.heardThisVisit ? 'true' : 'false'}>
              {result}
            </div>
            {instrument === 'ukulele' && !(lastCheck && (lastCheck.verdict === 'low' || lastCheck.verdict === 'high')) && (
              <p className="pc-note">
                {t.ukuleleDrifts}
                <TunerLink prep={prep}>{t.openTuner}</TunerLink>
              </p>
            )}
          </li>
        )}
        {children && <li className="pc-step pc-extra">{children}</li>}
      </ol>
      <div className="pc-actions">
        {onStart && (
          <button type="button" className="btn primary" onClick={begin} data-testid="prepare-start">
            {on ? t.startReady : t.start}
          </button>
        )}
        <button type="button" className="btn" onClick={watchOnly} data-testid="prepare-watch">
          {t.watchOnly}
        </button>
      </div>
    </section>
  );
}

/** 練習台上方的一行狀態燈：麥克風、音準，點一下重新檢查或打開準備卡 */
export function PrepareStatus({ prep, probe, extra, part = 'all' }: {
  prep: PrepareState;
  probe: PrepareProbe;
  extra?: ReactNode;
  /** TAB 跟彈時分兩處放：line = 狀態與開始聽／停止聽（彈的時候），tools = 調音提醒、重新檢查與 extra（暫停時） */
  part?: 'all' | 'line' | 'tools';
}) {
  const t = useMessages(prepareMessages);
  const mic = micState(prep, probe);
  const on = probe.status === 'on';
  const open = () => openPrepareCard(prep);
  const listen = () => {
    // 還沒通過過：先看準備卡的說明，不直接開麥克風
    if (!prep.record) {
      open();
      return;
    }
    prep.setWatchOnly(false);
    void probe.start();
  };
  const reminder = prep.tuneReminder && mic !== 'watchOnly' && (
    <button
      type="button"
      className="pc-chip"
      onClick={() => {
        prep.recheck();
        open();
      }}
      data-testid="prepare-tune-reminder"
    >
      {prep.visit === 'out' ? t.remindOut : t.remindTune}
    </button>
  );
  const recheck = (
    <button
      type="button"
      className="pc-link"
      onClick={() => {
        if (prep.view === 'full') prep.setExpanded(false);
        else {
          prep.recheck();
          open();
        }
      }}
      aria-expanded={prep.view === 'full'}
      data-testid="prepare-recheck"
    >
      {prep.view === 'full' ? t.collapse : t.recheck}
    </button>
  );
  if (part === 'tools')
    return (
      <>
        {reminder}
        {recheck}
        {extra}
      </>
    );
  return (
    <div className="pc-status" data-testid="prepare-status" data-mic={mic} role="group" aria-label={t.micStatus}>
      <span className={`pc-dot is-${mic}`} key={on ? probe.heard : -1} data-heard={probe.heard} aria-hidden />
      <Icon name="mic" size={18} />
      <span className="pc-status-text" data-testid="prepare-status-text">
        {statusText(mic, prep.visit, prep.heardThisVisit)}
      </span>
      {part === 'all' && reminder}
      {(mic === 'off' || mic === 'watchOnly' || mic === 'error') && (
        <button type="button" className="pc-link" onClick={listen} data-testid="prepare-listen">
          {t.listen}
        </button>
      )}
      {on && (
        <button type="button" className="pc-link" onClick={() => probe.stop()} data-testid="prepare-stop">
          {t.stopListening}
        </button>
      )}
      {part === 'all' && recheck}
      {part === 'all' && extra}
    </div>
  );
}
