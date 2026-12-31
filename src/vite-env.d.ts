/// <reference types="vite/client" />
type SystemInfo = {
  nativeMaterial: boolean;
  dark: boolean;
  highContrast: boolean;
  reducedTransparency: boolean;
};
type TranslationTask = {
  taskId: string;
  fileName: string;
  status: string;
  message?: string;
  progress?: number;
  service?: string;
  finished: boolean;
  active: boolean;
  startTime?: string;
  endTime?: string;
  hasOutput?: boolean;
};
type BackendActivity = {
  contact: { at: string; route: string } | null;
  tasks: TranslationTask[];
  unavailable?: string;
  connection?: 'offline' | 'connecting' | 'connected' | 'reconnecting';
};
type Palette = 'graphite' | 'blue' | 'indigo' | 'teal';
type Preferences = {
  schemaVersion?: number;
  theme: 'system' | 'light' | 'dark' | 'eyecare';
  palette: Palette;
  material: 'clear' | 'standard' | 'solid';
  glassOpacity: number;
  motion: 'normal' | 'off';
  closeBehavior: 'tray' | 'exit';
  loginAtStartup: boolean;
  miniPill: boolean;
  notifications: boolean;
  pillPosition: { x: number; y: number } | null;
  windowBounds?: {
    x: number;
    y: number;
    width: number;
    height: number;
    maximized?: boolean;
  } | null;
  dataDir?: string | null;
  port: number;
};
type StorageInfo = {
  dataDir: string;
  defaultDataDir: string;
  isCustom: boolean;
  isPreferredDrive: boolean;
  outputDir: string;
  omniOutputDir: string;
};
type StorageChangeResult = StorageInfo & {
  canceled?: boolean;
  changed?: boolean;
};
type PillState = {
  task: TranslationTask | null;
  count: number;
  settings: Preferences;
  system: SystemInfo;
  exiting: boolean;
  preview: boolean;
};
type EngineInfo = {
  status: 'stopped' | 'starting' | 'running' | 'stopping' | 'error';
  phase?: 'idle' | 'preparing-assets' | 'booting' | 'ready' | 'stopping' | 'error';
  port: number;
  message: string;
  pid: number | null;
  version?: string;
  python?: string;
  engineVersion?: string;
  omniPaper?: boolean;
};
type PaperViewState = {
  status: 'offline' | 'loading' | 'ready' | 'error';
  url?: string;
  message?: string;
};
type PaperDownloadNotice = {
  fileName: string;
  filePath?: string;
};
interface Window {
  pill?: {
    get: () => Promise<PillState>;
    onChange: (cb: (v: PillState) => void) => () => void;
    open: () => Promise<void>;
    drag: (phase: 'start' | 'move' | 'end', point?: { x: number; y: number }) => Promise<void>;
  };
  desktop?: {
    windowControl: (action: 'minimize' | 'maximize' | 'close') => Promise<void>;
    getWindowMaximized?: () => Promise<boolean>;
    onWindowMaximized?: (cb: (maximized: boolean) => void) => () => void;
    copyText: (text: string) => Promise<boolean>;
    openExternal: (url: string) => Promise<boolean>;
    getSystem: () => Promise<SystemInfo>;
    onSystem: (cb: (v: SystemInfo) => void) => () => void;
    getEngine: () => Promise<EngineInfo>;
    getActivity: () => Promise<BackendActivity>;
    cancelTask: (id: string) => Promise<BackendActivity>;
    getEnvironment: () => Promise<EnvironmentSummary>;
    runDiagnostics: () => Promise<DiagnosticReport>;
    cancelDiagnostics: () => Promise<{ cancelled: boolean }>;
    onDiagnosticsProgress: (cb: (progress: DiagnosticProgress) => void) => () => void;
    checkUpstream: (options?: { force?: boolean }) => Promise<UpstreamCheckResult>;
    getAppUpdate: () => Promise<AppUpdateState>;
    checkAppUpdate: (options?: { force?: boolean }) => Promise<AppUpdateState>;
    downloadAppUpdate: () => Promise<AppUpdateState>;
    cancelAppUpdate: () => Promise<{ cancelled: boolean }>;
    installAppUpdate: () => Promise<AppUpdateInstallResult>;
    openAppUpdateFile: () => Promise<boolean>;
    onAppUpdateProgress: (cb: (state: AppUpdateState) => void) => () => void;
    getRecentLogs: () => Promise<string>;
    exportDiagnostics: () => Promise<{ canceled: boolean; file?: string; bytes?: number }>;
    switchFreePort: () => Promise<{ service: EngineInfo; message: string }>;
    copyAddress: () => Promise<string>;
    openEnvironmentFolder: (kind: 'data' | 'resources') => Promise<void>;
    repairResources: (
      kind: 'python' | 'assets' | 'plugin',
    ) => Promise<{ canceled: boolean; message?: string; repaired?: number }>;
    installPlugin: (value: {
      profileId: string;
      mode: 'offline' | 'close-restart';
    }) => Promise<PluginInstallResult>;
    launchZotero: (profileId: string) => Promise<string>;
    startEngine: () => Promise<EngineInfo>;
    stopEngine: () => Promise<EngineInfo>;
    restartEngine: () => Promise<EngineInfo>;
    setPort: (port: number) => Promise<EngineInfo>;
    onEngine: (cb: (v: EngineInfo) => void) => () => void;
    openLogs: () => Promise<string>;
    showPlugin: () => Promise<void>;
    getSettings: () => Promise<Preferences>;
    updateSettings: (value: Partial<Preferences>) => Promise<Preferences>;
    openOutput: (id?: string) => Promise<void>;
    clearCache: () => Promise<{ bytes: number; files: number }>;
    preview: () => Promise<{ duration: number }>;
    pendingRecord: () => Promise<string | null>;
    onActivity: (cb: (value: BackendActivity) => void) => () => void;
    onSettings: (cb: (value: Preferences) => void) => () => void;
    onRecord: (cb: (id: string) => void) => () => void;
    onError: (cb: (message: string) => void) => () => void;
    syncPaperView?: (options: {
      visible: boolean;
      bounds?: { x: number; y: number; width: number; height: number };
    }) => Promise<{ visible: boolean; url?: string }>;
    reloadPaperView?: () => Promise<boolean>;
    openPaperInBrowser?: () => Promise<string>;
    openPaperOutput?: () => Promise<void>;
    onPaperState?: (cb: (state: PaperViewState) => void) => () => void;
    onPaperDownloaded?: (cb: (info: PaperDownloadNotice) => void) => () => void;
    getStorageInfo?: () => Promise<StorageInfo | null>;
    chooseDataDir?: () => Promise<StorageChangeResult>;
    resetDataDir?: () => Promise<StorageChangeResult>;
    onStorageChanged?: (cb: (info: StorageInfo) => void) => () => void;
  };
}

declare const __APP_VERSION__: string;
