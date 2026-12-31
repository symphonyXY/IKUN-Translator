// 程序更新与上游仓库检测卡片：主区提供手动程序检测、应用内 SHA-256 校验下载与一键安装；上游提交比对收为可展开高级区。
import { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  FolderOpen,
  GitBranch,
  RefreshCw,
  Rocket,
  Square,
} from 'lucide-react';
import type { Workbench } from '../../app/use-workbench';

type Props = Pick<Workbench, 'environment' | 'openExternal' | 'flash'>;

function verdictStyle(verdict: UpstreamVerdict): { cls: string; badge: string } {
  switch (verdict) {
    case 'up-to-date':
      return { cls: 'good', badge: '已是最新' };
    case 'no-action-needed':
      return { cls: 'good', badge: '无需更新' };
    case 'plugin-unreleased':
      return { cls: '', badge: '上游开发中' };
    case 'update-recommended':
      return { cls: 'warn', badge: '建议更新' };
    case 'update-required':
      return { cls: 'bad', badge: '需要更新' };
  }
}

function updateBadge(status: AppUpdateStatus): { cls: string; text: string } | null {
  switch (status) {
    case 'checking':
      return { cls: 'checking', text: '检测中' };
    case 'up-to-date':
      return { cls: 'good', text: '已是最新' };
    case 'available':
      return { cls: 'warn', text: '发现新版' };
    case 'downloading':
      return { cls: 'checking', text: '下载中' };
    case 'verifying':
      return { cls: 'checking', text: '校验中' };
    case 'ready':
      return { cls: 'good', text: '已就绪' };
    case 'installing':
      return { cls: 'checking', text: '准备安装' };
    case 'error':
      return { cls: 'bad', text: '异常' };
    default:
      return null;
  }
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function UpstreamSettings({ environment, openExternal, flash }: Props) {
  const {
    upstream,
    upstreamChecking,
    upstreamError,
    checkUpstream,
    summary,
    appUpdate,
    appUpdateError,
    checkAppUpdate,
    downloadAppUpdate,
    cancelAppUpdate,
    installAppUpdate,
    openAppUpdateFile,
  } = environment;
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [commitsExpanded, setCommitsExpanded] = useState(false);

  const status = appUpdate?.status || 'idle';
  const isChecking = status === 'checking';
  const isDownloading = status === 'downloading';
  const isVerifying = status === 'verifying';
  const isInstalling = status === 'installing';
  const isReady = status === 'ready';
  const hasAvailableUpdate = Boolean(appUpdate?.available && appUpdate?.latestVersion);
  const statusPill = updateBadge(status);

  const upstreamBadge = upstream ? verdictStyle(upstream.verdict) : null;
  const bundledPlugin = upstream?.local.pluginVersion || summary?.zotero.bundled.version || '—';

  const onInstallClick = async () => {
    const result = await installAppUpdate();
    if (result?.message) flash(result.message);
  };

  return (
    <section className="panel settings-group upstream-card" aria-label="程序更新">
      <h2>程序更新</h2>
      <div className="setting-row">
        <div>
          <strong>检查并更新 IKUN Translator</strong>
          <p>仅在手动点击时连接 GitHub；下载后自动校验 SHA-256，校验通过后自动停服并拉起覆盖升级</p>
        </div>
        <div className="actions">
          <button
            type="button"
            className={hasAvailableUpdate || isReady ? 'button' : 'button primary'}
            data-magnetic=""
            disabled={isChecking || isDownloading || isVerifying || isInstalling || !window.desktop}
            onClick={() => void checkAppUpdate(true)}
          >
            <RefreshCw className={isChecking ? 'spin' : ''} />
            {isChecking ? '正在检测…' : appUpdate?.checkedAt ? '重新检测' : '检测程序更新'}
          </button>

          {hasAvailableUpdate && !isDownloading && !isVerifying && !isReady && !isInstalling && (
            <button
              type="button"
              data-magnetic=""
              className="button primary"
              disabled={!window.desktop}
              onClick={() => void downloadAppUpdate()}
            >
              <Download />
              立即更新 v{appUpdate?.latestVersion}
            </button>
          )}

          {isDownloading && (
            <button type="button" className="button danger" onClick={() => void cancelAppUpdate()}>
              <Square />
              取消下载
            </button>
          )}

          {isReady && (
            <button
              type="button"
              data-magnetic=""
              className="button primary"
              disabled={isInstalling}
              onClick={() => void onInstallClick()}
            >
              <Rocket />
              重启并安装更新
            </button>
          )}
        </div>
      </div>

      <div className="upstream-meta">
        <span>当前程序：v{__APP_VERSION__}</span>
        <span>内置插件：{bundledPlugin}</span>
        {appUpdate?.checkedAt && (
          <span>最近检测：{new Date(appUpdate.checkedAt).toLocaleTimeString()}</span>
        )}
      </div>

      {appUpdateError && (
        <div className="inline-status" role="status">
          {appUpdateError}
        </div>
      )}

      {appUpdate && status !== 'idle' && (
        <div className="upstream-verdict" role="status" aria-live="polite">
          <div className="upstream-verdict-head">
            <strong>
              {hasAvailableUpdate
                ? `可更新至 v${appUpdate.latestVersion}`
                : status === 'up-to-date'
                  ? '当前已是最新版本'
                  : status === 'checking'
                    ? '正在检查程序更新…'
                    : status === 'error'
                      ? '更新检测或下载未完成'
                      : '程序更新状态'}
            </strong>
            {statusPill && (
              <span className={'status ' + statusPill.cls}>
                <i />
                {statusPill.text}
              </span>
            )}
          </div>
          {appUpdate.message && <p>{appUpdate.message}</p>}

          {(isDownloading || isVerifying || isReady) && (
            <div className="update-progress-wrap">
              <div className="update-progress-track" aria-hidden="true">
                <div
                  className="update-progress-fill"
                  style={{
                    transform: `scaleX(${Math.max(0.04, Math.min(1, (appUpdate.percent || 0) / 100))})`,
                  }}
                />
              </div>
              <div className="upstream-meta">
                <span>
                  {appUpdate.totalBytes > 0
                    ? `${formatBytes(appUpdate.downloadedBytes)} / ${formatBytes(appUpdate.totalBytes)}（${appUpdate.percent}%）`
                    : `${formatBytes(appUpdate.downloadedBytes)}`}
                </span>
                {appUpdate.verifiedSha256 && (
                  <span>SHA-256：{appUpdate.verifiedSha256.slice(0, 12)}…（已校验）</span>
                )}
              </div>
            </div>
          )}

          <div className="actions">
            {isReady && (
              <button type="button" className="button" onClick={() => void openAppUpdateFile()}>
                <FolderOpen />
                打开安装包位置
              </button>
            )}
            <button
              type="button"
              className="button"
              onClick={() => openExternal(appUpdate.releaseUrl)}
            >
              <ExternalLink />
              前往 Release 页面
            </button>
          </div>
        </div>
      )}

      <div className="upstream-advanced">
        <button
          type="button"
          className="text-button"
          aria-expanded={advancedOpen}
          onClick={() => setAdvancedOpen((v) => !v)}
        >
          <GitBranch />
          <span>上游仓库变更检测（高级）</span>
          {advancedOpen ? <ChevronUp /> : <ChevronDown />}
        </button>

        {advancedOpen && (
          <div className="upstream-advanced-body">
            <div className="setting-row">
              <div>
                <strong>上游 zotero-pdf2zh 仓库比对</strong>
                <p>手动比对上游提交文件，区分文档修改与翻译核心更新（不自动联网）</p>
              </div>
              <button
                type="button"
                className="button"
                disabled={upstreamChecking || !window.desktop}
                onClick={() => void checkUpstream(Boolean(upstream))}
              >
                <RefreshCw className={upstreamChecking ? 'spin' : ''} />
                {upstreamChecking ? '正在检测上游…' : upstream ? '重新检测上游' : '检测上游更新'}
              </button>
            </div>

            {upstream?.local.upstreamCommit && (
              <div className="upstream-meta">
                <span>锁定上游提交：{upstream.local.upstreamCommit.slice(0, 7)}</span>
                {upstream.checkedAt && (
                  <span>
                    最近检测：{new Date(upstream.checkedAt).toLocaleTimeString()}
                    {upstream.fromCache ? '（短时缓存）' : ''}
                  </span>
                )}
              </div>
            )}

            {upstreamError && (
              <div className="inline-status" role="status">
                {upstreamError}
              </div>
            )}

            {upstream && upstreamBadge && (
              <div className="upstream-verdict" role="status" aria-live="polite">
                <div className="upstream-verdict-head">
                  <strong>{upstream.headline}</strong>
                  <span className={'status ' + upstreamBadge.cls}>
                    <i />
                    {upstreamBadge.badge}
                  </span>
                </div>
                <p>{upstream.summary}</p>
                {upstream.appGuidance && (
                  <div className="upstream-guidance">{upstream.appGuidance}</div>
                )}

                <div className="actions">
                  <button
                    type="button"
                    className="button"
                    onClick={() => openExternal(upstream.upstream.compareUrl)}
                  >
                    <GitBranch />
                    查看上游提交对比
                  </button>
                  {(upstream.upstream.commits.length > 0 || upstream.upstream.aheadBy > 0) && (
                    <button
                      type="button"
                      className="text-button"
                      aria-expanded={commitsExpanded}
                      onClick={() => setCommitsExpanded((v) => !v)}
                    >
                      {commitsExpanded ? <ChevronUp /> : <ChevronDown />}
                      {commitsExpanded ? '收起变更摘要' : '展开变更模块与提交摘要'}
                    </button>
                  )}
                </div>

                {commitsExpanded && (
                  <div className="upstream-details">
                    {(() => {
                      const cats = upstream.upstream.categories;
                      const totalFiles =
                        cats.dependency.length +
                        cats.server.length +
                        cats.plugin.length +
                        cats.docs.length +
                        cats.other.length;
                      return (
                        <div className="upstream-meta">
                          {upstream.upstream.truncated && totalFiles === 0 ? (
                            <span>变更范围较大（已按上游提交与发版记录判定）</span>
                          ) : (
                            <>
                              <span>依赖基线：{cats.dependency.length}</span>
                              <span>服务端核心：{cats.server.length}</span>
                              <span>插件源码：{cats.plugin.length}</span>
                              <span>文档/测试：{cats.docs.length}</span>
                              {cats.other.length > 0 && <span>其他：{cats.other.length}</span>}
                              {upstream.upstream.truncated && <span>（仅统计前段差异）</span>}
                            </>
                          )}
                          {upstream.upstream.latestRelease?.tag && (
                            <span>上游最新 Release：{upstream.upstream.latestRelease.tag}</span>
                          )}
                        </div>
                      );
                    })()}
                    {upstream.upstream.commits.length > 0 && (
                      <ul className="upstream-commit-list">
                        {upstream.upstream.commits.map((commit) => (
                          <li key={commit.sha + commit.message}>
                            <code>{commit.sha}</code>
                            <span>{commit.message}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
