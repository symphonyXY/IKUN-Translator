// 统一管理数据与偏好路径：有可写 D 盘时默认存于 D:\IKUN Translator Data，支持设置自定义目录；QA 模式严格隔离。
const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_DATA_FOLDER_NAME = 'IKUN Translator Data';
const PREFERRED_WINDOWS_DRIVE = 'D:\\';

function isDriveWritable(driveRoot = PREFERRED_WINDOWS_DRIVE) {
  try {
    if (!fs.existsSync(driveRoot)) return false;
    fs.accessSync(driveRoot, fs.constants.W_OK);
    if (typeof fs.statfsSync === 'function') {
      const stat = fs.statfsSync(driveRoot);
      if (!stat || !(stat.blocks > 0)) return false;
    }
    return true;
  } catch {
    return false;
  }
}

function normalizeCustomDataDir(rawPath) {
  if (typeof rawPath !== 'string') return null;
  const trimmed = rawPath.trim();
  if (!trimmed) return null;
  const resolved = path.resolve(trimmed);
  const parsed = path.parse(resolved);
  // 若用户直接选了磁盘根目录（如 D:\），自动收进子文件夹，避免把数据散落到盘符根目录。
  if (parsed.root.toLowerCase() === resolved.toLowerCase()) {
    return path.join(resolved, DEFAULT_DATA_FOLDER_NAME);
  }
  return resolved;
}

function isSameOrInside(candidate, target) {
  if (!candidate || !target) return false;
  const a = path.resolve(candidate).toLowerCase();
  const b = path.resolve(target).toLowerCase();
  return a === b || a.startsWith(b + path.sep);
}

function validateDataDirPath(rawPath, { resources = '', appPath = '' } = {}) {
  const normalized = normalizeCustomDataDir(rawPath);
  if (!normalized || !path.isAbsolute(normalized)) {
    throw Error('请选择有效的本地文件夹路径');
  }
  const lower = normalized.toLowerCase();
  if (/^[a-z]:\\windows(?:\\|$)/i.test(lower) || /^[a-z]:\\program files(?: \(x86\))?(?:\\|$)/i.test(lower)) {
    throw Error('为避免权限问题，请不要选择 Windows 系统目录或 Program Files 目录');
  }
  if (resources && (isSameOrInside(normalized, resources) || isSameOrInside(resources, normalized))) {
    throw Error('数据目录不能位于程序安装目录内部或包含程序目录，请另选文件夹');
  }
  if (appPath && (isSameOrInside(normalized, appPath) || isSameOrInside(appPath, normalized))) {
    throw Error('数据目录不能与程序运行目录重叠，请另选文件夹');
  }
  return normalized;
}

function computeDefaultDataDir(app, env = process.env, { probeDrive = isDriveWritable, platform = process.platform } = {}) {
  const fallbackLocal = path.join(env.LOCALAPPDATA || app.getPath('appData'), 'IKUN Translator');
  if (platform === 'win32' && probeDrive(PREFERRED_WINDOWS_DRIVE)) {
    return path.join(PREFERRED_WINDOWS_DRIVE, DEFAULT_DATA_FOLDER_NAME);
  }
  return fallbackLocal;
}

function readSavedCustomDataDir(preferencesDir) {
  try {
    const saved = JSON.parse(fs.readFileSync(path.join(preferencesDir, 'settings.json'), 'utf8'));
    if (saved && typeof saved.dataDir === 'string' && saved.dataDir.trim()) {
      return saved.dataDir.trim();
    }
  } catch {}
  return null;
}

function ensureWritableDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  fs.accessSync(dir, fs.constants.W_OK);
  return dir;
}

function dataPaths(app, env = process.env, _executable = process.execPath, qa = false, options = {}) {
  if (qa && env.IKUN_QA_DATA_DIR) {
    const dataDir = path.join(env.IKUN_QA_DATA_DIR, 'IKUN Translator');
    return {
      dataDir,
      defaultDataDir: dataDir,
      shellDataDir: dataDir,
      preferencesDir: path.join(dataDir, 'preferences'),
      isCustomDataDir: false,
      fallbackNotice: '',
    };
  }

  const preferencesDir = path.join(env.APPDATA || app.getPath('appData'), 'IKUN Translator');
  const fallbackLocal = path.join(env.LOCALAPPDATA || app.getPath('appData'), 'IKUN Translator');
  const shellDataDir = path.join(fallbackLocal, 'runtime-shell');
  const preferredDefault = computeDefaultDataDir(app, env, options);
  const savedCustom = options.customDataDir !== undefined ? options.customDataDir : readSavedCustomDataDir(preferencesDir);

  let effectiveDefault = preferredDefault;
  if (options.ensureWritable) {
    try {
      ensureWritableDir(effectiveDefault);
    } catch {
      effectiveDefault = fallbackLocal;
      try {
        ensureWritableDir(effectiveDefault);
      } catch {}
    }
  }

  let dataDir = effectiveDefault;
  let isCustomDataDir = false;
  let fallbackNotice = '';

  if (savedCustom) {
    try {
      const normalized = validateDataDirPath(savedCustom, options);
      if (options.ensureWritable) ensureWritableDir(normalized);
      dataDir = normalized;
      isCustomDataDir = normalized.toLowerCase() !== effectiveDefault.toLowerCase();
    } catch {
      dataDir = effectiveDefault;
      isCustomDataDir = false;
      fallbackNotice = `自定义数据目录暂不可用（${savedCustom}），已自动回退到 ${effectiveDefault}`;
    }
  }

  return {
    dataDir,
    defaultDataDir: effectiveDefault,
    shellDataDir,
    preferencesDir,
    isCustomDataDir,
    fallbackNotice,
  };
}

module.exports = {
  dataPaths,
  computeDefaultDataDir,
  normalizeCustomDataDir,
  validateDataDirPath,
  isDriveWritable,
  DEFAULT_DATA_FOLDER_NAME,
  PREFERRED_WINDOWS_DRIVE,
};
