// Fake declared check used by the tests: red if backend/check.txt contains "ROUGE", slow if it
// contains "LENT". Prints the folder it runs in, to tell the frozen copy from the worktree.
import fs from 'node:fs';

const file = 'backend/check.txt';
const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
console.log(`dossier ${process.cwd()}`);
if (text.includes('LENT')) await new Promise((resolve) => setTimeout(resolve, 5000));
if (text.includes('ROUGE')) {
  console.error('[ERROR] CalculTest.addition: expected 2 but was 3');
  process.exit(1);
}
console.log('Tests run: 3, Failures: 0');
