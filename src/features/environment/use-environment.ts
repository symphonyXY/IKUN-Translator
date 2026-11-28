// 共享环境快照，定时只读刷新 Zotero；昂贵的完整性校验仅由全面体检和导出触发。
import { useCallback, useEffect, useRef, useState } from 'react';
export function useEnvironment() {
  const [summary, setSummary] = useState<EnvironmentSummary | null>(null),
    [report, setReport] = useState<DiagnosticReport | null>(null),
    [checking, setChecking] = useState(false),
    [error, setError] = useState('');
  const alive = useRef(true),
    sequence = useRef(0),
    refreshing = useRef<Promise<void> | null>(null);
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
      } catch (error) {
        if (alive.current) setError(String(error));
      } finally {
        refreshing.current = null;
      }
    })();
    return refreshing.current;
  }, []);
  const run = useCallback(async () => {
    setChecking(true);
    sequence.current++;
    try {
      const value = await window.desktop?.runDiagnostics();
      if (value && alive.current) {
        setReport(value);
        if (value.zotero) setSummary({ zotero: value.zotero, service: value.service });
        setError('');
      }
    } catch (error) {
      if (alive.current) setError(String(error));
    } finally {
      if (alive.current) setChecking(false);
    }
  }, []);
  useEffect(() => {
    alive.current = true;
    void refresh();
    const timer = window.setInterval(() => {
      if (!document.hidden) void refresh();
    }, 15000);
    const focus = () => void refresh();
    window.addEventListener('focus', focus);
    return () => {
      alive.current = false;
      clearInterval(timer);
      window.removeEventListener('focus', focus);
    };
  }, [refresh]);
  return { summary, report, checking, error, refresh, run };
}
