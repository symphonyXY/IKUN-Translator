// 无边框融合顶栏与精修 Windows 窗口控制键（32×28px 圆角 + 微磁吸 + 最大化/还原状态同步）。
import { useEffect, useState } from 'react';
import { Minus, Maximize2, Minimize2, X } from 'lucide-react';

export function TitleBar() {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    let active = true;
    void window.desktop
      ?.getWindowMaximized?.()
      .then((value) => {
        if (active) setMaximized(Boolean(value));
      })
      .catch(() => {});
    const off = window.desktop?.onWindowMaximized?.((value) => setMaximized(Boolean(value)));
    return () => {
      active = false;
      off?.();
    };
  }, []);

  return (
    <header className="titlebar">
      <img src="./assets/icons/app-512.png" alt="" />
      <span className="brand-name">IKUN Translator</span>
      <span className="title-sub">Zotero Companion</span>
      <div className="window-controls">
        <button
          type="button"
          data-magnetic=""
          aria-label="最小化"
          title="最小化"
          onClick={() => void window.desktop?.windowControl('minimize')}
        >
          <Minus />
        </button>
        <button
          type="button"
          data-magnetic=""
          aria-label={maximized ? '还原窗口' : '最大化窗口'}
          title={maximized ? '还原' : '最大化'}
          onClick={() => void window.desktop?.windowControl('maximize')}
        >
          {maximized ? <Minimize2 /> : <Maximize2 />}
        </button>
        <button
          type="button"
          data-magnetic=""
          className="window-close"
          aria-label="关闭"
          title="关闭"
          onClick={() => void window.desktop?.windowControl('close')}
        >
          <X />
        </button>
      </div>
    </header>
  );
}
