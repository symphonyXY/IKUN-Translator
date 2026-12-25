using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

// 64 位零中转多线程流式解压助手：直接从安装包 PE 尾部并行读取 Zstd 分片并流式喂给系统 tar.exe，
// 零中间压缩包落盘、内存实时 SHA-256 校验，并直接刷新 NSIS 真实百分比与速度进度条。
internal static class IkunStreamExtractor
{
    private const string Magic = "IKUNZST1";
    private const int FooterSize = 24;
    private const int BufferSize = 256 * 1024;

    private const uint PBM_SETRANGE32 = 0x0406;
    private const uint PBM_SETPOS = 0x0402;
    private const uint WM_SETTEXT = 0x000C;

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr FindWindowEx(IntPtr parent, IntPtr childAfter, string className, string windowTitle);

    [DllImport("user32.dll")]
    private static extern IntPtr GetDlgItem(IntPtr hDlg, int nIDDlgItem);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr SendMessage(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr SendMessage(IntPtr hWnd, uint msg, IntPtr wParam, string lParam);

    private sealed class Shard
    {
        public long Offset;
        public long Length;
        public string Sha256;
    }

    private static int Main(string[] args)
    {
        if (args.Length < 2)
        {
            Console.Error.WriteLine("Usage: ikun-extract.exe <setupExe> <installDir> [hwndParent]");
            return 2;
        }

        string setupExe = args[0];
        string installDir = args[1];
        IntPtr hwndParent = IntPtr.Zero;
        if (args.Length >= 3)
        {
            long rawHwnd;
            if (long.TryParse(args[2], NumberStyles.Integer, CultureInfo.InvariantCulture, out rawHwnd) && rawHwnd != 0)
            {
                hwndParent = new IntPtr(rawHwnd);
            }
        }

        try
        {
            List<string> dirs;
            List<Shard> shards;
            ReadManifest(setupExe, out dirs, out shards);
            if (shards.Count == 0)
            {
                Console.Error.WriteLine("No payload shards found in installer.");
                return 3;
            }

            Directory.CreateDirectory(installDir);
            foreach (string relDir in dirs)
            {
                if (string.IsNullOrEmpty(relDir)) continue;
                string full = Path.GetFullPath(Path.Combine(installDir, relDir));
                string rootFull = Path.GetFullPath(installDir);
                if (!rootFull.EndsWith(Path.DirectorySeparatorChar.ToString(), StringComparison.Ordinal))
                {
                    rootFull += Path.DirectorySeparatorChar;
                }
                if (!full.StartsWith(rootFull, StringComparison.OrdinalIgnoreCase))
                {
                    throw new InvalidDataException("Invalid directory entry in manifest: " + relDir);
                }
                Directory.CreateDirectory(full);
            }

            IntPtr progressHwnd = IntPtr.Zero;
            IntPtr statusHwnd = IntPtr.Zero;
            if (hwndParent != IntPtr.Zero)
            {
                IntPtr innerDlg = FindWindowEx(hwndParent, IntPtr.Zero, "#32770", null);
                if (innerDlg != IntPtr.Zero)
                {
                    progressHwnd = GetDlgItem(innerDlg, 1004);
                    statusHwnd = GetDlgItem(innerDlg, 1006);
                    if (progressHwnd != IntPtr.Zero)
                    {
                        SendMessage(progressHwnd, PBM_SETRANGE32, IntPtr.Zero, new IntPtr(100));
                        SendMessage(progressHwnd, PBM_SETPOS, new IntPtr(2), IntPtr.Zero);
                    }
                }
            }

            long totalBytes = 0;
            foreach (Shard s in shards) totalBytes += s.Length;
            long processedBytes = 0;
            Stopwatch sw = Stopwatch.StartNew();
            string tarExe = Path.Combine(Environment.SystemDirectory, "tar.exe");
            if (!File.Exists(tarExe))
            {
                Console.Error.WriteLine("System tar.exe not found: " + tarExe);
                return 4;
            }

            using (var cts = new CancellationTokenSource())
            {
                Thread uiThread = null;
                if (progressHwnd != IntPtr.Zero || statusHwnd != IntPtr.Zero)
                {
                    uiThread = new Thread(() =>
                    {
                        int lastPct = -1;
                        while (!cts.IsCancellationRequested)
                        {
                            long done = Interlocked.Read(ref processedBytes);
                            int pct = totalBytes > 0 ? (int)Math.Min(95, Math.Max(2, (done * 95L) / totalBytes)) : 50;
                            double sec = Math.Max(0.15, sw.Elapsed.TotalSeconds);
                            double mbps = (done / 1048576.0) / sec;
                            if (progressHwnd != IntPtr.Zero && pct != lastPct)
                            {
                                SendMessage(progressHwnd, PBM_SETPOS, new IntPtr(pct), IntPtr.Zero);
                                lastPct = pct;
                            }
                            if (statusHwnd != IntPtr.Zero)
                            {
                                string label = string.Format(
                                    CultureInfo.InvariantCulture,
                                    "正在并行释放离线组件 {0}% · {1:F0} MB/s…",
                                    pct,
                                    mbps);
                                SendMessage(statusHwnd, WM_SETTEXT, IntPtr.Zero, label);
                            }
                            Thread.Sleep(80);
                        }
                    }) { IsBackground = true };
                    uiThread.Start();
                }

                try
                {
                    int parallelism = Math.Min(shards.Count, Math.Max(2, Environment.ProcessorCount));
                    Parallel.ForEach(
                        shards,
                        new ParallelOptions { MaxDegreeOfParallelism = parallelism },
                        shard => ExtractShard(setupExe, tarExe, installDir, shard, ref processedBytes));
                }
                finally
                {
                    cts.Cancel();
                    if (uiThread != null) uiThread.Join(500);
                }
            }

            if (progressHwnd != IntPtr.Zero)
            {
                SendMessage(progressHwnd, PBM_SETPOS, new IntPtr(96), IntPtr.Zero);
            }
            if (statusHwnd != IntPtr.Zero)
            {
                SendMessage(statusHwnd, WM_SETTEXT, IntPtr.Zero, "离线组件释放完成，正在创建应用入口…");
            }
            return 0;
        }
        catch (AggregateException agg)
        {
            Exception inner = agg.Flatten().InnerException ?? agg;
            Console.Error.WriteLine(inner.Message);
            return 10;
        }
        catch (Exception ex)
        {
            Console.Error.WriteLine(ex.Message);
            return 11;
        }
    }

    private static void ReadManifest(string setupExe, out List<string> dirs, out List<Shard> shards)
    {
        dirs = new List<string>();
        shards = new List<Shard>();
        using (var fs = new FileStream(setupExe, FileMode.Open, FileAccess.Read, FileShare.Read))
        {
            if (fs.Length < FooterSize)
            {
                throw new InvalidDataException("Installer payload footer missing.");
            }
            fs.Seek(-FooterSize, SeekOrigin.End);
            byte[] footer = new byte[FooterSize];
            ReadExact(fs, footer, 0, FooterSize);
            string magic = Encoding.ASCII.GetString(footer, 0, 8);
            if (magic != Magic)
            {
                throw new InvalidDataException("Invalid installer payload signature.");
            }
            long manifestOffset = BitConverter.ToInt64(footer, 8);
            long manifestLength = BitConverter.ToInt64(footer, 16);
            if (manifestOffset <= 0 || manifestLength <= 0 || manifestOffset + manifestLength > fs.Length - FooterSize)
            {
                throw new InvalidDataException("Corrupt installer manifest bounds.");
            }
            fs.Seek(manifestOffset, SeekOrigin.Begin);
            byte[] manifestBytes = new byte[manifestLength];
            ReadExact(fs, manifestBytes, 0, (int)manifestLength);
            string text = Encoding.UTF8.GetString(manifestBytes);
            using (var reader = new StringReader(text))
            {
                string line;
                while ((line = reader.ReadLine()) != null)
                {
                    if (line.Length == 0) continue;
                    if (line.StartsWith("D|", StringComparison.Ordinal))
                    {
                        dirs.Add(line.Substring(2));
                    }
                    else if (line.StartsWith("S|", StringComparison.Ordinal))
                    {
                        string[] parts = line.Split('|');
                        if (parts.Length != 4) throw new InvalidDataException("Malformed shard entry.");
                        long offset = long.Parse(parts[1], CultureInfo.InvariantCulture);
                        long length = long.Parse(parts[2], CultureInfo.InvariantCulture);
                        string sha = parts[3].ToLowerInvariant();
                        if (offset <= 0 || length <= 0 || offset + length > manifestOffset)
                        {
                            throw new InvalidDataException("Shard range out of bounds.");
                        }
                        shards.Add(new Shard { Offset = offset, Length = length, Sha256 = sha });
                    }
                }
            }
        }
    }

    private static void ExtractShard(string setupExe, string tarExe, string installDir, Shard shard, ref long processedBytes)
    {
        var psi = new ProcessStartInfo
        {
            FileName = tarExe,
            Arguments = "--zstd -xf -",
            WorkingDirectory = installDir,
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
        };

        using (var proc = Process.Start(psi))
        {
            if (proc == null) throw new InvalidOperationException("Failed to start tar.exe");
            Task<string> stderrTask = proc.StandardError.ReadToEndAsync();
            Task<string> stdoutTask = proc.StandardOutput.ReadToEndAsync();

            string actualSha;
            using (var sha = SHA256.Create())
            using (var fs = new FileStream(setupExe, FileMode.Open, FileAccess.Read, FileShare.Read, BufferSize, FileOptions.SequentialScan))
            {
                fs.Seek(shard.Offset, SeekOrigin.Begin);
                byte[] buffer = new byte[BufferSize];
                long remaining = shard.Length;
                Stream stdin = proc.StandardInput.BaseStream;
                try
                {
                    while (remaining > 0)
                    {
                        int toRead = (int)Math.Min(buffer.Length, remaining);
                        int read = fs.Read(buffer, 0, toRead);
                        if (read <= 0) throw new EndOfStreamException("Unexpected EOF while reading installer payload.");
                        sha.TransformBlock(buffer, 0, read, null, 0);
                        stdin.Write(buffer, 0, read);
                        remaining -= read;
                        Interlocked.Add(ref processedBytes, read);
                    }
                    stdin.Flush();
                }
                finally
                {
                    proc.StandardInput.Close();
                }
                sha.TransformFinalBlock(new byte[0], 0, 0);
                actualSha = BitConverter.ToString(sha.Hash).Replace("-", "").ToLowerInvariant();
            }

            proc.WaitForExit();
            string stderr = stderrTask.GetAwaiter().GetResult();
            stdoutTask.GetAwaiter().GetResult();
            if (proc.ExitCode != 0)
            {
                throw new InvalidOperationException(
                    string.Format(CultureInfo.InvariantCulture, "tar.exe exited with code {0}: {1}", proc.ExitCode, stderr.Trim()));
            }
            if (!string.Equals(actualSha, shard.Sha256, StringComparison.OrdinalIgnoreCase))
            {
                throw new InvalidDataException("Installer payload SHA-256 verification failed.");
            }
        }
    }

    private static void ReadExact(Stream stream, byte[] buffer, int offset, int count)
    {
        int total = 0;
        while (total < count)
        {
            int read = stream.Read(buffer, offset + total, count - total);
            if (read <= 0) throw new EndOfStreamException("Unexpected end of installer file.");
            total += read;
        }
    }
}
