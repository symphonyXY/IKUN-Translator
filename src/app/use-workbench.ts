// 编排桌面订阅、偏好更新、独立通知队列与工作台操作；页面组件只接收所需状态与回调。
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Page, Theme, Palette, Material } from './types';
import { useWindowAppearance } from './use-window-appearance';
import { useEnvironment } from '../features/environment/use-environment';

export type ToastItem = { id: number; text: string };

export function useWorkbench() {
  const [page, setPage] = useState<Page>('overview');
  const [preferences, setPreferences] = useState<Preferences>({
    theme: 'system',
    palette: 'graphite',
    material: 'standard',
    glassOpacity: 50,
    motion: 'normal',
    closeBehavior: 'tray',
    loginAtStartup: false,
    miniPill: true,
    notifications: true,
    pillPosition: null,
    port: 8890,
  });
  const { theme, palette, material, glassOpacity, motion, closeBehavior } = preferences;
  const { focused } = useWindowAppearance(preferences);
  const [engine, setEngine] = useState<EngineInfo>({
    status: 'stopped',
    phase: 'idle',
    port: 8890,
    message: '等待桌面服务',
    pid: null,
  });
  const environment = useEnvironment();
  const [busy, setBusy] = useState(false);
  const running = engine.status === 'running';
  const [query, setQuery] = useState('');
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastId = useRef(0);
  const [port, setPort] = useState('8890');
  const [record, setRecord] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [storage, setStorage] = useState<StorageInfo | null>(null);

  const flash = useCallback((text: string) => {
    const clean = text
      .replace(/^Error invoking remote method '[^']+':\s*/i, '')
      .replace(/^Error:\s*/i, '')
      .trim();
    if (!clean) return;
    const id = ++toastId.current;
    setToasts((prev) => [...prev.slice(-2), { id, text: clean }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4600);
  }, []);

  const save = useCallback(
    async (patch: Partial<Preferences>) => {
      // 乐观更新，避免滑块拖动和开关点击卡顿；落盘失败自动以最新值回滚。
      setPreferences((prev) => ({ ...prev, ...patch }));
      try {
        const value = await window.desktop?.updateSettings(patch);
        if (value) setPreferences(value);
      } catch (error) {
        flash(String(error));
        const latest = await window.desktop?.getSettings().catch(() => null);
        if (latest) setPreferences(latest);
      }
    },
    [flash],
  );

  const setTheme = (next: Theme) => void save({ theme: next });
  const setPalette = (next: Palette) => void save({ palette: next });
  const setMaterial = (next: Material) => void save({ material: next });
  const setGlassOpacity = (next: number) => void save({ glassOpacity: Math.round(next) });
  const setMotion = (next: string) => void save({ motion: next as Preferences['motion'] });
  const setCloseBehavior = (next: string) =>
    void save({ closeBehavior: next as Preferences['closeBehavior'] });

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
    const paperDownloadOff = window.desktop?.onPaperDownloaded?.((info) => {
      if (info?.fileName) flash(`已保存 ${info.fileName}`);
    });
    const storageOff = window.desktop?.onStorageChanged?.((info) => {
      if (alive && info) setStorage(info);
    });
    void window.desktop
      ?.getStorageInfo?.()
      .then((info) => {
        if (alive && info) setStorage(info);
      })
      .catch(() => {});
    return () => {
      alive = false;
      off?.();
      errorOff?.();
      paperDownloadOff?.();
      storageOff?.();
    };
  }, [flash]);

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
  }, [flash]);

  useEffect(() => {
    let active = true;
    const update = (value: EngineInfo) => {
      if (active) setEngine(value);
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

  const cancel = useCallback(
    async (id: string) => {
      try {
        const result = await window.desktop?.cancelTask(id);
        if (result) setActivity(result);
      } catch (error) {
        flash(String(error));
      }
    },
    [flash],
  );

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

  const openOutput = useCallback(
    (id?: string) => {
      void window.desktop?.openOutput(id).catch((error) => flash(String(error)));
    },
    [flash],
  );

  const copyAddress = useCallback(() => {
    void window.desktop
      ?.copyAddress()
      .then((addr) => {
        if (addr) flash('已复制 ' + addr);
      })
      .catch((error) => flash(String(error)));
  }, [flash]);

  const openExternal = useCallback(
    (url: string) => {
      void window.desktop?.openExternal(url).catch((error) => flash(String(error)));
    },
    [flash],
  );

  const engineAction = useCallback(
    async (action: () => Promise<unknown> | undefined) => {
      setBusy(true);
      try {
        await action();
      } catch (error) {
        flash(String(error));
      } finally {
        setBusy(false);
      }
    },
    [flash],
  );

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
      if (result) {
        flash(`已清理 ${result.files} 个临时文件 · ${(result.bytes / 1024 / 1024).toFixed(1)} MB`);
      }
    });

  const chooseDataDir = () =>
    engineAction(async () => {
      const result = await window.desktop?.chooseDataDir?.();
      if (!result || result.canceled) return;
      setStorage(result);
      if (result.changed) {
        flash(`数据与译文目录已切换为 ${result.dataDir}（原目录历史文件已保留）`);
      } else {
        flash('目录未变化');
      }
    });

  const resetDataDir = () =>
    engineAction(async () => {
      const result = await window.desktop?.resetDataDir?.();
      if (!result) return;
      setStorage(result);
      if (result.changed) {
        flash(`已恢复默认数据目录：${result.dataDir}（原目录历史文件已保留）`);
      }
    });

  const refreshView = useCallback(() => {
    void environment.refresh();
    void window.desktop?.getActivity().then((value) => {
      if (value) {
        setActivity(value);
        setActivityError(value.unavailable || '');
      }
    });
    flash('已刷新工作台状态');
  }, [environment, flash]);

  const contact = running && !activityError ? activity.contact : null;

  return {
    page,
    setPage,
    preferences,
    theme,
    palette,
    material,
    glassOpacity,
    motion,
    closeBehavior,
    engine,
    environment,
    busy,
    running,
    query,
    setQuery,
    toasts,
    notice: toasts[toasts.length - 1]?.text || '',
    port,
    setPort,
    focused,
    record,
    previewing,
    flash,
    save,
    setTheme,
    setPalette,
    setMaterial,
    setGlassOpacity,
    setMotion,
    setCloseBehavior,
    cancel,
    activeTasks,
    historyTasks,
    completed,
    failed,
    openOutput,
    copyAddress,
    openExternal,
    preview,
    clearCache,
    storage,
    chooseDataDir,
    resetDataDir,
    refreshView,
    contact,
    engineAction,
    activity,
    activityError,
  };
}

export type Workbench = ReturnType<typeof useWorkbench>;
