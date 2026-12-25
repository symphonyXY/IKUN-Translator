/**
 * WinForge 二阶可打断物理弹簧原语
 * 驱动导航滑块、抽屉、浮层与微交互回弹；自适应 60–240Hz 高刷、后台自动停帧，尊重减动效偏好。
 */

export interface SpringConfig {
  stiffness: number;
  damping: number;
  precision?: number;
}

export const APPLE_SPRING = {
  nav: { stiffness: 380, damping: 31, precision: 0.01 },
  control: { stiffness: 460, damping: 29, precision: 0.01 },
} as const satisfies Record<string, SpringConfig>;

export function isMotionReduced(): boolean {
  if (typeof window === 'undefined') return true;
  if (document.documentElement.dataset.motion === 'off') return true;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export class InterruptibleSpring {
  public x: number;
  public v = 0;
  public target: number;
  private rafId: number | null = null;
  private lastTime = 0;
  private readonly cfg: Required<SpringConfig>;
  private readonly onUpdate: (value: number, velocity: number) => void;

  constructor(
    initial: number,
    onUpdate: (value: number, velocity: number) => void,
    config: SpringConfig = APPLE_SPRING.nav,
  ) {
    this.x = initial;
    this.target = initial;
    this.onUpdate = onUpdate;
    this.cfg = { precision: 0.01, ...config };
  }

  /** 首帧可打断：仅更新目标值，完整继承当前位置与速度惯性。 */
  setTarget(nextTarget: number): void {
    this.target = nextTarget;
    if (isMotionReduced()) {
      this.snap(nextTarget);
      return;
    }
    if (this.rafId === null) {
      this.lastTime = performance.now();
      this.rafId = requestAnimationFrame(this.tick);
    }
  }

  snap(value: number): void {
    this.stop();
    this.x = value;
    this.target = value;
    this.v = 0;
    this.onUpdate(this.x, 0);
  }

  stop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private readonly tick = (now: number): void => {
    if (typeof document !== 'undefined' && document.hidden) {
      this.snap(this.target);
      return;
    }
    const dt = Math.min((now - this.lastTime) / 1000, 0.032);
    this.lastTime = now;

    const force = -this.cfg.stiffness * (this.x - this.target) - this.cfg.damping * this.v;
    this.v += force * dt;
    this.x += this.v * dt;

    const settled =
      Math.abs(this.target - this.x) < this.cfg.precision && Math.abs(this.v) < this.cfg.precision;

    if (settled) {
      this.snap(this.target);
      return;
    }
    this.onUpdate(this.x, this.v);
    this.rafId = requestAnimationFrame(this.tick);
  };
}

export function rubberBand(offset: number, limit = 6): number {
  const abs = Math.abs(offset);
  return Math.sign(offset) * ((abs * limit) / (abs + limit * 2.5));
}
