// 自检中心展示真实三色报告、可执行修复和脱敏日志；与概览共用 Zotero 快照。
import { useEffect, useState } from 'react';
import { Check, Copy, Download, RefreshCw, ShieldCheck, TriangleAlert, X } from 'lucide-react';
import { ZoteroPanel } from './zotero-panel';
import type { useEnvironment } from './use-environment';
import './environment.css';
type Environment = ReturnType<typeof useEnvironment>;
export function DiagnosticsPage({
  environment,
  engine,
  flash,
}: {
  environment: Environment;
  engine: EngineInfo;
  flash: (text: string) => void;
}) {
  const { summary, report, checking, error, run, refresh } = environment;
  const [busy, setBusy] = useState(false),
    [logs, setLogs] = useState('正在读取脱敏日志…'),
    [message, setMessage] = useState('');
  const act = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      const text = String(error);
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
    void loadLogs().catch((error) => setLogs(String(error)));
  }, []);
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
        await loadLogs();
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
  const count = (color: string) => report?.checks.filter((x) => x.status === color).length || 0;
  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">WORKSPACE / DIAGNOSTICS</div>
          <h1>Zotero 与自检</h1>
          <p>本地检测、离线修复与脱敏诊断</p>
        </div>
        <button
          className="button primary"
          disabled={checking || busy || !window.desktop}
          onClick={() =>
            void act(async () => {
              await run();
              await loadLogs();
            })
          }
        >
          <RefreshCw className={checking ? 'spin' : ''} />
          {checking ? '正在全面体检…' : '一键全面体检'}
        </button>
      </div>
      <div className="callout diagnostic-summary">
        <ShieldCheck />
        <div>
          <strong>
            {checking
              ? '正在校验全部离线文件，请稍候'
              : report
                ? '环境体检已完成'
                : '准备检查本机环境'}
          </strong>
          <p>
            {report
              ? `${new Date(report.checkedAt).toLocaleString()} · 用时 ${(report.durationMs / 1000).toFixed(1)} 秒`
              : '7 项真实检查 · 不下载资源 · 不改动文献'}
          </p>
        </div>
        {report && (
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
        <h2>检查清单</h2>
        <button className="text-button" disabled={busy} onClick={copy}>
          <Copy />
          复制服务地址 · {engine.port}
        </button>
      </div>
      <div className="panel diagnostic-checks" aria-live="polite" aria-busy={checking}>
        {report ? (
          report.checks.map((check) => (
            <div className="check-row" key={check.id}>
              <div className={'check-icon diag-' + check.status}>
                {check.status === 'green' ? (
                  <Check />
                ) : check.status === 'yellow' ? (
                  <TriangleAlert />
                ) : (
                  <X />
                )}
              </div>
              <div className="grow">
                <strong>{check.title}</strong>
                <p>{check.detail}</p>
              </div>
              <span className={'diagnostic-state diag-' + check.status}>
                {check.status === 'green' ? '通过' : check.status === 'yellow' ? '待处理' : '异常'}
              </span>
              <button
                className="button"
                disabled={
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
          ))
        ) : (
          <div className="empty">
            点击「一键全面体检」，校验 Python、模型字体、服务、端口、Zotero、插件与数据目录。
          </div>
        )}
      </div>
      <div id="zotero-installer" className="section-head environment-section">
        <h2>Zotero 与离线插件</h2>
        <span>每 15 秒只读更新</span>
      </div>
      <ZoteroPanel state={summary?.zotero} refresh={refresh} afterInstall={run} flash={flash} />
      <div className="section-head environment-section">
        <h2>最近脱敏日志</h2>
        <div className="actions">
          <button className="button" disabled={busy} onClick={() => void act(loadLogs)}>
            <RefreshCw />
            刷新日志
          </button>
          <button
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
            导出诊断 ZIP
          </button>
        </div>
      </div>
      <p className="privacy-note">
        仅导出系统信息、自检报告与脱敏日志，不包含论文 PDF、用户配置或密钥。
      </p>
      <pre className="panel diagnostic-logs" tabIndex={0} aria-label="最近脱敏日志">
        {logs}
      </pre>
    </>
  );
}
