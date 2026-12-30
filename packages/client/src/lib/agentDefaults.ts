const STORAGE_KEY = 'multi-ide:new-agent';

/** Choices of the last agent created, offered again for the next one (in this browser). */
export interface AgentDefaults {
  preset?: string;
  custom?: string;
  /** Last model typed for each AI. */
  models?: Record<string, string>;
}

export function readAgentDefaults(): AgentDefaults {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as unknown;
    return value && typeof value === 'object' ? (value as AgentDefaults) : {};
  } catch {
    return {};
  }
}

export function saveAgentDefaults(defaults: AgentDefaults): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(defaults));
  } catch {
    // storage unavailable: the choices just won't be remembered
  }
}
