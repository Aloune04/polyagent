// Fake tests used by the tests: red if src/App.tsx contains "TESTROUGE", green otherwise.
import fs from 'node:fs';

const app = fs.readFileSync('src/App.tsx', 'utf8');
if (app.includes('TESTROUGE')) {
  console.error('FAIL src/App.test.ts > affiche le titre');
  console.error('AssertionError: expected "TESTROUGE" to be "Projet de démo"');
  process.exit(1);
}
console.log('2 tests passed');
