// 应用标题及受限窗口控制入口。
import { Minus, Maximize2, X } from 'lucide-react';
export function TitleBar() {
  return (
    <header className="titlebar">
      <img src="./assets/icons/app-512.png" />
      <span>IKUN Translator</span>
      <span className="title-sub">Zotero Companion</span>
      <div className="window-controls">
        <button aria-label="最小化" onClick={() => void window.desktop?.windowControl('minimize')}>
          <Minus />
        </button>
        <button
          aria-label="最大化或还原"
          onClick={() => void window.desktop?.windowControl('maximize')}
        >
          <Maximize2 />
        </button>
        <button
          className="window-close"
          aria-label="关闭"
          onClick={() => void window.desktop?.windowControl('close')}
        >
          <X />
        </button>
      </div>
    </header>
  );
}
