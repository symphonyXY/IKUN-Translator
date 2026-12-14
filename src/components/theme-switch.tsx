// 四态外观分段切换（跟随系统 / 浅色 / 深色 / 夜间护眼），支持方向键无障碍切换。
import type React from 'react';
import { Monitor, Sun, Moon, Eye } from 'lucide-react';
import type { Theme } from '../app/types';

const themeOptions = [
  { value: 'system', label: '跟随系统', icon: Monitor },
  { value: 'light', label: '浅色', icon: Sun },
  { value: 'dark', label: '深色', icon: Moon },
  { value: 'eyecare', label: '护眼', icon: Eye },
] as const;

export function ThemeSwitch({
  value,
  onChange,
}: {
  value: Theme;
  onChange: (value: Theme) => void;
}) {
  const selected = Math.max(
    0,
    themeOptions.findIndex((item) => item.value === value),
  );
  const onKey = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const forward = event.key === 'ArrowRight' || event.key === 'ArrowDown';
    const backward = event.key === 'ArrowLeft' || event.key === 'ArrowUp';
    if (!forward && !backward && event.key !== 'Home' && event.key !== 'End') return;
    event.preventDefault();
    const index =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? themeOptions.length - 1
          : (selected + (forward ? 1 : -1) + themeOptions.length) % themeOptions.length;
    onChange(themeOptions[index].value);
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role=radio]')[index]?.focus();
  };

  return (
    <div className="theme-switch" role="radiogroup" aria-label="外观模式" onKeyDown={onKey}>
      <span
        aria-hidden="true"
        className="theme-switch-indicator"
        style={{ transform: `translateX(${selected * 100}%)` }}
      />
      {themeOptions.map(({ value: option, label, icon: Icon }) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-label={label}
          aria-checked={value === option}
          tabIndex={value === option ? 0 : -1}
          onClick={() => onChange(option)}
        >
          <Icon aria-hidden="true" />
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}
