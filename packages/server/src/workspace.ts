import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { simpleGit, type SimpleGit } from 'simple-git';
import { GIT_NO_PROMPT } from './guards.js';

export interface WorkspaceOptions {
  /** Folder holding the base project, the agent worktrees and runtime state. */
  root: string;
  /** Template copied into the base project the first time. */
  template: string;
  /**
   * Existing git repository to work on directly (its history, branches and remote are kept)
   * instead of a copy of the template.
   */
  project?: string;
  /**
   * Folder of the web app inside the project (built, previewed and drawn as a schema), e.g.
   * `frontend`. Detected when omitted.
   */
  app?: string;
  /** Defaults to `main`, or to the current branch of an existing repository. */
  baseBranch?: string;
  /** Install the template's dependencies (skipped in tests). */
  install?: boolean;
  /** Installs the dependencies of the web app folder (`npm ci` or `npm install`; tests). */
  installer?: (appPath: string, locked: boolean) => Promise<void>;
}

/** The web app's lockfile, whose changes call for a new install (ADR-0049). */
const LOCKFILE = 'package-lock.json';

export interface Worktree {
  slug: string;
  branch: string;
  path: string;
}

const execFileAsync = promisify(execFile);

const GIT_IDENTITY = ['-c', 'user.name=Multi-IDE', '-c', 'user.email=multi-ide@localhost'];

/**
 * Owns the base git repository and one worktree + branch per agent.
 * Layout: <root>/project (base repo, or the existing repository given as `project`),
 * <root>/agents/<slug> (worktrees), <root>/state.
 */
export class WorkspaceManager {
  readonly root: string;
  readonly projectPath: string;
  readonly agentsPath: string;
  readonly statePath: string;
  /** True when working on an existing repository rather than a copy of the template. */
  readonly existing: boolean;
  baseBranch: string;
  /** Folder of the web app inside the project, `''` when it is the project itself. */
  appDir = '';
  /**
   * False when the project has no web app (no package.json with a `build` script): nothing
   * is installed, built or previewed, the agents still work on their branches.
   */
  webApp = true;
  private readonly template: string;
  private readonly install: boolean;
  private readonly installer: (appPath: string, locked: boolean) => Promise<void>;
  private readonly app?: string;
  private readonly fixedBase: boolean;
  /** Author of the commits made by the IDE: the repository's own identity when it has one. */
  private identity = GIT_IDENTITY;
  private git!: SimpleGit;

  constructor(options: WorkspaceOptions) {
    this.root = path.resolve(options.root);
    this.existing = Boolean(options.project);
    this.projectPath = options.project
      ? path.resolve(options.project)
      : path.join(this.root, 'project');
    this.agentsPath = path.join(this.root, 'agents');
    this.statePath = path.join(this.root, 'state');
    this.template = options.template;
    this.baseBranch = options.baseBranch ?? 'main';
    this.fixedBase = options.baseBranch !== undefined;
    this.install = options.install ?? true;
    this.installer =
      options.installer ??
      ((appPath, locked) =>
        // Without a lockfile, none is written: an untracked one in the project folder would
        // block the merge of the agent that commits its own.
        run(
          'npm',
          locked
            ? ['ci', '--no-audit', '--no-fund']
            : ['install', '--no-package-lock', '--no-audit', '--no-fund'],
          appPath,
        ));
    this.app = options.app;
  }

  /** The web app of the base project. */
  get appPath(): string {
    return this.appIn(this.projectPath);
  }

  /** The web app inside a worktree. */
  appIn(wtPath: string): string {
    return path.join(wtPath, this.appDir);
  }

  /** Keeps the paths inside the web app, relative to it (repository paths in, app paths out). */
  appRelative(files: string[]): string[] {
    if (!this.appDir) return files;
    const prefix = `${this.appDir}/`;
    return files.filter((f) => f.startsWith(prefix)).map((f) => f.slice(prefix.length));
  }

  /** Tree of the web app at a commit (the whole commit when the app is the project). */
  appTree(commit: string): string {
    return this.appDir ? `${commit}:${this.appDir}` : commit;
  }

  /**
   * Creates the base project from the template on first run (or opens the existing
   * repository), then installs the web app's dependencies.
   */
  async prepare(onProgress: (message: string) => void = () => {}): Promise<void> {
    await fs.mkdir(this.agentsPath, { recursive: true });
    await fs.mkdir(this.statePath, { recursive: true });

    const exists = await pathExists(path.join(this.projectPath, '.git'));
    if (this.existing) {
      if (!exists) {
        throw new Error(`${this.projectPath} n’est pas un dépôt git (dossier .git introuvable)`);
      }
      this.git = simpleGit(this.projectPath);
      if (!this.fixedBase) {
        const current = await this.currentBranch();
        if (!current) {
          throw new Error(
            `${this.projectPath} n’est sur aucune branche : faites d’abord git checkout main`,
          );
        }
        this.baseBranch = current;
      }
      const email = await this.git.raw(['config', 'user.email']).catch(() => '');
      if (email.trim()) this.identity = [];
      // A repository without any commit yet (just created, or cloned while empty): the agent
      // worktrees start from a commit.
      if (!(await this.hasCommit())) {
        onProgress('Premier commit du dépôt vide');
        await this.initialCommit();
      }
    } else if (!exists) {
      onProgress('Création du projet de démo');
      await fs.cp(this.template, this.projectPath, {
        recursive: true,
        filter: (src) => !/[\\/](node_modules|dist)([\\/]|$)/.test(src),
      });
      const git = simpleGit(this.projectPath);
      await git.init(['-b', this.baseBranch]);
      await git.add('.');
      await git.raw([...GIT_IDENTITY, 'commit', '-m', 'Projet initial']);
    }
    this.git = simpleGit(this.projectPath);
    await this.pruneOwnWorktrees();
    this.appDir = await findApp(this.projectPath, this.app);
    this.webApp = this.app !== undefined || (await hasBuildScript(this.appPath));

    if (
      this.install &&
      this.webApp &&
      !(await pathExists(path.join(this.appPath, 'node_modules')))
    ) {
      onProgress('Installation des dépendances du projet');
      // With a lockfile, install exactly what it lists and leave it untouched.
      const locked = await pathExists(path.join(this.appPath, LOCKFILE));
      await this.installer(this.appPath, locked);
      await this.rememberInstall();
    }
  }

  /** Where the lockfile of the last install is remembered (ADR-0049). */
  private get installFile(): string {
    return path.join(this.statePath, 'installation.json');
  }

  /** Fingerprint of the web app's lockfile in the project folder, or none without one. */
  private async lockHash(): Promise<string | undefined> {
    try {
      const content = await fs.readFile(path.join(this.appPath, LOCKFILE));
      return createHash('sha256').update(content).digest('hex');
    } catch {
      return undefined;
    }
  }

  private async rememberInstall(): Promise<void> {
    const hash = await this.lockHash();
    if (!hash) return;
    await fs.mkdir(this.statePath, { recursive: true });
    await fs.writeFile(this.installFile, JSON.stringify({ hash }));
  }

  /**
   * Whether the shared dependencies no longer follow the lockfile of the base branch (ADR-0049).
   * Only when the base branch is checked out in the project folder, where they are installed.
   * The first look remembers the lockfile as installed.
   */
  async dependenciesStale(): Promise<boolean> {
    if (!this.install || !this.webApp) return false;
    if (!(await pathExists(path.join(this.appPath, 'node_modules')))) return false;
    if ((await this.currentBranch()) !== this.baseBranch) return false;
    const hash = await this.lockHash();
    if (!hash) return false;
    let saved: string | undefined;
    try {
      saved = (JSON.parse(await fs.readFile(this.installFile, 'utf8')) as { hash?: string }).hash;
    } catch {
      // Never remembered: the dependencies there are taken as installed from this lockfile.
    }
    if (saved === undefined) {
      await this.rememberInstall();
      return false;
    }
    return saved !== hash;
  }

  /** Installs the shared dependencies again from the lockfile (`npm ci`). */
  async reinstall(): Promise<void> {
    await this.installer(this.appPath, true);
    await this.rememberInstall();
  }

  /**
   * Existing agent worktrees of this IDE (used to restore agents after a server restart). Those
   * of another Polyagent on the same repository are left out: their folder is not ours to attach.
   */
  async listWorktrees(): Promise<Worktree[]> {
    const out = await this.git.raw(['worktree', 'list', '--porcelain']);
    const result: Worktree[] = [];
    for (const block of out.split('\n\n')) {
      const wtPath = block.match(/^worktree (.+)$/m)?.[1];
      const branch = block.match(/^branch refs\/heads\/(.+)$/m)?.[1];
      if (wtPath && branch?.startsWith('agent/') && isInside(wtPath, this.agentsPath)) {
        result.push({ slug: branch.slice('agent/'.length), branch, path: wtPath });
      }
    }
    return result;
  }

  /** Agent branches of the repository, with or without a worktree (as slugs). */
  async agentBranches(): Promise<string[]> {
    const out = await this.git.raw(['branch', '--list', '--format=%(refname:short)', 'agent/*']);
    return out
      .split('\n')
      .map((b) => b.trim())
      .filter((b) => b.startsWith('agent/'))
      .map((b) => b.slice('agent/'.length));
  }

  async createWorktree(slug: string): Promise<Worktree> {
    const branch = `agent/${slug}`;
    const wtPath = path.join(this.agentsPath, slug);
    await this.git.raw(['worktree', 'add', '-b', branch, wtPath, this.baseBranch]);
    // Share the base project's dependencies instead of installing them per agent.
    const modules = path.join(this.appPath, 'node_modules');
    const app = this.appIn(wtPath);
    if ((await pathExists(modules)) && (await pathExists(app))) {
      await fs.symlink(modules, path.join(app, 'node_modules'), 'junction');
    }
    return { slug, branch, path: wtPath };
  }

  /**
   * Forgets the worktrees of this IDE's agents whose folder is gone, like `git worktree prune`
   * but only under `agentsPath`. The same repository may be open in another Polyagent (in
   * Docker, the Windows paths of its worktrees do not exist): a plain prune there forgets them
   * all, and every agent of the other one loses its git.
   */
  private async pruneOwnWorktrees(): Promise<void> {
    const common = (await this.git.raw(['rev-parse', '--git-common-dir'])).trim();
    const admin = path.join(path.resolve(this.projectPath, common), 'worktrees');
    const ids = await fs.readdir(admin).catch(() => [] as string[]);
    for (const id of ids) {
      const entry = path.join(admin, id);
      const gitdir = (await fs.readFile(path.join(entry, 'gitdir'), 'utf8').catch(() => '')).trim();
      if (!gitdir || (await pathExists(path.join(entry, 'locked')))) continue;
      const wtPath = path.dirname(path.resolve(gitdir));
      if (!isInside(wtPath, this.agentsPath) || (await pathExists(wtPath))) continue;
      await fs.rm(entry, { recursive: true, force: true });
    }
  }

  /**
   * Keeps a path out of git in every worktree (`info/exclude` of the repository), for files the
   * IDE writes for the agents and that must never be committed.
   */
  async ignoreInWorktrees(pattern: string): Promise<void> {
    const common = (await this.git.raw(['rev-parse', '--git-common-dir'])).trim();
    const file = path.join(path.resolve(this.projectPath, common), 'info', 'exclude');
    const current = await fs.readFile(file, 'utf8').catch(() => '');
    if (current.split(/\r?\n/).includes(pattern)) return;
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.appendFile(file, `${current && !current.endsWith('\n') ? '\n' : ''}${pattern}\n`);
  }

  /**
   * Removes an agent's worktree and branch. Under Windows a folder still used by a program (a
   * terminal, an editor or the Explorer opened in it) cannot be removed: after a few seconds
   * of retries, the folder is noted and removed at the next start. False in that case.
   */
  async removeWorktree(wt: Worktree): Promise<boolean> {
    await this.git.raw(['worktree', 'remove', '--force', wt.path]).catch(() => {});
    try {
      await removeDir(wt.path);
    } catch (err) {
      await this.setLeftover(wt.slug, true);
      console.warn(
        `[workspace] le dossier ${wt.path} est encore utilisé par un autre programme ` +
          `(${(err as NodeJS.ErrnoException).code ?? err}) : il sera effacé au prochain démarrage`,
      );
      return false;
    }
    await this.pruneOwnWorktrees();
    await this.git.raw(['branch', '-D', wt.branch]).catch(() => {});
    await this.setLeftover(wt.slug, false);
    return true;
  }

  /**
   * Removes the worktrees of deleted agents that could not be removed before (see
   * `removeWorktree`). Returns the slugs whose folder is still in use.
   */
  async removeLeftovers(): Promise<Set<string>> {
    const remaining = new Set<string>();
    for (const slug of await this.leftovers()) {
      const wt = { slug, branch: `agent/${slug}`, path: path.join(this.agentsPath, slug) };
      if (!(await this.removeWorktree(wt))) remaining.add(slug);
    }
    return remaining;
  }

  private get leftoversPath(): string {
    return path.join(this.statePath, 'dossiers-a-effacer.json');
  }

  private async leftovers(): Promise<string[]> {
    try {
      return JSON.parse(await fs.readFile(this.leftoversPath, 'utf8')) as string[];
    } catch {
      return [];
    }
  }

  private async setLeftover(slug: string, pending: boolean): Promise<void> {
    const current = await this.leftovers();
    if (current.includes(slug) === pending) return;
    const next = pending ? [...current, slug] : current.filter((s) => s !== slug);
    if (next.length) await fs.writeFile(this.leftoversPath, JSON.stringify(next, null, 2));
    else await fs.rm(this.leftoversPath, { force: true });
  }

  /**
   * Uncommitted changes in a worktree (paths relative to it). Read in the background while a
   * merge or a commit may run in the same worktree: `git status` refreshes the index when it
   * can, which takes `index.lock` and made the other command fail. No optional lock here.
   */
  async changedFiles(wtPath: string): Promise<string[]> {
    const out = await simpleGit(wtPath).raw([
      '--no-optional-locks',
      'status',
      '--porcelain=v1',
      '-z',
      '--untracked-files=all',
    ]);
    const entries = out.split('\0').filter(Boolean);
    const files: string[] = [];
    for (let i = 0; i < entries.length; i++) {
      // « XY path »; a rename or a copy is followed by the path it came from.
      files.push(entries[i].slice(3));
      if (/[RC]/.test(entries[i].slice(0, 2))) i++;
    }
    return files;
  }

  /** The last commits of a worktree's branch over the base, newest first (`abc1234 Message`). */
  async recentCommits(wtPath: string, max = 15): Promise<string[]> {
    const out = await simpleGit(wtPath).raw([
      'log',
      '--oneline',
      `-${max}`,
      `${this.baseBranch}..HEAD`,
    ]);
    return out.split('\n').filter(Boolean);
  }

  async commitsAhead(wtPath: string): Promise<number> {
    const out = await simpleGit(wtPath).raw(['rev-list', '--count', `${this.baseBranch}..HEAD`]);
    return Number(out.trim()) || 0;
  }

  /** Tree of the web app at the worktree's current commit. */
  async headTree(wtPath: string): Promise<string> {
    const spec = this.appDir ? `HEAD:${this.appDir}` : 'HEAD^{tree}';
    return (await simpleGit(wtPath).raw(['rev-parse', spec])).trim();
  }

  /** Commit where the agent branch left the base branch. */
  async mergeBase(wtPath: string): Promise<string> {
    return (await simpleGit(wtPath).raw(['merge-base', this.baseBranch, 'HEAD'])).trim();
  }

  /**
   * Files the agent branch committed since it left the base branch (paths relative to the
   * worktree). Read in the background like `changedFiles`: no optional lock.
   */
  async branchFiles(wtPath: string): Promise<string[]> {
    const git = simpleGit(wtPath);
    const base = (await git.raw(['merge-base', this.baseBranch, 'HEAD'])).trim();
    const out = await git.raw(['--no-optional-locks', 'diff', '--name-only', base, 'HEAD']);
    return out.split('\n').filter(Boolean);
  }

  /**
   * The commit of the base branch when the project folder itself is on that branch: its files
   * are then the base branch's. Undefined when another branch is checked out there.
   */
  async baseHead(): Promise<string | undefined> {
    const current = (await this.git.raw(['rev-parse', '--abbrev-ref', 'HEAD'])).trim();
    if (current !== this.baseBranch) return undefined;
    return (await this.git.raw(['rev-parse', 'HEAD'])).trim();
  }

  /** Files that differ from the base branch (committed or not, including new files). */
  async changedSinceBase(wtPath: string): Promise<string[]> {
    const git = simpleGit(wtPath);
    const base = (await git.raw(['merge-base', this.baseBranch, 'HEAD'])).trim();
    const tracked = await git.raw(['diff', '--name-only', base]);
    const untracked = await git.raw(['ls-files', '--others', '--exclude-standard']);
    return [...new Set(`${tracked}\n${untracked}`.split('\n').filter(Boolean))];
  }

  /** Diff of everything the agent did (commits and working tree) against the base branch. */
  async diff(wtPath: string): Promise<{ diff: string; files: string[] }> {
    const git = simpleGit(wtPath);
    // Mark untracked files as intent-to-add so they appear in the diff.
    await git.raw(['add', '--intent-to-add', '--all']);
    const base = (await git.raw(['merge-base', this.baseBranch, 'HEAD'])).trim();
    const diff = await git.raw(['diff', base]);
    const names = await git.raw(['diff', '--name-only', base]);
    return { diff, files: names.split('\n').filter(Boolean) };
  }

  async commit(wtPath: string, message: string): Promise<string> {
    const git = simpleGit(wtPath);
    await git.add(['--all']);
    await git.raw([...this.identity, 'commit', '-m', message]);
    return (await git.revparse(['HEAD'])).trim();
  }

  /**
   * Commits one file of the project folder on the base branch, and nothing else: the person's
   * other changes there stay as they are. Only when the base branch is checked out there.
   */
  async commitBaseFile(file: string, message: string): Promise<void> {
    if ((await this.currentBranch()) !== this.baseBranch) {
      throw new Error(`Le dossier du projet n’est pas sur ${this.baseBranch}`);
    }
    await this.git.raw(['add', '--', file]);
    await this.git.raw([...this.identity, 'commit', '-m', message, '--', file]);
  }

  async commitsBehind(wtPath: string): Promise<number> {
    const out = await simpleGit(wtPath).raw(['rev-list', '--count', `HEAD..${this.baseBranch}`]);
    return Number(out.trim()) || 0;
  }

  /** Commits on the base branch. */
  async baseCommits(): Promise<number> {
    const out = await this.git.raw(['rev-list', '--count', this.baseBranch]);
    return Number(out.trim()) || 0;
  }

  /**
   * Brings the base branch into the agent branch. On conflict the merge is left in progress
   * with conflict markers in the files, for the agent to resolve.
   */
  async mergeBaseInto(wtPath: string): Promise<{ conflicts: string[] }> {
    const git = simpleGit(wtPath);
    // simple-git does not always reject on conflicts (git reports them on stdout).
    const error = await git
      .raw([
        ...this.identity,
        'merge',
        '--no-edit',
        '-m',
        `Fusion de ${this.baseBranch}`,
        this.baseBranch,
      ])
      .then(
        () => undefined,
        (err: unknown) => err,
      );
    const conflicts = await this.unmergedFiles(wtPath);
    if (error && conflicts.length === 0) throw error;
    return { conflicts };
  }

  /** State of a merge in progress: files still holding conflict markers. */
  async mergeState(wtPath: string): Promise<{ inProgress: boolean; conflicts: string[] }> {
    const git = simpleGit(wtPath);
    const head = await git.raw(['rev-parse', '-q', '--verify', 'MERGE_HEAD']).catch(() => '');
    if (!head.trim()) return { inProgress: false, conflicts: [] };
    const conflicts: string[] = [];
    for (const file of await this.unmergedFiles(wtPath)) {
      const content = await fs.readFile(path.join(wtPath, file), 'utf8').catch(() => '');
      if (/^(<{7}|>{7})( |$)/m.test(content)) conflicts.push(file);
    }
    return { inProgress: true, conflicts };
  }

  /**
   * Moves the base branch to the agent branch, which must already contain it. When the base
   * branch is checked out in the project folder, its files are updated too.
   */
  async fastForwardBase(branch: string): Promise<string[]> {
    const checkedOut = (await this.currentBranch()) === this.baseBranch;
    const args = checkedOut
      ? ['merge', '--ff-only', branch]
      : ['fetch', '.', `${branch}:${this.baseBranch}`];
    const fail = (err: unknown): never => {
      const detail = err instanceof Error ? err.message.trim() : String(err);
      throw new Error(`${this.baseBranch} n’a pas pu avancer dans ${this.projectPath} : ${detail}`);
    };
    try {
      await this.git.raw(args);
      return [];
    } catch (err) {
      // Untracked files of the project folder that the branch brings: the ones that are safe
      // to put aside are, then the merge is tried once more.
      const blocking = checkedOut ? untrackedInTheWay(err) : [];
      if (blocking.length === 0) return fail(err);
      const aside: string[] = [];
      for (const file of blocking) {
        if (await this.putAside(branch, file)) aside.push(file);
        else return fail(err);
      }
      await this.git.raw(args).catch(fail);
      return aside;
    }
  }

  /**
   * Moves an untracked file of the project folder out of a merge's way, into the state folder,
   * when nothing of the person's is lost: the branch brings the same content, or the file is
   * generated (a lockfile, the output of the Playwright MCP server). False otherwise.
   */
  private async putAside(branch: string, file: string): Promise<boolean> {
    const full = path.join(this.projectPath, file);
    const content = await fs.readFile(full).catch(() => undefined);
    if (!content) return false;
    const theirs = await this.git
      .raw(['show', `${branch}:${file.replace(/\\/g, '/')}`])
      .catch(() => undefined);
    const same = theirs !== undefined && Buffer.from(theirs).equals(content);
    if (!same && !GENERATED.test(file.replace(/\\/g, '/'))) return false;
    const backup = path.join(this.statePath, 'mis-de-cote', String(Date.now()), file);
    await fs.mkdir(path.dirname(backup), { recursive: true });
    await fs.rename(full, backup);
    return true;
  }

  private async hasCommit(): Promise<boolean> {
    const head = await this.git.raw(['rev-parse', '-q', '--verify', 'HEAD']).catch(() => '');
    return Boolean(head.trim());
  }

  /**
   * Gives the current branch an empty first commit, without touching the index: files the
   * person already staged stay staged, they are not committed in their name.
   */
  private async initialCommit(): Promise<void> {
    const tree = (await gitInput(this.projectPath, ['mktree'], '')).trim();
    const commit = (
      await gitInput(
        this.projectPath,
        [...this.identity, 'commit-tree', tree, '-m', 'Premier commit'],
        '',
      )
    ).trim();
    await this.git.raw(['update-ref', 'HEAD', commit]);
  }

  /** Branch checked out in the project folder (empty when detached). */
  private async currentBranch(): Promise<string> {
    const out = await this.git.raw(['symbolic-ref', '-q', '--short', 'HEAD']).catch(() => '');
    return out.trim();
  }

  /** URL of the `origin` remote of the base project, if set. */
  async remoteUrl(): Promise<string | undefined> {
    const url = await this.git.raw(['remote', 'get-url', 'origin']).catch(() => '');
    return url.trim() || undefined;
  }

  async setRemote(url: string): Promise<void> {
    const current = await this.remoteUrl();
    await this.git.raw(['remote', current ? 'set-url' : 'add', 'origin', url]);
  }

  /** Base branch commits missing from the remote (undefined before the first push). */
  async unpushed(): Promise<number | undefined> {
    const remote = `refs/remotes/origin/${this.baseBranch}`;
    const known = await this.git.raw(['rev-parse', '-q', '--verify', remote]).catch(() => '');
    if (!known.trim()) return undefined;
    const out = await this.git.raw(['rev-list', '--count', `${remote}..${this.baseBranch}`]);
    return Number(out.trim()) || 0;
  }

  /**
   * Pushes the base branch to `origin`. The token for the remote's address (the one saved in
   * the settings for GitHub, or MULTI_IDE_GIT_TOKEN) is sent as an HTTP header and never
   * written to the git config.
   */
  async push(
    tokenFor: (url: string) => string | undefined = () => process.env.MULTI_IDE_GIT_TOKEN,
  ): Promise<string> {
    const url = (await this.remoteUrl()) ?? '';
    return gitRemote(this.projectPath, [
      ...gitAuth(url, tokenFor(url)),
      'push',
      '-u',
      'origin',
      this.baseBranch,
    ]);
  }

  /**
   * Pushes an agent branch to `origin` for continuous integration (ADR-0044). Never the base
   * branch. `--force-with-lease`: the branch is Polyagent's, but a change pushed by someone else
   * since the last push is not overwritten.
   */
  async pushBranch(
    branch: string,
    tokenFor: (url: string) => string | undefined = () => process.env.MULTI_IDE_GIT_TOKEN,
  ): Promise<string> {
    if (branch === this.baseBranch || !/^[\w./-]+$/.test(branch)) {
      throw new Error(`Branche refusée : ${branch}`);
    }
    const url = (await this.remoteUrl()) ?? '';
    return gitRemote(this.projectPath, [
      ...gitAuth(url, tokenFor(url)),
      'push',
      '--force-with-lease',
      'origin',
      `refs/heads/${branch}:refs/heads/${branch}`,
    ]);
  }

  /** The commit an agent branch points to. */
  async headOf(wtPath: string): Promise<string> {
    return (await simpleGit(wtPath).revparse(['HEAD'])).trim();
  }

  private async unmergedFiles(wtPath: string): Promise<string[]> {
    const out = await simpleGit(wtPath).raw(['diff', '--name-only', '--diff-filter=U']);
    return out.split('\n').filter(Boolean);
  }

  /** Throws away uncommitted changes, back to the last commit of the agent branch. */
  async discard(wtPath: string): Promise<void> {
    const git = simpleGit(wtPath);
    await git.raw(['reset', '--hard', 'HEAD']);
    await git.raw(['clean', '-fd']);
  }
}

/** Options for git to send a token (GitHub or GitLab) to an https remote, as an HTTP header. */
export function gitAuth(url: string, token: string | undefined): string[] {
  if (!token || !/^https:/i.test(url)) return [];
  const user = /gitlab/i.test(url) ? 'oauth2' : 'x-access-token';
  const basic = Buffer.from(`${user}:${token}`).toString('base64');
  return ['-c', `http.extraHeader=Authorization: Basic ${basic}`];
}

/**
 * Runs a git command that talks to a remote (push, clone): it fails instead of waiting for a
 * password nobody can type, and its error is git's own message.
 */
export async function gitRemote(cwd: string, args: string[], timeout = 120_000): Promise<string> {
  const { stdout, stderr } = await execFileAsync('git', args, {
    cwd,
    env: { ...process.env, ...GIT_NO_PROMPT },
    timeout,
    maxBuffer: 10_000_000,
  }).catch((err: { stderr?: string; message: string }) => {
    throw new Error((err.stderr || err.message).trim());
  });
  return `${stdout}${stderr}`.trim();
}

/** Runs git with `input` on its standard input and returns its output. */
export function gitInput(cwd: string, args: string[], input: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn('git', args, { cwd });
    let out = '';
    let err = '';
    child.stdout.on('data', (chunk: Buffer) => (out += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (err += chunk.toString()));
    child.on('error', reject);
    // Git that stops before it has read its input (its folder removed meanwhile) makes the write
    // fail with EPIPE: left unhandled, that error takes the whole process down. Its exit code,
    // read below, says what went wrong.
    child.stdin.on('error', () => {});
    child.on('close', (code) =>
      code === 0 ? resolve(out) : reject(new Error(err.trim() || `git ${args[0]} : ${code}`)),
    );
    child.stdin.end(input);
  });
}

/** Folders where a web app usually lives in a repository that also holds a backend. */
const APP_FOLDERS = ['frontend', 'front', 'client', 'web', 'app', 'webapp'];

/**
 * Folder of the web app inside the project: the one given, the project itself when it has a
 * `build` script, otherwise the first sub-folder that has one (usual names first).
 */
export async function findApp(project: string, given?: string): Promise<string> {
  if (given !== undefined) {
    const normalized = path.posix.normalize(given.replace(/\\/g, '/')).replace(/\/+$/, '');
    const rel = normalized === '.' ? '' : normalized;
    if (
      rel === '..' ||
      rel.startsWith('../') ||
      path.posix.isAbsolute(rel) ||
      /^[a-z]:/i.test(rel)
    ) {
      throw new Error(`Le dossier de l’application doit être dans le projet : ${given}`);
    }
    if (!(await pathExists(path.join(project, rel, 'package.json')))) {
      throw new Error(`Aucun package.json dans le dossier de l’application : ${given}`);
    }
    return rel;
  }
  if (await hasBuildScript(project)) return '';
  const entries = await fs.readdir(project, { withFileTypes: true });
  const folders = entries
    .filter((e) => e.isDirectory() && !e.name.startsWith('.') && e.name !== 'node_modules')
    .map((e) => e.name)
    .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  for (const folder of folders) {
    if (await hasBuildScript(path.join(project, folder))) return folder;
  }
  return '';
}

function rank(folder: string): number {
  const i = APP_FOLDERS.indexOf(folder.toLowerCase());
  return i === -1 ? APP_FOLDERS.length : i;
}

export async function hasBuildScript(dir: string): Promise<boolean> {
  try {
    const pkg = JSON.parse(await fs.readFile(path.join(dir, 'package.json'), 'utf8')) as {
      scripts?: Record<string, string>;
    };
    return typeof pkg.scripts?.build === 'string';
  } catch {
    return false;
  }
}

/**
 * Removes a folder. A file still held by a program that is ending (Windows answers EBUSY or
 * EPERM) is retried for about ten seconds.
 */
export async function removeDir(dir: string): Promise<void> {
  await fs.rm(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
}

export async function pathExists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

/** Whether a path is a folder's own or under it (case aside under Windows and macOS). */
export function isInside(child: string, folder: string): boolean {
  const fold = (p: string) => (process.platform === 'linux' ? p : p.toLowerCase());
  const rel = path.relative(fold(path.resolve(folder)), fold(path.resolve(child)));
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function run(cmd: string, args: string[], cwd: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, stdio: 'ignore', shell: process.platform === 'win32' });
    child.on('error', reject);
    child.on('exit', (code) =>
      code === 0 ? resolve() : reject(new Error(`${cmd} ${args.join(' ')} a échoué (${code})`)),
    );
  });
}

/** Files a tool writes, never the person's own work: put aside when they block a merge. */
const GENERATED =
  /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml)$|(^|\/)\.playwright-mcp\//;

/**
 * The untracked files git names when a merge would overwrite them (« The following untracked
 * working tree files would be overwritten by merge: »), or none for another failure.
 */
export function untrackedInTheWay(err: unknown): string[] {
  const text = err instanceof Error ? err.message : String(err);
  const at = text.search(/untracked working tree files would be overwritten/);
  if (at < 0) return [];
  const files: string[] = [];
  for (const line of text.slice(at).split(/\r?\n/).slice(1)) {
    if (!/^\s+\S/.test(line)) break;
    files.push(line.trim());
  }
  return files;
}
