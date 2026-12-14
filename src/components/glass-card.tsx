// 接入全局单监听器镜面追光与克制景深微倾（≤1.6°）的焦点大卡组件。
import type React from 'react';

export function GlassCard({
  children,
  className = '',
  tilt = true,
  ...rest
}: React.HTMLAttributes<HTMLDivElement> & {
  tilt?: boolean;
}) {
  return (
    <div
      className={'focus-card ' + className}
      data-glass-rim=""
      data-tilt-card={tilt ? '' : undefined}
      {...rest}
    >
      {children}
    </div>
  );
}
