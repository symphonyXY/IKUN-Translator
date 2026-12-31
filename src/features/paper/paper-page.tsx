// 论文工作台页：在主窗口内按需挂载隔离的本机 OmniPaper 工作台，自动跟随深浅色主题与窗口尺寸。
import { useEffect, useRef, useState } from 'react';
import { ExternalLink, FileCode2, FolderOpen, Play, RefreshCw } from 'lucide-react';
import type { Workbench } from '../../app/use-workbench';

type Props = Pick<Workbench, 'engine' | 'running' | 'busy' | 'engineAction' | 'flash'>;

export function PaperPage({ engine, running, busy, engineAction, flash }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const omniReady = running && engine.omniPaper !== false;
  const [viewState, setViewState] = useState<PaperViewState>({
    status: omniReady ? 'loading' : 'offline',
    url: omniReady ? `http://127.0.0.1:${engine.port}/paper` : '',
  });

  useEffect(() => {
    const off = window.desktop?.onPaperState?.((next) => setViewState(next));
    return () => off?.();
  }, []);

  useEffect(() => {
    const el = hostRef.current;
    if (!omniReady || !el) {
      void window.desktop?.syncPaperView?.({ visible: false });
      return;
    }

    let raf = 0;
    const syncBounds = () => {
      raf = 0;
      const node = hostRef.current;
      if (!node) return;
      const rect = node.getBoundingClientRect();
      if (rect.width < 120 || rect.height < 120) {
        void window.desktop?.syncPaperView?.({ visible: false });
        return;
      }
      void window.desktop?.syncPaperView?.({
        visible: true,
        bounds: {
          x: Math.floor(rect.left),
          y: Math.floor(rect.top),
          width: Math.ceil(rect.width),
          height: Math.ceil(rect.height),
        },
      });
    };

    const scheduleSync = () => {
      if (!raf) raf = window.requestAnimationFrame(syncBounds);
    };

    scheduleSync();
    const ro = new ResizeObserver(scheduleSync);
    ro.observe(el);
    window.addEventListener('resize', scheduleSync);

    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('resize', scheduleSync);
      void window.desktop?.syncPaperView?.({ visible: false });
    };
  }, [omniReady, engine.port]);

  const onReload = () => {
    void window.desktop?.reloadPaperView?.().catch((err) => flash(String(err)));
  };

  const onOpenBrowser = () => {
    void window.desktop?.openPaperInBrowser?.().catch((err) => flash(String(err)));
  };

  const onOpenOutput = () => {
    void window.desktop?.openPaperOutput?.().catch((err) => flash(String(err)));
  };

  return (
    <div className="paper-page">
      <div className="paper-toolbar">
        <div className="paper-toolbar-title">
          <div className="eyebrow">WORKSPACE / OMNIPAPER</div>
          <h1>论文工作台</h1>
        </div>
        <div className="actions">
          <button
            type="button"
            className="button"
            disabled={!running || !window.desktop}
            onClick={onReload}
          >
            <RefreshCw className={viewState.status === 'loading' ? 'spin' : ''} />
            刷新
          </button>
          <button
            type="button"
            className="button"
            disabled={!window.desktop}
            onClick={onOpenOutput}
          >
            <FolderOpen />
            译文目录
          </button>
          <button
            type="button"
            className="button"
            disabled={!running || !window.desktop}
            onClick={onOpenBrowser}
          >
            <ExternalLink />
            浏览器打开
          </button>
        </div>
      </div>

      {omniReady ? (
        <div ref={hostRef} className="paper-viewport" aria-label="OmniPaper 本机工作台">
          <div className="paper-viewport-fallback">
            <FileCode2 aria-hidden="true" />
            <strong>
              {viewState.status === 'error'
                ? 'OmniPaper 工作台加载遇到问题'
                : '正在加载本机 OmniPaper 工作台…'}
            </strong>
            <p>
              {viewState.status === 'error'
                ? viewState.message || '请点击右上角「刷新」或确认本地引擎运行状态。'
                : '支持 arXiv 自动获取源码或导入本地 LaTeX 压缩包重排翻译，数据保存在独立程序目录。'}
            </p>
            {viewState.status === 'error' && (
              <button type="button" className="button primary" onClick={onReload}>
                <RefreshCw />
                重新加载
              </button>
            )}
          </div>
        </div>
      ) : running ? (
        <div className="panel empty paper-offline">
          <FileCode2 aria-hidden="true" />
          <strong>OmniPaper 引擎未就绪</strong>
          <span>
            内置引擎已运行，但 OmniPaper 工作台未能完成初始化；可以尝试重启本地引擎，或在「设置 →
            后端日志」查看原因。
          </span>
          <button
            type="button"
            data-magnetic=""
            className="button primary"
            disabled={busy}
            onClick={() => engineAction(() => window.desktop?.restartEngine())}
          >
            <RefreshCw />
            重启本地引擎
          </button>
        </div>
      ) : (
        <div className="panel empty paper-offline">
          <FileCode2 aria-hidden="true" />
          <strong>本地翻译引擎尚未运行</strong>
          <span>
            启动本地引擎后，即可直接在此导入 arXiv 编号或本地 LaTeX
            源码包进行重排翻译、重试排版与管理缓存。
          </span>
          <button
            type="button"
            data-magnetic=""
            className="button primary"
            disabled={busy || engine.status === 'starting' || engine.status === 'stopping'}
            onClick={() => engineAction(() => window.desktop?.startEngine())}
          >
            <Play />
            {engine.status === 'starting' ? '正在启动引擎…' : '启动本地引擎'}
          </button>
        </div>
      )}
    </div>
  );
}
