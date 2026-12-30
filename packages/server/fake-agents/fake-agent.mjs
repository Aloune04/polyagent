#!/usr/bin/env node
// Scripted stand-in for a coding agent: edits the current worktree step by step so the
// interface (build statuses, diff, preview) can be exercised without a real AI.
import fs from 'node:fs/promises';
import path from 'node:path';
import readline from 'node:readline';
import { execFileSync } from 'node:child_process';

// `--pause=3000` sets the pause between writes in any shell (`VAR=x cmd` is bash only).
const pauseArg = process.argv.find((a) => a.startsWith('--pause='));
const args = process.argv.slice(2).filter((a) => a !== pauseArg);
const scenario = args[0] ?? 'composant';
// Folder of the web app inside the repository (e.g. frontend), when it is not the root.
if (args[1]) process.chdir(args[1]);
const pause = Number(pauseArg?.slice('--pause='.length) ?? process.env.FAKE_AGENT_PAUSE_MS ?? 1500);
// In the 'erreur' scenario the agent fixes the build when the IDE sends it the errors, or
// after this delay if set (useful when the automatic feedback is turned off).
const fixDelay = Number(process.env.FAKE_AGENT_FIX_DELAY_MS ?? Infinity);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (msg) => console.log(`\x1b[36m[agent]\x1b[0m ${msg}`);

// Messages typed into the terminal (by the IDE or by hand), one per line.
const lines = [];
const waiters = [];
readline.createInterface({ input: process.stdin }).on('line', (line) => {
  const waiter = waiters.shift();
  if (waiter) waiter(line);
  else lines.push(line);
});
/** Next message, or undefined after `timeout` ms. */
function nextMessage(timeout = Infinity) {
  if (lines.length > 0) return Promise.resolve(lines.shift());
  return new Promise((resolve) => {
    const waiter = (line) => {
      clearTimeout(timer);
      resolve(line);
    };
    const timer =
      timeout === Infinity
        ? undefined
        : setTimeout(() => {
            waiters.splice(waiters.indexOf(waiter), 1);
            resolve(undefined);
          }, timeout);
    waiters.push(waiter);
  });
}

async function write(file, content) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, content);
  say(`écrit ${file}`);
  await sleep(pause);
}

async function addToApp(importLine, jsx) {
  const file = 'src/App.tsx';
  let app = await fs.readFile(file, 'utf8');
  if (!app.includes(importLine)) app = `${importLine}\n${app}`;
  app = app.replace('    </main>', `      ${jsx}\n    </main>`);
  await write(file, app);
}

/** Declares the planned architecture, shown as "à faire" nodes in the IDE schema. */
async function plan(nodes) {
  await fs.writeFile('architecture.json', `${JSON.stringify({ nodes }, null, 2)}\n`);
  say("plan d'architecture écrit (architecture.json)");
  await sleep(pause);
}

const scenarios = {
  async composant() {
    say('tâche : ajouter une liste de tâches à la page');
    await plan([
      {
        file: 'src/components/TaskList.tsx',
        label: 'Liste de tâches',
        description: 'Affiche les tâches du projet',
        parent: 'src/App.tsx',
      },
    ]);
    const tasks = ['Créer le schéma', "Brancher l'aperçu", 'Ajouter la voix'];
    const component = (items) => `const tasks: string[] = ${JSON.stringify(items)};

export function TaskList() {
  return (
    <section className="tasks">
      <h2>Tâches</h2>
      <ul>
        {tasks.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
    </section>
  );
}
`;
    await write('src/components/TaskList.tsx', component([]));
    await addToApp("import { TaskList } from './components/TaskList';", '<TaskList />');
    // Add the items one by one so the live preview shows the list growing.
    for (let i = 1; i <= tasks.length; i++) {
      await write('src/components/TaskList.tsx', component(tasks.slice(0, i)));
    }
    say('terminé');
  },

  async erreur() {
    say('tâche : ajouter un compteur (avec une erreur volontaire)');
    await plan([
      {
        file: 'src/components/Counter.tsx',
        label: 'Compteur',
        description: 'Bouton qui compte les clics',
        parent: 'src/App.tsx',
      },
    ]);
    await write(
      'src/components/Counter.tsx',
      `import { useState } from 'react';

export function Counter() {
  const [count, setCount] = useState<number>('zéro');
  return <button onClick={() => setCount(count + 1)}>Clics : {count}</button>;
}
`,
    );
    await addToApp("import { Counter } from './components/Counter';", '<Counter />');
    say("le build échoue, j'attends le rapport d'erreurs de l'IDE…");
    const report = await nextMessage(fixDelay);
    say(report ? 'erreurs reçues, correction en cours' : 'correction en cours');
    await write(
      'src/components/Counter.tsx',
      `import { useState } from 'react';

export function Counter() {
  const [count, setCount] = useState(0);
  return <button onClick={() => setCount(count + 1)}>Clics : {count}</button>;
}
`,
    );
    say('terminé');
  },

  async question() {
    say('tâche : ajouter un pied de page');
    await write(
      'src/components/Footer.tsx',
      `export function Footer() {
  return <footer className="footer">Fait avec Polyagent</footer>;
}
`,
    );
    await addToApp("import { Footer } from './components/Footer';", '<Footer />');
    // Like a real AI before a step it should not take alone: ask, then wait for the answer.
    console.log('Voulez-vous que j’ajoute aussi un lien vers l’aide ? (o/n)');
    const answer = (await nextMessage()) ?? '';
    if (/^\s*o/i.test(answer)) {
      await write(
        'src/components/Footer.tsx',
        `export function Footer() {
  return (
    <footer className="footer">
      Fait avec Polyagent · <a href="#aide">Aide</a>
    </footer>
  );
}
`,
      );
      say('lien ajouté');
    } else {
      say('pas de lien');
    }
    say('terminé');
  },
};

/** Splits a file with conflict markers into its two sides ("ours" and "theirs"). */
function sides(content) {
  const ours = [];
  const theirs = [];
  let zone = 'both';
  for (const line of content.split('\n')) {
    if (line.startsWith('<<<<<<<')) zone = 'ours';
    else if (line.startsWith('|||||||')) zone = 'base';
    else if (line.startsWith('=======') && zone !== 'both') zone = 'theirs';
    else if (line.startsWith('>>>>>>>')) zone = 'both';
    else {
      if (zone === 'both' || zone === 'ours') ours.push(line);
      if (zone === 'both' || zone === 'theirs') theirs.push(line);
    }
  }
  return [ours.join('\n'), theirs.join('\n')];
}

/** Keeps both versions of every conflict (and merges the nodes of JSON plans). */
function resolve(file, content) {
  if (file.endsWith('.json')) {
    const [ours, theirs] = sides(content).map((side) => JSON.parse(side));
    const nodes = [...(ours.nodes ?? [])];
    for (const node of theirs.nodes ?? []) {
      if (!nodes.some((n) => n.file === node.file)) nodes.push(node);
    }
    return `${JSON.stringify({ ...theirs, ...ours, nodes }, null, 2)}\n`;
  }
  // \s also matches the \r of Windows line endings.
  return content
    .split('\n')
    .filter((line) => !/^(<{7}|={7}|>{7})(\s|$)/.test(line))
    .join('\n');
}

async function resolveConflicts() {
  const out = execFileSync('git', ['diff', '--name-only', '--relative', '--diff-filter=U'], {
    encoding: 'utf8',
  });
  const files = out.split('\n').filter(Boolean);
  if (files.length === 0) return say('aucun conflit trouvé');
  for (const file of files) {
    const content = await fs.readFile(file, 'utf8');
    if (!content.includes('<<<<<<<')) continue;
    await write(file, resolve(file, content));
  }
  say('conflits résolus en gardant les deux versions');
}

const run = scenarios[scenario];
if (!run) {
  console.error(`Scénario inconnu : ${scenario} (${Object.keys(scenarios).join(', ')})`);
  process.exit(1);
}
await run();
say('en attente de messages (conflits de fusion) ; Ctrl+C pour quitter');
for (;;) {
  const message = await nextMessage();
  if (/conflit/i.test(message)) await resolveConflicts();
  else if (message.trim()) say('rien à faire');
}
