// 共享环境快照、实时分步体检进度/取消及手动上游仓库检测状态；昂贵校验绝不自动后台触发。
import { useCallback, useEffect, useRef, useState } from 'react';

function cleanErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  return raw
    .replace(/^Error invoking remote method '[^']+':\s*/i, '')
    .replace(/^Error:\s*/i, '')
    .trim();
}

export function useEnvironment() {
  const [summary, setSummary] = useState<EnvironmentSummary | null>(null);
  const [report, setReport] = useState<DiagnosticReport | null>(null);
  const [progress, setProgress] = useState<DiagnosticProgress | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');

  const [upstream, setUpstream] = useState<UpstreamCheckResult | null>(null);
  const [upstreamChecking, setUpstreamChecking] = useState(false);
  const [upstreamError, setUpstreamError] = useState('');

  const alive = useRef(true);
  const sequence = useRef(0);
  const refreshing = useRef<Promise<void> | null>(null);

  const refresh = useCallback(() => {
    if (refreshing.current) return refreshing.current;
    const request = sequence.current;
    refreshing.current = (async () => {
      try {
        const value = await window.desktop?.getEnvironment();
        if (value && alive.current && request === sequence.current) {
          setSummary(value);
          setError('');
        }
      } catch (err) {
        if (alive.current) setError(cleanErrorMessage(err));
      } finally {
        refreshing.current = null;
      }
    })();
    return refreshing.current;
  }, []);

  const run = useCallback(async () => {
    setChecking(true);
    setError('');
    sequence.current++;
    try {
      const value = await window.desktop?.runDiagnostics();
      if (value && alive.current) {
        if (!value.cancelled) {
          setReport(value);
          if (value.zotero) setSummary({ zotero: value.zotero, service: value.service });
        }
        setError('');
      }
    } catch (err) {
      if (alive.current) setError(cleanErrorMessage(err));
    } finally {
      if (alive.current) {
        setChecking(false);
      }
    }
  }, []);

  const cancel = useCallback(async () => {
    try {
      await window.desktop?.cancelDiagnostics();
    } catch {}
  }, []);

  const checkUpstream = useCallback(async (force = false) => {
    setUpstreamChecking(true);
    setUpstreamError('');
    try {
      const value = await window.desktop?.checkUpstream({ force });
      if (value && alive.current) {
        setUpstream(value);
      }
      return value ?? null;
    } catch (err) {
      if (alive.current) setUpstreamError(cleanErrorMessage(err));
      return null;
    } finally {
      if (alive.current) setUpstreamChecking(false);
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    const offProgress = window.desktop?.onDiagnosticsProgress((next) => {
      if (!alive.current) return;
      setProgress(next);
      if (!next.running && next.report && !next.cancelled) {
        setReport(next.report);
      }
    });
    void refresh();
    const timer = window.setInterval(() => {
      if (!document.hidden) void refresh();
    }, 15000);
    const onFocus = () => {
      if (!document.hidden) void refresh();
    };
    window.addEventListener('focus', onFocus);
    return () => {
      alive.current = false;
      offProgress?.();
      clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [refresh]);

  return {
    summary,
    report,
    progress,
    checking,
    error,
    refresh,
    run,
    cancel,
    upstream,
    upstreamChecking,
    upstreamError,
    checkUpstream,
  };
}
