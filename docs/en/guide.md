# Guide: using Polyagent

**English** · [Français](../guide.md)

What each part of the interface does. To install and start Polyagent:
[installation.md](installation.md); the exact behaviour and the API: [spec.md](../spec.md) (in
French). The interface is in English or French (Settings > “Appearance”): labels are quoted in
English. What stays in « French quotes » is still in French: the demo project and the messages typed to
the agents.

## Start and choose a project

On the first welcome screen, **Démarrage guidé** helps you connect your AI tools, GitHub
and Jira and choose defaults for tracking, folders and voice commands, then moves on to creating
your project. **Configurer plus tard** skips setup. You can reopen it from the welcome screen or
from **Réglages → Projet** (**Configuration guidée**). Connections
are saved as you confirm them. Local Git is enough to get started.

Choose **Nouveau projet** to describe your idea and check the folder name, then say whether it is
ready (ADR-0076).

**The idea is ready.** Pick **Kanban intégré**, an existing **Jira** project or **Sans tableau** (no
board), review the teams and the AI, then confirm.

**Oui, étudier mon idée d’abord** (study my idea first). Agents of the Direction tab examine it, using
your tokens:

1. Pick how to follow the work. The study starts at the last step and your choices are kept
   (ADR-0077).
2. The **Idées** (ideas) page shows what each agent is doing, and you answer its questions there
   (ADR-0078). The first one is often Claude Code asking whether to trust the folder: answer for all
   the agents at once. “Restart” restarts an agent that stopped, “Wake up” wakes one asleep.
3. Read the study in the idea’s sheet, then choose: later, a proof of concept, or **Lancer le
   projet** (launch). The teams the study advises are ticked; adjust them and pick the AI (ADR-0079).

The project lead and director start with the project by default when an AI is ready; untick the box to
start them later. The lead proposes a plan and the director follows progress in the Direction tab.
Your description goes into Git in `docs/idee.md`, so leave out passwords and keys. **Création
rapide** keeps the original director-led flow.

Every project created gets documentation to fill in: `docs/spec.md`, `docs/adr/`, `docs/roadmap.md`,
`docs/runbook.md`, `docs/tutoriel.md` (tutorial) and `CHANGELOG.md` (ADR-0075). With Kanban or Jira,
the lead proposes several cards and a first sprint as a draft above the board: keep, change or
remove each card, then create them. The first one fills in the documentation.

The “Polyagent” shortcut or `pnpm demarrer` opens the welcome screen: there you choose the
project and the agents to restart (ADR-0060). The Polyagent logo, at the top left, brings you back
to it without stopping the agents, and a second click on the shortcut reopens the page of the
Polyagent already running. You can also give the project and the objective at
start; Polyagent then creates the project lead (Claude Code) and the director (Direction tab) if
there are none yet:

```bash
pnpm demarrer --projet C:/path/to/my-project --objectif "…"
```

Without `--objectif`, the lead reads the documentation and proposes what comes next.
`--equipes dev,design` chooses the teams, `--sans-chef`, `--sans-directeur` and
`--sans-navigateur` skip these steps, `pnpm demarrer --aide` lists them. `pnpm demarrer` serves the
compiled page from the server (half the memory, ADR-0023); `--dev` keeps the Vite client and its
hot reload. With `--projet`, the agents already there, lead included, resume their conversation on
their own (ADR-0020). The other tabs open at shutdown, Direction included, come back too, their
previews paused until you choose them (ADR-0027).

The first time you choose it, the demo project (`templates/demo-app`) is created in
`.workspaces/project` and its dependencies installed (about ten seconds).

## Create an agent

“+ New agent” creates an agent: choose the AI to start in its terminal (Claude
Code, Codex, Gemini CLI, Aider, another command, or an AI from “My AIs”) or a fake agent to test
the interface without AI. Without a choice, the agent takes the first ready AI of “My AIs” (see
below). Codex uses your ChatGPT subscription as is, you only need to have run `codex login` once;
OpenCode (free, almost every model, including Ollama's on your PC) needs `opencode auth login` for
your providers. The AI CLIs must be installed on the machine that runs the server. The model
(`--model`) and the terminal (PowerShell, Git Bash…) are chosen in the same form. The “Help” button explains the idea; “Ask the guide”, at the top of the help,
opens a read-only AI that answers about Polyagent and your tabs (ADR-0028).

## Write to an agent

At the bottom of each agent's terminal, the “message box” is the place to write (ADR-0095). Click the
terminal, or leave the mouse on it: the cursor goes there by itself.

- Enter sends, Shift+Enter starts a new line. Your draft stays, even if the page reloads.
- When the AI shows a choice, leave the box empty: arrows, digits, Enter and Esc go straight to it. A
  text already begun is not sent; “Answer the choice” lets you answer.
- Esc interrupts the AI, Ctrl+C stops it, or copies the selected text.
- Copying (ADR 0098): select with the mouse and it is copied (“Copied” shows). A command the AI cut over
  several lines is put back on one. Read it again before you run it elsewhere.
- Pasting: Ctrl+V, or right-click on the terminal. The text goes to the message box.

## Work on your project

“Settings” button (or the project's name, at the top): open an already cloned
repository by browsing the PC's folders, clone one of your GitHub repositories, or create a new
project (the assistant described above: React + Vite web application, or simple folder). The IDE switches project without
restarting and reopens the last one chosen. The GitHub tab saves an access token (checked, kept in
the system keychain, ADR-0055: Credential Manager on Windows; sent only to github.com) to clone and
push. See ADR 0016.

You can also give the repository at start; it then wins at startup:

```bash
MULTI_IDE_PROJECT=C:/path/to/my-project pnpm demarrer
```

The repository is used as is: history, branches and GitHub kept. The IDE finds the web
application's folder (here `frontend/`) and installs its dependencies if needed; the agents'
worktrees go to `.workspaces/depots/<project>/`. See ADR 0011.

## Team and project lead

- “+ New agent”, “Role” field:
  - dev team: architect, front-end developer, back-end developer, tester, reviewer, security;
  - design team: UX designer (journeys and HTML mock-ups), UI designer (style and
    accessibility), UX writer (interface texts);
  - marketing team: copywriter (home page, e-mails, posts), SEO, translator;
  - legal team: DPO (personal and sensitive data, GDPR), AI lawyer (EU AI Act), licences lawyer,
    marketing lawyer (claims, prospecting, cookies, legal notices). They read official texts
    through OpenLegi's MCP servers (Légifrance, EUR-Lex) when a token is saved in “Settings”,
    OpenLegi tab, and give their opinions in `docs/juridique/` without touching the code;
  - research and innovation team: watcher (technology watch on the web), critic (devil's
    advocate), innovator (proposals, prototype on request), skills coach (reviews every team's
    role sheets and proposes stronger instructions and skills in `.polyagent/roles/` and
    `.claude/skills/`, applied only if you merge its branch); reports in `docs/innovation/`.
- The role chooses the AI and the model (can be changed). The AI finds its instructions and task
  in `.polyagent/agent.md` in its worktree (never committed) and the IDE tells it to read it as
  soon as it is ready.
- “Project lead” button: a Claude Code agent (Opus) given the project's teams
  (tick boxes, changeable later from its badge) and an objective, optional. It first reads the
  project's documentation (README, CLAUDE.md or AGENTS.md, `docs/` or `doc/`); without an
  objective, it says where the project stands and proposes the next step. It proposes a plan,
  waits for “yes” (its dot turns red), then creates the lead of each team the objective needs
  and relays between them: design, development, then marketing.
- Each team has its lead (Claude Code, Sonnet): it creates its team's agents, follows them,
  answers them and moves them forward in order (for example architect, developers, tester,
  reviewer, security), then reports to the project lead. Created directly by you, it proposes its
  plan and waits for your “yes”.
- The leads' tools come from a Polyagent MCP server (`equipes`, `agents`, `creer_agent`,
  `message_agent`): none can commit, merge or push. The IDE refuses that a team lead creates a role
  outside its team (ADR-0015).
- The strip groups agents by team, each lead first.
- Talking to an agent: “Tell the project lead: …”, “Tell the design lead: …”, “Ask the tester to …”, “Answer yes to agent 2”. “The project lead” alone is the project lead.
- With the three teams, the project lead and its three leads already take four terminals: raise
  the limit in Settings > Project (12 by default, all tabs together).
- Your own roles: a `.polyagent/roles/<id>.md` file in the project's repository (same format as
  `packages/server/equipes/roles/`), which replaces Polyagent's with the same id; your teams in
  `.polyagent/equipes/<id>.json` (`chef` there names the role that leads it).

## My AIs (“My AIs”)

In Settings > IA, “Add an AI”: choose the AI (Claude, Codex, OpenCode,
DeepSeek, Kimi, GLM, Ollama), then by your subscription or by an API key. The key is kept in the
PC's keychain and never shown again. Add as many as you want, even two accounts of the same AI. The
list's order is the backup order: when an AI runs out of quota, the agent moves to the next one.
The arrows change the order, “Pause” sets it aside without erasing it.

- The leads choose each agent's AI and model from its task's difficulty (grid below), or another
  one with a reason. A model stronger than the grid: the director tells you. A top model (like
  Fable), or level 4 once the day's budget is spent: the agent starts with the grid's model and
  the “Models to approve” button asks you “Yes” or “No”. The escalation
  of an agent still red at the top of the grid goes through the same request.
- The grid (Settings > IA, “Advanced: model by difficulty”) is drawn from the models of your
  first AI, ranked by price (Settings > Costs); a level you change takes precedence, “Go back to the default grid” clears it.
- Sensitive data: Settings > Project > “Allowed AIs” (permitted AIs) limits the project, or a
  role in the project, to some of your AIs. Neither the leads, nor the escalation, nor the switch
  on a limit go outside it; without a permitted AI ready, nothing is created and a message tells
  you.

## Changing AI

When Claude Code or Codex reaches its usage limit, Polyagent gives the task to another ready AI
(the next one in “My AIs”, among the permitted AIs): same branch, same files, with a handoff. If
the old AI no longer answers, the new one gets the end of its conversation. The AI out of quota is not chosen again before the return time it announced. You can also change an
agent's AI yourself with “AI: …” at the bottom of its panel, and a lead can do it to give a job
to the AI that does it best. The agent's strip records each change.

Near the end of a quota (90 % by default, Settings > Project), new work already goes to another
AI. If none is available, the agents of that AI finish their turn, write their handoff and go to
sleep instead of being cut off mid-work; they resume on their own when the quota is back, with the
messages received meanwhile (ADR 0073).

## Project memory

Each project has a memory in Markdown, readable by any AI: `projet.md`, a notebook per agent, a
note per decision and per pitfall. Agents write there during their work, and Polyagent files each
report and each handoff there. An AI that takes over a task (after a context reset, or another AI)
reads it first. It is in the project's data folder
(`.workspaces/depots/<project>/state/memoire/`): open this folder as a vault in Obsidian to browse
it.

## Progress strip

- Under the top bar, one dot per agent. Red: its AI asks a question or a permission. Orange: build
  error or conflict. Blue: it is working. Green: committed, ready to merge. Grey: at rest.
- The five lines next to the name: created, changing, build succeeded, committed, merged.
- Hover: task, question asked, step and last event. Click: shows the agent.
- Many agents: the strip scrolls; the “2 waiting” counter leads in turn to the red
  agents.
- Activity comes from Claude Code's hooks (ADR 0048); for other AIs, and at start before the first
  hook, from the terminal's output (ADR 0013).
- Each agent says what it is waiting for: “For you to approve” (to be approved by the
  person: answer or permission expected, branch ready to merge, build given up) or “Moving on by itself” (moves on its own: the AI is working, or the member waits for its team lead). The plan
  diagram shows it on each step, and the director reads it in `point_projet` and `agents`. Nothing
  is approved on its own.
- Each agent shows a difficulty badge (1 to 4, blue, yellow, orange, red) with its model.
  `creer_agent` takes the difficulty; the model comes from the grid (with Claude: 1 haiku, 2 and 3
  sonnet, 4 opus), unless a model is asked for. Settings > Costs gives the price per model and the
  cost per level (study: `docs/etude-difficulte-et-modele.md`, in French).

## Office

The “Office” button, at the top, shows your agents at work in an open space instead of the terminals
(ADR 0099). Click it again to go back to the terminals; nothing stops.

- Everyone is in the same room. The director wears a dark suit and a red tie, the project lead a gray
  suit; the others wear the color of their team.
- At the desk: working; the screen turns red on an error. Hand up: waiting for your answer, with the
  question written above. Folder in hand: the work is ready to merge. Asleep (“z z”), on the sofa or at
  the desk when it is full: on standby.
- Point at someone: their name, role and what they do are written at the bottom of the room.
- The whiteboard has one note per agent: blue working, yellow waiting, red in error, green ready to
  merge. No note at rest or on standby.
- At rest, they walk about, have a coffee, sit, do pull-ups, chat or play table tennis: this is scenery, it costs
  nothing. So is the cat: it stands for no agent.
- The clock follows your computer; from 8 pm to 7 am it is night and the lamps are on.
- Click someone to open their terminal beside the room and talk to them.

## Board, Jira and business teams

- The board is optional (ADR 0072): on a project without cards, the project lead asks you once
  whether to run it with cards and sprints, and writes your answer in the project memory. With
  “no”, it works by objectives, as before.
- “Board” view (ADR 0050, 0058): Backlog, To do, In progress, Tests, Review, To
  approve, Done. Cards come from the project lead's breakdown, by sprint; it takes them one by one
  (`demarrer_carte`) and the card follows the role of its agents at work. A red build sends it back
  to In progress. A card only reaches “Done” after its branch is merged and its
  acceptance criteria are ticked. The project lead keeps it through its MCP tools. Data: the
  project's `tableau.json`.
- Jira (ADR 0051), Cloud or Server / Data Center: Settings > Jira (address, account, token; the
  token stays on the PC, never given to agents). The board can follow a Jira project, read again
  every 2 minutes; the status and a comment are written to Jira, proposed or automatic depending on
  the setting.
- Business teams (ADR 0052, 0081): legal, design and marketing propose rules the developers will
  follow, each with its source. The director presents them to you (the project lead without a
  director); answer yes or no, with the reason of a refusal, which goes to the team's skills coach.
  The “Business” view shows the approved rules, by team. In the project, a team declared
  `"metier": "ecrit"` records them in `docs/metier/decisions.md`, the others read them (`"lit"`).

## Phone and themes

- Installable app (ADR 0053): add Polyagent to the home screen from the compiled page over HTTPS.
- From anywhere through Tailscale, never published on the Internet: guide
  [`telephone-tailscale.md`](telephone-tailscale.md). Each device still has to be paired by QR
  code.
- Notifications: the bell of the top bar; “<agent> is waiting for you” (is waiting for
  you), nothing else.
- Terminals: drag with the finger to scroll back through the conversation (the director's too).
- Voice: the panel shrinks to a bubble (–), which keeps listening and speaking, and grows (□).
  Sound plays only after a first touch on the page, and “Spoken announcements” is turned on on each device.
- Themes (ADR 0054): Settings > “Appearance”, system, dark, light, colourful, high contrast, chosen
  on each device.

## Pause, Auto and finished agents

- “Pause” button (then “Resume”, resume), outside the Direction tab: while paused, no more
  “stopped” alert on the tab nor reports to the director. The pause ends when an agent gets back
  to work; asked while agents are working, it holds until they stop.
- “Autonomy” button (ADR 0085), choice “Kanban”: the director has the cards already on the board done, up to “To
  approve”, and answers the agents in your place. Its decisions and their reasons are in the button's
  window, where you take over. Merging, pushing, deleting, going live, spending, keys, personal data
  and business rules stay yours.
- “Autonomy”, choice “Whole project” (ADR 0089): you give a goal and end criteria, the
  director creates the cards needed (the board may be empty) and the project lead follows them. They
  are marked “created by the director” and removed in one click (“Remove”). A card on a reserved
  subject is proposed to you as a draft. The director ticks nothing: you say whether the goal is
  reached. Tokens go faster: set a limit.
- In the Direction tab, “Autonomy” (ADR 0096) lists the open projects, “Autonomous” or “By hand”:
  choose one, then “Kanban” or “Whole project”.
- “Limit” (ADR 0097) stops the autonomy after a number of tokens or hours: a value of the list, or
  “Custom…”. The tokens counted are those of the project's agents, with Claude Code.
- “Auto” button (limited auto mode, ADR 0038): off by default and after each restart, with a
  confirmation. It answers “yes, this time” to the permission request of a Bash command that
  reads or checks the project, from a short list read word for word
  (`packages/server/src/auto-validation.ts`): `pwd`, `ls`, `cat`, `git status`, `git diff`,
  `git log`, `pnpm test`, `pnpm lint`, `pnpm typecheck`, `pnpm build`… Never a shell character
  (chaining, redirecting), an installation, a deletion, a push, a commit, a file to change nor the
  Internet. Each approval is written in the agent's history and in the project's log (the button's
  tooltip). The rest goes up to the person.
- Finished agent: branch merged, no commit or changed file pending, at rest, no question. It is no
  longer rebuilt at resume and no longer receives build errors.
- “Close finished (N)” button: shown when at least one agent is finished.
  After confirmation, deletes these agents (working folder, branch, conversation). Never the
  director nor a lead.
- `fermer_agent` MCP tool: the director closes a finished agent of any project, the project lead
  those of its project, a team lead those it created. An unfinished agent is refused with the
  reason.
- Estimated duration: at each report, the time the AI really worked is kept (`durees.json`).
  `point_projet`, `agents` and `creer_agent` give the director and the leads the median of tasks
  of the same role and the same difficulty. Under 2 comparable tasks, no estimate. Nothing is shown
  in the interface.

## An AI that stopped by itself

- When an agent's AI stops on its own (crash, `/exit`), Polyagent sees it within a minute
  (ADR 0087): “AI stopped” on its panel and in the strip, on the project's tab for a project lead
  or the director, and a notification if you turned them on.
- “Restart the AI”, under its terminal, starts it again on its conversation. Polyagent never does it
  alone, so as not to spend tokens in a loop; what was meant for it waits.

## Fix loop, merge and push

- When a build stays failed for a few seconds, its errors are typed into the agent's terminal (a
  single line prefixed with `[Multi-IDE]`), once per different error and at most 3 times in a row.
  Nothing is sent if the terminal went back to the shell, so the message is never run as a
  command. “Auto-fix” box to turn this off.
- After a successful build, if the project has a `test` script, Polyagent runs `npm test`
  (2 minutes at most). Failing tests do not block the preview, but count as a red build: their
  errors are sent back (« Les tests échouent… ») with the same attempts. Nothing to configure: a
  project puts its tests behind `npm test`.
- Escalation: if the build or the tests stay red after the 3 attempts, the agent moves up to the
  next model and gets 3 attempts again, even for an identical error, but only after a new build
  of its own. The ladder is the grid of models by difficulty (levels 1 to 4, without repeats:
  `haiku → sonnet → opus` with Claude). At the last model, the agent asks for the top model
  (“Models to approve”); it also stops if it uses a model outside the ladder. The agent's panel
  and the timeline record the change (“Red build or tests: escalation X → Y”).
- Changing the model of a Claude Code agent at rest restarts the AI on its conversation
  (`claude --continue --model X`), for this session only: Polyagent does not type `/model`, which
  would save the model as the default of every future session (`~/.claude/settings.json`). An
  agent at work, or a batch change (Settings > Costs), takes the model at its next start; the
  escalation waits up to 60 s for it to be at rest.
- “Merge” requires a clean branch: commit (or discard) the agent's changes first,
  otherwise “Commit or discard the changes before merging”. The `main` branch is
  then merged into the agent's branch. On a conflict, the merge stays in progress and the agent
  receives the list of files; once the markers are resolved and the build green, “Merge”
  finishes. `main` only moves forward by fast-forward to a branch that compiles.
- `main · N` button at the top: remote repository address and push of `main`. To push over https,
  save a token in “Settings”, GitHub tab (or set `MULTI_IDE_GIT_TOKEN`, a GitHub or GitLab
  token): it is sent as an HTTP header, never written in the git config nor shown.
  `MULTI_IDE_REMOTE` sets the address at start.

## History and replay

- Each build becomes a step: a git commit on a private ref (`refs/multi-ide/history/<agent>`,
  never on a branch) whose tree is the exact copy of the built sources. Git stores identical files
  only once.
- Commits, merges, conflicts and messages sent back to the agent are steps too.
- The output of successful builds is kept in `.workspaces/state/history/<agent>/<n>/dist` for the
  replay's preview; a failed step shows the last valid version.
- A step only counts as changed if a file's content changes, not its mode: executable files no
  longer all look changed.
- “History” button of the panel: clickable timeline, autoplay, and the diagram, the files and
  the preview as they were at the chosen step.
- Background music (note, top right, off by default): each agent at work plays an instrument, from the
  lines of code it writes (ADR 0083). The browser makes the sound: no AI, no token.
  Click the note for the volume slider and “Stop the music”.
- “Replay the project’s music”: the whole history of the project
  shown, played in one to three minutes by the agents, those deleted since included. “Pause” and
  “Stop” are in the small window, which also says who is playing.

## Editor

- A click on a node opens the file in Monaco, VS Code's editor (highlighting, TypeScript, CSS,
  JSON completion). It is only loaded when a file is opened: the IDE's first display does not
  grow.
- Changes are saved in the agent's branch (button or Ctrl+S) then go through the same build as the
  agent's. In the history, the editor is read-only.
- Why not Theia: see `docs/evaluation-theia.md` (in French).

## Voice commands

Speak English or French: the voice follows the language of the page (ADR-0086).

- “Voice” button, then either:
  - tap “Speak” once and speak: the sentence goes when you stop talking (or hold the
    button and release);
  - hold the space bar, anywhere except in a field, a terminal or the editor;
  - tick “Hey Polyagent”: the IDE listens all the time and answers “Hey Polyagent, give me an update”, even with the panel closed. Chrome then sends the
    microphone's sound to its service while the box is ticked (ADR 0012).
- Spoken announcements (ADR 0037): “Spoken announcements” box, unticked by default. Polyagent says
  aloud, in fixed sentences, a report, an agent's question or a stalled project. Questions go
  first; one sentence at a time, nothing while you speak.
- “Listen for my answer”, unticked by default: after a question said aloud,
  the microphone opens on its own and what you say goes to the agent that asked, even in another
  project.
- The director's `parler` tool: one or two sentences aloud (300 characters at most); with
  `attendre_reponse`, it is a question and the spoken answer arrives in its terminal.
- Settings > “Voice” (ADR 0039) chooses who reads: the browser (free, fallback), Piper (local, French
  only, voice of the Docker stack's `voix` service, if `POLYAGENT_VOIX_URL` is given; see
  [`installation-docker.md`](installation-docker.md)) or OpenAI (`gpt-4o-mini-tts`, with your key,
  voice of your choice). The key stays on the server. With OpenAI, the spoken sentences leave the
  PC. “Try the voice” reads a sentence and says what is wrong.
- Words are shown while you speak (with Whisper: “Transcribing…” once the sentence is said).
  You can also write the command in the field next to it.
- Settings > “Voice” also chooses who listens (ADR-0070): the browser's recognition (default;
  Chrome, Edge, Safari, not Firefox), local Whisper (the Docker stack's `voix` service, free, your
  voice stays on the PC) or OpenAI's Whisper (`gpt-4o-transcribe`, with your key, the most accurate
  on names). Whisper is given the names of the project's agents, which helps it recognize them.
  “Hey Polyagent” is still heard by the browser.
- The answer is shown and read aloud (“Spoken answer” box to turn the voice off).
- By default, what you say goes to the **directeur** (ADR-0071), who understands free sentences
  and answers aloud; its question opens the microphone for your answer: a real conversation,
  even with “Spoken announcements” unchecked. Without a directeur running, or starting with
  “command” (“Command: merge dial”), the quick commands below answer. Settings >
  “Voice” > “What I say goes to the director” to go back to the commands only.
- Every option of the voice panel has its tooltip (“ⓘ”): hover it.
- Quick commands understood (examples):
  - “where is agent 2”, “give me an update”: build state, files and commits;
  - “create an agent with Claude to add a contact page” (Claude Code, Codex, Gemini,
    Aider, or “fake agent”);
  - “show me the task list node”: centres the diagram, opens the file and frames it in
    the preview;
  - “commit agent 1”, “rebuild agent 1”;
  - “merge agent 1”, “push to GitHub”, “discard the changes of agent 2”,
    “delete agent 3”: these actions ask “yes” or “no” before running (the request
    expires after one minute).
- An agent is named by its number (“agent 2”, “agent two”), by its name, or not at all:
  it is then the one shown in the preview.
- Interpretation is done on the server side by simple rules (`packages/server/src/voice.ts`):
  fast, offline and predictable. It could be handed to an AI model later for freer requests.

## Diagram

- Each file of `src/` is a node, each relative import an edge.
- The agent can declare the planned architecture in `architecture.json` at the root of its
  worktree: `{ "nodes": [{ "file", "label", "description", "parent" }] }`. Files declared but not
  created yet show as “to do”, dashed.
- States: to do (file missing), in progress (changed since the last successful build), error
  (cited in the build's errors), done.
- The live preview adds `data-mide-src="file:line"` to JSX elements; the IDE and the preview talk
  through `postMessage` to link a node to its elements and an element to its line.
- Three views: “Project” (the whole project and what each agent changes in it), “Plan” (the
  steps of the plan validated by the project lead, their team, their agents and their state) and
  “Agent”. A plan published by the project lead (`publier_plan`) opens the Plan view (ADR-0018).
- In the “Plan” view, a green ring turns on the step where an agent is working, an inset says
  “For you to approve” or “Moving on by itself”, and a step grows (×1.6) when the mouse stays
  3 seconds over it (“Zoom on hover” setting, as for the terminals).
- The “Diagram” and “Preview” buttons of the top bar show or hide their part; the choice is kept
  in the browser.
