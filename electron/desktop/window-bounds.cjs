// 多屏安全的窗口位置与尺寸纠偏；外接屏拔出或 DPI 变化时自动拉回可见工作区。

function overlapSize(a, b) {
  const w = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
  const h = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  return { w, h };
}

function isValidWindowBounds(value) {
  if (value === null) return true;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const { x, y, width, height, maximized } = value;
  const keys = Object.keys(value);
  if (keys.some((k) => !['x', 'y', 'width', 'height', 'maximized'].includes(k))) return false;
  return (
    Number.isInteger(x) &&
    Number.isInteger(y) &&
    Number.isInteger(width) &&
    Number.isInteger(height) &&
    Math.abs(x) < 100000 &&
    Math.abs(y) < 100000 &&
    width >= 320 &&
    width <= 16000 &&
    height >= 240 &&
    height <= 16000 &&
    (maximized === undefined || typeof maximized === 'boolean')
  );
}

/**
 * 校验并纠偏上次保存的窗口边界。
 * @param {object|null|undefined} saved 上次保存的边界
 * @param {Array<{workArea:{x:number,y:number,width:number,height:number}, isPrimary?:boolean}>} displays 已连接显示器列表
 * @param {{width:number,height:number,minWidth?:number,minHeight?:number}} fallback 默认与最小尺寸
 */
function clampWindowBounds(saved, displays, fallback) {
  const list = Array.isArray(displays) ? displays : [];
  const primary = list.find((d) => d.isPrimary)?.workArea ||
    list[0]?.workArea || { x: 0, y: 0, width: 1280, height: 800 };
  const minW = fallback.minWidth || 860;
  const minH = fallback.minHeight || 620;
  const rawW = Number.isFinite(saved?.width) ? Number(saved.width) : fallback.width;
  const rawH = Number.isFinite(saved?.height) ? Number(saved.height) : fallback.height;

  if (Number.isFinite(saved?.x) && Number.isFinite(saved?.y)) {
    const candidate = { x: Number(saved.x), y: Number(saved.y), width: rawW, height: rawH };
    const host = list.find((d) => {
      const ov = overlapSize(candidate, d.workArea);
      const topVisible =
        candidate.y >= d.workArea.y - 8 && candidate.y < d.workArea.y + d.workArea.height - 48;
      return topVisible && ov.w >= 120 && ov.h >= 60;
    });
    if (host) {
      const wa = host.workArea;
      const width = Math.max(minW, Math.min(candidate.width, wa.width));
      const height = Math.max(minH, Math.min(candidate.height, wa.height));
      return {
        x: Math.round(candidate.x),
        y: Math.round(Math.max(wa.y, candidate.y)),
        width: Math.round(width),
        height: Math.round(height),
        maximized: Boolean(saved?.maximized),
      };
    }
  }

  const width = Math.max(minW, Math.min(rawW, Math.max(minW, primary.width - 32)));
  const height = Math.max(minH, Math.min(rawH, Math.max(minH, primary.height - 32)));
  return {
    x: Math.round(primary.x + (primary.width - width) / 2),
    y: Math.round(primary.y + (primary.height - height) / 2),
    width: Math.round(width),
    height: Math.round(height),
    maximized: Boolean(saved?.maximized),
  };
}

module.exports = { clampWindowBounds, isValidWindowBounds };
