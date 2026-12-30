import fs from 'node:fs/promises';
import path from 'node:path';
import {
  ARCHITECTURE_FILE,
  type ArchitecturePlan,
  type BuildState,
  type GraphEdge,
  type GraphNode,
  type GraphResponse,
  type NodeKind,
  type ProjectPlan,
} from '@multi-ide/shared';

const SOURCE_EXT = ['.tsx', '.ts', '.jsx', '.js', '.css'];
const IMPORT_RE =
  /(?:import|export)\s+(?:type\s+)?(?:[\w*{}\s,$]+?\s+from\s+)?['"](\.{1,2}\/[^'"]+)['"]|import\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g;

export interface GraphInput {
  /** Agent worktree (what the agent is writing now). */
  root: string;
  /** Sources of the last build (to tell which files changed since). */
  buildSources?: string;
  build: BuildState;
  /** Files that differ from the base branch. */
  changedFromBase: string[];
}

/**
 * Architecture graph of the project: one node per source file under `src/`, one edge per
 * relative import, plus the nodes the agent declared in `architecture.json` that do not
 * exist yet. Each node gets a status from the build: à faire, en cours, terminé, erreur.
 */
export async function buildGraph(input: GraphInput): Promise<GraphResponse> {
  const { root } = input;
  const files = await listSources(root, 'src');
  const plan = await readPlan(root);
  const planned = new Map(plan.nodes.map((n) => [normalize(n.file), n]));
  const changed = new Set(input.changedFromBase);

  const edges: GraphEdge[] = [];
  const existing = new Set(files);
  for (const file of files) {
    if (file.endsWith('.css')) continue;
    const code = await fs.readFile(path.join(root, file), 'utf8');
    edges.push(...importsOf(file, code, existing));
  }
  for (const [file, decl] of planned) {
    const parent = decl.parent && normalize(decl.parent);
    if (parent && !edges.some((e) => e.from === parent && e.to === file)) {
      edges.push({ from: parent, to: file, planned: !existing.has(file) });
    }
  }

  const ids = [...new Set([...files, ...planned.keys()])].sort();
  const nodes: GraphNode[] = [];
  for (const id of ids) {
    const decl = planned.get(id);
    const exists = existing.has(id);
    const errors = input.build.status === 'failed' ? errorsFor(id, input.build.errors) : [];
    nodes.push({
      id,
      label: decl?.label ?? labelFor(id),
      kind: kindFor(id),
      planned: decl !== undefined,
      description: decl?.description,
      changed: changed.has(id),
      errors,
      status: !exists
        ? 'todo'
        : errors.length > 0
          ? 'error'
          : (await differs(root, input.buildSources, id)) ||
              (input.build.status === 'building' && changed.has(id))
            ? 'in-progress'
            : 'done',
    });
  }
  return { nodes, edges: knownEdges(edges, new Set(ids)) };
}

export interface ProjectGraphInput {
  /** Web app of the base project (the branch the agents merge into). */
  root: string;
  /** Each agent's web app, the files it adds or changes, and its build. */
  agents: { id: string; root: string; changedFromBase: string[]; build: BuildState }[];
  plan?: ProjectPlan;
}

/**
 * Overview of the whole project: the graph of the base branch, plus the files each agent adds
 * or changes (« en cours », or « erreur » when its build fails on them) with the agents working
 * on them, plus the files the plan announces that nobody has written yet (« à faire »).
 */
export async function buildProjectGraph(input: ProjectGraphInput): Promise<GraphResponse> {
  const base = await buildGraph({
    root: input.root,
    build: { status: 'success', run: 0, errors: [], output: '', stale: false },
    changedFromBase: [],
  });
  const nodes = new Map<string, GraphNode & { agents: string[]; steps: string[] }>(
    base.nodes.map((n) => [n.id, { ...n, agents: [], steps: [] }]),
  );
  const edges = [...base.edges];
  for (const agent of input.agents) {
    const sources = agent.changedFromBase.filter(isSource);
    const existing = new Set([...nodes.keys(), ...sources]);
    for (const file of sources) {
      // Deleted by the agent: the base node stays as it is.
      const code = await fs.readFile(path.join(agent.root, file), 'utf8').catch(() => undefined);
      if (code === undefined) continue;
      let node = nodes.get(file);
      if (!node) {
        node = {
          id: file,
          label: labelFor(file),
          kind: kindFor(file),
          status: 'in-progress',
          changed: true,
          planned: false,
          errors: [],
          agents: [],
          steps: [],
        };
        nodes.set(file, node);
      }
      node.changed = true;
      node.agents.push(agent.id);
      const errors = agent.build.status === 'failed' ? errorsFor(file, agent.build.errors) : [];
      if (errors.length > 0) {
        node.errors.push(...errors);
        node.status = 'error';
      } else if (node.status !== 'error') {
        node.status = 'in-progress';
      }
      if (!file.endsWith('.css')) edges.push(...importsOf(file, code, existing));
    }
  }
  for (const step of input.plan?.steps ?? []) {
    for (const raw of step.files) {
      const file = normalize(raw);
      let node = nodes.get(file);
      if (!node) {
        node = {
          id: file,
          label: labelFor(file),
          kind: kindFor(file),
          status: 'todo',
          changed: false,
          planned: true,
          description: step.title,
          errors: [],
          agents: [],
          steps: [],
        };
        nodes.set(file, node);
      }
      if (!node.steps.includes(step.id)) node.steps.push(step.id);
    }
  }
  const all = [...nodes.values()].sort((a, b) => a.id.localeCompare(b.id));
  return { nodes: all, edges: knownEdges(edges, new Set(nodes.keys())) };
}

/** Edges for the relative imports of a file, towards the files that exist. */
function importsOf(file: string, code: string, existing: Set<string>): GraphEdge[] {
  const edges: GraphEdge[] = [];
  for (const match of code.matchAll(IMPORT_RE)) {
    const spec = match[1] ?? match[2];
    const target = resolveImport(file, spec, existing);
    if (target && target !== file) edges.push({ from: file, to: target, planned: false });
  }
  return edges;
}

/** Only edges between known nodes, without duplicates. */
function knownEdges(edges: GraphEdge[], known: Set<string>): GraphEdge[] {
  const seen = new Set<string>();
  return edges.filter((e) => {
    const key = `${e.from}->${e.to}`;
    if (!known.has(e.from) || !known.has(e.to) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function isSource(file: string): boolean {
  return (
    file.startsWith('src/') &&
    SOURCE_EXT.includes(path.posix.extname(file)) &&
    !file.endsWith('.d.ts')
  );
}

async function listSources(root: string, dir: string): Promise<string[]> {
  const result: string[] = [];
  let entries: import('node:fs').Dirent[];
  try {
    entries = await fs.readdir(path.join(root, dir), { withFileTypes: true });
  } catch {
    return result;
  }
  for (const entry of entries) {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) result.push(...(await listSources(root, rel)));
    else if (SOURCE_EXT.includes(path.extname(entry.name)) && !entry.name.endsWith('.d.ts')) {
      result.push(rel);
    }
  }
  return result;
}

async function readPlan(root: string): Promise<ArchitecturePlan> {
  try {
    const plan = JSON.parse(
      await fs.readFile(path.join(root, ARCHITECTURE_FILE), 'utf8'),
    ) as ArchitecturePlan;
    return { nodes: Array.isArray(plan.nodes) ? plan.nodes.filter((n) => n?.file) : [] };
  } catch {
    return { nodes: [] };
  }
}

function resolveImport(from: string, spec: string, existing: Set<string>): string | undefined {
  const base = path.posix.normalize(path.posix.join(path.posix.dirname(from), spec));
  const candidates = [
    base,
    ...SOURCE_EXT.map((ext) => base + ext),
    ...SOURCE_EXT.map((ext) => `${base}/index${ext}`),
  ];
  // TypeScript projects often import `./x.js` for `./x.ts`.
  if (/\.jsx?$/.test(base))
    candidates.push(base.replace(/\.jsx?$/, '.ts'), base.replace(/\.jsx?$/, '.tsx'));
  return candidates.find((c) => existing.has(c));
}

async function differs(root: string, buildSources: string | undefined, file: string) {
  if (!buildSources) return false;
  const [now, built] = await Promise.all([
    fs.readFile(path.join(root, file)).catch(() => undefined),
    fs.readFile(path.join(buildSources, file)).catch(() => undefined),
  ]);
  if (!now) return false;
  return !built || !now.equals(built);
}

function errorsFor(file: string, errors: string[]): string[] {
  return errors.filter((line) => line.includes(file));
}

function normalize(file: string): string {
  return path.posix.normalize(file.replace(/\\/g, '/')).replace(/^\.\//, '');
}

function labelFor(file: string): string {
  const name = path.posix.basename(file);
  return name.endsWith('.css') ? name : name.replace(/\.[jt]sx?$/, '');
}

function kindFor(file: string): NodeKind {
  const name = path.posix.basename(file);
  if (name.endsWith('.css')) return 'style';
  if (/^(main|index)\.[jt]sx?$/.test(name) && path.posix.dirname(file) === 'src') return 'entry';
  if (/\.[jt]sx$/.test(name) && /^[A-Z]/.test(name)) return 'component';
  return 'module';
}
