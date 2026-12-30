import { useCallback, useEffect, useState } from 'react';
import type { ShellInfo, ShellsResponse } from '@multi-ide/shared';
import { api } from './api';

const STORAGE_KEY = 'multi-ide:shell';

function readChoice(): string | undefined {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

/**
 * Shells the server can run (PowerShell, Git Bash… on Windows) and the one chosen for new
 * terminals and agents, remembered in this browser.
 */
export function useShells(): {
  shells: ShellInfo[];
  shell: string | undefined;
  setShell: (id: string) => void;
} {
  const [available, setAvailable] = useState<ShellsResponse>();
  const [choice, setChoice] = useState(readChoice);

  useEffect(() => {
    api.shells().then(setAvailable, () => setAvailable({ shells: [], default: '' }));
  }, []);

  const setShell = useCallback((id: string) => {
    setChoice(id);
    try {
      localStorage.setItem(STORAGE_KEY, id);
    } catch {
      // storage unavailable: the choice just won't persist
    }
  }, []);

  const shells = available?.shells ?? [];
  // A choice made on another machine may not exist here: fall back to the server's default.
  const shell = shells.some((s) => s.id === choice) ? choice : available?.default || undefined;
  return { shells, shell, setShell };
}
