// StorageSettings 只维护页面布局，桌面操作由工作台 hook 提供。
import type { Workbench } from '../../app/use-workbench';
import { CircleHelp, FolderOpen, Terminal } from 'lucide-react';
type Props = Pick<
  Workbench,
  'previewing' | 'preferences' | 'activeTasks' | 'preview' | 'busy' | 'clearCache' | 'openOutput'
>;
export function StorageSettings({
  previewing,
  preferences,
  activeTasks,
  preview,
  busy,
  clearCache,
  openOutput,
}: Props) {
  return (
    <>
      <div className="settings-group">
        <h2>预览与存储</h2>
        <div className="setting-row">
          <div>
            <strong>迷你胶囊与系统通知</strong>
            <p>5 秒模拟进度，随后展示完成态；不会写入历史记录</p>
          </div>
          <button
            className="button"
            disabled={previewing || !preferences.miniPill || activeTasks.length > 0}
            onClick={preview}
          >
            {previewing ? '正在预览…' : '预览迷你胶囊与通知（5秒模拟）'}
          </button>
        </div>
        <div className="setting-row">
          <div>
            <strong>临时翻译缓存</strong>
            <p>清理临时文件并重启引擎，保留译文、历史、模型和段落缓存</p>
          </div>
          <button className="button" disabled={busy || activeTasks.length > 0} onClick={clearCache}>
            清理临时缓存
          </button>
        </div>
        <div className="setting-row">
          <div>
            <strong>译文文件夹</strong>
            <p>在 Windows 资源管理器中查看输出</p>
          </div>
          <button className="button" onClick={() => openOutput()}>
            <FolderOpen />
            打开译文目录
          </button>
        </div>
        <div className="setting-row">
          <div>
            <strong>后端日志</strong>
            <p>用于排查连接与翻译问题</p>
          </div>
          <button className="button" onClick={() => window.desktop?.openLogs()}>
            <Terminal />
            打开日志目录
          </button>
        </div>
        <div className="setting-row">
          <div>
            <strong>关于 IKUN Translator</strong>
            <p>基于 zotero-pdf2zh 生态构建 · 感谢上游项目及贡献者</p>
            <p>上游项目：AGPL-3.0 · 阶段 4 · 内置 Python 3.12</p>
          </div>
          <CircleHelp />
        </div>
      </div>
    </>
  );
}
