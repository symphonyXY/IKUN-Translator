// 托盘菜单与主窗口同步外观和系统强调色，支持键盘循环导航与右键屏蔽。
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  Check,
  FolderOpen,
  Power,
  RefreshCw,
  Settings2,
  Square,
  Play,
  PanelTop,
} from 'lucide-react';
import './tray-menu.css';
import { applyGlassAppearance } from '../../utils/glass-theme';

type MenuItem = { id: string; label: string; type: string; enabled: boolean; checked: boolean };
type MenuState = { settings: Preferences; system: SystemInfo; items: MenuItem[] };
declare global {
  interface Window {
    trayMenu?: {
      get: () => Promise<MenuState | null>;
      activate: (id: string) => Promise<void>;
      close: () => Promise<void>;
      onChange: (callback: (state: MenuState) => void) => () => void;
    };
  }
}

export function TrayMenu() {
  const [state, setState] = useState<MenuState | null>(null);
  const menu = useRef<HTMLElement>(null);

  useEffect(() => {
    let alive = true;
    const update = (value: MenuState | null) => {
      if (!alive || !value) return;
      applyGlassAppearance(value.settings, value.system, { forceSolid: true });
      setState(value);
      requestAnimationFrame(() =>
        menu.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus(),
      );
    };
    const off = window.trayMenu?.onChange(update);
    void window.trayMenu?.get().then(update);
    return () => {
      alive = false;
      off?.();
    };
  }, []);

  function navigate(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault();
      void window.trayMenu?.close();
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End', 'Tab'].includes(event.key)) return;
    event.preventDefault();
    const buttons = Array.from(
      menu.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') || [],
    );
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const step = event.key === 'ArrowUp' || (event.key === 'Tab' && event.shiftKey) ? -1 : 1;
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? buttons.length - 1
          : (current + step + buttons.length) % buttons.length;
    buttons[next]?.focus();
  }

  return (
    <nav
      ref={menu}
      className="tray-menu"
      aria-label="IKUN Translator 托盘菜单"
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={navigate}
    >
      <div className="tray-menu-heading">IKUN Translator</div>
      <div role="menu">
        {state?.items.map((item, index) => {
          if (item.type === 'separator')
            return (
              <div key={'separator-' + index} role="separator" className="tray-menu-separator" />
            );
          const Icon =
            {
              open: PanelTop,
              engine: item.label.includes('暂停') ? Square : Play,
              restart: RefreshCw,
              output: FolderOpen,
              startup: Settings2,
              quit: Power,
            }[item.id] || PanelTop;
          return (
            <button
              key={item.id}
              type="button"
              className="tray-menu-item"
              data-action={item.id}
              role={item.type === 'checkbox' ? 'menuitemcheckbox' : 'menuitem'}
              aria-checked={item.type === 'checkbox' ? item.checked : undefined}
              disabled={!item.enabled}
              onClick={() => void window.trayMenu?.activate(item.id)}
            >
              <Icon aria-hidden="true" />
              <span>{item.label}</span>
              {item.type === 'checkbox' && item.checked && (
                <Check className="tray-menu-check" aria-hidden="true" />
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
