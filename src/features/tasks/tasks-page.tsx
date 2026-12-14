// 任务与历史页：支持状态筛选、关键词检索、右键快捷操作与安全缓存清理。
import { useState } from 'react';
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

type HistoryFilter = 'all' | 'success' | 'failed';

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
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const filteredHistory = historyTasks.filter((item) => {
    if (filter === 'success') return item.status === 'success';
    if (filter === 'failed') return ['failed', 'interrupted', 'cancelled'].includes(item.status);
    return true;
  });

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">WORKSPACE / ACTIVITY</div>
          <h1>任务与历史</h1>
          <p>实时进度追踪与历史记录 · 保留最近 200 条</p>
        </div>
        <button type="button" className="button" onClick={() => window.desktop?.openLogs()}>
          <Terminal />
          打开日志目录
        </button>
      </div>

      {activityError && (
        <div className="inline-status" role="alert">
          {activityError}
        </div>
      )}

      <div className="section-head">
        <h2>
          进行中 <small>{activeTasks.length} 个</small>
        </h2>
      </div>
      {activeTasks.length ? (
        <TaskFeed tasks={activeTasks} cancel={cancel} />
      ) : (
        <div className="panel empty">当前没有进行中的翻译任务</div>
      )}

      <div className="section-head">
        <h2>
          历史记录 <small>{filteredHistory.length} 条</small>
        </h2>
        <div className="actions">
          <button type="button" className="button" onClick={() => openOutput()}>
            <FolderOpen />
            译文目录
          </button>
          <button
            type="button"
            className="button"
            disabled={busy || activeTasks.length > 0}
            onClick={clearCache}
          >
            清理临时缓存
          </button>
        </div>
      </div>

      <div className="search">
        <Search />
        <input
          aria-label="搜索历史记录"
          placeholder="搜索文献标题、翻译服务或状态"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <div className="filter-pills" role="tablist" aria-label="按状态筛选历史记录">
        {(
          [
            ['all', '全部'],
            ['success', '已完成'],
            ['failed', '异常 / 已取消'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={filter === id}
            className={'filter-pill' + (filter === id ? ' active' : '')}
            onClick={() => setFilter(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {filteredHistory.length ? (
        <TaskFeed
          tasks={filteredHistory}
          cancel={cancel}
          openOutput={openOutput}
          selected={record}
        />
      ) : (
        <div className="panel empty">
          {query || filter !== 'all' ? '没有匹配记录，请更换筛选条件' : '完成的翻译会保存在这里'}
        </div>
      )}
    </>
  );
}
