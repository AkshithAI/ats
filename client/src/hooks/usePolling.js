import { useState, useEffect, useCallback, useRef } from 'react';

/**
 * Hook for polling data at a regular interval.
 * Returns { data, loading, error, refetch }.
 *
 * Uses a ref to always call the latest fetchFn, avoiding stale closures
 * when the fetchFn captures changing dependencies (like jobId, searchId).
 */
export function usePolling(fetchFn, intervalMs = 10000) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Always keep the latest fetchFn in a ref to avoid stale closures
  const fetchRef = useRef(fetchFn);
  useEffect(() => {
    fetchRef.current = fetchFn;
  }, [fetchFn]);

  useEffect(() => {
    let mounted = true;

    const poll = async () => {
      try {
        const result = await fetchRef.current();
        if (mounted) {
          setData(result);
          setLoading(false);
          setError(null);
        }
      } catch (err) {
        if (mounted) {
          setError(err.message);
          setLoading(false);
        }
      }
    };

    // Reset loading state when the fetchFn changes (new resource)
    setLoading(true);
    setError(null);
    poll();
    const timer = setInterval(poll, intervalMs);

    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, [fetchFn, intervalMs]);

  const refetch = useCallback(async () => {
    try {
      const result = await fetchRef.current();
      setData(result);
      setError(null);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  return { data, loading, error, refetch };
}
