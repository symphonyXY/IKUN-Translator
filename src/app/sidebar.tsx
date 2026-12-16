// 通边液态侧栏：二阶可打断物理弹簧导航滑块 + 微磁吸 + 实时引擎状态 + 快捷更新入口。
import { useEffect, useRef } from 'react';
import { ArrowUpCircle, RefreshCw } from 'lucide-react';
import { nav } from './navigation';
import type { Page } from './types';
import type { Workbench } from './use-workbench';
import { APPLE_SPRING, InterruptibleSpring } from '../utils/spring';

type Props = Pick<Workbench, 'page' | 'setPage' | 'motion' | 'engine' | 'environment' | 'flash'>;

const ROW_STEP = 44; // 40px 按钮高 + 4px gap

export function Sidebar({ page, setPage, motion, engine, environment, flash }: Props) {
  const indicatorRef = useRef<HTMLDivElement>(null);
  const springRef = useRef<InterruptibleSpring | null>(null);

  useEffect(() => {
    const idx = Math.max(
      0,
      nav.findIndex((x) => x.id === page),
    );
    const targetY = idx * ROW_STEP;
    const apply = (y: number, velocity: number) => {
      const el = indicatorRef.current;
      if (!el) return;
      // 温和速度联动拉伸（上限 +0.12），停稳自动复圆
      const stretch = Math.min(0.12, Math.abs(velocity) / 4200);
      const scaleY = 1 + stretch;
      const scaleX = 1 - stretch * 0.32;
      el.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0) scale(${scaleX.toFixed(3)}, ${scaleY.toFixed(3)})`;
    };
    if (!springRef.current) {
      springRef.current = new InterruptibleSpring(targetY, apply, APPLE_SPRING.nav);
      springRef.current.snap(targetY);
    } else if (motion === 'off') {
      springRef.current.snap(targetY);
    } else {
      springRef.current.setTarget(targetY);
    }
  }, [page, motion]);

  useEffect(() => {
    return () => springRef.current?.stop();
  }, []);

  const dotClass =
    engine.status === 'running'
      ? 'running'
      : engine.status === 'starting'
        ? 'starting'
        : engine.status === 'error'
          ? 'error'
          : '';

  const update = environment.appUpdate;
  const updateStatus = update?.status || 'idle';
  const isChecking = updateStatus === 'checking';
  const isBusyDownload = updateStatus === 'downloading' || updateStatus === 'verifying';
  const hasUpdate = Boolean(
    update?.available && ['available', 'downloading', 'verifying', 'ready'].includes(updateStatus),
  );

  const onUpdateClick = async () => {
    if (hasUpdate || isBusyDownload) {
      setPage('settings');
      return;
    }
    const res = await environment.checkAppUpdate(true);
    if (!res) {
      flash('检查程序更新失败，请在设置中查看详情');
      return;
    }
    if (res.available && res.latestVersion) {
      flash(`发现新版本 v${res.latestVersion}，可在设置中一键更新`);
    } else {
      flash(res.message || `当前 v${__APP_VERSION__} 已是最新版本`);
    }
  };

  const updateLabel = isChecking
    ? '检测中…'
    : updateStatus === 'downloading'
      ? `${update?.percent ?? 0}%`
      : updateStatus === 'verifying'
        ? '校验中…'
        : updateStatus === 'ready'
          ? '去安装'
          : hasUpdate && update?.latestVersion
            ? `v${update.latestVersion}`
            : '检查更新';

  return (
    <aside className="sidebar" data-glass-rim="">
      <div className="sidebar-label">工作空间</div>
      <div className="nav" role="tablist" aria-label="主导航">
        <div ref={indicatorRef} className="nav-indicator" aria-hidden="true" />
        {nav.map(({ id, label, icon: Icon }, index) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={page === id}
            data-magnetic=""
            data-shortcut={`Ctrl+${index + 1}`}
            className={page === id ? 'active' : ''}
            onClick={() => setPage(id)}
          >
            <Icon aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </div>
      <div className="sidebar-bottom">
        <div className="sidebar-status">
          <span className={'status-dot ' + dotClass} />
          <span>本地引擎</span>
        </div>
        <p>{engine.message}</p>
        <div className="side-version">
          <span>v{__APP_VERSION__}</span>
          <button
            type="button"
            className={'side-update-btn' + (hasUpdate ? ' has-update' : '')}
            disabled={isChecking || !window.desktop}
            title={
              hasUpdate
                ? `发现新版本 v${update?.latestVersion || ''}，点击前往更新`
                : '手动联网检查程序更新'
            }
            onClick={() => void onUpdateClick()}
          >
            {isChecking || isBusyDownload ? (
              <RefreshCw className="spin" aria-hidden="true" />
            ) : hasUpdate ? (
              <ArrowUpCircle aria-hidden="true" />
            ) : (
              <RefreshCw aria-hidden="true" />
            )}
            <span>{updateLabel}</span>
          </button>
        </div>
      </div>
    </aside>
  );
}
