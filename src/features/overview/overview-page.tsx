// OverviewPage 只维护页面布局，桌面操作由工作台 hook 提供。
import type { Workbench } from '../../app/use-workbench';
import { Activity, Play, RefreshCw, Square } from 'lucide-react';
import { Focus } from '../../components/focus-card';
import { TaskFeed } from '../tasks/task-feed';
import { ZoteroOverview } from '../environment/zotero-status';
type Props = Pick<
  Workbench,
  | 'engine'
  | 'busy'
  | 'running'
  | 'environment'
  | 'contact'
  | 'setPage'
  | 'flash'
  | 'activity'
  | 'activityError'
  | 'activeTasks'
  | 'completed'
  | 'failed'
  | 'cancel'
  | 'openOutput'
  | 'engineAction'
>;
export function OverviewPage({
  engine,
  busy,
  running,
  environment,
  contact,
  setPage,
  flash,
  activity,
  activityError,
  activeTasks,
  completed,
  failed,
  cancel,
  openOutput,
  engineAction,
}: Props) {
  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">WORKSPACE / OVERVIEW</div>
          <h1>概览</h1>
          <p>关注翻译服务与 Zotero 的连接状态</p>
        </div>
        <div className="demo-badge">
          <span />
          本机实时状态
        </div>
      </div>
      <div className="section-head">
        <h2>连接状态</h2>
        <span>本地工作环境</span>
      </div>
      <div className="core-grid">
        <Focus>
          <div className="card-top">
            <div className="icon-box">
              <Activity />
            </div>
            <span className={'status ' + (running ? 'good' : 'muted')}>
              <i />{' '}
              {engine.status === 'running'
                ? '引擎运行中'
                : engine.status === 'starting'
                  ? '启动中'
                  : engine.status === 'stopping'
                    ? '停止中'
                    : engine.status === 'error'
                      ? '启动异常'
                      : '已停止'}
            </span>
          </div>
          <h3>内置翻译引擎</h3>
          <p role="status" aria-live="polite">
            {engine.message} · pdf2zh_next 2.10.2
          </p>
          <div className="endpoint">
            <span>服务地址</span>
            <b>127.0.0.1:{engine.port}</b>
          </div>
          <div className="actions">
            <button
              className="button primary"
              disabled={busy || engine.status === 'starting' || engine.status === 'stopping'}
              onClick={() =>
                engineAction(() =>
                  running ? window.desktop?.stopEngine() : window.desktop?.startEngine(),
                )
              }
            >
              {running ? <Square /> : <Play />}
              {running ? '停止服务' : '启动服务'}
            </button>
            <button
              className="button"
              disabled={busy || engine.status === 'starting' || engine.status === 'stopping'}
              onClick={() => engineAction(() => window.desktop?.restartEngine())}
            >
              <RefreshCw />
              重启
            </button>
          </div>
        </Focus>
        <Focus>
          <ZoteroOverview
            state={environment.summary?.zotero}
            contact={contact}
            open={() => setPage('check')}
            showPlugin={() =>
              void window.desktop?.showPlugin().catch((error) => flash(String(error)))
            }
          />
        </Focus>
      </div>
      <div className="activity-stats">
        <span>
          <b>{activeTasks.length}</b> 进行中
        </span>
        <span>
          <b>{completed}</b> 已完成
        </span>
        <span>
          <b>{failed}</b> 未完成
        </span>
        <span className="stream-status">
          {activity.connection === 'connected'
            ? '实时流已连接'
            : activity.connection === 'reconnecting'
              ? '正在恢复实时流'
              : running
                ? '正在连接实时流'
                : '服务已停止'}
        </span>
      </div>
      <div className="section-head stage-heading">
        <h2>实时翻译进度舞台</h2>
        <button className="text-button" onClick={() => setPage('tasks')}>
          全部任务与历史
        </button>
      </div>
      {activityError && (
        <div className="inline-status" role="status">
          {activityError}
        </div>
      )}
      {activity.tasks.length ? (
        <TaskFeed
          tasks={activeTasks.length ? activeTasks : activity.tasks}
          cancel={cancel}
          openOutput={openOutput}
          compact
        />
      ) : (
        <div className="panel empty">
          当前没有任务。在 Zotero 中右键 PDF → PDF2zh 提交翻译，进度和错误会显示在这里。
        </div>
      )}
    </>
  );
}
