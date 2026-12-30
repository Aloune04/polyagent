#!/usr/bin/env node
// Run by Claude Code when a session starts, is resumed or was cleared (`SessionStart`, ADR-0091).
// This event takes no HTTP hook: posts it to the IDE. Prints nothing (Claude Code would add it to
// the context) and never fails Claude Code, whatever happens.
const url = process.argv[2];
try {
  let raw = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) raw += chunk;
  const { source } = JSON.parse(raw);
  await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ hook_event_name: 'SessionStart', source: String(source ?? '') }),
    signal: AbortSignal.timeout(1000),
  });
} catch {
  // The IDE stopped or the payload changed: the terminal still tells the state.
}
