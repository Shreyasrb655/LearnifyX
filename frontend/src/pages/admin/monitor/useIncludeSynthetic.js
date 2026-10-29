import { useSearchParams } from 'react-router';

/** Whether to include synthetic students, kept in the URL (?synthetic=0 hides them; shown by default). */
export function useIncludeSynthetic() {
  const [params, setParams] = useSearchParams();
  const include = params.get('synthetic') !== '0';
  const setInclude = (value) =>
    setParams((p) => {
      if (value) p.delete('synthetic');
      else p.set('synthetic', '0');
      return p;
    }, { replace: true });
  return [include, setInclude];
}
