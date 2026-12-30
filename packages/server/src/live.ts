import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { LIVE_PREFIX, type LiveState } from '@multi-ide/shared';
import { syncTree } from './sync.js';

/** Ports the previews look in, from the first one: never given to a project (ADR-0057). */
export const PREVIEW_PORTS = 200;

const RUNNER = fileURLToPath(new URL('../live/live-server.mjs', import.meta.url));

interface LiveServer {
  state: LiveState;
  child?: ChildProcess;
  snapshot: string;
  /** Stopped on purpose (project in the background): not an error. */
  stopping?: boolean;
}

export interface LiveManagerOptions {
  /** Folder holding one snapshot per agent. */
  root: string;
  /** node_modules shared by all snapshots (a function when only known once the project is ready). */
  modules: string | (() => string);
  firstPort?: number;
  /** Start dev servers (disabled in tests that only check snapshots). */
  servers?: boolean;
}

/**
 * Live preview: each agent has a snapshot folder that only receives files from builds that
 * succeeded, served by its own Vite dev server. Vite's hot reload then shows each valid
 * change as soon as it compiles, without ever showing broken code.
 */
export class LiveManager extends EventEmitter {
  private readonly servers = new Map<string, LiveServer>();
  private readonly usedPorts = new Set<number>();
  private nextPort: number;
  /** Project in the background: the snapshots stay up to date, no dev server runs. */
  private asleep = false;

  constructor(private readonly options: LiveManagerOptions) {
    super();
    this.nextPort = options.firstPort ?? 5300;
  }

  state(id: string): LiveState {
    return this.servers.get(id)?.state ?? { status: 'stopped', url: `${LIVE_PREFIX}/${id}/` };
  }

  port(id: string): number | undefined {
    const server = this.servers.get(id);
    return server?.state.status === 'running' ? server.state.port : undefined;
  }

  snapshotDir(id: string): string {
    return path.join(this.options.root, id);
  }

  /** Copies a worktree that just built successfully into the agent's snapshot, then serves it. */
  async publish(id: string, worktree: string): Promise<void> {
    let server = this.servers.get(id);
    if (!server) {
      server = { state: this.state(id), snapshot: this.snapshotDir(id) };
      this.servers.set(id, server);
    }
    await fs.mkdir(server.snapshot, { recursive: true });
    const changed = await syncTree(worktree, server.snapshot);
    const modules = path.join(server.snapshot, 'node_modules');
    const shared =
      typeof this.options.modules === 'function' ? this.options.modules() : this.options.modules;
    if (!(await exists(modules)) && (await exists(shared))) {
      await fs.symlink(shared, modules, 'junction');
    }
    server.state = { ...server.state, syncedAt: Date.now(), changedFiles: changed };
    this.emitState(id);
    if (!this.asleep) this.serve(id, server);
  }

  /**
   * Stops the dev servers and keeps the snapshots, which go on receiving the successful builds:
   * a project in the background takes no memory for previews nobody looks at (ADR-0027).
   */
  async sleep(): Promise<void> {
    this.asleep = true;
    await Promise.all(
      [...this.servers.values()].map((server) => {
        server.stopping = true;
        return killAndWait(server.child);
      }),
    );
  }

  /** Starts again the dev servers of the snapshots: the project is in front again. */
  wake(): void {
    this.asleep = false;
    for (const [id, server] of this.servers) this.serve(id, server);
  }

  /**
   * Starts the dev server of one snapshot, even in the background: a page or an agent's browser
   * asked for this preview.
   */
  wakeOne(id: string): void {
    const server = this.servers.get(id);
    if (server) this.serve(id, server);
  }

  /** Starts the snapshot's dev server, unless it runs or starts already. */
  private serve(id: string, server: LiveServer): void {
    if (this.options.servers === false || server.state.status !== 'stopped') return;
    server.stopping = false;
    // Not awaited: the build loop must not wait for the dev server to boot.
    this.start(id, server).catch((err: unknown) => {
      server.state = { ...server.state, status: 'error', error: String(err) };
      this.emitState(id);
    });
  }

  async stop(id: string): Promise<void> {
    const server = this.servers.get(id);
    if (!server) return;
    this.servers.delete(id);
    if (server.state.port) this.usedPorts.delete(server.state.port);
    await killAndWait(server.child);
    await fs.rm(server.snapshot, { recursive: true, force: true });
  }

  async stopAll(): Promise<void> {
    await Promise.all([...this.servers.values()].map((s) => killAndWait(s.child)));
    this.servers.clear();
  }

  private async start(id: string, server: LiveServer): Promise<void> {
    const port = await this.allocatePort();
    // Put to sleep while a port was looked for.
    if (server.stopping) {
      this.usedPorts.delete(port);
      return;
    }
    server.state = { ...server.state, status: 'starting', port, error: undefined };
    this.emitState(id);

    const child = spawn(process.execPath, [RUNNER, String(port), `${LIVE_PREFIX}/${id}/`], {
      cwd: server.snapshot,
      env: { ...process.env, FORCE_COLOR: '0' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    server.child = child;
    let log = '';
    await new Promise<void>((resolve) => {
      const onData = (chunk: Buffer) => {
        log = (log + chunk.toString()).slice(-4000);
        if (log.includes(`READY ${port}`) && server.state.status === 'starting') {
          server.state = { ...server.state, status: 'running' };
          this.emitState(id);
          resolve();
        }
      };
      child.stdout?.on('data', onData);
      child.stderr?.on('data', onData);
      child.on('exit', (code) => {
        this.usedPorts.delete(port);
        if (this.servers.get(id) !== server) return resolve();
        server.child = undefined;
        const failed = code !== 0 && !server.stopping;
        server.state = {
          ...server.state,
          status: failed ? 'error' : 'stopped',
          port: undefined,
          error: failed ? log.trim().split('\n').slice(-5).join('\n') : undefined,
        };
        this.emitState(id);
        resolve();
      });
    });
  }

  private async allocatePort(): Promise<number> {
    for (let port = this.nextPort; port < this.nextPort + PREVIEW_PORTS; port++) {
      if (this.usedPorts.has(port)) continue;
      if (await portFree(port)) {
        this.usedPorts.add(port);
        return port;
      }
    }
    throw new Error('Aucun port libre pour le serveur d’aperçu');
  }

  private emitState(id: string): void {
    this.emit('state', id, { ...this.state(id) });
  }
}

function portFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = net.createServer();
    probe.once('error', () => resolve(false));
    probe.listen(port, '127.0.0.1', () => probe.close(() => resolve(true)));
  });
}

async function exists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

function killAndWait(child?: ChildProcess): Promise<void> {
  if (!child || child.exitCode !== null) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(() => child.kill('SIGKILL'), 3000);
    child.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
    child.kill('SIGTERM');
  });
}
