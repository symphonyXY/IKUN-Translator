// 仅过滤发布副本中的开发材料；不修改原始运行环境或删除运行依赖。
const testedPackages = new Set(['numpy', 'scipy', 'pandas', 'sklearn', 'networkx', 'joblib', 'onnx', 'skimage']);
export function includeRuntimePath(relative) {
 const parts = relative.replaceAll('\\', '/').split('/').filter(Boolean);
 if (parts.some(p => ['__pycache__', 'pip-cache', '.git'].includes(p))) return false;
 const name = parts.at(-1) || '';
 if (/\.(?:pyc|pyo)$/.test(name) || parts[0] === 'Scripts') return false;
 if (parts[0] === 'Lib' && parts[1] === 'site-packages') {
  const pkg = parts[2];
  // 保留 numpy.testing / scipy._lib 等公开帮助模块，只去掉明确的 tests 树。
  if (testedPackages.has(pkg) && parts.slice(3).includes('tests')) return false;
  if (pkg === 'gradio' && name.endsWith('.map')) return false;
 }
 return true;
}
