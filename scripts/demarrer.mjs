#!/usr/bin/env node
// Starts Polyagent in one go: the server, which serves the page built once (compiled mode;
// built again only when its code changed), then the chef de projet (Claude Code) if the
// project has none yet and the directeur of the Direction tab if there is none (ADR-0029),
// then opens the page in the browser. An existing chef and the other
// agents restart on their own, on their last conversation (ADR-0020). The other tabs open when
// Polyagent stopped come back too, the Direction tab included, their previews stopped until
// their tab is chosen (ADR-0027). With `--dev`, the page
// is served by Vite and rebuilt at each change of its code (`pnpm dev`), to work on Polyagent.
// With `--reseau`, the server also listens on the local network, for the phones paired in
// Réglages > Téléphone (ADR-0033).
//
//   pnpm demarrer [--projet C:/projets/mon-projet] [--objectif "…"] [--equipes dev,design]
//                 [--sans-chef] [--sans-directeur] [--sans-navigateur] [--dev] [--reseau]
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));

let options;
try {
  ({ values: options } = parseArgs({
    options: {
      projet: { type: 'string' },
      objectif: { type: 'string' },
      equipes: { type: 'string' },
      'sans-chef': { type: 'boolean' },
      'sans-directeur': { type: 'boolean' },
      'sans-navigateur': { type: 'boolean' },
      dev: { type: 'boolean' },
      reseau: { type: 'boolean' },
      aide: { type: 'boolean', short: 'h' },
    },
  }));
} catch (err) {
  console.error(`[demarrer] ${err.message}`);
  process.exit(1);
}
if (options.aide) {
  console.log(`Lance le serveur et ouvre la page. Sans --projet, la page s'ouvre sur l'écran
d'accueil : vous choisissez le projet et les agents à relancer. Avec --projet, ce projet s'ouvre
directement, avec les onglets de la dernière fois, et le chef de projet et le directeur sont créés
s'il n'y en a pas (POLYAGENT_ACCUEIL=non : de même sans --projet, avec le dernier projet).

  --projet <dossier>    dépôt à ouvrir devant ; les autres onglets ouverts à l'arrêt, dont
                        Direction, reviennent à côté
  --objectif "<texte>"  objectif du nouveau chef de projet (sinon il propose la suite)
  --equipes dev,design  équipes du projet (sinon celles déjà choisies)
  --sans-chef           ne crée pas de chef de projet
  --sans-directeur      ne crée pas de directeur (onglet Direction)
  --sans-navigateur     n'ouvre pas la page
  --dev                 page servie par Vite, reconstruite à chaque modification de son code
                        (pour travailler sur Polyagent ; environ 0,5 Go de mémoire en plus)
  --reseau              ouvre aussi Polyagent au Wi-Fi de la maison, pour un téléphone appairé
                        dans Réglages > Téléphone (sans --dev)`);
  process.exit(0);
}

const env = { ...process.env };
if (options.reseau && options.dev) {
  console.error('[demarrer] --reseau ne marche qu’avec la page compilée : retirez --dev');
  process.exit(1);
}
// Every address of the PC; a device that is not paired gets nothing but the pairing page.
if (options.reseau) env.HOST = '0.0.0.0';
if (options.projet) env.MULTI_IDE_PROJECT = path.resolve(options.projet);
const serverPort = env.PORT || env.SERVER_PORT || 4000;
// The server listens on PORT, the page's proxy (--dev) aims at SERVER_PORT: one port for both,
// or the page and the agents' tools would talk to another Polyagent on 4000.
env.PORT = env.SERVER_PORT = String(serverPort);
const api = `http://127.0.0.1:${serverPort}/api`;
const welcome = !options.projet && env.POLYAGENT_ACCUEIL !== 'non';
const pagePort = options.dev ? env.CLIENT_PORT || 5173 : serverPort;
const page = `http://localhost:${pagePort}${welcome && !env.MULTI_IDE_PROJECT ? '/?accueil' : ''}`;
const log = (text) => console.log(`[demarrer] ${text}`);
// `pnpm` is a .cmd under Windows: only a shell finds it.
const windows = process.platform === 'win32';

const client = path.join(root, 'packages', 'client');
const dist = path.join(client, 'dist');

// A second click on the desktop shortcut must not start another server or reopen agents.
if (welcome && !env.MULTI_IDE_PROJECT && process.argv.length === 2) {
  const running = await fetch(`${api}/accueil`, { signal: AbortSignal.timeout(2000) })
    .then((res) => res.ok && res.json())
    .catch(() => undefined);
  if (typeof running?.ouvert === 'boolean') {
    log(`Polyagent est déjà lancé : ${page}`);
    openPage();
    process.exit(0);
  }
}

/** Most recent change among the files a folder holds (node_modules aside). */
function newest(target) {
  let stat;
  try {
    stat = fs.statSync(target);
  } catch {
    return 0;
  }
  if (!stat.isDirectory()) return stat.mtimeMs;
  let latest = 0;
  for (const name of fs.readdirSync(target)) {
    if (name === 'node_modules' || name === 'dist') continue;
    latest = Math.max(latest, newest(path.join(target, name)));
  }
  return latest;
}

/** Builds the page when its code (or the shared code) changed since the last build. */
function buildPage() {
  const sources = [
    path.join(client, 'src'),
    path.join(client, 'public'),
    path.join(client, 'index.html'),
    path.join(client, 'vite.config.ts'),
    path.join(client, 'package.json'),
    path.join(root, 'packages', 'shared', 'src'),
  ];
  const built = newest(path.join(dist, 'index.html'));
  if (built && Math.max(...sources.map(newest)) <= built) return;
  log('préparation de la page (une fois après chaque mise à jour de Polyagent)…');
  const result = spawnSync('pnpm', ['--filter', '@multi-ide/client', 'exec', 'vite', 'build'], {
    cwd: root,
    env,
    stdio: 'inherit',
    shell: windows,
  });
  if (result.status !== 0) {
    log('la page n’a pas pu être préparée : relancez avec --dev, ou lancez pnpm install');
    process.exit(result.status ?? 1);
  }
}

if (!options.dev) {
  buildPage();
  env.MULTI_IDE_CLIENT_DIR = dist;
}

// Elsewhere than Windows the server gets its own process group, so that Ctrl+C (or a SIGTERM)
// stops it with everything it started (in --dev, the page's server too).
const command = options.dev ? ['dev'] : ['--filter', '@multi-ide/server', 'start'];
const dev = spawn('pnpm', command, {
  cwd: root,
  env,
  stdio: 'inherit',
  shell: windows,
  detached: !windows,
});
dev.on('exit', (code) => process.exit(code ?? 0));
const stop = (signal) => {
  try {
    if (windows) dev.kill(signal);
    else process.kill(-dev.pid, signal);
  } catch {
    // already stopped
  }
};
process.on('SIGINT', () => stop('SIGINT'));
process.on('SIGTERM', () => stop('SIGTERM'));

/** `project` names the project the call is for; without it, the server uses the active one. */
async function call(method, route, body, project) {
  const headers = {
    ...(body ? { 'Content-Type': 'application/json' } : {}),
    ...(project ? { 'x-polyagent-projet': project } : {}),
  };
  const res = await fetch(`${api}${route}`, {
    method,
    headers: Object.keys(headers).length > 0 ? headers : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `${method} ${route} : ${res.status}`);
  return data;
}

/** Retries until `check` gives a value (the server and the page take a moment to start). */
async function until(check, timeoutMs) {
  const end = Date.now() + timeoutMs;
  for (;;) {
    try {
      const value = await check();
      if (value) return value;
    } catch {
      // not up yet
    }
    if (Date.now() > end) return undefined;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

function openPage() {
  const [cmd, args] =
    process.platform === 'win32'
      ? ['cmd', ['/c', 'start', '""', page]]
      : process.platform === 'darwin'
        ? ['open', [page]]
        : ['xdg-open', [page]];
  // `start ""` (empty window title) must reach cmd as is.
  spawn(cmd, args, { stdio: 'ignore', detached: true, windowsVerbatimArguments: true })
    .on('error', () => log(`ouvrez ${page} dans le navigateur`))
    .unref();
}

/** Says which tabs came back beside the active project. */
async function tellTabs() {
  const projects = await call('GET', '/projects');
  const others = projects.filter((p) => !p.active).map((p) => p.name);
  if (others.length > 0) log(`onglets rouverts : ${others.join(', ')} (aperçus en pause)`);
}

/**
 * The project the chef de projet belongs to: the one given with --projet, else the active one.
 * The Direction tab, reopened beside it, can be the active one for a moment: it never counts.
 */
async function chefProject() {
  const projects = (await call('GET', '/projects')).filter((p) => !p.direction);
  const asked = options.projet && path.resolve(options.projet).toLowerCase();
  const found = asked
    ? projects.find((p) => p.path && path.resolve(p.path).toLowerCase() === asked)
    : (projects.find((p) => p.active) ?? projects[0]);
  return found?.id;
}

async function startChef() {
  const id = await until(chefProject, 60_000);
  if (!id) return log('le projet n’est pas ouvert : le chef de projet n’est pas lancé');
  // A new project is cloned or prepared first: give it time.
  const project = await until(async () => {
    const state = await call('GET', '/project', undefined, id);
    return state.status !== 'preparing' && state;
  }, 600_000);
  if (!project) return log('le projet ne s’est pas préparé à temps, rien d’autre n’est lancé');
  if (project.status === 'error') return log(`le projet n’a pas pu s’ouvrir : ${project.message}`);
  const agents = await call('GET', '/agents', undefined, id);
  const chef = agents.find((a) => a.role?.id === 'chef-de-projet');
  if (chef) return log(`${chef.name} reprend sa conversation dans son terminal`);
  if (options.equipes) {
    const selected = options.equipes
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    await call('PUT', '/teams', { selected }, id);
  }
  await call(
    'POST',
    '/agents',
    {
      name: 'Chef de projet',
      role: 'chef-de-projet',
      task: options.objectif?.trim() || undefined,
      wait: false,
    },
    id,
  );
  log('chef de projet créé : Claude Code démarre dans son terminal');
}

/** The directeur, in the Direction tab (opened behind the project), created the first time. */
async function startDirecteur() {
  const { agent, created } = await call('POST', '/direction/directeur', {});
  log(
    created
      ? 'directeur créé dans l’onglet Direction : Claude Code démarre dans son terminal'
      : `${agent.name} (onglet Direction) reprend sa conversation dans son terminal`,
  );
}

const up = await until(() => call('GET', '/health'), 120_000);
if (!up) {
  log(`le serveur ne répond pas sur ${api} : regardez les messages au-dessus`);
} else {
  // Without --projet, the page opens on the welcome screen (ADR-0060): the person chooses the
  // project and which agents start again; nothing is created before that.
  if (welcome) {
    log('écran d’accueil : choisissez le projet et les agents à relancer dans la page');
  } else {
    await tellTabs().catch(() => {});
    if (!options['sans-chef'])
      await startChef().catch((err) => log(`chef de projet : ${err.message}`));
    if (!options['sans-directeur'])
      await startDirecteur().catch((err) => log(`directeur : ${err.message}`));
  }
  if (!options['sans-navigateur']) {
    if (await until(() => fetch(page).then((res) => res.ok), 60_000)) openPage();
    else log(`la page ne répond pas encore : ouvrez ${page}`);
  }
  log(`Polyagent est prêt : ${page} (Ctrl+C pour tout arrêter)`);
  if (options.reseau) log('téléphone : Réglages > Téléphone sur le PC, puis scannez le QR code');
}
