// 概览页：单视图唯一主按钮、引擎与 Zotero 双焦点液态卡、实时进度舞台与可行动空状态。
import type { Workbench } from '../../app/use-workbench';
import { Activity, FileCode2, Play, RefreshCw, Square, ShieldCheck } from 'lucide-react';
import { GlassCard } from '../../components/glass-card';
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
  const engineStatusClass =
    engine.status === 'running'
      ? 'good'
      : engine.status === 'starting'
        ? 'checking'
        : engine.status === 'error'
          ? 'bad'
          : '';
  const engineLabel =
    engine.status === 'running'
      ? '引擎运行中'
      : engine.status === 'starting'
        ? engine.phase === 'preparing-assets'
          ? '初始化模型'
          : '启动中'
        : engine.status === 'stopping'
          ? '停止中'
          : engine.status === 'error'
            ? '启动异常'
            : '已停止';

  const endpointUrl = `http://127.0.0.1:${engine.port}`;

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">WORKSPACE / OVERVIEW</div>
          <h1>概览</h1>
          <p>实时掌握本地翻译服务与 Zotero 插件状态</p>
        </div>
        <span className={'status ' + engineStatusClass}>
          <i />
          {engineLabel}
        </span>
      </div>

      <div className="section-head">
        <h2>核心服务</h2>
        <span>离线本地运行环境</span>
      </div>

      <div className="core-grid">
        <GlassCard>
          <div className="card-top">
            <div className="icon-box">
              <Activity />
            </div>
            <span className={'status ' + engineStatusClass}>
              <i />
              {engineLabel}
            </span>
          </div>
          <h3>内置翻译引擎</h3>
          <p role="status" aria-live="polite" title={engine.message}>
            {engine.message}
            {engine.engineVersion ? ` · pdf2zh_next ${engine.engineVersion}` : ' · pdf2zh_next'}
            {engine.omniPaper ? ' · OmniPaper' : ''}
          </p>
          <div
            className="endpoint"
            data-copy-text={endpointUrl}
            data-copy-label="复制服务地址"
            title="右键可复制服务地址"
          >
            <span>本地服务地址</span>
            <b>127.0.0.1:{engine.port}</b>
          </div>
          <div className="actions">
            <button
              type="button"
              data-magnetic=""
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
              type="button"
              className="button"
              disabled={busy || engine.status === 'starting' || engine.status === 'stopping'}
              onClick={() => engineAction(() => window.desktop?.restartEngine())}
            >
              <RefreshCw className={engine.status === 'starting' ? 'spin' : ''} />
              重启
            </button>
            <button type="button" className="button" onClick={() => setPage('paper')}>
              <FileCode2 />
              论文工作台
            </button>
          </div>
        </GlassCard>

        <GlassCard>
          <ZoteroOverview
            state={environment.summary?.zotero}
            contact={contact}
            open={() => setPage('check')}
            showPlugin={() =>
              void window.desktop?.showPlugin().catch((error) => flash(String(error)))
            }
          />
        </GlassCard>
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
                : '服务未运行'}
        </span>
      </div>

      <div className="section-head">
        <h2>实时翻译进度</h2>
        <button type="button" className="text-button" onClick={() => setPage('tasks')}>
          查看全部翻译任务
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
          <span>在 Zotero 中右键 PDF → PDF2zh 提交翻译，进度、状态和译文直达将在此实时显示。</span>
          <button type="button" className="button" onClick={() => setPage('check')}>
            <ShieldCheck />
            检查环境配置与插件
          </button>
        </div>
      )}
    </>
  );
}
