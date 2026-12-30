# Installing and testing Polyagent

**English** · [Français](../installation.md)

Step-by-step installation on Windows, macOS and Linux, then two ways to test: run the automatic
tests (a few minutes, nothing to do), or follow the manual walkthrough below to see each feature
with your own eyes (about 20 minutes).

The interface is in English or French (Settings > “Appearance”): labels are quoted in
English. What stays in « French quotes » is still in French: the demo project and the messages typed to
the agents.

You need a computer (macOS, Windows or Linux). The server runs on that computer and only accepts
local connections; a paired phone can reach it (Settings > Phone, see
[telephone-tailscale.md](telephone-tailscale.md)). Polyagent is used daily on Windows and checked
on Linux by the CI; macOS has not been tried: please report any problem.

## Install and start

### The easiest way: the installation script

You only need git (on Windows, [Git for Windows](https://git-scm.com/download/win), default
options).

1. Get Polyagent.

   ```bash
   git clone https://github.com/Aloune04/polyagent.git
   ```

2. Run the installation, only once:
   - **Windows**: double-click `installer.cmd`, in the `polyagent` folder;
   - **Linux, macOS**: in a terminal, `cd polyagent` then `./installer.sh`.

   The script installs what is missing, asking before each step: Node 22 (in its own folder, if
   it is not already on the PC), pnpm, the dependencies, on Linux a compiler (with the
   administrator password), and Claude Code. Allow 1 to 6 minutes. It can be run again safely.

3. Then, every time: the **Polyagent** shortcut (desktop or applications menu). The page opens on
   the welcome screen. The first time, the **guided start** offers to
   connect your AIs, GitHub and Jira; “Set up later” skips it. For a first try
   without spending tokens: “Open a project” › “Demo project”. To stop: close the terminal window or press Ctrl+C in it.

To sign in to Claude Code: type `claude` once in a terminal. After an update (`git pull`), run the
script again.

The manual steps, if the script gets stuck or to know what it does:

### On a Windows PC, by hand

Only once:

1. Install [Node.js 22 LTS](https://nodejs.org) (`.msi` installer, default options; the « tools
   for native modules » box is not needed) and [Git for Windows](https://git-scm.com/download/win)
   (default options).
2. Open **PowerShell** (Start menu, type “PowerShell”) and allow the scripts installed on the
   PC, including those of npm and of the AI CLIs. Answer “Y” to the question:

   ```powershell
   Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
   ```

3. Still in PowerShell:

   ```powershell
   npm install -g pnpm@10
   cd $HOME
   git clone https://github.com/Aloune04/polyagent.git
   cd polyagent
   pnpm install
   ```

4. For real agents (optional: fake agents are enough to discover the interface), install Claude
   Code then sign in once:

   ```powershell
   irm https://claude.ai/install.ps1 | iex
   claude
   ```

   The installer puts `claude.exe` in `%USERPROFILE%\.local\bin`. If it says this folder is
   missing from the PATH, add it for your own terminals; Polyagent's terminals find it anyway.

Then, every time, in PowerShell: `cd $HOME\polyagent` then `pnpm demarrer`. The page opens on
http://localhost:4000, on the welcome screen: nothing runs before a project is chosen. The first
time, follow the guided start or choose “Set up later”. For a first try without
spending tokens: “Open a project” › “Demo project”.
Later, “Agents to restart” says who starts again with a resumed project: its
leads by default, spending real tokens; **“None”** restarts nobody. To stop: Ctrl+C in
PowerShell.

To work on Polyagent's code: `pnpm dev`, then http://localhost:5173.

If Windows asks to allow Node.js through the firewall, “Cancel” is enough: everything stays on
the PC.

### On macOS or Linux, by hand

Only once: install [Node.js 22](https://nodejs.org) and git (`xcode-select --install` on macOS;
on Linux, also `build-essential` and `python3` to compile `node-pty`). A distribution's own Node
is often too old: check `node --version` (22 or later).

Then in a terminal:

```bash
corepack enable          # otherwise: sudo corepack enable, or npm install -g pnpm@10
git clone https://github.com/Aloune04/polyagent.git
cd polyagent
pnpm install
curl -fsSL https://claude.ai/install.sh | bash   # optional: Claude Code, for real agents
```

Then, every time: `pnpm demarrer`, then choose a project on the welcome screen
(http://localhost:4000). The first time, choose “Guided start”; “Set up later” skips it.
For a first try: “Open a project” › “Demo project”.

### On one of your repositories (for example my-project)

Start `pnpm demarrer` as usual, choose a project on the welcome screen, then the “Settings” button:

- [ ] GitHub tab: paste a token (“Generate new token” link in the window, Contents permission
      set to “Read and write”), “Save”: “Token …abcd saved for the account your-account”. Close and reopen: the token is never shown again.
- [ ] “Project” tab, “Open a folder”: the list shows `C:\projects`,
      repositories have a “git repository” badge. Tap `my-project`, “Open my-project”.
- [ ] Or “Clone from GitHub”: choose `your-account/my-project` in “Your GitHub repositories”, “Clone and open”.
- [ ] Welcome screen (logo at the top left), “New project”: describe an idea,
      name `essai-guide`, “Web application ready to customise”, “No board”, keep the teams, untick “Start the project lead and the director”
      (otherwise real tokens are spent). The project opens in a tab, without agents, with the idea in `docs/idee.md`; a
      banner offers to start the lead.
- [ ] “New project” › “Quick creation”, name `essai-web`, “Web application”: the project is created in `C:\projects\essai-web` and opens, a fake agent builds its component there. Then
      `essai-vide`, “Empty”: the agent shows “No build” and the preview
      explains why.
- [ ] Start `pnpm demarrer` again: the welcome screen offers the last chosen project. « Rouvrir ›
      Projet de démo » goes back to the demo; the agents of the project you left come back when
      you reopen it.

The repository's name shows at the top, and the first time the IDE installs the dependencies of
`frontend/`. Agents work on `agent/*` branches of the repository; “Merge” moves
`main` forward in the repository's folder, and the `main · N` button pushes to GitHub.

- [ ] New agent “Shell only, no agent”: its build passes, the preview shows the login page,
      the diagram shows the files of `frontend/src`.
- [ ] Click the « Connexion » node, change the title in the editor then Ctrl+S: the preview
      follows.
- [ ] “Open in a tab”: the application opens full size. With the
      backend started (`docker compose up -d` in my-project), the `/api` calls reach it.

## Automatic tests

```bash
pnpm test                                  # server, about 15 seconds
pnpm exec playwright install chromium      # only once
pnpm test:e2e                              # full journeys in a browser, about 3 minutes
```

Expected result: every test passes (more than 500 on the server side, about sixty on the browser
side). These tests do not touch an open Polyagent. On Windows, several server tests fail (they
start `bash`, which `node-pty` does not find): to check as the CI does, on Linux,
`docker compose run --rm --build verifications`.

## Manual walkthrough

Fake agents imitate an AI: no need for Claude Code or a subscription for these steps. Tick as you
go.

### 1. Terminals

- [ ] On Windows, the menu next to “+ Terminal” offers PowerShell, Git Bash and the command
      prompt: each new terminal opens with the chosen type.
- [ ] “+ Terminal” three times: three independent terminals open.
- [ ] Type `echo hello` in one: the answer only shows in that one.
- [ ] Close a terminal with its cross.

### 2. An agent that builds a component

- [ ] “+ New agent”, name `Liste`, task `Ajouter une liste de tâches` (add a
      task list), AI “Fake agent: adds a component”, then
      “Create agent”.
- [ ] The agent's terminal shows what it writes. The badge goes through “Building” then
      “Build passed”.
- [ ] “Preview”: the « Tâches » list appears and fills up without reloading the whole
      page.
- [ ] “Diagram” tab: the « Liste de tâches » node is first “To do”,
      dashed, then “Done”.

### 3. An error fixed on its own

- [ ] New agent `Compteur`, AI “Fake agent: error, then fix”.
- [ ] The badge turns to “Build error” with a `TS2345` error. The preview keeps the last
      version that worked.
- [ ] “Diff and commit”: the “Commit” button is greyed out while the build fails.
- [ ] A few seconds later, the agent's terminal receives a `[Multi-IDE]` line with the error.
      The agent fixes it, the build turns green again, and the preview shows « Clics : 0 ».

### 4. Diagram, editor and preview linked

- [ ] In the `Liste` agent's panel, “Agent” view of the diagram: click the « Liste de tâches »
      node. The file opens in the editor and the list is framed in orange in the preview.
- [ ] “Pick an element”, then click an element of the preview: the
      file opens at the right line.
- [ ] In the editor, replace `Ajouter la voix` with `Tester la voix`, then Ctrl+S (or
      “Save”): a build starts and the preview shows the new text.

### 5. Commit, merge and conflict

- [ ] For each agent: “Diff and commit”, review, “Commit”.
- [ ] “Merge” on `Liste` and accept: the top button turns to `main · 2`.
- [ ] “Merge” on `Compteur`: both agents changed `src/App.tsx` at the same place, so a
      conflict shows and goes to the agent's terminal, which resolves it.
- [ ] When the build is green, “Merge” again: `main` holds the list and the counter.

### 6. Push

Without touching GitHub, with a local repository playing the server:

- [ ] In a terminal: `git init --bare ~/polyagent-essai.git`
- [ ] `main · N` button, address `~/polyagent-essai.git` as a full path (for example
      `/Users/<you>/polyagent-essai.git`), “Save”, then “Push”: a success
      message, then “Already up to date”.

With a real empty GitHub repository: save a token in “Settings”, GitHub tab (« Contents: read
and write » right on this repository), then set its `https://github.com/...git` address.

### 6 bis. Progress strip

- [ ] Create an agent with “Fake agent: asks a question”: under the top
      bar, its dot turns blue then red, and the “1 waiting” counter appears.
- [ ] Hover the dot: the bubble shows the task and the question.
- [ ] Type `o` then Enter in the agent's terminal: the dot leaves red and the counter disappears.
- [ ] “Diff and commit”, commit: the dot turns green and the fourth line lights up.
- [ ] With many agents (or on a phone), the strip scrolls sideways.

### 6 ter. Team and project lead

- [ ] “+ New agent”, role “Front-end developer”: the AI switches to
      Claude Code and the model to `sonnet`. With a fake agent, the panel shows the
      “Front-end developer” badge.
- [ ] With Claude Code installed: role “Tester”, a task. As soon as Claude Code is
      ready, a « [Polyagent] Tu es Testeur… » line is written in its terminal and it starts.
      `git status` in its folder does not show `.polyagent/agent.md`.
- [ ] “Project lead” button, an objective (for example « Ajouter une page
      contact »). It proposes a plan ending with « Je lance ce plan ? (o/n) » and its dot turns
      red. Answer `o`: it creates the agents, which appear in the strip.
- [ ] “Project lead” button on my-project, objective left empty: it reads README, CLAUDE.md
      and `doc/` (ADRs, architecture proposal), sums up where the project stands, proposes one to
      three next steps and a plan for the first one, then « (o/n) ».
- [ ] Right after “Create”, the `claude --model opus …` line is written in the lead's terminal
      without waiting for the build.
- [ ] A missing AI (“Other command…”: `ia-absente`, role Testeur): the panel says in red that
      it did not start, the card shows “An AI did not start”.
- [ ] By voice or in writing: “Tell the project lead: how is the team doing?”: the sentence is written in its terminal.
- [ ] An agent without AI (shell only): “Tell <its name>: hello” is refused.
- [ ] The “Role” field offers the dev, design and marketing teams, in that order, each with its
      lead first.

### 6 quater. A lead per team

- [ ] “Project lead” button: the creation shows “Project teams”, three
      boxes ticked. Untick “Marketing team”, create.
- [ ] “Project lead · teams” badge in its panel: the marketing box is unticked. Tick it
      again, “Save”.
- [ ] With Claude Code: objective « Ajouter une page contact », answer `o` to the plan. The
      project lead creates “Design team lead” then “Dev team lead”; each creates its
      agents without asking again. The strip groups them: DESIGN, DEV, each lead first.
- [ ] When the design lead is done, a « [Chef d'équipe design] … » line arrives in the project
      lead's terminal, which passes it on to the dev lead.
- [ ] By voice: “Tell the design lead: how are the mock-ups going?”: the sentence is written in
      the design lead's terminal. “Tell the project lead: …” goes to the project lead.
- [ ] A “Dev team lead” created by hand (without a project lead) proposes its plan and
      waits for « (o/n) ».
- [ ] During the creations, the “Creating the team…” card at the bottom left lists
      each member by team with its role and step, then “The team is ready”. Clicking a name goes to its panel.
- [ ] “+ New agent”, type a name, click beside it: the window stays. Escape, reopen: what
      you typed is back. “Cancel” clears it.

### 6 quinquies. Legal and innovation teams

- [ ] “Settings”, OpenLegi tab: a fake token is refused; the real one (openlegi.fr account,
      Légifrance and EUR-Lex sources turned on) shows “Token …1234 saved”.
- [ ] “+ New agent”, DPO role: “OpenLegi sources: Légifrance, EUR-Lex.”; without a token,
      the message is red.
- [ ] With Claude Code and the token: a DPO with the task « Inventaire des données personnelles »
      (inventory of personal data). In its terminal, `/mcp` shows `legifrance` and `eurlex`
      connected; it cites articles with their link and writes `docs/juridique/avis-dpo.md`.
- [ ] “Technology watcher” role (watch): it searches the web without asking permission for each search
      and writes `docs/innovation/veille-AAAA-MM-JJ.md` with its dated sources.
- [ ] “Skills coach” role (skills coach), task « Renforcer le testeur »: it reads
      `.polyagent/roles-actuels/roles/testeur.md` and commits `.polyagent/roles/testeur.md` and
      `docs/innovation/competences.md`. After the merge, the Testeur role takes the new sheet.
- [ ] Project lead with the five teams ticked, objective « Ajouter un formulaire de contact »:
      its plan calls the legal team (DPO) for the form's data.

### 6 sexies. Validated plan, Project view, Diagram and Preview

- [ ] “Diagram” button of the top bar: the diagram disappears, the preview takes its place.
      “Preview”: the panel disappears. Reload the page: the choice is kept. Put them back.
- [ ] Full-screen icon of the diagram (right of Projet / Plan / Agent): the diagram takes the
      whole page; Escape or the back icon puts it back next to the terminals. Same for the
      preview (icons right of “Reload”).
- [ ] “Reduce” icon: the diagram becomes a small square in the bottom-right corner,
      kept up to date. Minimise the preview too: the terminals take the full width. Tap a square:
      it comes back to its normal size. Reload the page: the sizes are kept.
- [ ] Top bar: four groups (project, agents, display, terminal) and icons for voice, zoom,
      settings and help. The arrow next to “+ Terminal” opens the list of terminals.
- [ ] With Claude Code: project lead, objective « Ajouter une page contact », answer `o`. The
      diagram opens on the “Plan” view: a box per step, coloured by team, “To do” then the
      names of the leads and agents, and the state following their work.
- [ ] Click an agent's name in a step: the preview shows that agent.
- [ ] “Project” view: the files each agent changes carry its name, the files announced by the
      plan are “To do”, dashed. A click opens the file.
- [ ] After a merge, the step turns “Done” and the progress moves forward.

### 6 septies. Roles' tools

- [ ] Settings, “Tools” tab: eight servers, “Online” or “Ready”;
      « Il faut uv » (uv needed) for Semgrep and arXiv if uv is not installed.
- [ ] Copy a plugin's command (for example code-review) and run it once in a terminal:
      `claude plugin list` shows it.
- [ ] With Claude Code, a Développeur front: `.polyagent/agent.md` has a « Tes outils » (your
      tools) section with the preview's address. In its terminal, `/mcp` shows context7,
      playwright and chrome-devtools connected. Ask it for a Lighthouse audit of the preview.
- [ ] A Testeur: it opens the preview with Playwright and runs an accessibility audit.
- [ ] A DPO: `.claude/skills/verifier-citations-juridiques/` exists in its worktree, and its
      opinion ends with a « Références vérifiées » (checked references) section.

### 7. History

- [ ] “History” in an agent's panel: a timeline of the steps appears.
- [ ] Click an old step: diagram, files and preview go back to that moment (the editor is
      read-only).
- [ ] Autoplay: the build is replayed.

### 8. Voice

- [ ] “Voice” button (allow the microphone). Tap “Speak” once, say “Where is agent 1?”, then stay silent: the sentence goes on its own, the answer is shown and
      spoken.
- [ ] Hold “Speak”, speak, release: the sentence goes on release.
- [ ] Click beside the terminals, hold the space bar, say “Give me an update”, release. In a terminal, the space bar still types a space.
- [ ] Tick “Hey Polyagent”, close the panel, say “Hey Polyagent, give me an update”: the
      panel opens and answers. A sentence without “Polyagent” does nothing.
- [ ] “Show me the task list node”: the diagram centres
      and the file opens.
- [ ] “Merge agent 1”: the IDE asks for confirmation. Answer “no”:
      nothing happens.
- [ ] Write a command in the field next to the button, then Enter: same result.
- [ ] “Delete agent 9”: refused, there is no agent 9.

### 9. A real AI

You need the CLI installed and signed in on the computer (for example `claude` for Claude Code).

- [ ] New agent with “Claude Code” and a task, for example: « Add a contact page with a name,
      e-mail and message form ».
- [ ] Follow the terminal, the diagram and the preview while it works. If a build fails, the
      error is sent back to it automatically.
- [ ] If the project has a `test` script that fails: the preview updates, but the panel lists the
      failing tests and the agent receives « Les tests échouent… » (the tests fail).
- [ ] After 3 unsuccessful sends, the timeline notes “Red build or tests: escalation X → Y”
      (escalation), the panel shows the new model, and the agent gets its attempts again.

### 9 bis. Board, Jira and business teams

- [ ] “Board” view: the cards of the validated plan are there; move a card;
      “Done” is refused while its branch is not merged and its criteria not ticked.
- [ ] Settings > Jira, with a trial site: « Tester la connexion »; the board follows a Jira
      project; a status change is written to Jira (or proposed, depending on the setting).
- [ ] “Business” view: a business team's decisions, with their sources; validate one,
      refuse one with a reason (it goes to the skills coach).

### 9 ter. Phone and themes

- [ ] Settings > “Appearance”: light, colourful, high contrast, then system; the
      terminal and the editor follow; the choice holds after a reload.
- [ ] With Tailscale ([telephone-tailscale.md](telephone-tailscale.md)): publish, pair the phone,
      add Polyagent to the home screen; the bell, then an agent asking a question: « <agent> vous
      attend » arrives on the phone.

### 10. Mobile and restart

- [ ] Shrink the window to a phone's width (or the device mode of the developer tools):
      everything moves to one column.
- [ ] `pnpm demarrer --projet C:/projects/my-project`: the server starts, the project lead is
      created (Claude Code starts in its terminal), the page opens in the browser. Ctrl+C stops
      everything; run the same command again: no second lead, this one resumes its conversation.
- [ ] Ctrl+C in the `pnpm demarrer` terminal, start again then “Resume the last session”: the agents come back with their files, and their AI restarts on
      its own in their terminal. A Claude Code agent resumes its conversation (`claude --continue`
      typed in its terminal, it remembers what it was doing); another AI receives its role and
      task again.

## Starting again from a clean project

Stop the server and delete the `.workspaces/` folder. All the agents' work is lost; at the next
start, the demo project is created again.

## Reporting a problem

Write down the step, what was expected and what happened, with a screenshot and the last lines of
the `pnpm demarrer` terminal. Solutions to common problems are in [`runbook.md`](../runbook.md)
(in French).
