import { useEffect, useState, useRef } from 'react';
import { BookOpen, Check, ArrowUpRight, AlertCircle } from 'lucide-react';
import './pill.css';
import './pill-motion.css';
import { stageLabel } from '../tasks/task-display';
export function ProgressPill() {
  const [state, setState] = useState<PillState | null>(null);
  const dragging = useRef(false),
    frame = useRef(0);
  const endDrag = () => {
    if (!dragging.current) return;
    dragging.current = false;
    cancelAnimationFrame(frame.current);
    void window.pill?.drag('move');
    void window.pill?.drag('end');
  };
  useEffect(() => {
    window.addEventListener('blur', endDrag);
    return () => {
      window.removeEventListener('blur', endDrag);
      cancelAnimationFrame(frame.current);
    };
  }, []);
  useEffect(() => {
    let alive = true;
    const update = (value: PillState) => {
      if (alive) setState(value);
    };
    const off = window.pill?.onChange(update);
    window.pill?.get().then(update);
    return () => {
      alive = false;
      off?.();
    };
  }, []);
  useEffect(() => {
    if (!state) return;
    const root = document.documentElement;
    root.dataset.theme =
      state.settings.theme === 'system'
        ? state.system.dark
          ? 'dark'
          : 'light'
        : state.settings.theme;
    root.dataset.motion = state.settings.motion;
    root.dataset.material =
      state.system.highContrast || state.system.reducedTransparency
        ? 'solid'
        : state.settings.material;
    root.dataset.native = String(state.system.nativeMaterial);
  }, [state?.settings, state?.system]);
  const task = state?.task;
  if (!task) return null;
  const success = task.status === 'success',
    error = task.finished && !success;
  const percent = Math.round(task.progress || 0);
  return (
    <div
      className={`progress-pill ${state.exiting ? 'leaving' : ''} ${success ? 'success' : error ? 'failure' : ''}`}
      onPointerDown={(event) => {
        if (event.button !== 0 || (event.target as HTMLElement).closest('button')) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        dragging.current = true;
        void window.pill?.drag('start', { x: event.screenX, y: event.screenY });
      }}
      onPointerMove={() => {
        if (!dragging.current) return;
        cancelAnimationFrame(frame.current);
        frame.current = requestAnimationFrame(() => void window.pill?.drag('move'));
      }}
      onPointerUp={endDrag}
      onLostPointerCapture={endDrag}
      onPointerCancel={endDrag}
    >
      <div className="pill-icon">
        {success ? <Check /> : error ? <AlertCircle /> : <BookOpen />}
      </div>
      <div className="pill-body">
        <div className="pill-heading">
          <strong title={task.fileName}>{task.fileName}</strong>
          <span className="pill-count">
            {state.count > 1 ? `1/${state.count}` : state.preview ? '预览' : ''}
          </span>
        </div>
        <div className="pill-detail">
          <span>{stageLabel(task)}</span>
          <b className="tabular-nums">{percent}%</b>
        </div>
        <div
          className="pill-track"
          role="progressbar"
          aria-label="文献翻译进度"
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div style={{ transform: `scaleX(${percent / 100})` }}>{!task.finished && <i />}</div>
        </div>
      </div>
      <button
        className="pill-open"
        aria-label="打开主窗口"
        title="打开主窗口"
        onClick={() => window.pill?.open()}
      >
        <ArrowUpRight />
      </button>
    </div>
  );
}
