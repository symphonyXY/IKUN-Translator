// 编排桌面订阅与工作台操作；页面组件只接收所需状态和回调。
import { useEffect, useState } from 'react';
import type { Page, Theme, Material } from './types';
import { useWindowAppearance } from './use-window-appearance';
import { useEnvironment } from '../features/environment/use-environment';
export function useWorkbench() {
  const [page, setPage] = useState<Page>('overview');
  const [preferences, setPreferences] = useState<Preferences>({
    theme: 'system',
    material: 'standard',
    motion: 'normal',
    closeBehavior: 'tray',
    loginAtStartup: false,
    miniPill: true,
    notifications: true,
    pillPosition: null,
    port: 8890,
  });
  const { theme, material, motion, closeBehavior } = preferences;
  const { focused } = useWindowAppearance(preferences);
  const [engine, setEngine] = useState<EngineInfo>({
    status: 'stopped',
    port: 8890,
    message: '等待桌面服务',
    pid: null,
  });
  const environment = useEnvironment();
  const [busy, setBusy] = useState(false);
  const running = engine.status === 'running';
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState('');
  const [port, setPort] = useState('8890');
  const [record, setRecord] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const flash = (s: string) => {
    setNotice(s);
    window.setTimeout(() => setNotice(''), 5000);
  };
  const save = async (patch: Partial<Preferences>) => {
    try {
      const value = await window.desktop?.updateSettings(patch);
      if (value) setPreferences(value);
    } catch (error) {
      flash(String(error));
    }
  };
  const setTheme = (theme: Theme) => {
    void save({ theme });
  };
  const setMaterial = (material: Material) => {
    void save({ material });
  };
  const setMotion = (motion: string) => {
    void save({ motion: motion as Preferences['motion'] });
  };
  const setCloseBehavior = (closeBehavior: string) => {
    void save({ closeBehavior: closeBehavior as Preferences['closeBehavior'] });
  };
  useEffect(() => {
    let alive = true;
    const update = (v: Preferences) => {
      if (alive) setPreferences(v);
    };
    const off = window.desktop?.onSettings(update);
    window.desktop
      ?.getSettings()
      .then(update)
      .catch((error) => flash(String(error)));
    const errorOff = window.desktop?.onError(flash);
    return () => {
      alive = false;
      off?.();
      errorOff?.();
    };
  }, []);
  useEffect(() => {
    const focus = (id: string) => {
      if (id === 'preview') {
        setPage('settings');
        flash('胶囊与系统通知预览完成');
      } else {
        setQuery('');
        setRecord(id);
        setPage('tasks');
      }
    };
    const off = window.desktop?.onRecord(focus);
    window.desktop?.pendingRecord().then((id) => {
      if (id) focus(id);
    });
    return off;
  }, []);
  useEffect(() => {
    let active = true;
    const update = (value: EngineInfo) => {
      if (active) {
        setEngine(value);
      }
    };
    const unsubscribe = window.desktop?.onEngine(update);
    window.desktop?.getEngine().then(update);
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);
  useEffect(() => setPort(String(engine.port)), [engine.port]);
  const [activity, setActivity] = useState<BackendActivity>({ contact: null, tasks: [] });
  const [activityError, setActivityError] = useState('');
  useEffect(() => {
    let alive = true;
    const update = (result: BackendActivity) => {
      if (alive) {
        setActivity(result);
        setActivityError(result.unavailable || '');
      }
    };
    const off = window.desktop?.onActivity(update);
    window.desktop
      ?.getActivity()
      .then(update)
      .catch((error) => {
        if (alive) setActivityError(String(error));
      });
    return () => {
      alive = false;
      off?.();
    };
  }, []);
  useEffect(() => {
    if (page === 'tasks' && record) {
      const target = document.getElementById('task-' + record);
      target?.scrollIntoView({
        block: 'center',
        behavior: motion === 'off' ? 'instant' : 'smooth',
      });
      target?.focus({ preventScroll: true });
    }
  }, [record, page, activity.tasks.length, motion]);
  const cancel = async (id: string) => {
    try {
      const result = await window.desktop?.cancelTask(id);
      if (result) setActivity(result);
    } catch (error) {
      flash(String(error));
    }
  };
  const activeTasks = activity.tasks.filter((item) => !item.finished);
  const historyTasks = activity.tasks.filter(
    (t) =>
      t.finished &&
      `${t.fileName} ${t.service || ''} ${t.status}`
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const completed = activity.tasks.filter((t) => t.status === 'success').length;
  const failed = activity.tasks.filter((t) => ['failed', 'interrupted'].includes(t.status)).length;
  const openOutput = (id?: string) => {
    void window.desktop?.openOutput(id).catch((error) => flash(String(error)));
  };
  const preview = async () => {
    setPreviewing(true);
    try {
      await window.desktop?.preview();
      flash('正在预览：5 秒进度，完成态停留 2.5 秒');
    } catch (error) {
      flash(String(error));
    } finally {
      window.setTimeout(() => setPreviewing(false), 8000);
    }
  };
  const clearCache = () =>
    engineAction(async () => {
      const result = await window.desktop?.clearCache();
      if (result)
        flash(`已清理 ${result.files} 个临时文件 · ${(result.bytes / 1024 / 1024).toFixed(1)} MB`);
    });
  const contact = running && !activityError ? activity.contact : null;

  const engineAction = async (action: () => Promise<unknown> | undefined) => {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      flash(String(error));
    } finally {
      setBusy(false);
    }
  };

  return {
    page,
    setPage,
    preferences,
    theme,
    material,
    motion,
    closeBehavior,
    engine,
    environment,
    busy,
    running,
    query,
    setQuery,
    notice,
    port,
    setPort,
    focused,
    record,
    previewing,
    flash,
    save,
    setTheme,
    setMaterial,
    setMotion,
    setCloseBehavior,
    cancel,
    activeTasks,
    historyTasks,
    completed,
    failed,
    openOutput,
    preview,
    clearCache,
    contact,
    engineAction,
    activity,
    activityError,
  };
}
export type Workbench = ReturnType<typeof useWorkbench>;
