// 版本与上游更新检测卡片：手动按需检测上游仓库变更类型，精准区分文档变动与翻译核心更新。
import { useState } from 'react';
import { ChevronDown, ChevronUp, ExternalLink, GitBranch, RefreshCw } from 'lucide-react';
import type { Workbench } from '../../app/use-workbench';

type Props = Pick<Workbench, 'environment' | 'openExternal'>;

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

export function UpstreamSettings({ environment, openExternal }: Props) {
  const { upstream, upstreamChecking, upstreamError, checkUpstream, summary } = environment;
  const [expanded, setExpanded] = useState(false);

  const badge = upstream ? verdictStyle(upstream.verdict) : null;
  const bundledPlugin = upstream?.local.pluginVersion || summary?.zotero.bundled.version || '—';

  return (
    <section className="panel settings-group upstream-card" aria-label="版本与上游仓库更新检测">
      <h2>版本与上游更新</h2>
      <div className="setting-row">
        <div>
          <strong>上游仓库变更检测</strong>
          <p>
            仅在手动点击时连接 GitHub 比对上游提交文件，区分文档修改与翻译核心更新（不自动联网）
          </p>
        </div>
        <button
          type="button"
          data-magnetic=""
          className="button primary"
          disabled={upstreamChecking || !window.desktop}
          onClick={() => void checkUpstream(Boolean(upstream))}
        >
          <RefreshCw className={upstreamChecking ? 'spin' : ''} />
          {upstreamChecking ? '正在检测上游…' : upstream ? '重新检测上游' : '检测上游更新'}
        </button>
      </div>

      <div className="upstream-meta">
        <span>当前程序：v{__APP_VERSION__}</span>
        <span>内置插件：{bundledPlugin}</span>
        {upstream?.local.upstreamCommit && (
          <span>锁定上游提交：{upstream.local.upstreamCommit.slice(0, 7)}</span>
        )}
        {upstream?.checkedAt && (
          <span>
            最近检测：{new Date(upstream.checkedAt).toLocaleTimeString()}
            {upstream.fromCache ? '（短时缓存）' : ''}
          </span>
        )}
      </div>

      {upstreamError && (
        <div className="inline-status" role="status">
          {upstreamError}
        </div>
      )}

      {upstream && badge && (
        <div className="upstream-verdict" role="status" aria-live="polite">
          <div className="upstream-verdict-head">
            <strong>{upstream.headline}</strong>
            <span className={'status ' + badge.cls}>
              <i />
              {badge.badge}
            </span>
          </div>
          <p>{upstream.summary}</p>
          {upstream.appGuidance && <div className="upstream-guidance">{upstream.appGuidance}</div>}

          <div className="actions">
            {upstream.appRelease.available && (
              <button
                type="button"
                className="button primary"
                onClick={() => openExternal(upstream.appRelease.url)}
              >
                <ExternalLink />
                前往下载新版 {upstream.appRelease.latestVersion}
              </button>
            )}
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
                aria-expanded={expanded}
                onClick={() => setExpanded((v) => !v)}
              >
                {expanded ? <ChevronUp /> : <ChevronDown />}
                {expanded ? '收起变更摘要' : '展开变更模块与提交摘要'}
              </button>
            )}
          </div>

          {expanded && (
            <div className="upstream-details">
              <div className="upstream-meta">
                <span>依赖基线：{upstream.upstream.categories.dependency.length}</span>
                <span>服务端核心：{upstream.upstream.categories.server.length}</span>
                <span>插件源码：{upstream.upstream.categories.plugin.length}</span>
                <span>文档/测试：{upstream.upstream.categories.docs.length}</span>
                {upstream.upstream.latestRelease?.tag && (
                  <span>上游最新 Release：{upstream.upstream.latestRelease.tag}</span>
                )}
              </div>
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
    </section>
  );
}
