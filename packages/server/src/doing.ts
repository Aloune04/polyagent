import type { HookInput } from './activity.js';

const LIMIT = 120;

/** What a tool call of Claude Code is, in the person's words (ADR-0078). */
export function doingOf(input: HookInput): string | undefined {
  const tool = typeof input.tool_name === 'string' ? input.tool_name : '';
  if (!tool) return undefined;
  const args = (input.tool_input ?? {}) as Record<string, unknown>;
  const said = (key: string) =>
    typeof args[key] === 'string' ? (args[key] as string).replace(/\s+/g, ' ').trim() : '';
  const file = (said('file_path') || said('notebook_path')).split(/[\\/]/).pop() ?? '';
  const phrase = () => {
    switch (tool) {
      case 'Read':
        return `Lit ${file || 'un fichier'}`;
      case 'Write':
      case 'Edit':
      case 'NotebookEdit':
        return `Écrit dans ${file || 'un fichier'}`;
      case 'Glob':
      case 'Grep':
        return 'Cherche dans les fichiers';
      case 'WebSearch':
        return said('query') ? `Cherche sur le web : ${said('query')}` : 'Cherche sur le web';
      case 'WebFetch': {
        const url = said('url');
        return URL.canParse(url) ? `Lit ${new URL(url).hostname}` : 'Lit une page web';
      }
      // The command itself may hold a password: only that one runs.
      case 'Bash':
      case 'PowerShell':
        return 'Lance une commande';
      case 'mcp__polyagent__lire_idee':
        return 'Relit votre idée';
      case 'mcp__polyagent__ecrire_etude':
        return 'Écrit sa partie de l’étude';
      default:
        return tool.startsWith('mcp__polyagent__') ? 'Consulte Polyagent' : 'Utilise un outil';
    }
  };
  const text = phrase();
  return text.length > LIMIT ? `${text.slice(0, LIMIT - 1)}…` : text;
}
