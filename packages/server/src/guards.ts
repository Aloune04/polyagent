/**
 * Guards around the agents (ADR-0056, first step): limits that Polyagent sets and the agent does
 * not choose. They protect from accidents (a push, a secret read, a folder removed), not from a
 * hostile AI: the container of the second step would.
 */

/**
 * Variables of the server never given to an agent's terminal: tokens and keys Polyagent or the
 * person may have set. The provider of the agent (ADR-0036) adds back only what it needs.
 */
export const SECRET_ENV = [
  'MULTI_IDE_GIT_TOKEN',
  'GITHUB_TOKEN',
  'GH_TOKEN',
  'GITLAB_TOKEN',
  'OPENAI_API_KEY',
  'OPENLEGI_TOKEN',
  'JIRA_TOKEN',
  'JIRA_API_TOKEN',
  'NPM_TOKEN',
  'AWS_ACCESS_KEY_ID',
  'AWS_SECRET_ACCESS_KEY',
  'AWS_SESSION_TOKEN',
] as const;

/**
 * Git never asks for a password in a window or a prompt: on Windows, Git Credential Manager would
 * open a GitHub sign-in window on the person's screen for an agent's `git fetch` or `git pull`.
 * Nor would Git for Windows' own window (`git-askpass.exe`, given in `SSH_ASKPASS`): `GIT_ASKPASS`,
 * read first, names `false`, which answers nothing. The command fails instead, with git's message in
 * the terminal.
 */
export const GIT_NO_PROMPT = {
  GIT_TERMINAL_PROMPT: '0',
  GCM_INTERACTIVE: 'never',
  GIT_ASKPASS: 'false',
} as const;

/** The secrets removed, as the terminal manager reads them (`null` removes a variable). */
export function withoutSecrets(): Record<string, null> {
  return Object.fromEntries(SECRET_ENV.map((name) => [name, null]));
}

/** Files that hold secrets: never read by an agent's own tools. */
const SECRET_FILES = [
  '**/.env',
  '**/.env.local',
  '**/.env.*.local',
  '**/.env.production',
  '**/.npmrc',
  '**/.netrc',
  '**/.git-credentials',
  '**/*.pem',
  '**/*.key',
  '**/*.pfx',
  '**/*.p12',
  '**/id_rsa*',
  '**/id_ed25519*',
  '~/.ssh/**',
  '~/.aws/**',
  '~/.config/gh/**',
];

/** Commands an agent never runs: Polyagent pushes and merges for it. */
const DENIED_COMMANDS = [
  'git push',
  'git remote add',
  'git remote set-url',
  'git remote remove',
  'git remote rm',
  'git config --global',
  'git credential',
  'gh',
  'rm -rf /',
  'rm -rf ~',
  'rm -rf ..',
  'rm -rf $HOME',
];

/**
 * Permissions of Claude Code given with `--settings`, beside Polyagent's hooks: they add to the
 * project's own settings, and a « deny » rule always wins. The « bypass permissions » mode, which
 * would skip them all, cannot be turned on.
 */
export function guardSettings(): {
  permissions: { deny: string[]; disableBypassPermissionsMode: 'disable' };
} {
  return {
    permissions: {
      deny: [
        ...DENIED_COMMANDS.map((command) => `Bash(${command}:*)`),
        ...SECRET_FILES.flatMap((file) => [`Read(${file})`, `Edit(${file})`]),
      ],
      disableBypassPermissionsMode: 'disable',
    },
  };
}
