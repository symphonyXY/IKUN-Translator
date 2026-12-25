// 主工作台骨架：核心首屏与任务页零闪烁直出，设置/体检与右键菜单按需拆包并在挂载后即刻预热。
import {
  Suspense,
  lazy,
  startTransition,
  useCallback,
  useEffect,
  useRef,
  useState,
  type SetStateAction,
} from 'react';
import { useWorkbench } from './use-workbench';
import { TitleBar } from './title-bar';
import { Sidebar } from './sidebar';
import { nav } from './navigation';
import type { Page } from './types';
import { OverviewPage } from '../features/overview/overview-page';
import { TasksPage } from '../features/tasks/tasks-page';
import { initGlassCursor } from '../utils/glass-cursor';

const loadSettingsPage = () =>
  import('../features/settings/settings-page').then((m) => ({ default: m.SettingsPage }));
const loadDiagnosticsPage = () =>
  import('../features/environment/diagnostics-page').then((m) => ({ default: m.DiagnosticsPage }));
const loadContextMenuLayer = () =>
  import('../components/context-menu').then((m) => ({ default: m.ContextMenuLayer }));

const SettingsPage = lazy(loadSettingsPage);
const DiagnosticsPage = lazy(loadDiagnosticsPage);
const ContextMenuLayer = lazy(loadContextMenuLayer);

export function App() {
  const state = useWorkbench();
  const { page, setPage, toasts, focused, copyAddress, openOutput, cancel, refreshView, flash } =
    state;
  const mainRef = useRef<HTMLElement>(null);
  const [scrolled, setScrolled] = useState(false);

  const navigate = useCallback(
    (next: SetStateAction<Page>) => {
      startTransition(() => setPage(next));
    },
    [setPage],
  );

  // 全局唯一 pointermove + rAF 引擎，驱动 1px 镜面亮边、微磁吸、克制微倾与微涟漪
  useEffect(() => initGlassCursor({ maxPullPx: 2.4, maxTiltDeg: 1.5, proximityPx: 240 }), []);

  // 首帧挂载后立即预热其余子页代码块，避免受隐藏窗口定时器节流影响并确保切页零闪烁。
  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      void loadDiagnosticsPage();
      void loadSettingsPage();
      void loadContextMenuLayer();
    });
    return () => window.cancelAnimationFrame(id);
  }, []);

  // 全局顺手快捷键：Ctrl+1~4 切页、Ctrl+R 刷新状态
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.ctrlKey || event.altKey || event.metaKey) return;
      if (['1', '2', '3', '4'].includes(event.key)) {
        const target = nav[Number(event.key) - 1];
        if (target) {
          event.preventDefault();
          navigate(target.id);
        }
      } else if (event.key.toLowerCase() === 'r') {
        event.preventDefault();
        refreshView();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigate, refreshView]);

  // 切页后归零滚动位置
  useEffect(() => {
    if (mainRef.current) {
      mainRef.current.scrollTop = 0;
      setScrolled(false);
    }
  }, [page]);

  const navState = { ...state, setPage: navigate };

  return (
    <div className={'app ' + (!focused ? 'inactive' : '')}>
      <TitleBar />
      <div className="shell">
        <Sidebar {...navState} />
        <main
          ref={mainRef}
          className={'workspace ' + (scrolled ? 'is-scrolled' : '')}
          onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 8)}
        >
          <div className="scroll-edge-top" aria-hidden="true" />
          <div key={page} className="main-inner">
            {page === 'overview' && <OverviewPage {...navState} />}
            {page === 'tasks' && <TasksPage {...navState} />}
            {(page === 'check' || page === 'settings') && (
              <Suspense fallback={null}>
                {page === 'check' && (
                  <DiagnosticsPage
                    environment={state.environment}
                    engine={state.engine}
                    flash={state.flash}
                    openSettings={() => navigate('settings')}
                  />
                )}
                {page === 'settings' && <SettingsPage {...navState} />}
              </Suspense>
            )}
          </div>
        </main>
      </div>
      <Suspense fallback={null}>
        <ContextMenuLayer
          onCopyAddress={copyAddress}
          onOpenOutput={openOutput}
          onCancelTask={(id) => void cancel(id)}
          onRefresh={refreshView}
          flash={flash}
        />
      </Suspense>
      {toasts.length > 0 && (
        <div className="toast-stack" aria-live="polite">
          {toasts.map((item) => (
            <div key={item.id} className="toast" role="status">
              {item.text}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
