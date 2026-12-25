// 环境与 Zotero 页：实时分步体检（支持取消与首启等待）、快捷上游状态入口、Zotero 安装与右侧滑出日志抽屉。
import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Download,
  FileText,
  GitBranch,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Square,
  TriangleAlert,
  X,
} from 'lucide-react';
import { ZoteroPanel } from './zotero-panel';
import type { useEnvironment } from './use-environment';
import './environment.css';

type Environment = ReturnType<typeof useEnvironment>;

export function DiagnosticsPage({
  environment,
  engine,
  flash,
  openSettings,
}: {
  environment: Environment;
  engine: EngineInfo;
  flash: (text: string) => void;
  openSettings: () => void;
}) {
  const { summary, report, progress, checking, error, run, cancel, refresh, appUpdate } =
    environment;
  const [busy, setBusy] = useState(false);
  const [logs, setLogs] = useState('打开抽屉后读取脱敏日志…');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [message, setMessage] = useState('');
  const logTriggerRef = useRef<HTMLButtonElement>(null);

  const act = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      const text = String(err);
      setMessage(text);
      flash(text);
    } finally {
      setBusy(false);
    }
  };

  const loadLogs = async () => {
    const value = await window.desktop?.getRecentLogs();
    if (value) setLogs(value);
  };

  useEffect(() => {
    if (!drawerOpen) return;
    void loadLogs().catch((err) => setLogs(String(err)));
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setDrawerOpen(false);
        requestAnimationFrame(() => logTriggerRef.current?.focus());
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  const closeDrawer = () => {
    setDrawerOpen(false);
    requestAnimationFrame(() => logTriggerRef.current?.focus());
  };

  const copy = () =>
    void act(async () => {
      const value = await window.desktop?.copyAddress();
      if (value) flash('已复制 ' + value);
    });

  const fix = (check: DiagnosticCheck) =>
    void act(async () => {
      if (check.action === 'resources') {
        if (check.status === 'green') await window.desktop?.openEnvironmentFolder('resources');
        else {
          const result = await window.desktop?.repairResources(
            check.id as 'python' | 'assets' | 'plugin',
          );
          if (result && !result.canceled) {
            setMessage(result.message || '离线修复完成');
            await run();
          }
        }
      } else if (check.action === 'data') await window.desktop?.openEnvironmentFolder('data');
      else if (check.action === 'engine') {
        await window.desktop?.restartEngine();
        await run();
      } else if (check.action === 'port') {
        const result = await window.desktop?.switchFreePort();
        if (result) {
          setMessage(result.message);
          flash(result.message);
        }
        await run();
      } else if (check.action === 'copy') {
        const address = await window.desktop?.copyAddress();
        if (address) flash('已复制 ' + address);
      } else {
        document
          .getElementById('zotero-installer')
          ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });

  const labels = {
    resources: '从离线包修复',
    engine: engine.status === 'stopped' ? '启动引擎' : '重启引擎',
    port: '切换空闲端口',
    copy: '复制地址',
    zotero: '查看 Zotero',
    plugin: '安装与启用',
    data: '打开数据目录',
  };

  const activeChecks = checking && progress?.checks ? progress.checks : report?.checks || null;
  const count = (color: DiagnosticCheckStatus) =>
    activeChecks?.filter((x) => x.status === color).length || 0;
  const progressRatio =
    checking && progress && progress.total > 0 ? progress.completed / progress.total : 0;

  const updateShortcutText =
    appUpdate?.available && appUpdate.latestVersion
      ? `有新版 v${appUpdate.latestVersion}`
      : '程序更新';

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">WORKSPACE / ENVIRONMENT</div>
          <h1>环境配置</h1>
          <p>实时环境自检、Zotero 插件安装与脱敏诊断</p>
        </div>
        <div className="actions">
          <button
            type="button"
            className="upstream-shortcut"
            title="前往设置检测或更新程序版本"
            onClick={openSettings}
          >
            <GitBranch />
            <span>{updateShortcutText}</span>
          </button>
          <button
            ref={logTriggerRef}
            type="button"
            className="button"
            onClick={() => setDrawerOpen(true)}
          >
            <FileText />
            查看日志
          </button>
          {checking ? (
            <button type="button" className="button danger" onClick={() => void cancel()}>
              <Square />
              取消体检
            </button>
          ) : (
            <button
              type="button"
              data-magnetic=""
              className="button primary"
              disabled={busy || !window.desktop}
              onClick={() => void run()}
            >
              <RefreshCw />
              一键全面体检
            </button>
          )}
        </div>
      </div>

      <div className="callout diagnostic-summary" data-glass-rim="">
        <ShieldCheck />
        <div className="grow">
          <strong>
            {checking
              ? progress?.label || '正在准备全面体检…'
              : report
                ? '环境体检已完成'
                : '准备检查本机环境'}
          </strong>
          <p>
            {checking && progress
              ? `已完成 ${progress.completed} / ${progress.total} 项 · 首启时将自动等待引擎就绪，避免误报`
              : report
                ? `${new Date(report.checkedAt).toLocaleString()} · 用时 ${(report.durationMs / 1000).toFixed(1)} 秒`
                : '7 项真实检查 · 自动协同首启初始化 · 不下载资源 · 不改动文献'}
          </p>
          {checking && (
            <div className="diagnostic-progress-track" aria-hidden="true">
              <div
                className="diagnostic-progress-fill"
                style={{ transform: `scaleX(${Math.max(0.08, progressRatio)})` }}
              />
            </div>
          )}
        </div>
        {activeChecks && (
          <div className="diagnostic-counts">
            <span className="diag-green">{count('green')} 通过</span>
            <span className="diag-yellow">{count('yellow')} 待处理</span>
            <span className="diag-red">{count('red')} 异常</span>
          </div>
        )}
      </div>

      {(error || message) && (
        <p className="environment-message" role="status">
          {error || message}
        </p>
      )}

      <div className="section-head">
        <h2>环境自检</h2>
        <button type="button" className="text-button" disabled={busy} onClick={copy}>
          <Copy />
          复制服务地址 · {engine.port}
        </button>
      </div>

      <div className="panel diagnostic-checks" aria-live="polite" aria-busy={checking}>
        {activeChecks ? (
          activeChecks.map((check) => {
            const settled = ['green', 'yellow', 'red'].includes(check.status);
            return (
              <div className="check-row" key={check.id}>
                <div className={'check-icon diag-' + check.status}>
                  {check.status === 'green' ? (
                    <Check />
                  ) : check.status === 'yellow' ? (
                    <TriangleAlert />
                  ) : check.status === 'red' ? (
                    <X />
                  ) : check.status === 'checking' ? (
                    <Loader2 className="spin" />
                  ) : (
                    <Clock />
                  )}
                </div>
                <div className="grow">
                  <strong>{check.title}</strong>
                  <p>{check.detail}</p>
                </div>
                <span className={'diagnostic-state diag-' + check.status}>
                  {check.status === 'green'
                    ? '通过'
                    : check.status === 'yellow'
                      ? '待处理'
                      : check.status === 'red'
                        ? '异常'
                        : check.status === 'checking'
                          ? '检查中'
                          : '队列中'}
                </span>
                <button
                  type="button"
                  className="button"
                  disabled={
                    !settled ||
                    busy ||
                    checking ||
                    (check.action === 'engine' && ['starting', 'stopping'].includes(engine.status))
                  }
                  onClick={() => fix(check)}
                >
                  {check.status === 'green' && check.action === 'resources'
                    ? '查看资源'
                    : labels[check.action]}
                </button>
              </div>
            );
          })
        ) : (
          <div className="empty">
            <span>
              点击右上角「一键全面体检」，逐项校验
              Python、模型字体、服务、端口、Zotero、插件与数据目录。
            </span>
          </div>
        )}
      </div>

      <div id="zotero-installer" className="section-head environment-section">
        <h2>Zotero 插件安装</h2>
        <span>每 15 秒只读更新</span>
      </div>
      <ZoteroPanel state={summary?.zotero} refresh={refresh} afterInstall={run} flash={flash} />

      {drawerOpen && (
        <div
          className="drawer-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeDrawer();
          }}
        >
          <aside className="log-drawer" role="dialog" aria-modal="true" aria-label="脱敏诊断日志">
            <div className="drawer-head">
              <h2>最近脱敏日志</h2>
              <div className="actions">
                <button
                  type="button"
                  className="button"
                  disabled={busy}
                  onClick={() => void act(loadLogs)}
                >
                  <RefreshCw />
                  刷新
                </button>
                <button
                  type="button"
                  className="button"
                  disabled={busy || checking}
                  onClick={() =>
                    void act(async () => {
                      const result = await window.desktop?.exportDiagnostics();
                      if (result && !result.canceled) {
                        setMessage('诊断 ZIP 已导出，包含系统信息、自检报告与脱敏日志。');
                        flash('诊断包已导出');
                      }
                    })
                  }
                >
                  <Download />
                  导出 ZIP
                </button>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="关闭日志抽屉"
                  onClick={closeDrawer}
                >
                  <X />
                </button>
              </div>
            </div>
            <p className="privacy-note">
              仅包含脱敏后的系统信息、自检报告与运行日志；绝不包含论文 PDF、用户配置或 API 密钥。
            </p>
            <pre className="diagnostic-logs selectable" tabIndex={0} aria-label="最近脱敏日志">
              {logs}
            </pre>
          </aside>
        </div>
      )}
    </>
  );
}
