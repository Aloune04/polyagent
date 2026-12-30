// Stands in for an AI CLI in tests: prints a banner, then echoes each line it receives. With
// `menu`, it asks for a permission as a numbered menu (like Claude Code) and reports the key;
// the words after `menu` are the command asked (`npm install left-pad` without them).
// With `confiance`, it first asks to trust the folder like Claude Code: « No, exit » marked, the
// menu drawn again when the terminal changes size.
// With `puces`, its lines start with « ● » like Claude Code's messages.
import readline from 'node:readline';

if (process.argv[2] === 'menu') {
  const asked = process.argv.slice(3).join(' ');
  console.log(asked ? '● Vérifie le projet.' : '● Installe left-pad.');
  console.log('');
  console.log('Bash command');
  console.log('');
  console.log(`  ${asked || 'npm install left-pad'}`);
  console.log(asked ? '  Vérifie le projet' : '  Installe une dépendance');
  console.log('');
  console.log('Do you want to proceed?');
  console.log('❯ 1. Yes');
  console.log("  2. Yes, and don't ask again");
  console.log('  3. No');
  process.stdin.setRawMode?.(true);
  process.stdin.on('data', (data) => {
    const key = data.toString();
    console.log(key === '\x1b' ? 'choix : échap' : `choix : ${key}`);
  });
} else if (process.argv[2] === 'confiance') {
  let yes = false;
  const draw = () => {
    console.log('\x1b[H\x1b[2JTrust this repository?\n');
    console.log(`${yes ? ' ' : '❯'} No, exit\n${yes ? '❯' : ' '} Yes, I trust this repository\n`);
    console.log('enter to confirm · esc to cancel');
  };
  draw();
  process.stdout.on('resize', draw);
  process.stdin.setRawMode?.(true);
  let trusted = false;
  process.stdin.on('data', (data) => {
    const key = data.toString();
    if (trusted) return void console.log(`reçu : ${key.trim()}`);
    if (key === '\x1b[B' || key === '\x1b[A') {
      yes = key === '\x1b[B';
      draw();
    } else if (key.includes('\r')) {
      if (!yes) {
        console.log("Claude Code didn't start because this folder isn't trusted.");
        process.exit(1);
      }
      trusted = true;
      process.stdout.removeListener('resize', draw);
      console.log('\x1b[H\x1b[2JIA de test prête');
    }
  });
} else {
  const bullet = process.argv[2] === 'puces' ? '● ' : '';
  console.log(`${bullet}IA de test prête`);
  readline
    .createInterface({ input: process.stdin })
    // A bracketed paste (how Polyagent types into Codex) arrives with its markers: an AI drops them.
    // eslint-disable-next-line no-control-regex
    .on('line', (line) => console.log(`${bullet}reçu : ${line.replace(/\x1b\[20[01]~/g, '')}`));
}
