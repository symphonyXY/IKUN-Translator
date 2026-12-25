// 校验内置离线兜底字体完整存在；不再复制到 public/，由主进程只读协议直接复用 offline-assets。
import fs from 'node:fs/promises';
import path from 'node:path';
import { root, hash } from './release-utils.mjs';

const name = 'SourceHanSansCN-Regular.ttf';
const relative = '.cache/babeldoc/fonts/' + name;
const directory = path.join(root, 'resources/offline-assets');
const manifest = JSON.parse(await fs.readFile(path.join(directory, 'manifest.json'), 'utf8'));
const entry = manifest.files.find((x) => x.path.replaceAll('\\', '/') === relative);
const source = path.join(directory, 'home', relative);
if (!entry || (await hash(source)) !== entry.sha256) {
  throw Error('离线界面字体缺失或校验失败');
}
// 清理历史版本留在 public/assets/fonts/ 的 10 MB 重复副本，避免打进 dist/ 与 app.asar。
await fs.rm(path.join(root, 'public/assets/fonts'), { recursive: true, force: true });
