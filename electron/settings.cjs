// 桌面偏好单一事实来源：原子写盘、schema 迁移与损坏自愈备份。
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { isValidWindowBounds } = require('./desktop/window-bounds.cjs');

const SCHEMA_VERSION = 2;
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
    } else if (typeof value !== 'boolean') {
      throw Error('设置值无效：' + key);
    } else {
      result[key] = value;
    }
  }
  // 保持无级透度滑块与三档 material 字段双向一致，兼容旧调用方。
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
      // 旧版（schemaVersion 缺失）没有 glassOpacity 时按旧 material 映射一次。
      if (!('glassOpacity' in saved) && 'material' in saved) {
        this.value.glassOpacity = opacityFromMaterial(this.value.material);
      }
      this.value.schemaVersion = SCHEMA_VERSION;
    } catch (error) {
      if (error.code !== 'ENOENT') {
        // 损坏自愈：保留损坏副本备份，不阻塞启动。
        try {
          const stamp = new Date().toISOString().replace(/[:.]/g, '-');
          fs.copyFileSync(this.file, `${this.file}.corrupt.${stamp}.bak`);
        } catch {}
        this.loadError = '偏好文件损坏，已自动备份并使用默认设置恢复。';
      }
    }
  }

  /** 老版本曾把端口单独写在 dataDir/desktop.json；首次迁移后统一由 settings.json 管理。 */
  migrateLegacyPort(legacyFile) {
    if (this.existedOnLoad || this.loadError || !legacyFile) return false;
    try {
      const raw = JSON.parse(fs.readFileSync(legacyFile, 'utf8'));
      if (Number.isInteger(raw?.port) && raw.port >= 1024 && raw.port <= 65535) {
        this.update({ port: raw.port });
        return true;
      }
    } catch {}
    return false;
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
