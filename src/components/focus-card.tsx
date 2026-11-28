// 卡片指针高光与轻微倾斜；失焦和卸载时停止动画。
import React, { useEffect, useRef } from 'react';
export function Focus({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const frame = useRef(0);
  const move = (e: React.MouseEvent) => {
    const el = ref.current;
    if (!el || document.documentElement.dataset.motion === 'off') return;
    const r = el.getBoundingClientRect(),
      x = e.clientX - r.left,
      y = e.clientY - r.top;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      el.style.setProperty('--x', `${x}px`);
      el.style.setProperty('--y', `${y}px`);
      el.style.setProperty('--rx', `${(y / r.height - 0.5) * -8}deg`);
      el.style.setProperty('--ry', `${(x / r.width - 0.5) * 8}deg`);
      el.classList.add('tracking');
    });
  };
  const reset = () => {
    cancelAnimationFrame(frame.current);
    ref.current?.classList.remove('tracking');
    ref.current?.style.setProperty('--rx', '0deg');
    ref.current?.style.setProperty('--ry', '0deg');
  };
  useEffect(() => {
    window.addEventListener('blur', reset);
    return () => {
      window.removeEventListener('blur', reset);
      cancelAnimationFrame(frame.current);
    };
  }, []);
  return (
    <div ref={ref} className={'focus glass ' + className} onMouseMove={move} onMouseLeave={reset}>
      <div className="shine" />
      <div className="focus-content">{children}</div>
    </div>
  );
}
