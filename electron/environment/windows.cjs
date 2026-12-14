// 负责只读探测 Windows 进程、安装目录与端口；支持 AbortSignal 随时中断及冷启动瞬时超时重试。
const { execFile, spawn } = require('node:child_process');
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

async function probeZotero(signal = null) {
  return powershell(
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
    const rows = await powershell(
      `@(Get-Process -Id ${owners.map((x) => x.pid).join(',')} -ErrorAction SilentlyContinue | ForEach-Object { @{pid=[int]$_.Id;name=$_.ProcessName} }) | ConvertTo-Json -Compress`,
      { timeout: 20000, signal },
    );
    for (const owner of owners)
      owner.name = [rows].flat().find((x) => x?.pid === owner.pid)?.name || '未知进程（可能已退出）';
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
  closeZotero,
  launchZotero,
  portInfo,
  findFreePort,
};
