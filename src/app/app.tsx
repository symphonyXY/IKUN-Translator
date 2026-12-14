// 主工作台骨架：挂载全局追光磁吸、液态玻璃右键菜单、快捷键与滚动边缘柔化过渡。
import { useEffect, useRef, useState } from 'react';
import { useWorkbench } from './use-workbench';
import { TitleBar } from './title-bar';
import { Sidebar } from './sidebar';
import { nav } from './navigation';
import { OverviewPage } from '../features/overview/overview-page';
import { TasksPage } from '../features/tasks/tasks-page';
import { SettingsPage } from '../features/settings/settings-page';
import { DiagnosticsPage } from '../features/environment/diagnostics-page';
import { ContextMenuLayer } from '../components/context-menu';
import { initGlassCursor } from '../utils/glass-cursor';

export function App() {
  const state = useWorkbench();
  const { page, setPage, toasts, focused, copyAddress, openOutput, cancel, refreshView, flash } =
    state;
  const mainRef = useRef<HTMLElement>(null);
  const [scrolled, setScrolled] = useState(false);

  // 全局唯一 pointermove + rAF 引擎，驱动 1px 镜面亮边、微磁吸、克制微倾与微涟漪
  useEffect(() => initGlassCursor({ maxPullPx: 2.4, maxTiltDeg: 1.5, proximityPx: 240 }), []);

  // 全局顺手快捷键：Ctrl+1~4 切页、Ctrl+R 刷新状态
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.ctrlKey || event.altKey || event.metaKey) return;
      if (['1', '2', '3', '4'].includes(event.key)) {
        const target = nav[Number(event.key) - 1];
        if (target) {
          event.preventDefault();
          setPage(target.id);
        }
      } else if (event.key.toLowerCase() === 'r') {
        event.preventDefault();
        refreshView();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setPage, refreshView]);

  // 切页后归零滚动位置
  useEffect(() => {
    if (mainRef.current) {
      mainRef.current.scrollTop = 0;
      setScrolled(false);
    }
  }, [page]);

  return (
    <div className={'app ' + (!focused ? 'inactive' : '')}>
      <TitleBar />
      <div className="shell">
        <Sidebar {...state} />
        <main
          ref={mainRef}
          className={'workspace ' + (scrolled ? 'is-scrolled' : '')}
          onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 8)}
        >
          <div className="scroll-edge-top" aria-hidden="true" />
          <div key={page} className="main-inner">
            {page === 'overview' && <OverviewPage {...state} />}
            {page === 'tasks' && <TasksPage {...state} />}
            {page === 'check' && (
              <DiagnosticsPage
                environment={state.environment}
                engine={state.engine}
                flash={state.flash}
                openSettings={() => setPage('settings')}
              />
            )}
            {page === 'settings' && <SettingsPage {...state} />}
          </div>
        </main>
      </div>
      <ContextMenuLayer
        onCopyAddress={copyAddress}
        onOpenOutput={openOutput}
        onCancelTask={(id) => void cancel(id)}
        onRefresh={refreshView}
        flash={flash}
      />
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
