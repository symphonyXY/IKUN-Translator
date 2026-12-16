// 环境中心与上游检测的 IPC 数据契约。
type ZoteroProfile = {
  id: string;
  name: string;
  path: string;
  default: boolean;
  xpiPath: string;
  filePresent: boolean;
  fileVersion: string | null;
  registeredVersion: string | null;
  active: boolean;
  disabled: boolean;
  state: string;
};
type ZoteroState = {
  checkedAt: string;
  error?: string;
  installs: { path: string; version: string }[];
  running: { pid: number; path: string | null }[];
  bundled: { valid: boolean; version: string | null; error?: string };
  profiles: ZoteroProfile[];
  warnings: string[];
};
type EnvironmentSummary = { zotero: ZoteroState; service: EngineInfo };
type DiagnosticCheckStatus = 'pending' | 'checking' | 'green' | 'yellow' | 'red';
type DiagnosticCheck = {
  id: string;
  title: string;
  status: DiagnosticCheckStatus;
  detail: string;
  action: 'resources' | 'engine' | 'port' | 'copy' | 'zotero' | 'plugin' | 'data';
};
type DiagnosticProgress = {
  running: boolean;
  cancelled?: boolean;
  label: string;
  completed: number;
  total: number;
  checks: DiagnosticCheck[];
  service: EngineInfo;
  report?: DiagnosticReport;
};
type DiagnosticReport = {
  checkedAt: string;
  durationMs: number;
  cancelled?: boolean;
  service: EngineInfo;
  checks: DiagnosticCheck[];
  zotero: ZoteroState | null;
  port: {
    port: number;
    owners: { pid: number; name: string; owned: boolean }[];
    free: boolean;
    external: boolean;
    address: string;
  } | null;
  health: { ok: boolean; ms?: number };
  data: { writable: boolean; freeBytes: number } | null;
};
type PluginInstallResult = {
  requiresChoice: boolean;
  installed?: boolean;
  launched?: boolean;
  version?: string;
  message: string;
};
type UpstreamVerdict =
  | 'up-to-date'
  | 'no-action-needed'
  | 'plugin-unreleased'
  | 'update-recommended'
  | 'update-required';
type UpstreamCheckResult = {
  checkedAt: string;
  verdict: UpstreamVerdict;
  needsAppUpdate: boolean;
  headline: string;
  summary: string;
  appGuidance: string;
  local: {
    appVersion: string;
    upstreamCommit: string;
    pluginVersion: string;
  };
  upstream: {
    repo: string;
    aheadBy: number;
    status: string;
    truncated: boolean;
    historyRewritten: boolean;
    compareUrl: string;
    latestRelease: { tag: string; url: string; publishedAt: string | null } | null;
    categories: {
      dependency: string[];
      server: string[];
      plugin: string[];
      docs: string[];
      other: string[];
    };
    commits: { sha: string; message: string; date: string; url: string }[];
  };
  appRelease: {
    repo: string;
    available: boolean;
    latestVersion: string | null;
    url: string;
    publishedAt: string | null;
  };
  fromCache: boolean;
};
type AppUpdateStatus =
  | 'idle'
  | 'checking'
  | 'up-to-date'
  | 'available'
  | 'downloading'
  | 'verifying'
  | 'ready'
  | 'installing'
  | 'error';
type AppUpdateState = {
  status: AppUpdateStatus;
  currentVersion: string;
  portable: boolean;
  checkedAt: string | null;
  available: boolean;
  latestVersion: string | null;
  latestTag: string | null;
  releaseUrl: string;
  assetName: string | null;
  assetUrl: string | null;
  checksumUrl: string | null;
  downloadedBytes: number;
  totalBytes: number;
  percent: number;
  downloadedPath: string | null;
  verifiedSha256: string | null;
  message: string;
  error: string;
};
type AppUpdateInstallResult = {
  launched: boolean;
  portable: boolean;
  path: string;
  message: string;
};
