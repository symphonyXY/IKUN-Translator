// 汇总可重建的应用、构建脚本和 AGPL 上游源码，不复制历史产物与临时脚本。
import fs from 'node:fs/promises';
import path from 'node:path';
import { root, run } from '../release-utils.mjs';
import { sourcePaths, reusableScripts } from './manifest.mjs';
const exclusions = new Set(['__pycache__', 'pip-cache', '.git']);
const sourceFilter = (source) => !exclusions.has(path.basename(source)) && !source.endsWith('.pyc');

export async function createSourcePackage(temp, runtime) {
  const source = path.join(temp, 'source');
  await fs.mkdir(source);
  for (const name of sourcePaths) {
    await fs.cp(path.join(root, name), path.join(source, name), {
      recursive: true,
      filter: sourceFilter,
    });
  }
  for (const name of reusableScripts) {
    const destination = path.join(source, 'scripts', name);
    await fs.mkdir(path.dirname(destination), { recursive: true });
    await fs.copyFile(path.join(root, 'scripts', name), destination);
  }
  const build = path.join(root, '.backend-build');
  for (const name of ['plugin', 'tools', 'LICENSE']) {
    await fs.cp(path.join(build, 'upstream', name), path.join(source, 'upstream', name), {
      recursive: true,
    });
  }
  await fs.cp(path.join(build, 'babeldoc-source'), path.join(source, 'upstream/BabelDOC'), {
    recursive: true,
    filter: sourceFilter,
  });
  for (const name of [
    'pdf2zh_next',
    'pdf2zh_next-2.10.2.dist-info',
    'babeldoc',
    'babeldoc-0.7.1.dist-info',
  ]) {
    await fs.cp(path.join(runtime, 'Lib/site-packages', name), path.join(source, 'engines', name), {
      recursive: true,
    });
  }
  const archive = path.join(temp, 'CORRESPONDING-SOURCE.zip');
  await run(path.join(root, 'resources/python-runtime/python.exe'), [
    '-I',
    '-B',
    '-c',
    'import pathlib,zipfile,sys; r=pathlib.Path(sys.argv[1]); z=zipfile.ZipFile(sys.argv[2],"w",zipfile.ZIP_DEFLATED); [z.write(p,p.relative_to(r)) for p in r.rglob("*") if p.is_file()]; z.close()',
    source,
    archive,
  ]);
  return archive;
}
