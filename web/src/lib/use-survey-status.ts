import { useEffect, useState } from 'react';

export const surveyAccountPath = '/app/me?tab=account#survey';
export const surveyLoginPath = '/app/login?returnTo=%2Fapp%2Fsurvey';

type SurveyState = 'loading' | 'open' | 'completed' | 'error' | 'guest';

export function useSurveyStatus(userId?: string): SurveyState {
  const [result, setResult] = useState<{id: string; state: SurveyState}>();
  useEffect(() => {
    if (!userId) return;
    let request: AbortController | undefined;
    const refresh = async () => {
      request?.abort();
      const current = request = new AbortController();
      try {
        const r = await fetch('/api/survey/status', {cache: 'no-store', signal: current.signal});
        const data = await r.json();
        if (current.signal.aborted) return;
        if (r.status === 401) return setResult({id:userId, state:'guest'});
        if (!r.ok || typeof data.answered !== 'boolean') throw Error();
        setResult({id:userId, state: data.answered ? 'completed' : 'open'});
      } catch {
        if (!current.signal.aborted) setResult({id:userId, state:'error'});
      }
    };
    void refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('pageshow', refresh);
    return () => {
      request?.abort();
      window.removeEventListener('focus', refresh);
      window.removeEventListener('pageshow', refresh);
    };
  }, [userId]);
  return !userId ? 'guest' : result?.id === userId ? result.state : 'loading';
}
