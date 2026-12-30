// Fake build used by the tests: fails if src/App.tsx contains "ERREUR" or conflict markers,
// otherwise copies src/App.tsx (as read when the build started) into $MULTI_IDE_OUT_DIR/index.html.
import fs from 'node:fs';
import path from 'node:path';

const app = fs.readFileSync('src/App.tsx', 'utf8');
if (app.includes('ERREUR')) {
  console.error('src/App.tsx(1,1): error TS0000: ERREUR volontaire');
  process.exit(1);
}
if (app.includes('COULEUR')) {
  // tsc colors its errors even when its output is not a terminal.
  console.error(
    '\x1b[96msrc/App.tsx\x1b[0m:\x1b[93m1\x1b[0m - \x1b[91merror\x1b[0m\x1b[90m TS0000: \x1b[0mCOULEUR volontaire',
  );
  process.exit(1);
}
if (app.includes('<<<<<<<')) {
  console.error('src/App.tsx(1,1): error TS1185: Merge conflict marker encountered.');
  process.exit(1);
}
// Optional delay after reading the sources, to simulate a slow build racing with edits.
const delay = Number(process.env.FIXTURE_BUILD_DELAY_MS ?? 0);
if (delay) await new Promise((r) => setTimeout(r, delay));
const out = process.env.MULTI_IDE_OUT_DIR;
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'index.html'), app);
