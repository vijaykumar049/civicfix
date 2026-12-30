import { useEffect, useState } from 'react';
import api from '../services/api';

export default function useAreas(enabled = true) {
  const [areas, setAreas] = useState(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    setError(false);
    api.get('/complaints/areas', { signal: controller.signal })
      .then(({data}) => setAreas(data.areas))
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [enabled, attempt]);
  return { areas, error, retry: () => setAttempt(n => n + 1) };
}
