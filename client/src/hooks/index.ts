import { useEffect, useState } from 'react';

/** Returns `value` after it has stopped changing for `delay` ms (search boxes). */
export function useDebounced<T>(value: T, delay = 350): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(id);
  }, [value, delay]);
  return debounced;
}

/** Sets the document title for the current page and restores the default on unmount. */
export function useTitle(title: string) {
  useEffect(() => {
    document.title = `${title} · WanderMatch`;
    return () => {
      document.title = 'WanderMatch — Plan Solo. Explore Together.';
    };
  }, [title]);
}
