// 主工作台同步直出以消除首帧加载瀑布；悬浮胶囊与托盘菜单按需拆包，互不拖慢。
import { Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';
import { App } from './app/app';

const kind = new URLSearchParams(location.search).get('window');
const isPill = kind === 'pill';
const isTray = kind === 'tray';
if (isPill) document.documentElement.classList.add('pill-window');
if (isTray) document.documentElement.classList.add('tray-window');

// 按需注册只读离线兜底字体（不打包进 dist/app.asar，Windows 11 默认优先使用原生微软雅黑 UI）。
if (typeof FontFace !== 'undefined') {
  try {
    document.fonts.add(
      new FontFace(
        'IKUN Offline Sans',
        'url("ikun-asset://fonts/SourceHanSansCN-Regular.ttf") format("truetype")',
        { weight: '100 900', display: 'swap' },
      ),
    );
  } catch {}
}

const ProgressPill = lazy(() =>
  import('./features/progress-pill/progress-pill').then((m) => ({ default: m.ProgressPill })),
);
const TrayMenu = lazy(() =>
  import('./features/tray-menu/tray-menu').then((m) => ({ default: m.TrayMenu })),
);

createRoot(document.getElementById('root')!).render(
  isPill ? (
    <Suspense fallback={null}>
      <ProgressPill />
    </Suspense>
  ) : isTray ? (
    <Suspense fallback={null}>
      <TrayMenu />
    </Suspense>
  ) : (
    <App />
  ),
);
