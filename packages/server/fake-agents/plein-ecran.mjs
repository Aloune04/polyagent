#!/usr/bin/env node
// Scripted stand-in for an AI that draws the whole screen, like Codex: its input line and its footer
// at the bottom, only the changed lines written again, nothing cleared on a new size. A message
// « menu » shows a permission menu, « quitter » ends it.
const out = process.stdout;
const said = Array.from({ length: 60 }, (_, i) => `ligne ${i + 1}`);
let text = '';
let menu = 0;
/** Lines scrolled up with the wheel, as Claude Code and Codex do in their own conversation. */
let up = 0;
let drawn = [];
let size = '';

function draw() {
  const { columns, rows } = out;
  const foot = menu
    ? [
        'Autoriser la commande ?',
        ...['1. Yes', '2. No'].map((c, i) => (i + 1 === menu ? `❯ ${c}` : `  ${c}`)),
      ]
    : ['-'.repeat(columns - 1), `› ${text}`, `pied ${columns}x${rows}`];
  const room = rows - foot.length;
  up = Math.max(0, Math.min(up, said.length - room));
  const lines = [...said.slice(0, said.length - up).slice(-room), ...foot];
  while (lines.length < rows) lines.unshift('');
  if (size !== `${columns}x${rows}`) drawn = [];
  size = `${columns}x${rows}`;
  let data = '\x1b[?2026h';
  lines.forEach((line, y) => {
    if (line !== drawn[y]) data += `\x1b[${y + 1};1H${line}\x1b[K`;
  });
  drawn = lines;
  out.write(`${data}\x1b[?2026l`);
}

const COMMAND = `docker run ${Array.from({ length: 30 }, (_, i) => `--option-${i + 1}`).join(' ')} image`;

function cut(text, width) {
  const lines = [''];
  for (const word of text.split(' ')) {
    const line = lines.at(-1);
    if (line && line.length + 1 + word.length > width) lines.push(word);
    else lines[lines.length - 1] = line ? `${line} ${word}` : word;
  }
  return lines.map((line) => `  ${line}`);
}

function send() {
  const message = text;
  text = '';
  if (message === 'quitter') {
    out.write('\x1b[?1003l\x1b[?1006l\x1b[?2004l\x1b[?1049l');
    process.exit();
  }
  said.push(`reçu : ${message.replace(/[\r\n]+/g, ' / ')}`);
  if (message === 'menu') menu = 1;
  // Cut to fit the window, as an AI does.
  if (message === 'commande') said.push(...cut(COMMAND, out.columns - 4), '', '  Voilà.');
}

function choose(key) {
  if (key === '\x1b[A' || key === '\x1b[B') menu = 3 - menu;
  else if (key === '\r' || key === '1' || key === '2') {
    said.push(`choix : ${key === '\r' ? menu : key}`);
    menu = 0;
  } else if (key === '\x1b') {
    said.push('choix : aucun');
    menu = 0;
  }
}

process.stdin.setRawMode(true);
process.stdin.on('data', (chunk) => {
  /* eslint-disable no-control-regex */
  for (const [key, pasted] of String(chunk).matchAll(
    /\x1b\[200~([^]*?)\x1b\[201~|\x1b\[<?[0-9;]*[A-Za-z~]|[^]/g,
  )) {
    // The wheel, in the format asked for below (1006).
    if (/^\x1b\[<6[45];/.test(key)) up += key[4] === '4' ? 3 : -3;
    else if (menu) choose(key);
    else if (pasted !== undefined) text += pasted;
    else if (key === '\r') send();
    else if (key === '\x03') said.push('interrompu');
    else if (key === '\x7f') text = text.slice(0, -1);
    else if (key >= ' ') text += key;
  }
  draw();
});
out.on('resize', draw);
// The mouse too, as Claude Code and Codex.
out.write('\x1b[?1049h\x1b[?2004h\x1b[?1003h\x1b[?1006h');
draw();
