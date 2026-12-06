import { useEffect, useState } from 'react';

/** True while the media query matches. Updates on rotate / resize. */
export function useMediaQuery(query: string): boolean {
  const get = () => typeof window !== 'undefined' && !!window.matchMedia?.(query).matches;
  const [m, setM] = useState(get);
  useEffect(() => {
    const mq = window.matchMedia(query); const on = () => setM(mq.matches);
    on(); mq.addEventListener('change', on); return () => mq.removeEventListener('change', on);
  }, [query]);
  return m;
}

/** Phones (narrower than Tailwind's `sm`, 640px). */
export const useIsPhone = () => useMediaQuery('(max-width: 639px)');
