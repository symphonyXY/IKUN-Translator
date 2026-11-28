// 工作台仅负责页面选择和共同窗口骨架。
import { useWorkbench } from './use-workbench';
import { TitleBar } from './title-bar';
import { Sidebar } from './sidebar';
import { OverviewPage } from '../features/overview/overview-page';
import { TasksPage } from '../features/tasks/tasks-page';
import { SettingsPage } from '../features/settings/settings-page';
import { DiagnosticsPage } from '../features/environment/diagnostics-page';
export function App() {
  const state = useWorkbench();
  const { page, notice, focused } = state;
  return (
    <div className={'app ' + (!focused ? 'inactive' : '')}>
      <TitleBar />
      <div className="shell">
        <Sidebar {...state} />
        <main>
          <div key={page} className="main-inner">
            {page === 'overview' && <OverviewPage {...state} />}
            {page === 'tasks' && <TasksPage {...state} />}
            {page === 'check' && (
              <DiagnosticsPage
                environment={state.environment}
                engine={state.engine}
                flash={state.flash}
              />
            )}
            {page === 'settings' && <SettingsPage {...state} />}
          </div>
        </main>
      </div>
      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
    </div>
  );
}
