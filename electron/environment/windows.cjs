// 原生轻量探测 Windows 进程、Zotero 安装与端口；冷启动零 PowerShell，显著缩短打开耗时。
const { execFile, spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const path = require('node:path');
const net = require('node:net');

function makeAbortError() {
  const error = new Error('操作已取消');
  error.code = 'ABORT_ERR';
  return error;
}

function command(file, args, timeout = 20000, signal = null) {
  if (signal?.aborted) return Promise.reject(makeAbortError());
  return new Promise((resolve, reject) => {
    const child = execFile(
      file,
      args,
      { windowsHide: true, timeout, maxBuffer: 4 * 1024 * 1024, encoding: 'utf8' },
      (error, stdout) => {
        if (signal) signal.removeEventListener('abort', onAbort);
        if (signal?.aborted) return reject(makeAbortError());
        if (error) {
          const wrapped = Error('系统检测失败：' + error.message);
          wrapped.timedOut = Boolean(error.killed || error.code === 'ETIMEDOUT');
          return reject(wrapped);
        }
        resolve(stdout.trim());
      },
    );
    const onAbort = () => {
      try {
        child.kill();
      } catch {}
    };
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
  });
}

async function commandWithRetry(file, args, timeout = 25000, signal = null, retries = 1) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await command(file, args, timeout, signal);
    } catch (error) {
      if (error.code === 'ABORT_ERR' || !error.timedOut || attempt === retries) throw error;
    }
  }
}

async function powershell(script, { timeout = 25000, signal = null } = {}) {
  const output = await commandWithRetry(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      "[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new(); $ErrorActionPreference='Stop'; " +
        script,
    ],
    timeout,
    signal,
    1,
  );
  return JSON.parse(output || 'null');
}

const ZOTERO_INSTALL_CACHE_MS = 5 * 60 * 1000;
let zoteroCache = null;

const PE_PRODUCT_VERSION_KEY = Buffer.from('ProductVersion\0', 'utf16le');
const PE_FILE_VERSION_KEY = Buffer.from('FileVersion\0', 'utf16le');

function extractPeStringValue(buffer, keyBuf) {
  const idx = buffer.indexOf(keyBuf);
  if (idx === -1) return '';
  let pos = idx + keyBuf.length;
  while (pos + 1 < buffer.length && buffer.readUInt16LE(pos) === 0) pos += 2;
  let end = pos;
  while (end + 1 < buffer.length && buffer.readUInt16LE(end) !== 0 && end - pos < 128) end += 2;
  return buffer.subarray(pos, end).toString('utf16le').trim();
}

async function readExeVersionFast(exePath) {
  try {
    const buffer = await fs.readFile(exePath);
    return (
      extractPeStringValue(buffer, PE_PRODUCT_VERSION_KEY) ||
      extractPeStringValue(buffer, PE_FILE_VERSION_KEY) ||
      ''
    );
  } catch {
    return '';
  }
}

async function queryRegDefaultValue(key, signal = null) {
  try {
    const output = await command('reg.exe', ['query', key, '/ve'], 3000, signal);
    const match = output.match(/REG_(?:SZ|EXPAND_SZ)\s+(.+)$/m);
    if (!match) return '';
    return match[1].trim().replace(/^"(.*)"$/, '$1');
  } catch (error) {
    if (error.code === 'ABORT_ERR') throw error;
    return '';
  }
}

async function runningZoteroPids(signal = null) {
  const output = await command(
    'tasklist.exe',
    ['/FI', 'IMAGENAME eq zotero.exe', '/FO', 'CSV', '/NH'],
    5000,
    signal,
  );
  const pids = [];
  for (const line of output.split(/\r?\n/)) {
    const match = line.match(/^"zotero\.exe","(\d+)"/i);
    if (match) pids.push(Number(match[1]));
  }
  return pids;
}

async function probeZoteroNative(signal = null) {
  const appPathKeys = [
    'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\App Paths\\zotero.exe',
    'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\zotero.exe',
    'HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\App Paths\\zotero.exe',
  ];
  const standardCandidates = [
    process.env.ProgramFiles ? path.join(process.env.ProgramFiles, 'Zotero', 'zotero.exe') : '',
    process.env['ProgramFiles(x86)']
      ? path.join(process.env['ProgramFiles(x86)'], 'Zotero', 'zotero.exe')
      : '',
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Zotero', 'zotero.exe') : '',
  ].filter(Boolean);

  const [pids, ...regPaths] = await Promise.all([
    runningZoteroPids(signal),
    ...appPathKeys.map((key) => queryRegDefaultValue(key, signal)),
  ]);

  const seen = new Set();
  const candidates = [];
  for (const raw of [...regPaths, ...standardCandidates]) {
    if (!raw) continue;
    const resolved = path.resolve(raw);
    const lower = resolved.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      candidates.push(resolved);
    }
  }

  const installs = [];
  await Promise.all(
    candidates.map(async (candidate) => {
      try {
        const stat = await fs.stat(candidate);
        if (!stat.isFile()) return;
        const version = await readExeVersionFast(candidate);
        installs.push({ path: candidate, version });
      } catch {}
    }),
  );

  if (installs.length > 0) {
    const defaultPath = installs[0].path;
    return {
      running: pids.map((pid) => ({ pid, path: defaultPath })),
      installs,
    };
  }
  // 无运行实例且标准/App Paths 均未找到时，避免冷启动拉起慢速 PowerShell。
  if (pids.length === 0) {
    return null;
  }
  return null;
}

async function probeZotero(signal = null, { force = false } = {}) {
  const now = Date.now();
  if (!force && zoteroCache && now - zoteroCache.at < ZOTERO_INSTALL_CACHE_MS) {
    try {
      const pids = await runningZoteroPids(signal);
      if (pids.length === 0) {
        return { running: [], installs: zoteroCache.installs };
      }
      if (zoteroCache.installs.length > 0) {
        const defaultPath = zoteroCache.installs[0].path;
        const known = new Map(zoteroCache.running.map((item) => [item.pid, item.path]));
        return {
          running: pids.map((pid) => ({ pid, path: known.get(pid) || defaultPath })),
          installs: zoteroCache.installs,
        };
      }
    } catch (error) {
      if (error.code === 'ABORT_ERR') throw error;
    }
  }

  // 优先走 ~30ms 纯原生检测（reg.exe + fs + PE 版本头 + tasklist.exe），彻底避免开机拉起 PowerShell。
  try {
    const nativeResult = await probeZoteroNative(signal);
    if (nativeResult && nativeResult.installs.length > 0) {
      zoteroCache = {
        at: Date.now(),
        running: nativeResult.running,
        installs: nativeResult.installs,
      };
      return nativeResult;
    }
  } catch (error) {
    if (error.code === 'ABORT_ERR') throw error;
  }

  // 仅当非常规目录安装或无法通过标准路径定位时，才回退到全量 PowerShell 深度扫描。
  const result = await powershell(
    `
 $running=@(Get-CimInstance Win32_Process -Filter "Name='zotero.exe'" | ForEach-Object { @{pid=[int]$_.ProcessId;path=$_.ExecutablePath} });
 $paths=@($running | ForEach-Object {$_.path});
 foreach($key in @('HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\App Paths\\zotero.exe','HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\App Paths\\zotero.exe','HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\App Paths\\zotero.exe')){if(Test-Path -LiteralPath $key){$paths+=(Get-Item -LiteralPath $key).GetValue('')}}
 foreach($root in @('HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall','HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall','HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall')){if(Test-Path -LiteralPath $root){Get-ChildItem -LiteralPath $root | ForEach-Object {$v=Get-ItemProperty -LiteralPath $_.PSPath; if($v.DisplayName -like 'Zotero*' -and $v.InstallLocation){$paths+=Join-Path $v.InstallLocation 'zotero.exe'}}}}
 $paths+=@((Join-Path $env:ProgramFiles 'Zotero\\zotero.exe'),(Join-Path ([Environment]::GetEnvironmentVariable('ProgramFiles(x86)')) 'Zotero\\zotero.exe'),(Join-Path $env:LOCALAPPDATA 'Zotero\\zotero.exe'));
 $installs=@($paths | Where-Object {$_ -and (Test-Path -LiteralPath $_ -PathType Leaf)} | Select-Object -Unique | ForEach-Object { $v=[Diagnostics.FileVersionInfo]::GetVersionInfo($_); @{path=$_;version=$v.ProductVersion} });
 @{running=$running;installs=$installs} | ConvertTo-Json -Depth 5 -Compress`,
    { timeout: 25000, signal },
  );
  zoteroCache = {
    at: Date.now(),
    running: Array.isArray(result?.running) ? result.running : [],
    installs: Array.isArray(result?.installs) ? result.installs : [],
  };
  return result;
}

async function closeZotero() {
  // 仅请求正常关闭窗口，绝不 taskkill /F；用户取消退出或未保存时停止安装。
  return powershell(
    `$p=@(Get-Process -Name zotero -ErrorAction SilentlyContinue); $requested=0; foreach($item in $p){if($item.MainWindowHandle -ne 0){if($item.CloseMainWindow()){$requested++}}}; @{requested=$requested} | ConvertTo-Json -Compress`,
  );
}

function launchZotero(executable, profile) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, ['-profile', profile], {
      windowsHide: true,
      detached: true,
      stdio: 'ignore',
    });
    child.once('error', () => reject(Error('插件已写入，但 Zotero 未能启动，请手动启动')));
    child.once('spawn', () => {
      child.unref();
      resolve();
    });
  });
}

async function lookupProcessNamesByPid(pids, signal = null) {
  const map = new Map();
  if (!pids.length) return map;
  await Promise.all(
    pids.map(async (pid) => {
      try {
        const out = await command(
          'tasklist.exe',
          ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'],
          5000,
          signal,
        );
        const match = out.match(/^"([^"]+)","(\d+)"/m);
        if (match && Number(match[2]) === pid) {
          map.set(pid, match[1].replace(/\.exe$/i, ''));
        }
      } catch (error) {
        if (error.code === 'ABORT_ERR') throw error;
      }
    }),
  );
  return map;
}

async function portInfo(port, ownedPid, signal = null) {
  const output = await commandWithRetry('netstat.exe', ['-ano', '-p', 'tcp'], 15000, signal, 1);
  const owners = [];
  for (const line of output.split(/\r?\n/)) {
    const fields = line.trim().split(/\s+/);
    if (fields[0] !== 'TCP' || fields.length < 5) continue;
    const endpoint = fields[1],
      pid = Number(fields[4]);
    if (
      !endpoint.endsWith(':' + port) ||
      !['0.0.0.0', '127.0.0.1', '[::]', '[::1]'].includes(
        endpoint.slice(0, endpoint.lastIndexOf(':')),
      ) ||
      !/^LISTEN/i.test(fields[3])
    ) {
      continue;
    }
    if (!owners.some((item) => item.pid === pid))
      owners.push({ pid, name: '未知进程', owned: pid === ownedPid });
  }
  if (owners.length) {
    const names = await lookupProcessNamesByPid(
      owners.map((x) => x.pid),
      signal,
    );
    for (const owner of owners) {
      owner.name = names.get(owner.pid) || '未知进程（可能已退出）';
    }
  }
  let free = false;
  try {
    await available(port);
    free = true;
  } catch {}
  return {
    port,
    owners,
    free,
    external: owners.some((x) => !x.owned),
    address: `http://127.0.0.1:${port}`,
  };
}

async function available(port) {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen({ host: '127.0.0.1', port, exclusive: true }, () => server.close(resolve));
  });
}

async function findFreePort(current) {
  for (let offset = 1; offset <= 100; offset++) {
    const port = 1024 + ((current - 1024 + offset) % (65536 - 1024));
    try {
      await available(port);
      return port;
    } catch {}
  }
  throw Error('未找到空闲端口，请稍后重试');
}

module.exports = {
  command,
  commandWithRetry,
  powershell,
  probeZotero,
  probeZoteroNative,
  readExeVersionFast,
  closeZotero,
  launchZotero,
  portInfo,
  findFreePort,
};
