// 渲染入口选择主工作台、悬浮进度胶囊或托盘浮层。
import { createRoot } from 'react-dom/client';
import './style.css';
import { ProgressPill } from './features/progress-pill/progress-pill';
import { App } from './app/app';
import { TrayMenu } from './features/tray-menu/tray-menu';

const kind = new URLSearchParams(location.search).get('window');
const isPill = kind === 'pill';
const isTray = kind === 'tray';
if (isPill) document.documentElement.classList.add('pill-window');
if (isTray) document.documentElement.classList.add('tray-window');

createRoot(document.getElementById('root')!).render(
  isPill ? <ProgressPill /> : isTray ? <TrayMenu /> : <App />,
);
