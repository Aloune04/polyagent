import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Codex profiles written by the tests never reach the person's own ~/.codex.
    setupFiles: ['./test/setup.ts'],
    // Real terminals and real git repositories: 5 s is too short on a busy computer.
    testTimeout: 20_000,
  },
});
