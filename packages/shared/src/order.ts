// Order of the agents' terminals, the same on the page and for the voice (« l'agent 2 »).

import type { AgentInfo } from './protocol.js';

/** The chef de projet first, the others in their order (creation). */
export function chefFirst<T extends Pick<AgentInfo, 'role'>>(agents: T[]): T[] {
  return [...agents].sort(
    (a, b) => Number(b.role?.leads === 'project') - Number(a.role?.leads === 'project'),
  );
}
