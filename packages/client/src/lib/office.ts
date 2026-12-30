import { useCallback, useState } from 'react';

const STORAGE_KEY = 'polyagent:bureau';

/** The office view instead of the terminals (ADR-0099), remembered in this browser. */
export function useOffice(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) === 'oui';
    } catch {
      return false;
    }
  });
  const change = useCallback((next: boolean) => {
    setOn(next);
    try {
      if (next) localStorage.setItem(STORAGE_KEY, 'oui');
      else localStorage.removeItem(STORAGE_KEY);
    } catch {
      // storage unavailable: the choice lasts as long as the page
    }
  }, []);
  return [on, change];
}
