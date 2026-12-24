import { Component, type ReactNode } from 'react';
import { isLoadError } from './loadError';

/**
 * 頁面的程式下載失敗（離線，或部署後舊檔案不在了）時顯示說明；沒有這個，React 會把整個畫面清空。
 * 其他錯誤照樣往外丟，行為不變。
 */
export class LoadBoundary extends Component<{ children: ReactNode; className?: string }, { error: unknown }> {
  state = { error: null as unknown };

  static getDerivedStateFromError(error: unknown) {
    return { error };
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    if (!isLoadError(error)) throw error;
    return (
      <div className={this.props.className ?? 'empty-state'} role="alert">
        <strong>{navigator.onLine ? '這個頁面載入失敗' : '目前離線，這個頁面還不能用'}</strong>
        {navigator.onLine ? '網站可能剛更新過，重新載入就好。' : '連上網路打開過一次的頁面，之後離線也能用。'}
        <br />
        <button type="button" className="btn" onClick={() => location.reload()}>
          重新載入
        </button>
      </div>
    );
  }
}
