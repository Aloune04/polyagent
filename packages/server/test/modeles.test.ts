import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { codexModels, ModelCatalog, ollamaModels, opencodeModels } from '../src/modeles.js';

let tmp: string;
beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'modeles-'));
});
afterEach(async () => {
  await fs.rm(tmp, { recursive: true, force: true });
});

describe('models read from the AIs, never written in the screens', () => {
  it('reads Codex, OpenCode and Ollama, hiding what Codex hides', () => {
    const codex = JSON.stringify({
      models: [
        { slug: 'gpt-6-sol', display_name: 'GPT-6-Sol', visibility: 'list' },
        { slug: 'codex-auto-review', display_name: 'x', visibility: 'hide' },
      ],
    });
    expect(codexModels(codex)).toEqual([
      { value: 'gpt-6-sol', label: 'GPT-6-Sol (gpt-6-sol)', source: 'codex', group: 'Codex' },
    ]);
    expect(codexModels('not json')).toEqual([]);
    expect(opencodeModels('opencode/big-pickle\r\nopenai/gpt-6-sol\nINFO starting\n')).toEqual([
      {
        value: 'opencode/big-pickle',
        label: 'big-pickle',
        source: 'opencode',
        group: 'OpenCode › opencode',
      },
      {
        value: 'openai/gpt-6-sol',
        label: 'gpt-6-sol',
        source: 'opencode',
        group: 'OpenCode › openai',
      },
    ]);
    expect(ollamaModels({ models: [{ name: 'qwen3-coder:30b' }] })).toEqual([
      { value: 'qwen3-coder:30b', label: 'qwen3-coder:30b', source: 'ollama', group: 'Ollama' },
    ]);
    expect(ollamaModels(undefined)).toEqual([]);
  });

  it('asks only the installed AIs, keeps the list in a file, and starts from Claude Code alone', async () => {
    const file = path.join(tmp, 'modeles.json');
    const asked: string[] = [];
    const options = {
      file,
      hasProgram: async (name: string) => name === 'opencode',
      run: async (program: string) => {
        asked.push(program);
        return 'openai/gpt-6-sol\n';
      },
      fetchJson: async () => undefined,
    };
    const catalog = new ModelCatalog(options);
    expect((await catalog.list()).models.map((m) => m.value)).toEqual(['opus', 'sonnet', 'haiku']);
    const read = await catalog.refresh();
    expect(asked).toEqual(['opencode']);
    expect(read.models.map((m) => m.value)).toEqual([
      'opus',
      'sonnet',
      'haiku',
      'openai/gpt-6-sol',
    ]);
    expect(read.at).toBeGreaterThan(0);
    // A new start reads the file: no AI is asked again.
    const again = new ModelCatalog({ ...options, run: async () => 'never' });
    expect((await again.list()).models).toHaveLength(4);
  });
});
