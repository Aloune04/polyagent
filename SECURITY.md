# Security

**English** · [Français](SECURITY.fr.md)

## Reporting a vulnerability

Please do not open a public issue for a vulnerability. Use GitHub's private reporting: the
repository's **Security** tab, then **Report a vulnerability**. Describe the vulnerability, the
steps to reproduce it and its impact. You will get an answer as soon as possible.

Only the `main` branch is maintained.

## What to know before running Polyagent

Polyagent is a prototype meant to run on your own machine, for you alone.

- Each terminal is a real shell with the rights of the user who starts the server, and the AI
  agents run commands in it. There is no sandbox, only guard rails (ADR-0056): an agent's
  terminal does not receive the server's secrets, and Claude Code refuses `git push`,
  `git remote`, reading secret files and writing outside its worktree there. A Bash command can
  still get around a read rule.
- The server has no accounts. By default it only listens on `127.0.0.1`. With
  `pnpm demarrer --reseau` (or `HOST=0.0.0.0`), it also listens on the Wi-Fi, but only the
  devices paired from the PC (QR code, Settings > Phone) can reach it (ADR-0034). The connection
  is not encrypted (http): keep it to your home network.
- The server refuses requests that act, and WebSockets, coming from a page other than its own
  (`Origin` header), and any address that does not designate the machine (ADR-0032). A malicious
  web page opened in the same browser therefore cannot drive it.
- Tokens and keys from the settings (GitHub, Jira, OpenAI, OpenLegi, your AIs) are kept in the
  system keychain (ADR-0055); where it does not answer (Docker, Linux without a desktop), in
  `reglages.json`, readable by its owner only.
- The git token (Settings > GitHub or `MULTI_IDE_GIT_TOKEN`) is sent as an HTTP header at push
  time. It is never written in the git config, in the logs, nor sent back to the browser. Do not
  write a token in the remote repository's address.
- Only give an agent repositories and commands you would accept to run yourself.

In scope: getting around the local listening or the origin check, leaking the git token, running
commands without a user action outside an agent's terminal, accessing files outside the project
folders through the API.

## Installing Polyagent for someone else (Docker)

The Docker image does not change the security model: it wraps it. What follows says what the
installation protects, what it does not, and what the user must not do. Backup and update are in
[`docs/en/installation-docker.md`](docs/en/installation-docker.md): backup archives contain the AI
account and the paired devices, to be stored like a password.

### What is in place

- The port is only published on the machine's `127.0.0.1:4000` (`docker-compose.yml`). Inside the
  container the server listens on every interface, but only this port is linked to the outside.
- The server runs as the `node` user (id 1000), not `root`.
- A browser can only drive Polyagent after pairing: the code is written in the container's logs,
  lasts 1 hour and serves one browser only (ADR-0035). Requests from another web page are refused
  (ADR-0032).
- The git token is written neither in the logs nor in the git config (see above).

### What an agent can do

An agent works in a real shell of the container. There is no sandbox between it and the
container. It can therefore:

- read and change **every file of the mounted projects folder** (`POLYAGENT_PROJETS`), not only
  the project it works on, and delete files there;
- read the signed-in Claude account, kept in the `/home/node` volume, and the
  `ANTHROPIC_API_KEY` that Claude Code uses (the server's other secrets are not given to its
  terminal, ADR-0056);
- read Polyagent's data (`/data` volume), where the settings' tokens are, for lack of a keychain
  in the container;
- read the key of the provider that serves it, if you set one (see below): it is in its
  terminal's environment;
- reach the Internet: Polyagent does not limit the container's network.

The computer's files outside the mounted folder are not visible from the container.

### If agents are served by another provider

« Mes IA » (Settings > IA) lets Claude Code run on DeepSeek, Kimi, GLM or Ollama (ADR-0036,
ADR-0069). Nothing is active until you add one with its key. When an agent is served by one of
these providers:

- **everything the agent reads or writes goes to that provider**: the project's code, the files
  it opens, your instructions. DeepSeek, Kimi and GLM have their servers in China; do not give
  them code that touches personal or confidential data. Ollama keeps everything on the machine
  (or on the one whose address you give). A project or a role can be limited to some AIs
  (Settings > Project > « IA permises »);
- the provider's key is kept in the keychain (in Docker: `reglages.json`, readable by its owner
  only), never sent back to the page, and given to the agent's terminal: the agent can read it.
  Use a key with a spending cap, and revoke it at the provider if the container is compromised;
- the Anthropic key is never sent to that provider: Polyagent removes it from the agent's
  terminal;
- Ollama's address is the only one that can be changed. In Docker, `localhost` means the
  container, not your machine: give the host's address.

These points come from reading the code (`providers.ts`, `settings.ts`, `terminals.ts`). No test
with a real provider has been made to check them.

### What the user must do

- Mount a folder that only holds the repositories given to Polyagent, never their home folder
  nor a whole disk.
- Keep their repositories backed up elsewhere (a remote repository is enough): an agent can
  write to them.
- Prefer an API key reserved for Polyagent, with a spending limit, over a key shared with other
  tools.
- Only give an agent repositories and instructions they would accept to run themselves.
- Not share the pairing code from the logs: it gives control over shells.

### What the user must not do

- Not change `127.0.0.1:4000:4000` into `4000:4000` or another address: the shells would be
  reachable from the network, without encryption (http) or accounts.
- Not put Polyagent behind a public proxy or tunnel (Internet): there are no accounts, and pairing
  by code does not protect a public address.

### Reaching Polyagent from another machine

Polyagent has no accounts. Installed on a PC (not in Docker), it can be reached from anywhere
through Tailscale, over HTTPS, each device paired by a code (ADR-0053, guide
[`docs/en/telephone-tailscale.md`](docs/en/telephone-tailscale.md)): never published on the
Internet. For the Docker image on a remote server, an SSH tunnel to `127.0.0.1:4000` keeps the
port closed to the network; this method has not been tested with Polyagent.
