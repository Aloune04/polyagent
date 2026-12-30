# Polyagent

**English** · [Français](README.fr.md)

**Polyagent, your project factory, set to music**

From idea to product, whether you code or not, you lead your teams of AI agents: innovation, design,
development, legal (GDPR, AI Act) and marketing.

And each agent plays its own instrument: the code it writes becomes your project's music.

An IDE where several AI agents code in parallel, each in its own terminal, git worktree and
branch, organised in teams (director, project lead, team leads, agents), with a live architecture
diagram and a live preview linked together.

- **Developer?** You keep control of every line: terminals, branches, diffs and the editor are in
  front of you, and nothing is merged without your agreement.
- **No coding skills?** Bring your idea and your rules, the director takes care of the rest. It
  organises the teams, follows the work and asks for your opinion when it matters.

![Polyagent: two agents, the diagram, a file in the editor and the live preview](docs/en/apercu.png)

### Demo video (1 min 30)

[![Demo: from one sentence to a working drum machine, built and tested by a team of agents](docs/media/demo-apercu.png)](docs/media/demo.mp4)

From one sentence to a working drum machine: you give the director a goal and say when it is
finished, it creates the cards, and the agents code, test and review them one after the other. Each
card is merged only when you agree. Real Claude Code agents, waits sped up (about two hours in all).

### The Office

![The Office: the agents as people in an open space, one raises a hand with a question](docs/en/bureau.png)

Your agents in one open space instead of the terminals. What they do is true: working, waiting for you,
in error, ready to merge or on standby. Their coffee breaks and the cat are only scenery, and cost no
token. [Watch the video](docs/media/bureau-en.mp4) (recorded with fake agents).

> The interface is in English or in French. The internal documentation (specification, ADRs) is in
> French for now; this README, the installation and user guides are available in English.

Where the project stands: the prototype (phases 0 to 8) is complete. Since then: teams and their
leads, a Direction tab, an agile board and Jira, ideas and studies, phone access, a welcome screen,
a guided setup, an installation script, your own list of AIs with cost control, an English interface,
and an autonomous director. See the
[roadmap](docs/roadmap.md) and the [changelog](CHANGELOG.md) (in French).

## What makes it different

- **Teams, not just agents**: besides developers, Polyagent ships legal, marketing, design and
  innovation teams, each with a lead. A director agent oversees every project.
- **Every agent on its own branch**: a worktree per agent, a build and tests after each change,
  build errors sent back to the agent, merge only on a green build (fast-forward).
- **Cost under control**: leads pick each task's difficulty, a grid gives the model; a stronger
  model is reported to you, a top model (like Fable) or anything past the day's budget waits for
  your “yes”.
- **Your AIs**: Claude Code, Codex, OpenCode, DeepSeek, Kimi, GLM or Ollama, by subscription or
  API key; a project or a role can be limited to some of them for sensitive data. Near the end
  of a quota, work moves to another AI; with none left, agents write their handoff and pause,
  then resume when the quota is back.
- **From an idea to a project**: describe it in a few words, choose how to follow the work (built-in
  Kanban, Jira or no board) and the teams. Idea still vague? Agents study it first and advise the
  teams. The project lead and the director start with the project, unless you untick them.
- **You decide, the director relays**: it brings you the agents' questions and the rules proposed by
  the legal, design and marketing teams, with their source. The rules you approve show in the
  “Business” view, and the developers follow them.
- **Or let it run**: with “Autonomy” on, the director runs the cards on the board and answers the
  agents by itself, or creates the cards for a goal you give. Merging, pushing, deleting, spending and
  business rules stay yours, and every decision is logged with its reason.
- **See your team at work**: the “Office” button shows your agents as people in an open space. At their
  desk they work, a raised hand waits for your answer (the question is written above it), a folder in
  hand is ready to merge. One click opens their terminal.
- **No silent crash**: when an agent's AI stops by itself, Polyagent says so within a minute and one
  click restarts it on its conversation.
- **Code you can hear**: optional background music, one instrument per agent, played from the lines
  they write; a project's music can be replayed. Made by the browser, it costs no token.
- **Live everything**: a diagram of the code, a live preview per agent, a replayable history of
  each step, an agile board, and a phone app (PWA).

## Install

Windows, macOS or Linux; you only need git:

```bash
git clone https://github.com/Aloune04/polyagent.git
```

Then run `installer.cmd` (double-click, Windows) or `./installer.sh` (Linux, macOS): it installs
what is missing (Node 22, pnpm, dependencies, Claude Code) and creates a “Polyagent” shortcut.
Step by step, and manual installation: [`docs/en/installation.md`](docs/en/installation.md).

## Start

The “Polyagent” shortcut, or `pnpm demarrer`. The page opens on http://localhost:4000, on the
**welcome screen**: nothing runs before you choose a project.

The first time, a **guided start** helps you connect your AIs, GitHub
and Jira; “Set up later” skips it. Then “New project” takes
you from an idea to a repository, with a study of the idea first if you want one: you follow its
agents and answer them on the “Ideas” page. The first time an agent works in a repository,
Claude Code asks whether to trust it, and the agent waits for your answer. To look around without spending tokens: “Open a project” ›
“Demo project”, and fake agents.

Once you have projects, “Agents to restart” says who starts again with the
chosen one: the leads (default), all of them, or **none**. Resuming a project restarts
its agents, and spends real tokens. The Polyagent logo brings you back to the welcome screen; the
agents keep working.

The page's “Help” button explains the idea; the [guide](docs/en/guide.md) details each
feature.

## Documentation

| Document                                           | Content                                                |
| -------------------------------------------------- | ------------------------------------------------------ |
| [Installation](docs/en/installation.md)            | install per system, start, test walkthrough            |
| [Guide](docs/en/guide.md)                          | using Polyagent: teams, office, board, merge, voice    |
| [Vision](docs/en/vision.md)                        | why Polyagent, principles, how ideas are sorted        |
| [Phone](docs/en/telephone-tailscale.md)            | your phone from anywhere with Tailscale, the app       |
| [Docker](docs/en/installation-docker.md)           | option: Polyagent isolated in a container              |
| [Specification](docs/spec.md) (FR)                 | what the software does, rules, API, limits             |
| [Decisions (ADR)](docs/adr/README.md) (FR)         | architecture choices and their reasons                 |
| [Runbook](docs/runbook.md) (FR)                    | settings, environment variables, data, troubleshooting |
| [Developing Polyagent](docs/developpement.md) (FR) | `pnpm dev`, scripts, structure, tests, checks on Linux |
| [Security](SECURITY.md)                            | precautions and reporting vulnerabilities              |

## Known limitations and work in progress

Polyagent is a personal project, used daily but still young. What is known to be missing:

- **English, almost everywhere**: choose it on the welcome screen or in Settings > Appearance. The
  instructions given to the agents and the starting documents of a project are still in French
  (help welcome).
- **Voice is experimental and needs work**: the browser's recognition mangles technical words;
  Whisper (local or OpenAI's, Settings > “Voice”) does better, but tried with a real microphone
  the result is not yet good enough ([#1](https://github.com/Aloune04/polyagent/issues/1), help
  welcome). The “Dis Polyagent” wake word relies on the browser ([#3](https://github.com/Aloune04/polyagent/issues/3)).
- **Costs measured for Claude Code only**: Codex, Gemini and Aider agents work, but their tokens
  are not counted ([#2](https://github.com/Aloune04/polyagent/issues/2)).
- **Docker backup and restore** not re-tested since November 2026
  ([#4](https://github.com/Aloune04/polyagent/issues/4)).
- **Windows**: some server tests need `bash`; run them under Docker
  (`docker compose run --rm --build verifications`).

All open topics: [issues](https://github.com/Aloune04/polyagent/issues).

## Security

Each terminal is a real shell with the rights of the user who starts the server. The server only
listens on `127.0.0.1`. Tokens from the settings are kept in the system keychain. Agents do not get
the server's secrets, and Claude Code refuses push and writes outside their worktree there: these
are guard rails, not a sandbox. Details: [`SECURITY.md`](SECURITY.md).

## License

[MIT](LICENSE): you may use, copy, modify and redistribute Polyagent, including in a closed-source
project, as long as you keep the copyright notice and the license text.
