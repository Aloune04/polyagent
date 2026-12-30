#!/usr/bin/env node
// Claude Code supplies the signed-in account's windows on stdin, after API responses.
// Only send the two counters to Polyagent. Leave the user's status line its original input.
const [, , url, mode] = process.argv;
try {
  let raw = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) raw += chunk;
  if (mode === '--forward') {
    process.stdout.on('error', () => {});
    process.stdout.write(raw);
  }
  const { rate_limits: limits } = JSON.parse(raw);
  for (const window of ['five_hour', 'seven_day']) {
    const reading = limits?.[window];
    if (!reading) continue;
    const { used_percentage, resets_at } = reading;
    if (!Number.isFinite(used_percentage) || !Number.isSafeInteger(resets_at)) continue;
    if (mode !== '--forward') {
      process.stdout.write(
        `Claude ${window === 'five_hour' ? '5 h' : '7 j'} ${used_percentage} %  `,
      );
    }
    if (used_percentage < 90) continue;
    await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ hook_event_name: 'ClaudeUsage', window, used_percentage, resets_at }),
      signal: AbortSignal.timeout(1000),
    });
  }
} catch {
  // No reading, or the IDE has stopped: never block Claude Code.
}
