// 环境中心的 IPC 数据契约：真实检测结果与三色状态在概览和自检页共用。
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
type DiagnosticCheck = {
  id: string;
  title: string;
  status: 'green' | 'yellow' | 'red';
  detail: string;
  action: 'resources' | 'engine' | 'port' | 'copy' | 'zotero' | 'plugin' | 'data';
};
type DiagnosticReport = {
  checkedAt: string;
  durationMs: number;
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
