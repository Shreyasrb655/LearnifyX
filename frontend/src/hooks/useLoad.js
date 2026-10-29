import { useEffect, useState } from 'react';

/**
 * Runs `load` (a memoised async function) and tracks its result. When `load` changes (its inputs
 * changed) or reload() is called, the previous result is dropped and `loading` is true again, without
 * setting state synchronously inside the effect. Results of a superseded call are ignored.
 */
export function useLoad(load) {
  const [tick, setTick] = useState(0);
  const [result, setResult] = useState({ load: null, tick: -1, data: null, error: null });

  useEffect(() => {
    let current = true;
    load().then(
      (data) => current && setResult({ load, tick, data, error: null }),
      (error) => current && setResult({ load, tick, data: null, error })
    );
    return () => { current = false; };
  }, [load, tick]);

  const fresh = result.load === load && result.tick === tick;
  return {
    data: fresh ? result.data : null,
    error: fresh ? result.error : null,
    loading: !fresh,
    reload: () => setTick((t) => t + 1),
  };
}
