import { BookOpen, Square, FolderOpen, CheckCircle2, AlertCircle } from 'lucide-react';
import { stageLabel } from './task-display';

export function TaskFeed({
  tasks,
  cancel,
  openOutput,
  compact = false,
  selected,
}: {
  tasks: TranslationTask[];
  cancel: (id: string) => void;
  openOutput?: (id: string) => void;
  compact?: boolean;
  selected?: string | null;
}) {
  return (
    <div className="live-tasks">
      {tasks.slice(0, compact ? 3 : 200).map((task) => {
        const active = !task.finished;
        const percent = Math.max(0, Math.min(100, Number(task.progress) || 0));
        const status = active
          ? '处理中'
          : { success: '完成', failed: '失败', cancelled: '已取消', interrupted: '已中断' }[
              task.status
            ] || task.status;
        return (
          <div
            className={`panel live-task ${selected === task.taskId ? 'selected-record' : ''} ${active ? 'active-task' : ''}`}
            id={'task-' + task.taskId}
            tabIndex={-1}
            key={task.taskId}
          >
            <div className="task-line">
              <div className="doc-icon">
                {task.status === 'success' ? (
                  <CheckCircle2 />
                ) : ['failed', 'interrupted'].includes(task.status) ? (
                  <AlertCircle />
                ) : (
                  <BookOpen />
                )}
              </div>
              <div className="grow">
                <strong>{task.fileName}</strong>
                <p>
                  {task.service || '翻译服务'} · {status}
                  {task.endTime ? ` · ${new Date(task.endTime).toLocaleString()}` : ''}
                </p>
              </div>
              {active ? (
                <>
                  <b className="progress-number tabular-nums">
                    {Math.round(percent)}
                    <small>%</small>
                  </b>
                  <button className="button" onClick={() => cancel(task.taskId)}>
                    <Square />
                    取消
                  </button>
                </>
              ) : (
                task.hasOutput && (
                  <button className="button" onClick={() => openOutput?.(task.taskId)}>
                    <FolderOpen />
                    译文目录
                  </button>
                )
              )}
            </div>
            {active && (
              <div
                className="progress-track"
                role="progressbar"
                aria-label="翻译进度"
                aria-valuenow={Math.round(percent)}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div className="progress-fill" style={{ transform: `scaleX(${percent / 100})` }} />
              </div>
            )}
            <p className="task-phase" aria-live="polite">
              {stageLabel(task)}
            </p>
            <p className="task-message">{task.message || '等待引擎报告进度'}</p>
            {active && (
              <p className="task-hint">
                大文件解析和翻译服务响应可能需要数分钟；重启服务会中断当前任务。
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
