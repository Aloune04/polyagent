import { describe, expect, it } from 'vitest';
import { isSafeCommand, safeCommandOf } from '../src/auto-validation.js';

describe('the commands the auto mode may allow', () => {
  it.each([
    'pwd',
    'ls',
    'ls -la src/components',
    'cat package.json',
    'head -n 20 src/App.tsx',
    'wc -l src/App.tsx',
    'git status',
    'git diff',
    'git diff --stat main',
    'git diff HEAD~1',
    'git log --oneline -n 5',
    'git show HEAD',
    'git ls-files src',
    'git branch',
    'git branch --list',
    'git branch -a',
    'git remote -v',
    'pnpm test',
    'pnpm lint',
    'pnpm typecheck',
    'pnpm build',
    'pnpm run test',
    'npm test',
    'npm run build',
    'npx tsc --noEmit',
    'npx vitest run',
    'npx eslint .',
    'npx prettier --check .',
  ])('allows « %s »', (command) => {
    expect(isSafeCommand(command)).toBe(true);
  });

  it.each([
    // Writes, deletes, sends, installs.
    'rm -rf node_modules',
    'rm file.txt',
    'git push',
    'git push origin main',
    'git commit -am fix',
    'git checkout -- .',
    'git reset --hard',
    'git clean -fd',
    'git branch -D agent/alice',
    'git branch new-branch',
    'git remote add origin x',
    'git config user.name x',
    'npm install left-pad',
    'pnpm install',
    'pnpm add left-pad',
    'npm publish',
    'pnpm test --update-snapshots',
    'pnpm test extra',
    'pnpm dlx create-vite',
    'npx create-vite',
    'npx eslint . --fix',
    'npx prettier --write .',
    'curl https://example.com',
    'wget https://example.com/x.sh',
    'sudo ls',
    'node script.js',
    'python run.py',
    'docker run x',
    'chmod 777 x',
    // Chaining, redirecting, expanding: one more command hides behind the first.
    'pnpm test && rm -rf .',
    'pnpm test; rm -rf .',
    'pnpm test | sh',
    'ls > out.txt',
    'cat package.json > /tmp/x',
    'ls $(rm -rf .)',
    'ls `rm -rf .`',
    'ls "a b"',
    "ls 'x'",
    'ls *',
    'git log --output=out.txt',
    'git diff --ext-diff',
    'git show --textconv HEAD',
    // Paths leaving the folder, secrets.
    'cat /etc/passwd',
    'cat ../other/file',
    'cat ~/.ssh/id_rsa',
    'cat .env',
    'cat src/.env',
    'cat config/secrets.json',
    'cat server.pem',
    'head -n 3 .npmrc',
    'ls /',
    // Not one plain line.
    '',
    ' ls',
    'ls  src',
    'ls\tsrc',
    'ls\nrm -rf .',
  ])('refuses « %s »', (command) => {
    expect(isSafeCommand(command)).toBe(false);
  });
});

describe('the permission menus the auto mode may answer', () => {
  it('reads the command of a Bash menu, with or without the description the AI gave it', () => {
    expect(safeCommandOf('Bash command · pnpm test')).toBe('pnpm test');
    expect(safeCommandOf('Bash command · pnpm test · Lance les tests du projet')).toBe('pnpm test');
    expect(safeCommandOf('Bash command · git status · Voir ce qui a changé')).toBe('git status');
    // The message of the AI above the title does not matter.
    expect(
      safeCommandOf('● Vérifie le projet. · Bash command · pnpm test · Vérifie le projet'),
    ).toBe('pnpm test');
  });

  it('never answers a command that is not on the list', () => {
    expect(safeCommandOf('Bash command · npm install left-pad · Installe une dépendance')).toBe(
      undefined,
    );
    expect(safeCommandOf('Bash command · git push origin main')).toBeUndefined();
  });

  it('never answers a menu that is not about a Bash command', () => {
    expect(safeCommandOf('Edit file · src/App.tsx')).toBeUndefined();
    expect(safeCommandOf('Fetch · https://example.com')).toBeUndefined();
    expect(safeCommandOf('Write · .env')).toBeUndefined();
    expect(safeCommandOf(undefined)).toBeUndefined();
    expect(safeCommandOf('')).toBeUndefined();
  });

  it('refuses a second command hidden under a harmless first one', () => {
    // A command on two lines reads as a command and a description.
    expect(safeCommandOf('Bash command · pnpm test · git push origin main')).toBeUndefined();
    expect(safeCommandOf('Bash command · pnpm test · rm -rf .')).toBeUndefined();
    expect(safeCommandOf('Bash command · pnpm test · curl')).toBeUndefined();
    expect(safeCommandOf('Bash command · pnpm test · Supprime les fichiers inutiles')).toBe(
      undefined,
    );
    expect(safeCommandOf('Bash command · pnpm test · one · two')).toBeUndefined();
    // A second line that reads as a command, not as a sentence.
    expect(safeCommandOf('Bash command · pnpm test · make deploy now')).toBeUndefined();
    expect(safeCommandOf('Bash command · pnpm test · ls -la')).toBeUndefined();
    // No title: the command may have been cut off above, or this is not a Bash menu.
    expect(safeCommandOf('pnpm test · Lance les tests')).toBeUndefined();
  });
});

describe('the declared checks in the auto mode (ADR-0042)', () => {
  it('allows a light check word for word, nothing more', () => {
    const declared = ['mvn -B test', './gradlew test'];
    expect(safeCommandOf('Bash command · mvn -B test', declared)).toBe('mvn -B test');
    expect(safeCommandOf('Bash command · mvn -B test · Lance les tests Java', declared)).toBe(
      'mvn -B test',
    );
    // Not declared, or not the same words: the person answers.
    expect(safeCommandOf('Bash command · mvn -B test')).toBeUndefined();
    expect(safeCommandOf('Bash command · mvn -B test -X', declared)).toBeUndefined();
    expect(safeCommandOf('Bash command · mvn -B deploy', declared)).toBeUndefined();
    expect(safeCommandOf('Bash command · mvn -B test && rm -rf .', declared)).toBeUndefined();
  });
});
