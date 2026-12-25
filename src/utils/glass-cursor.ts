/**
 * WinForge 全局单监听器跟手微交互引擎
 * 单次 rAF 节流统一驱动：
 * 1. [data-glass-rim] 1px 随光标镜面折射亮边
 * 2. [data-magnetic] 限幅 ≤2.5px 指针微磁吸（禁用态自动忽略）
 * 3. [data-tilt-card] 焦点大卡 ≤1.6° 极克制景深微倾
 * 4. .button / [data-ripple] 精确落点柔光微涟漪
 */
import { isMotionReduced } from './spring';

export interface GlassCursorOptions {
  maxPullPx?: number;
  maxTiltDeg?: number;
  proximityPx?: number;
}

export function initGlassCursor(options: GlassCursorOptions = {}): () => void {
  if (typeof window === 'undefined') return () => {};
  const maxPull = Math.min(options.maxPullPx ?? 2.4, 3);
  const maxTilt = Math.min(options.maxTiltDeg ?? 1.5, 1.8);
  const proximity = options.proximityPx ?? 240;

  let pointerX = -9999;
  let pointerY = -9999;
  let dirty = false;
  let rafId: number | null = null;
  let activeMagnet: HTMLElement | null = null;
  let activeTilt: HTMLElement | null = null;
  let cachedRimEls: HTMLElement[] | null = null;

  const getRimElements = (): HTMLElement[] => {
    if (!cachedRimEls) {
      cachedRimEls = Array.from(document.querySelectorAll<HTMLElement>('[data-glass-rim]'));
    }
    return cachedRimEls;
  };

  const invalidateRimCache = (): void => {
    cachedRimEls = null;
  };

  const observer = new MutationObserver(invalidateRimCache);
  observer.observe(document.body, { childList: true, subtree: true });

  const resetMagnet = (el: HTMLElement | null): void => {
    if (!el) return;
    el.style.removeProperty('--mag-x');
    el.style.removeProperty('--mag-y');
  };

  const resetTilt = (el: HTMLElement | null): void => {
    if (!el) return;
    el.style.removeProperty('--tilt-x');
    el.style.removeProperty('--tilt-y');
    el.classList.remove('is-tilting');
  };

  const clearAll = (): void => {
    resetMagnet(activeMagnet);
    resetTilt(activeTilt);
    activeMagnet = null;
    activeTilt = null;
    for (const el of getRimElements()) {
      el.style.removeProperty('--mx');
      el.style.removeProperty('--my');
      el.classList.remove('is-rim-active');
    }
  };

  const flush = (): void => {
    rafId = null;
    if (!dirty || isMotionReduced() || document.hidden) return;
    dirty = false;

    const rimEls = getRimElements();
    for (const el of rimEls) {
      const rect = el.getBoundingClientRect();
      const near =
        pointerX >= rect.left - proximity &&
        pointerX <= rect.right + proximity &&
        pointerY >= rect.top - proximity &&
        pointerY <= rect.bottom + proximity;
      if (near) {
        el.style.setProperty('--mx', `${(pointerX - rect.left).toFixed(1)}px`);
        el.style.setProperty('--my', `${(pointerY - rect.top).toFixed(1)}px`);
        el.classList.add('is-rim-active');
      } else if (el.classList.contains('is-rim-active')) {
        el.style.removeProperty('--mx');
        el.style.removeProperty('--my');
        el.classList.remove('is-rim-active');
      }
    }

    if (activeMagnet && !activeMagnet.hasAttribute('disabled')) {
      const rect = activeMagnet.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const dx = ((pointerX - (rect.left + rect.width / 2)) / (rect.width / 2)) * maxPull;
        const dy = ((pointerY - (rect.top + rect.height / 2)) / (rect.height / 2)) * maxPull;
        activeMagnet.style.setProperty(
          '--mag-x',
          `${Math.max(-maxPull, Math.min(maxPull, dx)).toFixed(2)}px`,
        );
        activeMagnet.style.setProperty(
          '--mag-y',
          `${Math.max(-maxPull, Math.min(maxPull, dy)).toFixed(2)}px`,
        );
      }
    }

    if (activeTilt) {
      const rect = activeTilt.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const nx = Math.max(-0.5, Math.min(0.5, (pointerX - rect.left) / rect.width - 0.5));
        const ny = Math.max(-0.5, Math.min(0.5, (pointerY - rect.top) / rect.height - 0.5));
        activeTilt.style.setProperty('--tilt-x', `${(-ny * maxTilt * 2).toFixed(2)}deg`);
        activeTilt.style.setProperty('--tilt-y', `${(nx * maxTilt * 2).toFixed(2)}deg`);
        activeTilt.classList.add('is-tilting');
      }
    }
  };

  const onMove = (e: PointerEvent): void => {
    if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
    if (isMotionReduced() || document.hidden) return;
    pointerX = e.clientX;
    pointerY = e.clientY;
    const target = e.target as HTMLElement | null;
    const nextMagnet = target?.closest<HTMLElement>('[data-magnetic]:not(:disabled)') ?? null;
    if (nextMagnet !== activeMagnet) {
      resetMagnet(activeMagnet);
      activeMagnet = nextMagnet;
    }
    const nextTilt = target?.closest<HTMLElement>('[data-tilt-card]') ?? null;
    if (nextTilt !== activeTilt) {
      resetTilt(activeTilt);
      activeTilt = nextTilt;
    }
    dirty = true;
    if (rafId === null) rafId = requestAnimationFrame(flush);
  };

  const onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 || isMotionReduced()) return;
    const target = (e.target as HTMLElement | null)?.closest<HTMLElement>(
      '.button:not(:disabled), [data-ripple]:not(:disabled)',
    );
    if (!target) return;
    const rect = target.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const size = Math.max(rect.width, rect.height) * 1.65;
    const wave = document.createElement('span');
    wave.className = 'wf-ripple';
    wave.style.width = `${size}px`;
    wave.style.height = `${size}px`;
    wave.style.left = `${x - size / 2}px`;
    wave.style.top = `${y - size / 2}px`;
    target.appendChild(wave);
    window.setTimeout(() => wave.remove(), 440);
  };

  const onVisibility = (): void => {
    if (document.hidden) clearAll();
  };

  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('pointerdown', onPointerDown, { passive: true });
  window.addEventListener('pointerleave', clearAll);
  window.addEventListener('blur', clearAll);
  document.addEventListener('visibilitychange', onVisibility);

  return () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointerleave', clearAll);
    window.removeEventListener('blur', clearAll);
    document.removeEventListener('visibilitychange', onVisibility);
    observer.disconnect();
    if (rafId !== null) cancelAnimationFrame(rafId);
    clearAll();
  };
}
