// TasksPage 只维护页面布局，桌面操作由工作台 hook 提供。
import type { Workbench } from '../../app/use-workbench';
import { FolderOpen, Search, Terminal } from 'lucide-react';
import { TaskFeed } from './task-feed';
type Props = Pick<
  Workbench,
  | 'activityError'
  | 'activeTasks'
  | 'historyTasks'
  | 'busy'
  | 'clearCache'
  | 'query'
  | 'setQuery'
  | 'cancel'
  | 'openOutput'
  | 'record'
>;
export function TasksPage({
  activityError,
  activeTasks,
  historyTasks,
  busy,
  clearCache,
  query,
  setQuery,
  cancel,
  openOutput,
  record,
}: Props) {
  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">WORKSPACE / ACTIVITY</div>
          <h1>任务与历史</h1>
          <p>真实任务记录 · 保留最近 200 条</p>
        </div>
        <button className="button" onClick={() => window.desktop?.openLogs()}>
          <Terminal />
          后端日志
        </button>
      </div>
      {activityError && (
        <div className="panel empty" role="alert">
          {activityError}
        </div>
      )}
      <div className="section-head">
        <h2>进行中</h2>
        <span>{activeTasks.length} 个任务</span>
      </div>
      {activeTasks.length ? (
        <TaskFeed tasks={activeTasks} cancel={cancel} />
      ) : (
        <div className="panel empty">当前没有进行中的任务</div>
      )}
      <div className="section-head history-heading">
        <h2>
          历史记录 <small>{historyTasks.length} 条</small>
        </h2>
        <div className="actions">
          <button className="button" onClick={() => openOutput()}>
            <FolderOpen />
            译文目录
          </button>
          <button className="button" disabled={busy || activeTasks.length > 0} onClick={clearCache}>
            清理临时缓存
          </button>
        </div>
      </div>
      <div className="search">
        <Search />
        <input
          aria-label="搜索历史记录"
          placeholder="搜索文献标题或翻译服务"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      {historyTasks.length ? (
        <TaskFeed tasks={historyTasks} cancel={cancel} openOutput={openOutput} selected={record} />
      ) : (
        <div className="panel empty">
          {query ? '没有匹配记录，请更换关键词' : '完成的翻译会保存在这里'}
        </div>
      )}
    </>
  );
}
