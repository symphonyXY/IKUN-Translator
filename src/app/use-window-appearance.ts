// 订阅系统外观与窗口焦点，将主题、强调色与无级液态玻璃参数同步到文档根节点。
import { useEffect, useState } from 'react';
import { applyGlassAppearance } from '../utils/glass-theme';

export function useWindowAppearance(preferences: Preferences) {
  const { theme, palette, material, glassOpacity, motion } = preferences;
  const [sys, setSys] = useState<SystemInfo>({
    nativeMaterial: false,
    dark: false,
    highContrast: false,
    reducedTransparency: false,
  });
  const [focused, setFocused] = useState(true);

  useEffect(() => {
    window.desktop?.getSystem().then(setSys);
    return window.desktop?.onSystem(setSys);
  }, []);

  useEffect(() => {
    applyGlassAppearance({ theme, palette, material, glassOpacity, motion }, sys);
  }, [theme, palette, material, glassOpacity, motion, sys]);

  useEffect(() => {
    const sync = () => setFocused(!document.hidden && document.hasFocus());
    window.addEventListener('focus', sync);
    window.addEventListener('blur', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      window.removeEventListener('focus', sync);
      window.removeEventListener('blur', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);

  return { sys, focused };
}
