import type { EngineId, MyAi, MyAiAccess, MyAiKind, MyAiKindInfo } from '@multi-ide/shared';
import { findProvider, providerEnv } from './providers.js';

/**
 * « Mes IA » (ADR-0069): the AIs the person adds, one by one, each paid by its subscription or a
 * key. Polyagent knows which tool runs behind each (Claude Code, Codex, OpenCode) and with which
 * variables: the person never picks an « engine ». The order of the list is the order of backup.
 */

export const MY_AI_KINDS: readonly MyAiKindInfo[] = [
  {
    kind: 'claude',
    name: 'Claude',
    engine: 'claude',
    access: ['abonnement', 'cle'],
    urlEditable: false,
    needsModel: false,
    site: 'https://console.anthropic.com/settings/keys',
    note: 'Par l’abonnement connecté dans Claude Code (« claude » dans un terminal), ou par une clé API Anthropic, payée à l’usage.',
  },
  {
    kind: 'codex',
    name: 'Codex (OpenAI)',
    engine: 'codex',
    access: ['abonnement', 'cle'],
    urlEditable: false,
    needsModel: false,
    site: 'https://platform.openai.com/api-keys',
    note: 'Par l’abonnement ChatGPT (« codex login » dans un terminal), ou par une clé API OpenAI, payée à l’usage.',
  },
  {
    kind: 'opencode',
    name: 'OpenCode',
    engine: 'opencode',
    access: ['abonnement'],
    urlEditable: false,
    needsModel: false,
    site: 'https://opencode.ai',
    note: 'Libre, presque tous les modèles : ses fournisseurs se connectent par « opencode auth login ».',
  },
  ...(['deepseek', 'kimi', 'glm'] as const).map((kind): MyAiKindInfo => ({
    kind,
    name: findProvider(kind)!.name,
    engine: 'claude',
    access: ['cle'],
    urlEditable: false,
    needsModel: false,
    site: findProvider(kind)!.site,
    note: `${findProvider(kind)!.note} Servi par Claude Code.`,
  })),
  {
    kind: 'ollama',
    name: 'Ollama',
    engine: 'claude',
    access: ['local'],
    urlEditable: true,
    needsModel: true,
    site: findProvider('ollama')!.site,
    note: `${findProvider('ollama')!.note} Servi par Claude Code.`,
  },
];

export function kindInfo(kind: string | undefined): MyAiKindInfo | undefined {
  return MY_AI_KINDS.find((k) => k.kind === kind);
}

/** What `reglages.json` keeps of an AI; its key goes to the keychain as `ia:<id>`. */
export interface StoredAi {
  id: string;
  kind: MyAiKind;
  name: string;
  access: MyAiAccess;
  key?: string;
  url?: string;
  model?: string;
  paused?: boolean;
}

/** The variable Codex reads an OpenAI key from, in an agent's terminal only. */
export const CODEX_KEY_VARIABLE = 'POLYAGENT_OPENAI_KEY';
/** The variable Claude Code's key helper reads an Anthropic key from. */
export const CLAUDE_KEY_VARIABLE = 'POLYAGENT_ANTHROPIC_KEY';

/**
 * Variables of the terminal of an agent this AI serves. `null` removes one: a key of the PC must
 * never reach another AI, and a subscription must not be overridden by a stray key.
 */
export function aiEnv(ai: StoredAi): Record<string, string | null> {
  if (ai.kind === 'claude') {
    return ai.access === 'cle' && ai.key
      ? { [CLAUDE_KEY_VARIABLE]: ai.key, ANTHROPIC_API_KEY: null, ANTHROPIC_AUTH_TOKEN: null }
      : { ANTHROPIC_API_KEY: null, ANTHROPIC_AUTH_TOKEN: null, ANTHROPIC_BASE_URL: null };
  }
  if (ai.kind === 'codex') {
    return ai.access === 'cle' && ai.key
      ? { [CODEX_KEY_VARIABLE]: ai.key, OPENAI_API_KEY: null }
      : { OPENAI_API_KEY: null };
  }
  if (ai.kind === 'opencode') return {};
  const entry = findProvider(ai.kind)!;
  return providerEnv(entry, { key: ai.key, url: ai.url, model: ai.model });
}

/** What the agent's tool needs to use the key (Claude Code's helper, Codex's provider). */
export function usesKey(ai: StoredAi | undefined): 'claude' | 'codex' | undefined {
  if (!ai || ai.access !== 'cle' || !ai.key) return undefined;
  if (ai.kind === 'claude') return 'claude';
  if (ai.kind === 'codex') return 'codex';
  return undefined;
}

/** What is known of the PC to say whether an AI can serve now. */
export interface AiChecks {
  hasProgram: (name: string) => Promise<boolean>;
  /** How Codex is signed in (`chatgpt`, `apikey`), or nothing. */
  codexLogin: () => Promise<string | undefined>;
  /** OpenCode's providers signed in. */
  opencodeLogins: () => Promise<string[]>;
}

const PROGRAMS: Record<EngineId, string> = {
  claude: 'claude',
  codex: 'codex',
  opencode: 'opencode',
};

/** The AI as the page shows it: ready or what it lacks; never its key. */
export async function describeAi(ai: StoredAi, checks: AiChecks): Promise<MyAi> {
  const info = kindInfo(ai.kind)!;
  const installed = await checks.hasProgram(PROGRAMS[info.engine]);
  let ready = false;
  let state: string;
  const tool = { claude: 'Claude Code', codex: 'Codex', opencode: 'OpenCode' }[info.engine];
  if (!installed) {
    state = `${tool} n’est pas installé sur ce PC`;
  } else if (ai.access === 'cle' && !ai.key) {
    state = 'clé à donner';
  } else if (info.needsModel && !ai.model) {
    state = 'modèle à choisir';
  } else if (ai.kind === 'codex' && ai.access === 'abonnement') {
    const login = await checks.codexLogin();
    ready = login === 'chatgpt';
    state = ready
      ? 'connecté (chatgpt)'
      : login === 'apikey'
        ? 'clé API active : connectez votre abonnement avec « codex login »'
        : 'pas connecté : lancez « codex login » dans un terminal';
  } else if (ai.kind === 'opencode') {
    const logins = await checks.opencodeLogins();
    ready = true;
    state = logins.length > 0 ? `connecté à ${logins.join(', ')}` : 'prêt';
  } else {
    ready = true;
    state = ai.access === 'cle' ? 'prêt, payé à l’usage par la clé' : 'prêt';
  }
  if (ai.paused) {
    ready = false;
    state = `en pause (${state})`;
  }
  return {
    id: ai.id,
    kind: ai.kind,
    name: ai.name,
    access: ai.access,
    engine: info.engine,
    key: Boolean(ai.key),
    hint: ai.key ? `…${ai.key.slice(-4)}` : undefined,
    url: ai.url,
    model: ai.model,
    paused: Boolean(ai.paused),
    ready,
    state,
  };
}

/** A short identifier for a new AI: `claude`, then `claude-2`. */
export function newAiId(kind: MyAiKind, taken: string[]): string {
  if (!taken.includes(kind)) return kind;
  let n = 2;
  while (taken.includes(`${kind}-${n}`)) n += 1;
  return `${kind}-${n}`;
}
