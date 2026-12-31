// 预览、自定义数据与译文目录、缓存清理与目录快捷入口。
import type { Workbench } from '../../app/use-workbench';
import { CircleHelp, FolderCog, FolderOpen, RotateCcw, Terminal } from 'lucide-react';

type Props = Pick<
  Workbench,
  | 'previewing'
  | 'preferences'
  | 'activeTasks'
  | 'preview'
  | 'busy'
  | 'clearCache'
  | 'openOutput'
  | 'storage'
  | 'chooseDataDir'
  | 'resetDataDir'
  | 'flash'
>;

export function StorageSettings({
  previewing,
  preferences,
  activeTasks,
  preview,
  busy,
  clearCache,
  openOutput,
  storage,
  chooseDataDir,
  resetDataDir,
  flash,
}: Props) {
  const pathBadge = storage?.isCustom
    ? '自定义目录'
    : storage?.isPreferredDrive
      ? '默认 D 盘'
      : '默认目录';

  return (
    <section className="panel settings-group" aria-label="预览与存储">
      <h2>预览与存储</h2>
      <div className="setting-row storage-dir-row">
        <div className="storage-dir-info">
          <div className="storage-dir-head">
            <strong>数据与译文目录</strong>
            {storage && <span className="storage-badge">{pathBadge}</span>}
          </div>
          <p>
            统一存放译文 PDF、OmniPaper 工程、翻译缓存、日志及本地模型；有可写 D 盘时默认存于 D 盘
          </p>
          {storage?.dataDir && (
            <code className="storage-path" title={storage.dataDir}>
              {storage.dataDir}
            </code>
          )}
        </div>
        <div className="actions">
          <button
            type="button"
            className="button"
            disabled={busy || activeTasks.length > 0 || !window.desktop}
            onClick={chooseDataDir}
          >
            <FolderCog />
            更改目录
          </button>
          <button
            type="button"
            className="button"
            disabled={!window.desktop}
            onClick={() =>
              void window.desktop
                ?.openEnvironmentFolder('data')
                .catch((error) => flash(String(error)))
            }
          >
            <FolderOpen />
            打开目录
          </button>
          {storage?.isCustom && (
            <button
              type="button"
              className="button"
              disabled={busy || activeTasks.length > 0 || !window.desktop}
              onClick={resetDataDir}
            >
              <RotateCcw />
              恢复默认
            </button>
          )}
        </div>
      </div>
      <div className="setting-row">
        <div>
          <strong>迷你胶囊与系统通知</strong>
          <p>5 秒模拟进度，随后展示完成态；不会写入历史记录</p>
        </div>
        <button
          type="button"
          className="button"
          disabled={previewing || !preferences.miniPill || activeTasks.length > 0}
          onClick={preview}
        >
          {previewing ? '正在预览…' : '预览迷你胶囊与通知'}
        </button>
      </div>
      <div className="setting-row">
        <div>
          <strong>临时翻译缓存</strong>
          <p>清理临时文件并重启引擎，保留译文、历史、离线模型、OmniPaper 缓存和本地 TeX 排版环境</p>
        </div>
        <button
          type="button"
          className="button"
          disabled={busy || activeTasks.length > 0}
          onClick={clearCache}
        >
          清理临时缓存
        </button>
      </div>
      <div className="setting-row">
        <div>
          <strong>译文文件夹</strong>
          <p>在 Windows 资源管理器中查看当前数据目录下的输出文件</p>
        </div>
        <button type="button" className="button" onClick={() => openOutput()}>
          <FolderOpen />
          打开译文目录
        </button>
      </div>
      <div className="setting-row">
        <div>
          <strong>后端日志</strong>
          <p>打开日志所在目录用于排查连接与翻译问题</p>
        </div>
        <button type="button" className="button" onClick={() => window.desktop?.openLogs()}>
          <Terminal />
          打开日志目录
        </button>
      </div>
      <div className="setting-row">
        <div>
          <strong>关于 IKUN Translator</strong>
          <p>基于 zotero-pdf2zh 生态构建 · AGPL-3.0 开源许可 · 内置独立 Python 3.12 离线环境</p>
        </div>
        <CircleHelp aria-hidden="true" />
      </div>
    </section>
  );
}
