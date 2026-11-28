// 准备桌面发布副本，去掉开发验收入口和开发服务器 CSP。
import fs from 'node:fs/promises';
import path from 'node:path';
import { root } from '../release-utils.mjs';

export async function stageApp(temp, pkg) {
  const app = path.join(temp, 'app');
  await fs.mkdir(app);
  for (const name of ['electron', 'dist', 'assets/icons']) {
    await fs.cp(path.join(root, name), path.join(app, name), { recursive: true });
  }
  await fs.mkdir(path.join(app, 'build'));
  await fs.copyFile(path.join(root, 'build/icon.ico'), path.join(app, 'build/icon.ico'));
  const mainFile = path.join(app, 'electron/main.cjs');
  const main = (await fs.readFile(mainFile, 'utf8')).replace(
    /if\s*\(\s*process\.argv\.includes\(\s*'--(?:desktop|companion|environment|appearance)-test'\s*\)\s*\)\s*require\(\s*'\.\.\/scripts\/[^']+'\s*\)\(\{[\s\S]*?\}\);/g,
    '',
  );
  if (main.includes("require('../scripts/")) throw Error('生产副本仍引用开发脚本');
  await fs.writeFile(mainFile, main);
  const html = path.join(app, 'dist/index.html');
  await fs.writeFile(
    html,
    (await fs.readFile(html, 'utf8')).replace(
      "connect-src 'self' ws://127.0.0.1:5173 http://127.0.0.1:5173",
      "connect-src 'none'",
    ),
  );
  await fs.writeFile(
    path.join(app, 'package.json'),
    JSON.stringify(
      {
        name: pkg.name,
        version: pkg.version,
        license: pkg.license,
        productName: 'IKUN Translator',
        description: pkg.description,
        author: 'IKUN Translator contributors',
        main: 'electron/main.cjs',
      },
      null,
      2,
    ),
  );
  return app;
}
