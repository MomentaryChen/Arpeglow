import { Component, type ReactNode } from 'react';
import { failureText, mayHoldState, shouldAutoReload, watchPreloadErrors } from '../chunkError';
import { getMessages } from '../i18n';
import { shellMessages } from '../shell/messages';

watchPreloadErrors(window);

interface Props {
  path: string;
  /** 同一個網址會換內容時（首頁依樂器不同）一起給，改變時也清掉錯誤 */
  scope?: string;
  /** 說明的樣式；導覽列的帳號選單沒有整頁的空間，用自己的 */
  className?: string;
  children: ReactNode;
}
interface State {
  /** 包一層：丟出來的可能是 null */
  failed: { error: unknown } | null;
  key: string;
}

const keyOf = (p: Props) => `${p.path} ${p.scope ?? ''}`;

/** 頁面出錯或程式檔下載失敗時，顯示說明和「重新載入」，不留白畫面。換頁就恢復。 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: null, key: keyOf(this.props) };
  /** 這個分頁看過可能有資料只在記憶體的頁面 */
  private stateAtRisk = false;

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { failed: { error } };
  }

  static getDerivedStateFromProps(props: Props, state: State): State | null {
    const key = keyOf(props);
    return key === state.key ? null : { failed: null, key };
  }

  componentDidUpdate(prev: Props) {
    if (prev.path !== this.props.path && mayHoldState(prev.path)) this.stateAtRisk = true;
  }

  componentDidCatch(error: unknown) {
    const { stateAtRisk } = this;
    if (shouldAutoReload(error, { stateAtRisk, online: navigator.onLine, storage: () => sessionStorage })) location.reload();
  }

  render() {
    const { failed } = this.state;
    if (!failed) return this.props.children;
    const { title, detail } = failureText(failed.error, navigator.onLine);
    return (
      <div className={this.props.className ?? 'empty-state'} role="alert">
        <strong>{title}</strong>
        {detail}
        <div>
          <button type="button" className="btn primary" onClick={() => location.reload()}>
            {getMessages(shellMessages).reload}
          </button>
        </div>
      </div>
    );
  }
}
