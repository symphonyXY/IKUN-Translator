// 侧栏导航、当前引擎状态和页面指示器。
import { useEffect, useRef } from 'react';
import { nav } from './navigation';
import type { Page } from './types';
type Props = {
  page: Page;
  setPage: (page: Page) => void;
  motion: Preferences['motion'];
  engine: EngineInfo;
};
export function Sidebar({ page, setPage, motion, engine }: Props) {
  const navRef = useRef<HTMLDivElement>(null);
  const indicator = useRef<HTMLDivElement>(null);
  const previous = useRef(0);
  useEffect(() => {
    const idx = nav.findIndex((x) => x.id === page),
      el = indicator.current;
    if (!el) return;
    const old = previous.current;
    el.style.transform = `translateY(${idx * 44}px)`;
    if (
      old !== idx &&
      motion !== 'off' &&
      !matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      el.animate([{ scale: '1 1' }, { scale: '1 1.14', offset: 0.45 }, { scale: '1 1' }], {
        duration: 250,
        easing: 'ease-out',
      });
    }
    previous.current = idx;
  }, [page, motion]);

  return (
    <aside>
      <div className="sidebar-label">工作空间</div>
      <div className="nav" ref={navRef}>
        <div ref={indicator} className="nav-indicator" />
        {nav.map(({ id, label, icon: Icon }) => (
          <button key={id} className={page === id ? 'active' : ''} onClick={() => setPage(id)}>
            <Icon />
            {label}
          </button>
        ))}
      </div>
      <div className="sidebar-bottom">
        <div className="sidebar-status">
          <span className="status-dot" />
          本地引擎
        </div>
        <p>{engine.message}</p>
        <div className="side-version">
          桌面伴侣 <span>v{__APP_VERSION__}</span>
        </div>
      </div>
    </aside>
  );
}
