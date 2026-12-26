import { useCallback, useEffect, useState } from 'react';
import { RequestError } from './api';

export interface Resource<T> {
  data: T | null;
  /** The last loading error. The previous data is kept. */
  error: RequestError | null;
  reload: () => Promise<void>;
}

/** Loads data when the component appears and when the user returns to the app: another person or the bot may have changed it. */
export function useResource<T>(load: () => Promise<T>): Resource<T> {
  const [state, setState] = useState<{ data: T | null; error: RequestError | null }>({ data: null, error: null });

  const reload = useCallback(
    () =>
      load().then(
        (data) => setState({ data, error: null }),
        (error: unknown) =>
          setState((current) => ({
            data: current.data,
            error: error instanceof RequestError ? error : new RequestError('internal'),
          })),
      ),
    [load],
  );

  useEffect(() => {
    void reload();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void reload();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [reload]);

  return { ...state, reload };
}
