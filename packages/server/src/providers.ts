import type { ProviderId, ProviderSettings } from '@multi-ide/shared';

/**
 * Providers that serve Claude Code in place of Anthropic (ADR-0036). Each one has an
 * Anthropic-compatible API: Claude Code keeps its tools, hooks and permissions, only the
 * address it talks to and the key it sends change, through its environment variables.
 */
export interface ProviderEntry {
  id: ProviderId;
  name: string;
  url: string;
  urlEditable?: boolean;
  /** Key sent when none is needed (Ollama asks for one and ignores it). */
  fixedKey?: string;
  needsModel?: boolean;
  /** Other variables its documentation asks for. */
  env?: Record<string, string>;
  site: string;
  note: string;
}

export const PROVIDERS: readonly ProviderEntry[] = [
  {
    id: 'deepseek',
    name: 'DeepSeek',
    url: 'https://api.deepseek.com/anthropic',
    site: 'https://platform.deepseek.com/api_keys',
    note: 'Le moins cher : opus devient DeepSeek V4 Pro, sonnet et haiku V4 Flash (10 à 50 fois moins cher qu’Opus). Serveurs en Chine : pas pour du code qui touche à des données personnelles.',
  },
  {
    id: 'kimi',
    name: 'Kimi (Moonshot)',
    url: 'https://api.moonshot.ai/anthropic',
    env: { ENABLE_TOOL_SEARCH: 'false' },
    site: 'https://platform.moonshot.ai/console/api-keys',
    note: 'Le plus proche de Claude en qualité, environ 40 % moins cher qu’Opus. Modèle conseillé : kimi-k3[1m]. Serveurs en Chine.',
  },
  {
    id: 'glm',
    name: 'GLM (Z.ai)',
    url: 'https://api.z.ai/api/anthropic',
    env: { API_TIMEOUT_MS: '3000000' },
    site: 'https://z.ai/manage-apikey/apikey-list',
    note: 'Bon rapport qualité-prix, avec un abonnement « Coding Plan ». Sans modèle choisi, Z.ai prend son dernier GLM. Serveurs en Chine.',
  },
  {
    id: 'ollama',
    name: 'Ollama (sur ce PC)',
    url: 'http://localhost:11434',
    urlEditable: true,
    fixedKey: 'ollama',
    needsModel: true,
    site: 'https://ollama.com/download',
    note: 'Gratuit et rien ne sort du PC, mais il faut une bonne carte graphique (environ 18 Go pour qwen3-coder:30b). Téléchargez le modèle avec « ollama pull », puis donnez son nom ici.',
  },
];

/** What Réglages > Fournisseurs keeps for a provider (in reglages.json, owner only). */
export interface StoredProvider {
  key?: string;
  model?: string;
  url?: string;
  roles?: string[];
}

export function findProvider(id: string | undefined): ProviderEntry | undefined {
  return PROVIDERS.find((p) => p.id === id);
}

/** Ready to serve agents: its key and model are there when it needs them. */
export function providerReady(entry: ProviderEntry, stored: StoredProvider = {}): boolean {
  return Boolean((entry.fixedKey || stored.key) && (!entry.needsModel || stored.model));
}

export function providerSettings(
  entry: ProviderEntry,
  stored: StoredProvider = {},
): ProviderSettings {
  return {
    id: entry.id,
    name: entry.name,
    url: stored.url || entry.url,
    urlEditable: Boolean(entry.urlEditable),
    needsKey: !entry.fixedKey,
    key: Boolean(stored.key),
    hint: stored.key ? `…${stored.key.slice(-4)}` : undefined,
    model: stored.model,
    needsModel: Boolean(entry.needsModel),
    ready: providerReady(entry, stored),
    roles: stored.roles ?? [],
    site: entry.site,
    note: entry.note,
  };
}

/**
 * Variables of the terminal of an agent served by this provider. `null` removes a variable:
 * the Anthropic key of the PC must never be sent to another provider (Claude Code would prefer
 * it to the provider's token).
 */
export function providerEnv(
  entry: ProviderEntry,
  stored: StoredProvider = {},
): Record<string, string | null> {
  const env: Record<string, string | null> = {
    ...entry.env,
    ANTHROPIC_BASE_URL: stored.url || entry.url,
    ANTHROPIC_AUTH_TOKEN: stored.key || entry.fixedKey || '',
    ANTHROPIC_API_KEY: null,
  };
  // One model for every name Claude Code may ask for (opus, sonnet, haiku, its sub-agents).
  if (stored.model) {
    for (const name of [
      'ANTHROPIC_MODEL',
      'ANTHROPIC_DEFAULT_OPUS_MODEL',
      'ANTHROPIC_DEFAULT_SONNET_MODEL',
      'ANTHROPIC_DEFAULT_HAIKU_MODEL',
      'CLAUDE_CODE_SUBAGENT_MODEL',
    ]) {
      env[name] = stored.model;
    }
  }
  return env;
}
