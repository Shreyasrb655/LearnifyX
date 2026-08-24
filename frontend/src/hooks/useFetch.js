import { useState, useCallback, useEffect, useRef } from 'react';

export const useFetch = (fetchFunction, immediate = true, ...initialArgs) => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(immediate);
  const [error, setError] = useState(null);
  const argsRef = useRef(initialArgs);

  const execute = useCallback(
    async (...args) => {
      setLoading(true);
      setError(null);
      try {
        const responseData = await fetchFunction(...args);
        setData(responseData);
        return responseData;
      } catch (err) {
        setError(err);
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [fetchFunction]
  );

  useEffect(() => {
    if (immediate) {
      execute(...argsRef.current);
    }
  }, [execute, immediate]);

  return { data, loading, error, execute, setData };
};
