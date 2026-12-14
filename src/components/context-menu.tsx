// 全局液态玻璃自定义右键菜单：彻底屏蔽浏览器默认右键，提供输入框编辑与上下文快捷动作。
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Copy,
  Scissors,
  ClipboardPaste,
  CheckSquare,
  FolderOpen,
  RefreshCw,
  Square,
} from 'lucide-react';

export type ContextAction =
  | { type: 'separator' }
  | {
      type: 'item';
      id: string;
      label: string;
      shortcut?: string;
      danger?: boolean;
      disabled?: boolean;
      icon?: 'copy' | 'cut' | 'paste' | 'selectAll' | 'folder' | 'refresh' | 'cancel';
      run: () => void;
    };

type MenuState = {
  x: number;
  y: number;
  items: ContextAction[];
  returnFocus: HTMLElement | null;
};

const ICON_MAP = {
  copy: Copy,
  cut: Scissors,
  paste: ClipboardPaste,
  selectAll: CheckSquare,
  folder: FolderOpen,
  refresh: RefreshCw,
  cancel: Square,
};

export function ContextMenuLayer({
  onCopyAddress,
  onOpenOutput,
  onCancelTask,
  onRefresh,
  flash,
}: {
  onCopyAddress: () => void;
  onOpenOutput: (taskId?: string) => void;
  onCancelTask: (taskId: string) => void;
  onRefresh: () => void;
  flash: (text: string) => void;
}) {
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [pos, setPos] = useState({ left: 0, top: 0 });
  const menuRef = useRef<HTMLDivElement>(null);

  const close = (restoreFocus = false) => {
    setMenu((prev) => {
      if (restoreFocus && prev?.returnFocus && document.contains(prev.returnFocus)) {
        requestAnimationFrame(() => prev.returnFocus?.focus());
      }
      return null;
    });
  };

  useEffect(() => {
    const onContextMenu = (event: MouseEvent) => {
      event.preventDefault();
      const target = event.target as HTMLElement | null;
      const items: ContextAction[] = [];

      // 1. 文本输入框提供标准编辑动作
      const editable = target?.closest<HTMLInputElement | HTMLTextAreaElement>(
        'input:not([type="range"]):not([type="checkbox"]), textarea',
      );
      if (editable) {
        const hasSelection = (editable.selectionStart ?? 0) !== (editable.selectionEnd ?? 0);
        items.push(
          {
            type: 'item',
            id: 'cut',
            label: '剪切',
            shortcut: 'Ctrl+X',
            icon: 'cut',
            disabled: !hasSelection || editable.readOnly,
            run: () => {
              editable.focus();
              document.execCommand('cut');
            },
          },
          {
            type: 'item',
            id: 'copy',
            label: '复制',
            shortcut: 'Ctrl+C',
            icon: 'copy',
            disabled: !hasSelection,
            run: () => {
              editable.focus();
              document.execCommand('copy');
            },
          },
          {
            type: 'item',
            id: 'paste',
            label: '粘贴',
            shortcut: 'Ctrl+V',
            icon: 'paste',
            disabled: editable.readOnly,
            run: () => {
              editable.focus();
              document.execCommand('paste');
            },
          },
          { type: 'separator' },
          {
            type: 'item',
            id: 'select-all',
            label: '全选',
            shortcut: 'Ctrl+A',
            icon: 'selectAll',
            run: () => {
              editable.focus();
              editable.select();
            },
          },
        );
      } else {
        const selectionText = window.getSelection()?.toString().trim() || '';
        if (selectionText) {
          items.push({
            type: 'item',
            id: 'copy-selection',
            label: '复制选中文本',
            shortcut: 'Ctrl+C',
            icon: 'copy',
            run: () => {
              void window.desktop?.copyText(selectionText).then(() => flash('已复制到剪贴板'));
            },
          });
        }

        const copyNode = target?.closest<HTMLElement>('[data-copy-text]');
        if (copyNode?.dataset.copyText) {
          const text = copyNode.dataset.copyText;
          const label = copyNode.dataset.copyLabel || '复制内容';
          items.push({
            type: 'item',
            id: 'copy-node',
            label,
            icon: 'copy',
            run: () => {
              void window.desktop?.copyText(text).then(() => flash(`已复制 ${text}`));
            },
          });
        }

        const taskNode = target?.closest<HTMLElement>('[data-task-id]');
        if (taskNode?.dataset.taskId) {
          const taskId = taskNode.dataset.taskId;
          const taskName = taskNode.dataset.taskName || '';
          const active = taskNode.dataset.taskActive === 'true';
          const hasOutput = taskNode.dataset.taskOutput === 'true';
          if (taskName) {
            items.push({
              type: 'item',
              id: 'copy-task-name',
              label: '复制文献名称',
              icon: 'copy',
              run: () => {
                void window.desktop?.copyText(taskName).then(() => flash('已复制文献名称'));
              },
            });
          }
          if (hasOutput) {
            items.push({
              type: 'item',
              id: 'open-task-output',
              label: '打开译文目录',
              icon: 'folder',
              run: () => onOpenOutput(taskId),
            });
          }
          if (active) {
            items.push({ type: 'separator' });
            items.push({
              type: 'item',
              id: 'cancel-task',
              label: '取消此翻译任务',
              icon: 'cancel',
              danger: true,
              run: () => onCancelTask(taskId),
            });
          }
        }

        if (!items.length) {
          items.push(
            {
              type: 'item',
              id: 'copy-address',
              label: '复制本地服务地址',
              icon: 'copy',
              run: onCopyAddress,
            },
            {
              type: 'item',
              id: 'open-output',
              label: '打开译文目录',
              icon: 'folder',
              run: () => onOpenOutput(),
            },
            { type: 'separator' },
            {
              type: 'item',
              id: 'refresh-view',
              label: '刷新状态',
              shortcut: 'Ctrl+R',
              icon: 'refresh',
              run: onRefresh,
            },
          );
        }
      }

      setMenu({
        x: event.clientX,
        y: event.clientY,
        items,
        returnFocus: document.activeElement as HTMLElement | null,
      });
    };

    window.addEventListener('contextmenu', onContextMenu);
    return () => window.removeEventListener('contextmenu', onContextMenu);
  }, [onCopyAddress, onOpenOutput, onCancelTask, onRefresh, flash]);

  useLayoutEffect(() => {
    if (!menu || !menuRef.current) return;
    const rect = menuRef.current.getBoundingClientRect();
    const margin = 8;
    const left =
      menu.x + rect.width + margin > window.innerWidth
        ? Math.max(margin, menu.x - rect.width)
        : menu.x;
    const top =
      menu.y + rect.height + margin > window.innerHeight
        ? Math.max(margin, menu.y - rect.height)
        : menu.y;
    setPos({ left, top });
    menuRef.current.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
  }, [menu]);

  useEffect(() => {
    if (!menu) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) close(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close(true);
        return;
      }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const buttons = Array.from(
        menuRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') || [],
      );
      if (!buttons.length) return;
      const idx = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const next =
        event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? buttons.length - 1
            : (idx + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
      buttons[next]?.focus();
    };
    const onBlur = () => close(false);
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('blur', onBlur);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('blur', onBlur);
    };
  }, [menu]);

  if (!menu) return null;

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      className="context-menu"
      data-glass-rim=""
      style={{ left: pos.left, top: pos.top }}
    >
      {menu.items.map((item, index) => {
        if (item.type === 'separator') {
          return <div key={'sep-' + index} className="context-menu-sep" role="separator" />;
        }
        const Icon = item.icon ? ICON_MAP[item.icon] : null;
        return (
          <button
            key={item.id}
            type="button"
            role="menuitem"
            className={'context-menu-item' + (item.danger ? ' danger' : '')}
            disabled={item.disabled}
            onClick={() => {
              close(false);
              item.run();
            }}
          >
            {Icon && <Icon aria-hidden="true" />}
            <span>{item.label}</span>
            {item.shortcut && <span className="context-shortcut">{item.shortcut}</span>}
          </button>
        );
      })}
    </div>,
    document.body,
  );
}
