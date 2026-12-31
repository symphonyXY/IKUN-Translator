// 桌面偏好单一事实来源（全新 1.0.0 精简 Schema）：原子写盘与损坏自动备份自愈。
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { isValidWindowBounds } = require('./desktop/window-bounds.cjs');

const SCHEMA_VERSION = 1;
const defaults = Object.freeze({
  schemaVersion: SCHEMA_VERSION,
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
  windowBounds: null,
  dataDir: null,
  port: 8890,
});

function materialFromOpacity(opacity) {
  if (opacity <= 20) return 'clear';
  if (opacity >= 85) return 'solid';
  return 'standard';
}

function opacityFromMaterial(material) {
  if (material === 'clear') return 0;
  if (material === 'solid') return 100;
  return 50;
}

function validate(patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw Error('设置格式无效');
  const result = {};
  const enums = {
    theme: ['system', 'light', 'dark', 'eyecare'],
    palette: ['graphite', 'blue', 'indigo', 'teal'],
    material: ['clear', 'standard', 'solid'],
    motion: ['normal', 'off'],
    closeBehavior: ['tray', 'exit'],
  };
  for (const [key, value] of Object.entries(patch)) {
    if (!Object.hasOwn(defaults, key)) throw Error('未知设置');
    if (key === 'schemaVersion') {
      if (!Number.isInteger(value) || value < 1 || value > SCHEMA_VERSION)
        throw Error('设置值无效：' + key);
      result[key] = value;
    } else if (enums[key]) {
      if (!enums[key].includes(value)) throw Error('设置值无效：' + key);
      result[key] = value;
    } else if (key === 'glassOpacity') {
      if (!Number.isInteger(value) || value < 0 || value > 100) throw Error('设置值无效：' + key);
      result[key] = value;
    } else if (key === 'port') {
      if (!Number.isInteger(value) || value < 1024 || value > 65535)
        throw Error('设置值无效：' + key);
      result[key] = value;
    } else if (key === 'pillPosition') {
      if (
        value !== null &&
        !(
          value &&
          Number.isInteger(value.x) &&
          Number.isInteger(value.y) &&
          Math.abs(value.x) < 100000 &&
          Math.abs(value.y) < 100000
        )
      ) {
        throw Error('设置值无效：' + key);
      }
      result[key] = value ? { x: value.x, y: value.y } : null;
    } else if (key === 'windowBounds') {
      if (!isValidWindowBounds(value)) throw Error('设置值无效：' + key);
      result[key] = value
        ? {
            x: value.x,
            y: value.y,
            width: value.width,
            height: value.height,
            maximized: Boolean(value.maximized),
          }
        : null;
    } else if (key === 'dataDir') {
      if (
        value !== null &&
        !(typeof value === 'string' && value.trim().length > 0 && value.trim().length <= 512 && path.isAbsolute(value.trim()))
      ) {
        throw Error('设置值无效：' + key);
      }
      result[key] = value === null ? null : path.resolve(value.trim());
    } else if (typeof value !== 'boolean') {
      throw Error('设置值无效：' + key);
    } else {
      result[key] = value;
    }
  }
  if ('glassOpacity' in result && !('material' in result)) {
    result.material = materialFromOpacity(result.glassOpacity);
  } else if ('material' in result && !('glassOpacity' in result)) {
    result.glassOpacity = opacityFromMaterial(result.material);
  }
  return result;
}

class Settings extends EventEmitter {
  constructor(directory) {
    super();
    this.file = path.join(directory, 'settings.json');
    this.value = { ...defaults };
    this.existedOnLoad = false;
    try {
      const saved = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (!saved || typeof saved !== 'object' || Array.isArray(saved)) {
        throw new Error('偏好文件根结构不是对象');
      }
      this.existedOnLoad = true;
      for (const key of Object.keys(defaults)) {
        if (key in saved) {
          try {
            Object.assign(this.value, validate({ [key]: saved[key] }));
          } catch {}
        }
      }
      this.value.schemaVersion = SCHEMA_VERSION;
    } catch (error) {
      if (error.code !== 'ENOENT') {
        try {
          const stamp = new Date().toISOString().replace(/[:.]/g, '-');
          fs.copyFileSync(this.file, `${this.file}.corrupt.${stamp}.bak`);
        } catch {}
        this.loadError = '偏好文件损坏，已自动备份并使用默认设置恢复。';
      }
    }
  }

  snapshot() {
    return {
      ...this.value,
      pillPosition: this.value.pillPosition ? { ...this.value.pillPosition } : null,
      windowBounds: this.value.windowBounds ? { ...this.value.windowBounds } : null,
    };
  }

  update(patch) {
    const next = { ...this.value, ...validate(patch), schemaVersion: SCHEMA_VERSION };
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const temp = this.file + '.tmp';
    let fd;
    try {
      fd = fs.openSync(temp, 'w', 0o600);
      fs.writeFileSync(fd, JSON.stringify(next, null, 2));
      fs.fsyncSync(fd);
      fs.closeSync(fd);
      fd = undefined;
      fs.renameSync(temp, this.file);
    } finally {
      if (fd !== undefined) fs.closeSync(fd);
      if (fs.existsSync(temp)) fs.unlinkSync(temp);
    }
    this.value = next;
    this.existedOnLoad = true;
    this.emit('changed', this.snapshot());
    return this.snapshot();
  }
}

module.exports = {
  Settings,
  defaults,
  validate,
  SCHEMA_VERSION,
  materialFromOpacity,
  opacityFromMaterial,
};
