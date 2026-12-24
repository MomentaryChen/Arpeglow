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
import { Link } from '../router';
import { isUkuleleTuning, readStoredTuning, saveTuningId, setUkuleleStrings, useUkuleleStrings } from '../ukuleleStrings';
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

const ERROR_HELP: Record<string, string> = {
  denied: '可以在網址列左邊的網站設定允許麥克風，再按「再試一次」。',
  insecure: '要用 HTTPS 開這個網站才能用麥克風。',
  notFound: '這台裝置沒有麥克風，或被別的程式佔用了。',
  unsupported: '換用 Chrome、Edge、Firefox 或 Safari 的新版本試試。',
};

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
  const strings = useUkuleleStrings();
  const { instrument, target, lastCheck } = prep;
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
    result = <span className="pc-muted">還沒聽到。手機或電腦靠近琴一點，撥大聲一點。</span>;
  } else if (lastCheck && lastCheck.verdict === 'in') {
    result = (
      <span className="pc-ok" data-testid="prepare-tune" data-tune="in">
        <Icon name="check" size={18} /> 聽得到，音準（差 {Math.abs(lastCheck.cents)} 音分以內）
      </span>
    );
  } else if (lastCheck && (lastCheck.verdict === 'low' || lastCheck.verdict === 'high')) {
    result = (
      <span className="pc-warn" data-testid="prepare-tune" data-tune="out">
        聽得到，但音{lastCheck.verdict === 'low' ? '偏低' : '偏高'}（約 {Math.abs(lastCheck.cents)} 音分）
        <TunerLink prep={prep} testId="prepare-tuner">
          音不準 → 開調音器
        </TunerLink>
      </span>
    );
  } else if (lastCheck && lastCheck.verdict === 'other') {
    result = (
      <span className="pc-muted" data-testid="prepare-tune" data-tune="other">
        <Icon name="check" size={18} /> 聽得到。聽起來不像 {target.string} 弦 {target.note}：只撥 {target.label}的空弦，可以順便檢查音準。
      </span>
    );
  } else {
    result = (
      <span className="pc-ok" data-testid="prepare-tune" data-tune="unknown">
        <Icon name="check" size={18} /> 聽得到
      </span>
    );
  }

  return (
    <section className="pc-card" aria-label="開始前準備" data-testid="prepare-card" data-instrument={instrument}>
      <div className="pc-head">
        <h2>開始前準備</h2>
        <button type="button" className="btn pc-close" onClick={() => prep.setExpanded(false)} data-testid="prepare-close">
          收起
        </button>
      </div>
      <ol className="pc-steps">
        {instrument === 'guitar' ? (
          <li className="pc-step">
            <span className="pc-step-label" id="pc-kind-label">
              你的吉他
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
                  {k === 'acoustic' ? '木吉他' : '電吉他'}
                </button>
              ))}
            </div>
            {prep.guitarKind === 'electric' && (
              <p className="pc-note" data-testid="prepare-electric-hint">
                手機、筆電的麥克風聽不到沒插電的電吉他：請接音箱（麥克風對著音箱），或用錄音介面把吉他接進電腦。
              </p>
            )}
          </li>
        ) : stringsStep ? (
          <li className="pc-step">{stringsStep}</li>
        ) : (
          <li className="pc-step">
            <span className="pc-step-label" id="pc-strings-label">
              4 弦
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
                  {s === 'high-g' ? '高音 G' : '低音 G'}
                </button>
              ))}
            </div>
            <span className="pc-muted">{strings === 'low-g' ? '4 弦 G3，比 3 弦低' : '4 弦 G4，比 3 弦高（大多數烏克麗麗）'}</span>
          </li>
        )}

        <li className="pc-step">
          <span className="pc-step-label">麥克風</span>
          <p className="pc-note pc-why">我們要聽得到你彈的聲音。聲音只在這台裝置上即時分析，不錄音、不上傳。</p>
          {on ? (
            <span className="pc-ok">
              <Icon name="check" size={18} /> 麥克風開著
              <button type="button" className="btn" onClick={() => probe.stop()} data-testid="prepare-mic-stop">
                關掉
              </button>
            </span>
          ) : (
            <button type="button" className="btn primary pc-mic" onClick={start} disabled={starting} data-testid="prepare-mic">
              <Icon name="mic" /> {starting ? '開啟麥克風…' : '開啟麥克風'}
            </button>
          )}
          {probe.error && !on && (
            <div className="pc-error" role="alert" data-testid="prepare-mic-error">
              <p>{probe.error}</p>
              {probe.errorKind && ERROR_HELP[probe.errorKind] && <p className="pc-muted">{ERROR_HELP[probe.errorKind]}</p>}
              <p>沒有麥克風也能練：選「只看不判定」，照樣跟著譜與拍子彈，只是不會判斷準不準。</p>
            </div>
          )}
        </li>

        {on && (
          <li className="pc-step" data-testid="prepare-test">
            <span className="pc-step-label">試一下</span>
            <span>
              撥一下 <strong>{target.label}</strong>
              {instrument === 'ukulele' ? '，順便檢查有沒有調準' : ''}
            </span>
            <span className={`pc-level${loud ? ' is-on' : ''}`} data-testid="prepare-level" data-on={loud ? 'true' : 'false'}>
              <span className="pc-level-dot" aria-hidden />
              {loud ? '有聲音' : '安靜'}
            </span>
            <div className="pc-result" role="status" aria-live="polite" data-testid="prepare-result" data-heard={prep.heardThisVisit ? 'true' : 'false'}>
              {result}
            </div>
            {instrument === 'ukulele' && !(lastCheck && (lastCheck.verdict === 'low' || lastCheck.verdict === 'high')) && (
              <p className="pc-note">
                烏克麗麗的弦很容易走音，每次練習前都調一下比較好聽。
                <TunerLink prep={prep}>開調音器</TunerLink>
              </p>
            )}
          </li>
        )}
        {children && <li className="pc-step pc-extra">{children}</li>}
      </ol>
      <div className="pc-actions">
        {onStart && (
          <button type="button" className="btn primary" onClick={begin} data-testid="prepare-start">
            {on ? '好了，開始練習' : '開始練習'}
          </button>
        )}
        <button type="button" className="btn" onClick={watchOnly} data-testid="prepare-watch">
          只看不判定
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
      {prep.visit === 'out' ? '音不準，去調音' : '記得先調音'}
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
      {prep.view === 'full' ? '收起' : '重新檢查'}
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
    <div className="pc-status" data-testid="prepare-status" data-mic={mic} role="group" aria-label="麥克風狀態">
      <span className={`pc-dot is-${mic}`} key={on ? probe.heard : -1} data-heard={probe.heard} aria-hidden />
      <Icon name="mic" size={18} />
      <span className="pc-status-text" data-testid="prepare-status-text">
        {statusText(mic, prep.visit, prep.heardThisVisit)}
      </span>
      {part === 'all' && reminder}
      {(mic === 'off' || mic === 'watchOnly' || mic === 'error') && (
        <button type="button" className="pc-link" onClick={listen} data-testid="prepare-listen">
          開始聽
        </button>
      )}
      {on && (
        <button type="button" className="pc-link" onClick={() => probe.stop()} data-testid="prepare-stop">
          停止聽
        </button>
      )}
      {part === 'all' && recheck}
      {part === 'all' && extra}
    </div>
  );
}
