import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/**
 * What an agent's terminal gets so that it never waits for a passphrase (ADR-0067): harmless
 * `ssh-add` / `ssh-agent` first on its PATH, and, for bash, a start-up file that does not read
 * the person's `~/.bashrc` (many of them run `ssh-add` or start a new, empty `ssh-agent` there).
 */
export interface AgentShell {
  /** Folder holding the harmless `ssh-add` and `ssh-agent`. */
  stubs: string;
  /** Start-up file given to bash with `--rcfile`; absent: bash reads `~/.bashrc` as usual. */
  rcfile?: string;
}

const STUB = `#!/bin/sh
# Polyagent: stands in for \`%NAME%\` inside the terminals of agents. The agent never needs the
# person's SSH key (git goes through the project's token, and Claude Code refuses \`git push\`),
# and a prompt for its passphrase would block the agent. The key stays in the session's agent.
exit 0
`;

const BASHRC = `# Polyagent: start-up file of the terminals of agents (bash --rcfile).
# Deliberately not ~/.bashrc, which may ask for an SSH passphrase or start a new ssh-agent.
# Set POLYAGENT_BASHRC_AGENTS=oui to read ~/.bashrc instead.
export NVM_DIR="\${NVM_DIR:-$HOME/.nvm}"
[ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh" --no-use
command -v nvm >/dev/null 2>&1 && nvm use default >/dev/null 2>&1
case ":$PATH:" in
  *":$HOME/.local/bin:"*) ;;
  *) [ -d "$HOME/.local/bin" ] && PATH="$HOME/.local/bin:$PATH" ;;
esac
PS1='\\u@\\h:\\w\\$ '
`;

/**
 * Writes the files of the agent shell into `dir` and says where they are. Nothing on Windows
 * (no `ssh-add` prompt there, and no bash by default).
 */
export function prepareAgentShell(
  dir: string,
  options: { userBashrc?: boolean; platform?: NodeJS.Platform } = {},
): AgentShell | undefined {
  if ((options.platform ?? process.platform) === 'win32') return undefined;
  const stubs = path.join(dir, 'stubs');
  mkdirSync(stubs, { recursive: true });
  for (const name of ['ssh-add', 'ssh-agent']) {
    const file = path.join(stubs, name);
    writeFileSync(file, STUB.replace('%NAME%', name));
    chmodSync(file, 0o755);
  }
  if (options.userBashrc) return { stubs };
  const rcfile = path.join(dir, 'bashrc');
  writeFileSync(rcfile, BASHRC);
  return { stubs, rcfile };
}
