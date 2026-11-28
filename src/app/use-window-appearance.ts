// 订阅系统外观和窗口焦点，将偏好同步到文档根节点。
import { useEffect, useState } from 'react';
export function useWindowAppearance(preferences: Preferences) {
  const { theme, material, motion } = preferences;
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
    const root = document.documentElement;
    root.dataset.theme = theme === 'system' ? (sys.dark ? 'dark' : 'light') : theme;
    root.dataset.material = sys.highContrast || sys.reducedTransparency ? 'solid' : material;
    root.dataset.motion = motion;
    root.dataset.native = String(sys.nativeMaterial);
  }, [theme, material, motion, sys]);
  useEffect(() => {
    const b = () => setFocused(!document.hidden && document.hasFocus());
    window.addEventListener('focus', b);
    window.addEventListener('blur', b);
    document.addEventListener('visibilitychange', b);
    return () => {
      window.removeEventListener('focus', b);
      window.removeEventListener('blur', b);
      document.removeEventListener('visibilitychange', b);
    };
  }, []);

  return { sys, focused };
}
