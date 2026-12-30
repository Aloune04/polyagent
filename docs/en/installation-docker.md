# Polyagent in Docker: install, update, back up

**English** · [Français](../installation-docker.md)

**Option, tried again on 17 December 2026** (install, pairing, demo, fake agent, live preview,
restart; backup and restore not redone). The usual way to run Polyagent is on the PC
(`pnpm demarrer`, [installation.md](installation.md)); Docker isolates Polyagent from the rest of
the machine, at the cost of a few limits (no keychain, no phone through Tailscale).

This page is for the person who installs Polyagent and keeps it up to date on their machine. The
security precautions are in [`SECURITY.md`](../../SECURITY.md), the choice of shipping Polyagent as
a Docker image in [ADR 0035](../adr/0035-application-dans-docker.md) (in French).

The commands were tried on Docker Desktop on Windows, with Git Bash. What was not tried is marked
“not tested”. The volume and image names below (`polyagent_polyagent-donnees`,
`polyagent-polyagent`) come from the repository folder's name (`polyagent`): if yours has another
name, read the real names with `docker volume ls` and `docker image ls`.

## Install

```bash
export POLYAGENT_PROJETS=/path/to/my/repos   # the folder that holds your git repositories
export ANTHROPIC_API_KEY=...                  # or sign in to an account, see below
docker compose up --build -d polyagent
docker compose logs polyagent                 # holds the first-connection address
```

Open the `http://localhost:4000/appairer?code=…` address from the logs: the browser is paired once
(the code lasts 1 hour, for one browser only). For an account instead of a key:
`docker compose exec polyagent claude`. The port is only published on this machine. See ADR 0035.

First try, in this order:

1. Open the first-connection address and submit the form (the device name is free).
2. Connect the AI: `docker compose exec polyagent claude`, follow the sign-in, then `/exit`.
3. On the welcome screen, “Open a project”: a repository of the mounted
   folder. Then open the **Direction** tab and create an agent with the **Directeur** (director)
   role. Without a director, a project lead cannot report anything: the empty Direction tab
   refuses its reports and requests. Wait until the director is at rest.
4. In the project's tab, **“Project lead”** button: give a short objective,
   choose at least one team, then answer `o` to the proposed plan.
5. To delete a trial agent, the cross on its panel. `docker compose down` keeps the AI account and
   the data; `down -v` erases everything.

The image holds Node, git, Java 21 and Maven 3.9, for projects with a Java backend. It does not
hold Docker and does not receive `/var/run/docker.sock`: that socket would give the AI control of
your machine. Tests that need Docker (Testcontainers) run on your machine, outside Polyagent.

To hold few programs, hence few vulnerabilities, the image has no C compiler, no Python and no SSH
client: remote repositories are used over `https`, with a token. If one of your projects needs one of
them (a native Node module without a ready-made build, a `git@…` address), add it in an image of your
own, built after Polyagent's:

```dockerfile
FROM polyagent-polyagent
USER root
RUN apt-get update && apt-get install -y --no-install-recommends build-essential python3 openssh-client
USER node
```

## On Linux, if your user id is not 1000

The container runs as the `node` user (id 1000). If your projects folder belongs to another id,
which is common on Linux (`id -u` does not answer 1000), Polyagent opens your repositories but
cannot create an agent's branch there. Seen with a repository owned by id 2000: creating an agent
answers 500, `cannot lock ref 'refs/heads/agent/…': unable to create directory`. On Windows and
macOS, Docker Desktop handles the mounted folder's rights: this section does not concern you.

Run the container with your id, only once before the first start:

```bash
export POLYAGENT_UID=$(id -u) POLYAGENT_GID=$(id -g)
docker volume create polyagent_polyagent-donnees
docker volume create polyagent_polyagent-maison
docker run --rm --user root --entrypoint sh -e U=$POLYAGENT_UID -e G=$POLYAGENT_GID \
  -v polyagent_polyagent-donnees:/data -v polyagent_polyagent-maison:/home/node \
  polyagent-polyagent -c 'chown -R "$U:$G" /data /home/node'
docker compose up --build -d polyagent
```

Keep `POLYAGENT_UID` and `POLYAGENT_GID` set for every `docker compose` command (for example in a
`.env` file next to `docker-compose.yml`), otherwise the container starts again with 1000 and can
no longer write to its volumes. If the image does not exist yet, build it first with
`docker compose build polyagent`.

What was seen with id 2000: without this setup, creating an agent fails; with id 2000 and volumes
it owns, the server starts, opens the repository and creates an agent (worktree, `agent/…` branch
in the mounted repository). Two traps found: the container stops at start if the `/data` and
`/home/node` volumes do not belong to the chosen id (`EACCES`), and the `--entrypoint chown` form
leaves `/data` to id 1000 without an error, hence the `sh -c` form above. Not tested: the exact
form above with the `U` and `G` variables (the trial used 2000 written out), volumes already filled
by id 1000, an image rebuilt with `ENV HOME=/home/node` (the effect was checked with
`-e HOME=/home/node`).

## Where your data is

Three places, to know before updating or backing up.

- The `polyagent_polyagent-donnees` volume, seen in the container as `/data`. It holds Polyagent's
  state (`state/`, `reglages.json`, `appareils.json`, `comptes-rendus.json`), the agents' working
  folders (`agents/`, `depots/<name>/agents/`), and the demo project (`project/`) with the
  Direction tab's repository (`direction/`).
- The `polyagent_polyagent-maison` volume, seen as `/home/node`. It holds the AI account
  (`.claude.json`, `.claude/.credentials.json`) and what Claude Code downloaded.
- Your projects folder, mounted on `/workspace` (`POLYAGENT_PROJETS` variable). These are your git
  repositories, on your disk, outside Docker.

The agents' working folders are git _worktrees_: their `.git` file points to the repository that
created them. For the demo project, it is `/data/project/.git/worktrees/<agent>`, so in the
`polyagent-donnees` volume (checked). For a repository of your mounted folder, git keeps the
`agent/*` branches and the worktree links in that repository's `.git`, so on your disk, while the
working folders stay in `/data` (not tested here: the mounted folder was empty during the trial).
Consequence: always back up `/data` **and** your projects folder together, at the same time.

## Update

Updating changes the image, never your data: the volumes and the mounted folder stay.

1. Note the current image to be able to go back:

   ```bash
   docker tag polyagent-polyagent:latest polyagent-polyagent:precedent
   ```

   The command copies nothing: it adds a second name to the current image (tested).

2. Back up first (next section). It is not required for an update, but it is the only way back if
   something goes wrong.

3. Get the new version and rebuild:

   ```bash
   git pull
   docker compose up -d --build polyagent
   ```

   The container is replaced, the agents start again with their files, their branches and their
   history (ADR 0020). The browser's pairing and the AI account are kept: during the trials,
   several rebuilds in a row asked neither for a new pairing nor for a new sign-in.

4. Check (“Check” section).

`docker compose down` stops and removes the container, not the volumes. `docker compose down -v`
**also erases the volumes**, so your agents, your settings, the pairing and the AI account. Never
use it for an update.

Not possible yet: `docker compose pull`. The image is published in no registry, it is built at
your place from the sources. This page will need updating when it is.

## Back up

Stop Polyagent before copying: the state is made of JSON files and git repositories that the
server writes all the time, and a copy made during a write may be inconsistent.

```bash
docker compose stop polyagent
```

(Not tested: the application was running during the trials and was not stopped. The copy below
was made with it running, without error, but that is not what we recommend.)

Then one archive per volume, with a throwaway container reusing the application's image, since it
holds `tar` and needs no download. The volumes are mounted read-only (`:ro`): the command cannot
change anything in them.

```bash
mkdir -p ~/polyagent-backups
docker run --rm --user root --entrypoint tar \
  -v polyagent_polyagent-donnees:/volume:ro -v ~/polyagent-backups:/sauvegarde \
  polyagent-polyagent czf /sauvegarde/polyagent-donnees.tar.gz -C /volume .
docker run --rm --user root --entrypoint tar \
  -v polyagent_polyagent-maison:/volume:ro -v ~/polyagent-backups:/sauvegarde \
  polyagent-polyagent czf /sauvegarde/polyagent-maison.tar.gz -C /volume .
docker compose start polyagent
```

On Windows with Git Bash, put `MSYS_NO_PATHCONV=1` in front of each `docker run` and give the
backup folder as a Windows path (`C:/Users/you/polyagent-backups`), otherwise Git Bash mangles the
paths. That is how these commands were tried. On Linux and macOS, they were not tried as is
(`~/polyagent-backups`).

On the trial data, the backup gave 24 MB for `donnees` and 181 MB for `maison`.

Also back up your projects folder (`POLYAGENT_PROJETS`), with your usual tool or by pushing your
branches to your remote repository. It is in neither of these two archives.

**These archives hold secrets.** `polyagent-maison` holds the AI account
(`.claude/.credentials.json`); `polyagent-donnees` holds `reglages.json` (any git token and the
keys of “My AIs”) and `appareils.json` (the paired devices). Store them like a password: an
encrypted disk or a vault, never in a git repository or an open share.

## Restore

To do on a fresh installation or after a failure. The three steps go in this order.

1. Stop and remove the container, without touching the volumes: `docker compose down`.

2. Reset the volumes, then restore. Restoring into a volume that already holds files mixes them
   with the archive's: start from an empty volume. The first command **deletes the current data**:
   only run it if you have the backup at hand.

   ```bash
   docker volume rm polyagent_polyagent-donnees polyagent_polyagent-maison
   docker volume create polyagent_polyagent-donnees
   docker volume create polyagent_polyagent-maison
   docker run --rm --user root --entrypoint tar \
     -v polyagent_polyagent-donnees:/volume -v ~/polyagent-backups:/sauvegarde:ro \
     polyagent-polyagent xzpf /sauvegarde/polyagent-donnees.tar.gz -C /volume
   docker run --rm --user root --entrypoint tar \
     -v polyagent_polyagent-maison:/volume -v ~/polyagent-backups:/sauvegarde:ro \
     polyagent-polyagent xzpf /sauvegarde/polyagent-maison.tar.gz -C /volume
   ```

   `p` keeps the files' owners and rights: they must stay those of the container's `node` user.
   Same remark as above for Git Bash.

3. Put your projects folder back to its state at backup time, then start again:
   `docker compose up -d polyagent`.

What was checked: restoring each of the two archives into a separate test volume (created then
removed, your volumes were not touched). In both cases the list of files, their owners, their
rights and their sizes are identical to the original volumes', except the size of one folder in
`maison` (20,480 against 28,672 bytes), which the file system chooses on its own. Not tested:
starting Polyagent on the restored volumes, and the deletion then re-creation of the real volumes
described in step 2.

## Going back

If the new version does not start or misbehaves, put the old image back:

```bash
docker tag polyagent-polyagent:precedent polyagent-polyagent:latest
docker compose up -d --no-build polyagent
```

These two commands were not run, so as not to interrupt the application in use: not tested. Only
creating the `precedent` name (step 1 of the update) was. If the new version changed data in an
incompatible way, also restore the backup made before the update.

## Spoken announcements (optional)

Polyagent can read aloud the reports, the project leads' reports, the questions and the stalled
projects (tick “Spoken announcements” in the voice command panel, off by default). Without
installing anything, the browser's voice reads. For a French voice identical on every browser, the
stack can ship its own voice (Piper, behind Speaches):

1. In a `.env` file next to `docker-compose.yml`: `POLYAGENT_VOIX_URL=http://voix:8000`.
2. `docker compose --profile voix up -d --build polyagent voix`.

The `voix` service is never published outside the Docker network: only Polyagent talks to it. The
image weighs about 3 GB, and the voice model (a few tens of MB) is downloaded at the first
announcement, into the `polyagent-voix` volume. `POLYAGENT_VOIX_MODELE` chooses another voice from
Speaches' registry. If the service does not answer, the browser reads on its own. The choices and
measurements are in [ADR 0037](../adr/0037-annonces-vocales-et-voix-de-la-pile.md) (in French).
This procedure was tried on the service alone; the full chain in `docker-compose.yml` is not
tested.

### Whisper: listening to you (optional)

The same `voix` service can also listen, with Whisper (ADR-0070): much better than the browser's
recognition on agent names and technical words, free, and your voice stays on the machine. Once
the service runs as above, choose “Whisper, in the Docker stack” in Settings > “Voice” > “Who listens to your voice”. The `Systran/faster-whisper-small` model (about 500 MB) is downloaded at the
first sentence (about 30 s); then a sentence takes about 3 s on a CPU.
`POLYAGENT_ECOUTE_MODELE=Systran/faster-whisper-medium` is more accurate and slower.

With Polyagent running on the PC (`pnpm demarrer`) rather than in Docker, start the service alone,
open only on the machine, then give its address to Polyagent:

```bash
docker run -d --name polyagent-voix -p 127.0.0.1:8000:8000 \
  -v polyagent-voix:/home/ubuntu/.cache/huggingface/hub ghcr.io/speaches-ai/speaches:latest-cpu
POLYAGENT_VOIX_URL=http://127.0.0.1:8000 pnpm demarrer
```

Tried on 17 December 2026 on the service alone (sentences said by Piper, transcribed by Whisper);
a real browser's microphone is not tested.

## Check

After an installation, an update or a restore:

- `docker compose ps` must show the container `healthy` (the check queries `/api/health` every
  30 seconds; give it a few tens of seconds after the start).
- From the machine, `curl http://127.0.0.1:4000/api/health` answers **401** as long as this
  browser is not paired: that is normal, the application is not down. Inside the container, the
  answer is `{"ok":true}`:

  ```bash
  docker compose exec polyagent node -e "fetch('http://127.0.0.1:4000/api/health').then(r=>r.text()).then(console.log)"
  ```

- The image in use: `docker image ls polyagent-polyagent`. After an update, the image id changes;
  `docker inspect polyagent-polyagent-1 --format '{{.Image}}'` gives the container's.
- The version of the shipped AI: `docker compose exec polyagent claude --version`. Polyagent has no
  command showing its own version number; the version of its code is the repository's
  (`git log -1`).
- Open the page: your agents are there, with their branches and their history, and the AI account
  is still signed in.
