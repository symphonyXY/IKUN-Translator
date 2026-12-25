// 构建 64 位零中转多线程流式安装包：
// 1) 编译仅 ~16 KB 的原生 64 位 .NET 4.8 流式解压助手打入 NSIS（向导本体 ~300 KB，双击秒开）；
// 2) 将发布载荷按体积均衡切分为 6 路 Zstd 分片并行压缩；
// 3) 打包完成后将分片流 + 索引清单 + 24 字节尾标直接追加至 Setup.exe 尾部，实现零中转直释。
import fs from 'node:fs/promises';
import { createReadStream, createWriteStream } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { root, run, hash, walk, removeOwned } from '../release-utils.mjs';

const CSC_PATH = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe';
const SHARD_COUNT = 6;
const MAGIC = Buffer.from('IKUNZST1', 'ascii');

async function compileStreamExtractor(outExe) {
  const source = path.join(root, 'scripts', 'release', 'stream-extractor.cs');
  await fs.access(CSC_PATH);
  await run(CSC_PATH, [
    '/nologo',
    '/optimize+',
    '/platform:x64',
    '/target:exe',
    `/out:${outExe}`,
    source,
  ]);
}

async function linkOrCopy(src, dst) {
  await fs.mkdir(path.dirname(dst), { recursive: true });
  try {
    await fs.link(src, dst);
  } catch {
    await fs.copyFile(src, dst);
  }
}

async function buildBalancedShards(unpackedDir, workDir) {
  const allFiles = await walk(unpackedDir);
  const items = await Promise.all(
    allFiles.map(async (file) => ({
      file,
      rel: path.relative(unpackedDir, file).replaceAll('\\', '/'),
      size: (await fs.stat(file)).size,
    })),
  );
  // 收集全部相对子目录，安装期先一次性建好目录，彻底消除多路 tar.exe 并行 mkdir 竞态。
  const dirSet = new Set();
  for (const item of items) {
    let dir = path.posix.dirname(item.rel);
    while (dir && dir !== '.') {
      dirSet.add(dir);
      dir = path.posix.dirname(dir);
    }
  }
  const dirs = [...dirSet].sort((a, b) => a.length - b.length || a.localeCompare(b));

  // 按体积从大到小贪心装箱，使 6 路并行解压耗时尽量均衡。
  items.sort((a, b) => b.size - a.size || a.rel.localeCompare(b.rel));
  const shardCount = Math.min(SHARD_COUNT, Math.max(1, items.length));
  const buckets = Array.from({ length: shardCount }, (_, index) => ({
    index,
    bytes: 0,
    files: [],
  }));
  for (const item of items) {
    buckets.sort((a, b) => a.bytes - b.bytes || a.index - b.index);
    buckets[0].files.push(item);
    buckets[0].bytes += item.size;
  }
  const activeBuckets = buckets.filter((b) => b.files.length > 0).sort((a, b) => a.index - b.index);

  // 并行硬链接装填并调用 Windows 11 原生 64 位 tar.exe --zstd 并行压缩 6 路分片。
  const shards = await Promise.all(
    activeBuckets.map(async (bucket) => {
      const stageDir = path.join(workDir, `shard-${bucket.index}`);
      await fs.mkdir(stageDir, { recursive: true });
      for (const item of bucket.files) {
        await linkOrCopy(item.file, path.join(stageDir, item.rel));
      }
      const archive = path.join(workDir, `shard-${bucket.index}.tar.zst`);
      await run('tar.exe', [
        '--zstd',
        '--options',
        'zstd:compression-level=3',
        '-cf',
        archive,
        '-C',
        stageDir,
        '.',
      ]);
      const [stat, digest] = await Promise.all([fs.stat(archive), hash(archive)]);
      return { archive, length: stat.size, sha256: digest };
    }),
  );
  return { dirs, shards };
}

async function appendPayloadOverlay(setupExe, { dirs, shards }) {
  const baseStat = await fs.stat(setupExe);
  let cursor = baseStat.size;
  const manifestLines = [];
  for (const dir of dirs) {
    manifestLines.push(`D|${dir}`);
  }
  const writer = createWriteStream(setupExe, { flags: 'a' });
  writer.setMaxListeners(Math.max(32, shards.length * 4));
  try {
    for (const shard of shards) {
      manifestLines.push(`S|${cursor}|${shard.length}|${shard.sha256}`);
      await pipeline(createReadStream(shard.archive), writer, { end: false });
      cursor += shard.length;
    }
    const manifestOffset = cursor;
    const manifestBuf = Buffer.from(manifestLines.join('\n') + '\n', 'utf8');
    const footer = Buffer.alloc(24);
    MAGIC.copy(footer, 0);
    footer.writeBigInt64LE(BigInt(manifestOffset), 8);
    footer.writeBigInt64LE(BigInt(manifestBuf.length), 16);
    await new Promise((resolve, reject) => {
      writer.end(Buffer.concat([manifestBuf, footer]), (err) => (err ? reject(err) : resolve()));
    });
  } catch (error) {
    writer.destroy();
    throw error;
  }
}

export async function withFastNsisPayload(unpackedDir, setupExePath, task) {
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ikun-stream-payload-'));
  const payloadDir = path.join(workDir, 'nsis-stub');
  await fs.mkdir(payloadDir, { recursive: true });
  let built = null;
  const effectiveOptionComputed = async ([defines, commands]) => {
    if (!built) {
      const extractorExe = path.join(payloadDir, '.ikun-extract.exe');
      const [, shardResult] = await Promise.all([
        compileStreamExtractor(extractorExe),
        buildBalancedShards(unpackedDir, workDir),
      ]);
      built = shardResult;
    }
    // 仅将 16 KB 解压助手放进 NSIS 数据段，载荷挂在 EXE 尾部：
    // 1) 向导本体仅 ~300 KB，关闭 CRCCheck，双击瞬间秒开；
    // 2) 安装时零中转包落盘，全核多线程并行流式直释。
    defines.APP_BUILD_DIR = payloadDir;
    defines.APP_64 = null;
    delete defines.ZIP_COMPRESSION;
    delete defines.COMPRESSION_METHOD;
    delete defines.COMPRESS;
    commands.CRCCheck = 'off';
    commands.SetCompress = 'off';
    delete commands.SetCompressor;
    return false;
  };
  try {
    const result = await task(effectiveOptionComputed);
    if (!built) throw new Error('NSIS streaming payload was not prepared');
    await appendPayloadOverlay(setupExePath, built);
    return result;
  } finally {
    await removeOwned(workDir, os.tmpdir(), 'ikun-stream-payload-');
  }
}
