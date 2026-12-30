import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createAgent, resetServer, waitForProject } from './helpers';

const PROJECT = path.resolve('.workspaces/e2e/project');
const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' });

test.beforeAll(async ({ request }) => waitForProject(request));
test.beforeEach(async ({ page, request }) => {
  await resetServer(request);
  // Headless Chromium has no microphone: a fake recognizer "hears" window.__nextUtterance,
  // window.__hear(text) makes the listening recognizer hear a sentence, and spoken answers are
  // recorded in window.__spoken.
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__spoken = [];
    w.__cancels = 0;
    w.__nextUtterance = '';
    const cancel = window.speechSynthesis.cancel.bind(window.speechSynthesis);
    window.speechSynthesis.cancel = () => {
      w.__cancels = Number(w.__cancels) + 1;
      cancel();
    };
    const live = new Set<FakeRecognition>();
    w.__hear = (text: string) =>
      [...live]
        .at(-1)
        ?.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: text } }] });
    class FakeRecognition {
      onresult: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      stopped = false;
      start() {
        live.add(this);
        const text = String(w.__nextUtterance);
        setTimeout(() => {
          // A real recognizer sends nothing more once the final result is out.
          if (this.stopped) return;
          this.onresult?.({
            resultIndex: 0,
            results: [{ isFinal: false, 0: { transcript: text.split(' ')[0] } }],
          });
        }, 30);
      }
      stop() {
        this.stopped = true;
        live.delete(this);
        const text = String(w.__nextUtterance);
        this.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: text } }] });
        setTimeout(() => this.onend?.(), 10);
      }
      abort() {
        this.stopped = true;
        live.delete(this);
        setTimeout(() => this.onend?.(), 10);
      }
    }
    w.SpeechRecognition = FakeRecognition;
    window.speechSynthesis.speak = (u: SpeechSynthesisUtterance) => {
      // The silent sentence that unlocks the voice at the first touch is not speech.
      if (u.text.trim()) (w.__spoken as string[]).push(u.text);
      // A sentence only ends when a test asks for it: some tests need it to still be said.
      if (w.__speechEnds) setTimeout(() => (u.onend as (() => void) | null)?.(), 20);
    };
  });
});
// Merges change the shared project: put main back to its first commit for the other tests.
test.afterEach(async ({ request }) => {
  await resetServer(request);
  const first = git('-C', PROJECT, 'rev-list', '--max-parents=0', 'main').trim();
  git('-C', PROJECT, 'reset', '--hard', first);
});

/** The sentence the microphone will hear next. */
async function willSay(page: Page, sentence: string) {
  await page.evaluate(
    (s) => ((window as unknown as Record<string, unknown>).__nextUtterance = s),
    sentence,
  );
}

/** Makes the always-on recognizer (« Dis Polyagent ») hear a sentence. */
async function hear(page: Page, sentence: string) {
  await page.evaluate(
    (s) => (window as unknown as { __hear: (t: string) => void }).__hear(s),
    sentence,
  );
}

/** Holds the push-to-talk button while "saying" the sentence. */
async function say(page: Page, sentence: string) {
  await willSay(page, sentence);
  const mic = page.getByRole('button', { name: 'Parler', exact: true });
  await mic.hover();
  await page.mouse.down();
  // Release only once the first words show, like a person who sees they are heard, and after a
  // tap's length: a short tap would listen until silence instead.
  await expect(page.getByTestId('voice-interim')).toContainText(sentence.split(' ')[0]);
  await expect(page.getByRole('button', { name: 'Relâchez pour envoyer' })).toBeVisible();
  await page.waitForTimeout(400);
  await page.mouse.up();
}

async function type(page: Page, sentence: string) {
  await page.getByLabel('Commande écrite').fill(sentence);
  await page.getByLabel('Commande écrite').press('Enter');
}

test('voice commands: status spoken, node shown, merge after a spoken « oui »', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await createAgent(page, 'Liste', 'Liste de tâches', 'fake:composant');
  const agent = page.locator('[data-agent="liste"]');
  await expect(agent.getByTestId('agent-terminal').locator('.xterm-rows')).toContainText(
    'en attente de messages',
    { timeout: 60_000 },
  );
  await expect(agent.getByTestId('build-status')).toHaveAttribute('data-build', 'success', {
    timeout: 30_000,
  });

  await page.getByRole('button', { name: 'Voix' }).click();
  const voice = page.getByTestId('voice-panel');
  const replies = voice.getByTestId('voice-reply');

  // « Où en est l'agent 1 ? » → transcript shown, answer shown and spoken.
  await say(page, "Où en est l'agent 1 ?");
  await expect(voice.getByTestId('voice-said').last()).toHaveText("Où en est l'agent 1 ?");
  await expect(replies.last()).toContainText('Liste : build réussi, 3 fichiers modifiés');
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __spoken: string[] }).__spoken.at(-1)))
    .toContain('Liste : build réussi');

  // « Montre-moi le nœud liste de tâches » → node selected and centered, file and element shown.
  await type(page, 'Montre-moi le nœud liste de tâches');
  await expect(replies.last()).toHaveText('Voici Liste de tâches.');
  const panel = page.getByTestId('preview-panel');
  await expect(
    panel.locator('[data-testid="schema-node"][data-file="src/components/TaskList.tsx"]'),
  ).toHaveClass(/selected/);
  await expect(panel.getByTestId('file-view')).toHaveAttribute(
    'aria-label',
    'Fichier src/components/TaskList.tsx',
  );
  await expect(panel.frameLocator('iframe').locator('section[data-mide-focus]')).toContainText(
    'Tâches',
  );

  // Commit, then a merge that waits for a spoken « oui ».
  await type(page, "Commite l'agent Liste");
  await expect(replies.last()).toContainText('C’est commité pour Liste');
  const before = git('-C', PROJECT, 'rev-parse', 'main');
  await say(page, "Fusionne l'agent 1");
  await expect(replies.last()).toHaveText(
    'Je vais fusionner la branche agent/liste de Liste dans main. Tu confirmes ?',
  );
  await expect(voice.getByTestId('voice-confirm')).toBeVisible();
  expect(git('-C', PROJECT, 'rev-parse', 'main')).toBe(before);
  await say(page, 'Non');
  await expect(replies.last()).toHaveText('D’accord, j’annule.');

  // Hands-free: after « Dis Polyagent, fusionne… », a plain « oui » answers the question, while
  // a long sentence (the IDE's own voice, talk around the computer) is ignored.
  await voice.getByLabel('« Dis Polyagent »').check();
  await hear(page, "Dis Polyagent fusionne l'agent 1");
  await expect(replies.last()).toContainText('Tu confirmes ?');
  await hear(page, 'je vais fusionner la branche agent liste dans main tu confirmes');
  await hear(page, 'Oui');
  await expect(replies.last()).toHaveText('Liste est fusionné dans main.', { timeout: 30_000 });
  await expect(voice.getByTestId('voice-confirm')).toBeHidden();
  expect(git('-C', PROJECT, 'show', 'main:src/App.tsx')).toContain('<TaskList />');
});

test('talking without holding a button: tap, space bar and « Dis Polyagent »', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Voix' }).click();
  const voice = page.getByTestId('voice-panel');
  const said = voice.getByTestId('voice-said');
  const replies = voice.getByTestId('voice-reply');
  const close = () => page.getByRole('button', { name: 'Fermer la commande vocale' }).click();

  // A tap: it listens until the person is silent, then sends.
  await willSay(page, 'Fais-moi le point');
  await voice.getByRole('button', { name: 'Parler', exact: true }).click();
  await expect(voice.getByRole('button', { name: 'Touchez pour envoyer' })).toBeVisible();
  await expect(said.last()).toHaveText('Fais-moi le point');
  await expect(replies.last()).toHaveText('Il n’y a aucun agent pour le moment.');

  // The space bar, panel closed: the panel opens and listens while the bar is held.
  await close();
  await expect(voice).toBeHidden();
  await willSay(page, 'Aide');
  await page.keyboard.down('Space');
  await expect(voice).toBeVisible();
  await expect(voice.getByTestId('voice-interim')).toHaveText('Aide');
  await page.keyboard.up('Space');
  await expect(said.last()).toHaveText('Aide');
  await expect(replies.last()).toContainText('Tu peux dire');
  // Typing a command still types its spaces.
  await page.getByLabel('Commande écrite').press('Space');
  await expect(page.getByLabel('Commande écrite')).toHaveValue(' ');
  await page.getByLabel('Commande écrite').fill('');

  // « Dis Polyagent »: heard with the panel closed, talk without it is ignored.
  await voice.getByLabel('« Dis Polyagent »').check();
  await close();
  await hear(page, 'on mange à quelle heure ?');
  await hear(page, 'Dis Polyagent, fais-moi le point');
  await expect(voice).toBeVisible();
  await expect(said.last()).toHaveText('fais-moi le point');
  await expect(said).toHaveCount(3);
  // The wake word alone: the command is the next sentence.
  await hear(page, 'Dis Polyagent');
  await expect(voice.getByTestId('voice-interim')).toHaveText('J’écoute…');
  await hear(page, 'aide');
  await expect(said.last()).toHaveText('aide');
  // A tap borrows the microphone, then « Dis Polyagent » listens again.
  await willSay(page, 'Fais-moi le point');
  await voice.getByRole('button', { name: 'Parler', exact: true }).click();
  await expect(said).toHaveCount(5);
  await expect(voice.getByRole('button', { name: 'Parler', exact: true })).toBeVisible();
  await hear(page, 'Dis Polyagent aide');
  await expect(said).toHaveCount(6);

  // Still on after a reload.
  await page.reload();
  await expect(page.getByRole('button', { name: 'Voix' }).locator('.wake-dot')).toBeVisible();
});

test('announcements are said aloud only once the person turned them on', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await createAgent(page, 'Liste', 'Liste de tâches', 'fake:composant');
  const agent = page.locator('[data-agent="liste"]');
  await expect(agent.getByTestId('agent-terminal').locator('.xterm-rows')).toContainText(
    'en attente de messages',
    { timeout: 60_000 },
  );
  const spoken = () =>
    page.evaluate(() => (window as unknown as { __spoken: string[] }).__spoken.slice());

  // No voice service in the e2e run: the page says which voice reads aloud.
  expect(await (await request.get('/api/voice/status')).json()).toEqual({
    speech: false,
    engine: 'navigateur',
    listen: 'navigateur',
  });

  // Off by default: a question to the person is not said.
  await page.getByRole('button', { name: 'Voix' }).click();
  const toggle = page.getByTestId('voice-announce');
  await expect(toggle).not.toBeChecked();
  const asked = await request.post('/api/agents/liste/question', {
    data: { text: 'Quel titre ?' },
  });
  expect(asked.ok()).toBe(true);
  await page.waitForTimeout(1500);
  expect(await spoken()).toEqual([]);

  // Turned on, and remembered after a reload: the next question is said by name.
  await toggle.check();
  await page.reload();
  await page.getByRole('button', { name: 'Voix' }).click();
  await expect(page.getByTestId('voice-announce')).toBeChecked();
  await request.post('/api/agents/liste/question', { data: { text: 'Quel sous-titre ?' } });
  await expect.poll(spoken, { timeout: 15_000 }).toContain('L’agent Liste te pose une question.');

  // Turned off while a sentence is being said: it is cut short, not left to end.
  const cancels = () =>
    page.evaluate(() => Number((window as unknown as { __cancels: number }).__cancels));
  const before = await cancels();
  await page.getByTestId('voice-announce').uncheck();
  expect(await cancels()).toBeGreaterThan(before);
});

test('a question said aloud opens the microphone, and the answer goes to the agent', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.evaluate(() => ((window as unknown as Record<string, unknown>).__speechEnds = true));
  await createAgent(page, 'Liste', 'Liste de tâches', 'fake:composant');
  const agent = page.locator('[data-agent="liste"]');
  await expect(agent.getByTestId('agent-terminal').locator('.xterm-rows')).toContainText(
    'en attente de messages',
    { timeout: 60_000 },
  );

  await page.getByRole('button', { name: 'Voix' }).click();
  await page.getByTestId('voice-announce').check();
  await page.getByTestId('voice-listen-after').check();

  // The question is said, then the microphone hears the answer, with no button pressed.
  await willSay(page, 'Le titre est Bonjour');
  const asked = await request.post('/api/agents/liste/question', {
    data: { text: 'Quel titre ?' },
  });
  expect(asked.ok()).toBe(true);
  const voice = page.getByTestId('voice-panel');
  await expect(voice.getByTestId('voice-said').last()).toHaveText('Le titre est Bonjour', {
    timeout: 20_000,
  });
  await expect(voice.getByTestId('voice-reply').last()).toHaveText('Réponse envoyée à Liste.');
  await expect(agent.getByTestId('agent-terminal').locator('.xterm-rows')).toContainText(
    'Le titre est Bonjour',
  );
});

test('the stack’s voice is asked for again when it was not ready as the page opened', async ({
  page,
}) => {
  test.setTimeout(60_000);
  // The voice service starts beside Polyagent: not ready at first, ready a moment later.
  let ready = false;
  let sounds = 0;
  await page.route('**/api/voice/status', (route) =>
    route.fulfill({
      json: ready ? { speech: true, engine: 'piper' } : { speech: false, engine: 'navigateur' },
    }),
  );
  await page.route('**/api/voice/speak', (route) => {
    sounds += 1;
    return route.fulfill({ status: 200, contentType: 'audio/wav', body: Buffer.alloc(64) });
  });
  await page.goto('/');
  ready = true;
  await page.waitForTimeout(3500);

  // A reply to a voice command is read with the stack's voice, not with the browser's.
  await page.getByRole('button', { name: 'Voix' }).click();
  await type(page, 'aide');
  await expect(page.getByTestId('voice-panel').getByTestId('voice-reply').last()).toBeVisible();
  await expect.poll(() => sounds, { timeout: 10_000 }).toBeGreaterThan(0);
});

test('the music leaves room for « Dis Polyagent », then for the voice', async ({ page }) => {
  // The last level asked for the music: the only gain that is moved to a target of its own.
  await page.addInitScript(() => {
    const levels = new Set([0.15, 0.05, 0.02]);
    const move = AudioParam.prototype.setTargetAtTime;
    AudioParam.prototype.setTargetAtTime = function (value, at, constant) {
      if (levels.has(value) && constant === 0.3) Object.assign(window, { __level: value });
      return move.call(this, value, at, constant);
    };
  });
  const level = () => page.evaluate(() => (window as unknown as { __level?: number }).__level);
  await page.goto('/');
  await page.getByTestId('music-button').click();
  await expect.poll(level).toBe(0.15);
  await page.getByRole('button', { name: 'Voix', exact: true }).click();
  const wake = page.getByLabel('« Dis Polyagent »');
  await wake.check();
  await expect.poll(level).toBe(0.05);
  // Any words, even before the wake word is recognized.
  await hear(page, 'dites');
  await expect.poll(level).toBe(0.02);
  await expect.poll(level).toBe(0.05);
  await wake.uncheck();
  await expect.poll(level).toBe(0.15);
});
