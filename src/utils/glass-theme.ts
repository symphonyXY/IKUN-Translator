// 统一同步主窗口、悬浮进度胶囊与托盘菜单的 Apple Liquid Glass 光学参数与主题属性。
export function applyGlassAppearance(
  settings: Pick<Preferences, 'theme' | 'palette' | 'material' | 'glassOpacity' | 'motion'>,
  system: SystemInfo,
  options: { forceSolid?: boolean } = {},
): void {
  const root = document.documentElement;
  const resolvedTheme =
    settings.theme === 'system' ? (system.dark ? 'dark' : 'light') : settings.theme;
  const palette = settings.palette || 'graphite';
  const solidFallback = options.forceSolid || system.highContrast || system.reducedTransparency;
  const rawOpacity =
    typeof settings.glassOpacity === 'number'
      ? Math.max(0, Math.min(100, settings.glassOpacity))
      : settings.material === 'clear'
        ? 0
        : settings.material === 'solid'
          ? 100
          : 50;
  const t = solidFallback ? 1 : rawOpacity / 100;
  const darkLike = resolvedTheme !== 'light';

  // 按 WinForge 液态玻璃插值曲线：0% Clear ↔ 50% Regular ↔ 100% Tinted
  const alpha = solidFallback ? 1 : darkLike ? 0.34 + t * 0.56 : 0.38 + t * 0.54;
  const blur = solidFallback ? 0 : 15 + t * 15;
  const sat = solidFallback ? 100 : 210 - t * 65;
  const rimBoost = solidFallback ? 0.24 : 0.78 - t * 0.44;

  root.dataset.theme = resolvedTheme;
  root.dataset.palette = palette;
  root.dataset.material = solidFallback
    ? 'solid'
    : rawOpacity <= 20
      ? 'clear'
      : rawOpacity >= 85
        ? 'solid'
        : 'standard';
  root.dataset.motion = settings.motion || 'normal';
  root.dataset.native = String(Boolean(system.nativeMaterial));

  root.style.setProperty('--glass-t', t.toFixed(3));
  root.style.setProperty('--glass-alpha', alpha.toFixed(3));
  root.style.setProperty('--glass-blur', `${blur.toFixed(1)}px`);
  root.style.setProperty('--glass-sat', `${Math.round(sat)}%`);
  root.style.setProperty('--rim-boost', rimBoost.toFixed(3));
}
