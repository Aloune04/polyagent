// Starts before the server in the application image: tells Claude Code that the folders where
// Polyagent puts the agents' worktrees (/data) are trusted. Without it each new agent stops at
// « Is this a project you trust? », a question with no number that Polyagent does not answer.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';

const trusted = process.argv.slice(2);
const file = path.join(os.homedir(), '.claude.json');
let data = {};
try {
  data = JSON.parse(fs.readFileSync(file, 'utf8'));
} catch {
  // No file yet (first start, not logged in): Claude Code makes it, and keeps what is added here.
}
data.projects ??= {};
for (const folder of trusted) {
  data.projects[folder] = { ...data.projects[folder], hasTrustDialogAccepted: true };
}
fs.writeFileSync(file, JSON.stringify(data), { mode: 0o600 });
