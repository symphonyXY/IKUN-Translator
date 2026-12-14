// 只筛选发布副本，并为实际携带的运行库重新生成完整性清单。
import fs from 'node:fs/promises';
import path from 'node:path';
import { root, hash, walk } from '../release-utils.mjs';
import { includeRuntimePath } from '../runtime-filter.mjs';
import { resourceNames } from './manifest.mjs';

export async function stageResources(temp) {
  const resources = path.join(temp, 'resources');
  await fs.mkdir(resources);
  let excludedFiles = 0;
  for (const name of resourceNames) {
    await fs.cp(path.join(root, 'resources', name), path.join(resources, name), {
      recursive: true,
      filter(source) {
        const relative = path.relative(path.join(root, 'resources/python-runtime'), source);
        const keep = includeRuntimePath(relative);
        if (!keep) excludedFiles++;
        return keep;
      },
    });
  }
  const runtime = path.join(resources, 'python-runtime');
  const files = [];
  for (const file of await walk(runtime)) {
    files.push({
      path: path.relative(runtime, file).replaceAll('\\', '/'),
      size: (await fs.stat(file)).size,
      sha256: await hash(file),
    });
  }
  files.sort((a, b) => a.path.localeCompare(b.path));
  await fs.writeFile(
    path.join(resources, 'runtime-integrity.json'),
    JSON.stringify({ python: '3.12', files }, null, 2) + '\n',
  );
  return { resources, runtime, runtimeFiles: files.length, excludedFiles };
}
